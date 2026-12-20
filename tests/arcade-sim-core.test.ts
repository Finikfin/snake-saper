import { beforeEach, describe, expect, it } from 'vitest';

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
};

const { Arena, arenaLayout, hitLoss } = await import('../src/arcade/sim/arena');
const { arenaRules } = await import('../src/arcade/sim/rules');
const { computeLevelMetrics } = await import('../src/arcade/sim/metrics');
const { LevelWorld } = await import('../src/camp/level-world');
const { Run } = await import('../src/evo/run');
const { loadConfig } = await import('../src/evo/config');
type Layout = import('../src/camp/level-world').LevelLayout;
type ArenaT = InstanceType<typeof Arena>;

const W = 8;
const cell = (x: number, y: number) => y * W + x;
/** Голова (4,4) смотрит вправо, тело (3,4)…(0,4). Мины — по списку. */
const layoutWith = (mines: number[] = []): Layout => ({ w: W, h: W, wrap: true, walls: [], start: cell(4, 4), exit: -1, chests: [], mines });
const make = (over: Parameters<typeof arenaRules>[1] = {}, mines: number[] = []) => {
  const rules = arenaRules('classic', { startLength: 5, ...over });
  return new Arena(rules, 7, layoutWith(mines));
};
const go = (a: ArenaT, n: number) => {
  for (let i = 0; i < n; i++) a.tick();
};

describe('арена: мина', () => {
  beforeEach(() => mem.clear());
  it('мина отнимает половину длины, но не убивает', () => {
    const a = make({}, [cell(5, 4)]);
    a.input('right');
    go(a, 1);
    expect(a.run.state).toBe('playing');
    expect(a.outcome).toBe('playing');
    expect(a.length).toBe(5 - hitLoss(5)); // 5 → 3
    expect(a.damageTaken).toBe(2);
    const hit = a.log.find((e) => e.type === 'hit')!;
    expect(hit.kind).toBe('mine');
    expect(hit.length).toBe(3);
    expect(hit.cell).toEqual({ x: 5, y: 4 });
  });
  it('мина взорвалась: второй раз на неё не наступить', () => {
    const a = make({}, [cell(5, 4)]);
    a.input('right');
    go(a, 3);
    expect(a.log.filter((e) => e.type === 'hit').length).toBe(1);
  });
  it('смерть, когда после удара длина меньше 3', () => {
    const a = make({ startLength: 3 }, [cell(5, 4)]);
    a.input('right');
    go(a, 1);
    expect(a.outcome).toBe('dead');
    expect(a.run.state).toBe('dead');
    const death = a.log.find((e) => e.type === 'death')!;
    expect(death.cause).toBe('mine');
    expect(death.length).toBe(2);
  });
  it('T-303: удар не режет глубже порога, пока длина выше него (4 → 3, а не смерть)', () => {
    const a = make({ startLength: 4 }, [cell(5, 4)]);
    a.input('right');
    go(a, 1);
    expect(a.outcome).toBe('playing');
    expect(a.length).toBe(3);
  });
  it('T-303: после удара мины не жалят mineGraceSec, потом снова', () => {
    const a = make({ mineGraceSec: 1 }, [cell(5, 4), cell(7, 4), cell(4, 3)]);
    a.input('right');
    go(a, 3); // мина (5,4) ударила, (7,4) в окне милости: прошли без урона
    expect(a.log.filter((e) => e.type === 'hit').length).toBe(1);
    expect(a.outcome).toBe('playing');
  });
  it('длина ровно 3 — ещё жив, следующая мина добивает', () => {
    const a = make({ mineGraceSec: 0 }, [cell(5, 4), cell(7, 4)]);
    a.input('right');
    go(a, 1);
    expect(a.length).toBe(3);
    expect(a.outcome).toBe('playing');
    go(a, 3); // (6,4), (7,4) — мина
    expect(a.outcome).toBe('dead');
  });
});

describe('арена: укус себя', () => {
  beforeEach(() => mem.clear());
  it('режет хвост с укушенного места, змейка жива', () => {
    const a = make();
    // Петля: голова (4,4) идёт вниз в клетку (4,5) — сегмент 3 тела.
    a.run.snake = [
      { x: 4, y: 4 },
      { x: 3, y: 4 },
      { x: 3, y: 5 },
      { x: 4, y: 5 },
      { x: 5, y: 5 },
      { x: 5, y: 4 },
    ];
    a.input('down');
    go(a, 1);
    expect(a.outcome).toBe('playing');
    expect(a.run.state).toBe('playing');
    expect(a.length).toBe(3);
    expect(a.damageTaken).toBe(3);
    expect(a.log.find((e) => e.type === 'hit')!.kind).toBe('self');
    const occ = new Set(a.run.snake.map((p) => `${p.x},${p.y}`));
    expect(occ.has('5,5')).toBe(false);
    expect(occ.has('5,4')).toBe(false);
  });
  it('змейка не застревает: после укуса ход продолжается', () => {
    const a = make();
    a.run.snake = [
      { x: 4, y: 4 },
      { x: 3, y: 4 },
      { x: 3, y: 5 },
      { x: 4, y: 5 },
      { x: 5, y: 5 },
      { x: 5, y: 4 },
    ];
    a.input('down');
    go(a, 4);
    expect(a.outcome).toBe('playing');
    expect(a.log.filter((e) => e.type === 'move').length).toBe(4);
  });
  it('укус, после которого короче 3, убивает', () => {
    const a = make();
    expect(a.selfBite(2, 0)).toBe(false);
    expect(a.outcome).toBe('dead');
    expect(a.log.find((e) => e.type === 'death')!.cause).toBe('self');
  });
  it('укус с длиной ровно 3 сохраняет жизнь', () => {
    const a = make();
    expect(a.selfBite(3, 0)).toBe(true);
    expect(a.outcome).toBe('playing');
    expect(a.run.snake.length).toBe(3);
  });
});

describe('арена: ягода и цель', () => {
  beforeEach(() => mem.clear());
  it('ягода даёт +1 к длине', () => {
    const a = make();
    a.run.level!.alt!.berries.add(a.run.world.k(5, 4));
    a.input('right');
    go(a, 2);
    expect(a.length).toBe(6);
    const berry = a.log.find((e) => e.type === 'berry')!;
    expect(berry.length).toBe(6);
  });
  it('цель — целевая длина: дорос — победа', () => {
    const a = make({ goal: { kind: 'length', target: 6 } });
    a.run.level!.alt!.berries.add(a.run.world.k(5, 4));
    a.input('right');
    go(a, 2);
    expect(a.outcome).toBe('won');
    expect(a.run.state).toBe('won');
    expect(a.tick()).toBe(false);
  });
  it('без достижения цели победы нет, Run сам её не объявляет', () => {
    const a = make();
    a.input('right');
    go(a, 3);
    expect(a.outcome).toBe('playing');
    expect(a.run.state).toBe('playing');
  });
});

describe('арена: время', () => {
  beforeEach(() => mem.clear());
  it('классика: время вышло — проигрыш', () => {
    const a = make({ durationSec: 1, tickMs: 300 });
    a.input('right');
    go(a, 4);
    expect(a.outcome).toBe('timeout');
    expect(a.run.state).toBe('dead');
  });
  it('блиц: время вышло — зачёт максимальной длины', () => {
    const a = make({ durationSec: 1, tickMs: 300, goal: { kind: 'maxLength' } });
    a.input('right');
    go(a, 4);
    expect(a.outcome).toBe('timeout');
    expect(a.run.state).toBe('won');
    expect(a.maxLength).toBeGreaterThanOrEqual(5);
  });
});

describe('арена: журнал и метрики', () => {
  beforeEach(() => mem.clear());
  it('урон по длине в метриках равен потерянному', () => {
    const a = make({}, [cell(5, 4)]);
    a.input('right');
    go(a, 3);
    expect(a.metrics().lengthDamage).toBe(2);
    expect(a.damageTaken).toBe(2);
  });
  it('смерть попадает в причины смертей', () => {
    const a = make({ startLength: 3 }, [cell(5, 4)]);
    a.input('right');
    go(a, 1);
    expect(a.metrics().deathCauses).toEqual({ mine: 1 });
  });
  it('шаги пишутся событиями move, раскопки — dig', () => {
    const a = make();
    a.input('right');
    go(a, 3);
    expect(a.log.filter((e) => e.type === 'move').length).toBe(3);
    expect(a.log.some((e) => e.type === 'dig')).toBe(true);
  });
  it('внешняя угроза (моб) бьёт по тем же правилам', () => {
    const a = make({ startLength: 8 });
    expect(a.hurt('hunter')).toBe(true);
    expect(a.length).toBe(4);
    expect(a.hurt('hunter')).toBe(true); // 4 → 3 (не глубже порога)
    expect(a.length).toBe(3);
    expect(a.hurt('hunter')).toBe(false); // 3 → 2 < 3
    expect(a.outcome).toBe('dead');
    const m = computeLevelMetrics(a.log, { tickMs: 420, startLength: 8, closedCells: 40 });
    expect(m.lengthDamage).toBe(6);
    expect(m.deathCauses).toEqual({ hunter: 1 });
  });
  it('детерминизм: тот же сид и ввод — тот же журнал', () => {
    const run = () => {
      const a = new Arena(arenaRules('classic'), 1234);
      a.input('right');
      for (let i = 0; i < 12; i++) {
        if (i === 4) a.input('down');
        if (i === 8) a.input('left');
        a.tick();
      }
      return JSON.stringify(a.log);
    };
    expect(run()).toBe(run());
  });
});

describe('арена: генератор раскладки', () => {
  it('мины по плотности, у входа есть окно с нулём', () => {
    const rules = arenaRules('classic');
    for (let seed = 1; seed <= 20; seed++) {
      const L = arenaLayout(rules, seed);
      expect(L.mines.length).toBeGreaterThan(0);
      const w = new LevelWorld(loadConfig(), 0, seed, L, 'ocean' as never);
      let window = false;
      for (let y = 0; y < L.h && !window; y++) {
        for (let x = 0; x < L.w; x++) {
          if (w.isOpen(x, y) && w.number(x, y) === 0 && w.closedAround(x, y).length) {
            window = true;
            break;
          }
        }
      }
      expect(window, `сид ${seed}`).toBe(true);
    }
  });
  it('разные сиды — разные раскладки, один сид — одна', () => {
    const rules = arenaRules('classic');
    expect(arenaLayout(rules, 1).mines).toEqual(arenaLayout(rules, 1).mines);
    expect(arenaLayout(rules, 1).mines).not.toEqual(arenaLayout(rules, 2).mines);
  });
});

describe('старые режимы без изменений', () => {
  beforeEach(() => mem.clear());
  const old = () => {
    const w = new LevelWorld(loadConfig(), 0, 3, layoutWith([cell(5, 4)]), 'ocean' as never);
    const spec = { goals: [{ type: 'clear' as const }], diceSec: 0, events: [], tickMs: 300, snake: [{ x: 4, y: 4 }, { x: 3, y: 4 }, { x: 2, y: 4 }] };
    return Run.forLevel(loadConfig(), 0, w, spec, '', 3);
  };
  it('без флага arena мина убивает, как раньше', () => {
    const r = old();
    expect(r.arena).toBeNull();
    r.input('right');
    for (let i = 0; i < 40 && r.state === 'playing'; i++) r.update(100);
    expect(r.state).toBe('dead');
  });
  it('без флага укус себя убивает, как раньше', () => {
    const r = old();
    r.snake = [{ x: 4, y: 4 }, { x: 3, y: 4 }, { x: 3, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 4 }];
    r.state = 'playing';
    r.dir = 'right';
    r.queue = ['down'];
    for (let i = 0; i < 40 && r.state === 'playing'; i++) r.update(100);
    expect(r.state).toBe('dead');
    expect(r.deathCause).toBe('себя');
  });
});
