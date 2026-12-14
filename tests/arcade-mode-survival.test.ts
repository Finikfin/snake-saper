import { describe, expect, it } from 'vitest';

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

const { Arena } = await import('../src/arcade/sim/arena');
const { ARENA_MODES, ARENA_PRESETS } = await import('../src/arcade/sim/rules');
const { survivalRules, depthRow, applyDepth } = await import('../src/arcade/sim/survival');
const { playSurvival, summarize, makeSurvivalBot } = await import('../src/arcade/sim/survival-play');

describe('«Выживание»: правила (ГДД §4, §7)', () => {
  it('пресет не входит в четыре старых режима, Классика не меняется', () => {
    expect(ARENA_MODES).toEqual(['classic', 'endless', 'blitz', 'daily']);
    expect(ARENA_PRESETS.classic.scroll).toBeNull();
    const r = survivalRules();
    expect(r.goal).toEqual({ kind: 'depth' });
    expect(r.durationSec).toBe(0);
    expect(r.regrowIntervalSec).toBe(0);
    expect(r.seedPolicy).toBe('perAttempt');
    expect(r.scroll).toEqual({ everyTicks: 12, warnSec: 2, milestones: [20, 50, 100], safeRows: 0 });
    expect(r.width).toBe(8);
    expect(r.height).toBe(8);
    expect(r.startLength).toBe(5);
    expect(r.minLength).toBe(3);
  });

  it('таблица глубины: ступени 0–9, 10–29, 30–59, 60–99, 100+', () => {
    expect(depthRow(0)).toMatchObject({ everyTicks: 12, tickMs: 400, mineDensity: 0.12, hatchSec: 18, maxHunters: 0, threats: ['mine'] });
    expect(depthRow(9).everyTicks).toBe(12);
    expect(depthRow(10)).toMatchObject({ everyTicks: 10, tickMs: 380, mineDensity: 0.14, hatchSec: 14, maxHunters: 1 });
    expect(depthRow(30)).toMatchObject({ everyTicks: 8, tickMs: 350, mineDensity: 0.17, hatchSec: 11 });
    expect(depthRow(60)).toMatchObject({ everyTicks: 7, tickMs: 320, mineDensity: 0.2, hatchSec: 9 });
    expect(depthRow(100).hatchSec).toBe(8);
    expect(depthRow(100).maxHunters).toBe(3);
    // 100+: пол сдвига 5, пол тика 280, потолок мин 0,26.
    expect(depthRow(10_000)).toMatchObject({ everyTicks: 5, tickMs: 280, mineDensity: 0.26 });
    // Давление не слабеет с глубиной.
    for (let d = 1; d < 400; d++) {
      expect(depthRow(d).everyTicks).toBeLessThanOrEqual(depthRow(d - 1).everyTicks);
      expect(depthRow(d).mineDensity).toBeGreaterThanOrEqual(depthRow(d - 1).mineDensity);
    }
  });

  it('applyDepth правит правила партии; обучающая первая партия начинает с 14 тиков', () => {
    const r = survivalRules({ tutorial: true });
    expect(r.scroll).toMatchObject({ everyTicks: 14, safeRows: 3 });
    applyDepth(r, 5);
    expect(r.scroll!.everyTicks).toBe(14);
    applyDepth(r, 10);
    expect(r.scroll!.everyTicks).toBe(10);
  });

  it('арена правит свою копию правил, пресет остаётся прежним', () => {
    const rules = survivalRules();
    const a = new Arena(rules, 3);
    for (let t = 0; t < 200 && a.outcome === 'playing' && a.depth < 12; t++) {
      a.input('up');
      a.tick();
    }
    expect(a.depth).toBeGreaterThanOrEqual(10);
    expect(a.rules.scroll!.everyTicks).toBe(10);
    expect(rules.scroll!.everyTicks).toBe(12);
    expect(rules.tickMs).toBe(400);
  });
});

describe('«Выживание»: поле едет вниз (ГДД §2)', () => {
  it('нет сквозных краёв, змейка стартует в середине поля', () => {
    const a = new Arena(survivalRules(), 1);
    expect(a.layout.wrap).toBe(false);
    expect(a.run.head.y).toBe(4);
  });

  it('сдвиг раз в everyTicks тиков, предупреждение за warnSec, глубина растёт', () => {
    const a = new Arena(survivalRules(), 5);
    const seen: { tick: number; warn: boolean }[] = [];
    for (let t = 0; t < 40 && a.outcome === 'playing'; t++) {
      a.input('up');
      a.tick();
      const v = a.scrollView!;
      seen.push({ tick: a.tickCount, warn: v.warning });
      if (a.depth === 1) break;
    }
    expect(a.depth).toBe(1);
    // Первый сдвиг ровно на 12-м тике (4,8 с), красный ряд — последние 5 тиков (2 с при 400 мс).
    expect(a.log.find((e) => e.type === 'scroll')!.tick).toBe(12);
    const threat = a.log.find((e) => e.type === 'threat' && e.kind === 'scroll')!;
    expect(threat.tick).toBe(12 - 5);
    expect(seen.find((s) => s.tick === 6)!.warn).toBe(false);
    expect(seen.find((s) => s.tick === 8)!.warn).toBe(true);
  });

  it('вся картинка (змейка, ягоды, мины, открытое) сдвигается на ряд вниз', () => {
    const a = new Arena(survivalRules(), 7);
    const w = a.layout.w;
    const world = a.run.world as unknown as { isMine(x: number, y: number): boolean; isOpen(x: number, y: number): boolean };
    const grid = () => {
      const m: number[] = [];
      const o: number[] = [];
      for (let y = 0; y < a.layout.h; y++) for (let x = 0; x < w; x++) {
        if (world.isMine(x, y)) m.push(y * w + x);
        if (world.isOpen(x, y)) o.push(y * w + x);
      }
      return { m, o };
    };
    // Стоим на месте без ввода до сдвига: поворот вниз-вверх не нужен, змейка едет сама вправо — берём снимок перед последним тиком.
    let before = grid();
    let snakeBefore = a.run.snake.map((p) => ({ ...p }));
    let guard = 0;
    while (a.depth === 0 && a.outcome === 'playing' && guard++ < 40) {
      before = grid();
      snakeBefore = a.run.snake.map((p) => ({ ...p }));
      a.input('up');
      a.tick();
    }
    expect(a.depth).toBe(1);
    const after = grid();
    // Мины прошлого поля (кроме нижнего ряда) теперь на ряд ниже; сверху добавлены только мины нового ряда (индексы < w).
    const shifted = before.m.filter((i) => i + w < w * a.layout.h).map((i) => i + w).sort((p, q) => p - q);
    const oldMines = after.m.filter((i) => i >= w).sort((p, q) => p - q);
    const stillThere = shifted.filter((i) => oldMines.includes(i));
    expect(stillThere.length).toBeGreaterThanOrEqual(shifted.length - 1); // одну могла снять мина-взрыв или обвивание на этом тике
    expect(after.m.filter((i) => i < w).length).toBeLessThanOrEqual(2);
    // Открытые клетки старой картинки живут на ряд ниже.
    for (const i of before.o) if (i + w < w * a.layout.h && snakeBefore.every((p) => p.y * w + p.x !== i)) expect(after.o).toContain(i + w);
    // Змейка не отстала от поля.
    expect(a.run.head.y).toBeGreaterThan(0);
  });

  it('нижний ряд отрезает хвост: потеря длины считается, событие hit/edge в тике сдвига', () => {
    let found = false;
    for (let seed = 1; seed <= 20 && !found; seed++) {
      const a = new Arena(survivalRules(), seed);
      const choose = makeSurvivalBot('cautious', seed);
      for (let t = 0; t < 1500 && a.outcome === 'playing'; t++) {
        a.input(choose(a));
        a.tick();
        const edgeHit = a.log.find((e) => e.type === 'hit' && e.kind === 'edge');
        if (!edgeHit) continue;
        found = true;
        expect(a.damageTaken).toBeGreaterThanOrEqual(1);
        expect(a.log.find((e) => e.type === 'scroll' && e.tick === edgeHit.tick)).toBeDefined();
        break;
      }
    }
    expect(found).toBe(true);
  });

  it('голова за нижним краем — смерть от края', () => {
    const a = new Arena(survivalRules(), 2);
    for (let t = 0; t < 200 && a.outcome === 'playing'; t++) {
      a.input('down');
      a.tick();
    }
    expect(a.outcome).toBe('dead');
    const death = a.log.find((e) => e.type === 'death')!;
    expect(['edge', 'mine']).toContain(death.cause);
  });

  it('мины и ягоды новых рядов: не больше 2 мин подряд, безопасный путь наверх всегда', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const a = new Arena(survivalRules(), seed);
      const world = a.run.world as unknown as { isMine(x: number, y: number): boolean };
      for (let t = 0; t < 300 && a.outcome === 'playing' && a.depth < 40; t++) {
        a.input('up');
        a.tick();
        if (a.depth === 0) continue; // стартовый ряд — раскладка Классики, правило действует для въезжающих рядов
        let run = 0;
        for (let x = 0; x < a.layout.w; x++) {
          run = world.isMine(x, 0) ? run + 1 : 0;
          expect(run).toBeLessThanOrEqual(2);
        }
      }
      expect(a.unfairRows).toBe(0);
    }
  });

  it('детерминизм: те же сид и ходы дают тот же журнал и ту же глубину', () => {
    const run = () => {
      const r = playSurvival('master', 9, { maxTicks: 600 });
      return JSON.stringify(r);
    };
    expect(run()).toBe(run());
    const a1 = new Arena(survivalRules(), 4);
    const a2 = new Arena(survivalRules(), 4);
    for (let t = 0; t < 150 && a1.outcome === 'playing'; t++) {
      const d = (['up', 'right', 'up', 'left'] as const)[t % 4];
      a1.input(d);
      a1.tick();
      a2.input(d);
      a2.tick();
    }
    expect(JSON.stringify(a1.log)).toBe(JSON.stringify(a2.log));
    expect(a1.depth).toBe(a2.depth);
  });

  it('вехи 20 / 50 / 100: событие unlock на нужной глубине', () => {
    let reached = 0;
    for (let seed = 1; seed <= 12 && reached < 2; seed++) {
      const a = new Arena(survivalRules(), seed);
      const choose = makeSurvivalBot('master', seed);
      for (let t = 0; t < 2500 && a.outcome === 'playing' && a.depth < 22; t++) {
        a.input(choose(a));
        a.tick();
      }
      if (a.depth < 20) continue;
      reached++;
      const scroll20 = a.log.find((e) => e.type === 'scroll' && e.kind === 'depth20')!;
      const unlock = a.log.find((e) => e.type === 'unlock' && e.kind === 'milestone20')!;
      expect(unlock.tick).toBe(scroll20.tick);
      expect(a.log.filter((e) => e.type === 'unlock').length).toBe(1);
    }
    expect(reached).toBeGreaterThan(0);
  });

  it('охотники появляются только с глубины 10 (до неё угроза — одна мина)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const a = new Arena(survivalRules(), seed);
      const choose = makeSurvivalBot('master', seed);
      for (let t = 0; t < 1500 && a.outcome === 'playing' && a.depth < 25; t++) {
        a.input(choose(a));
        a.tick();
        if (a.depth < 10) expect(a.hunters.length).toBe(0);
      }
    }
  });
});

describe('«Выживание»: бот-прогон по метрикам ГДД §8', () => {
  const GAMES = 24;
  const cautious = summarize('cautious', GAMES);
  const random = summarize('random', GAMES);
  const circler = summarize('circler', GAMES);
  const master = summarize('master', GAMES);

  it('кружение на месте невыгодно: кружащий умирает до глубины 15 в ≥ 95% партий', () => {
    expect(1 - circler.reach15).toBeGreaterThanOrEqual(0.95);
  });

  it('осторожный бот заметно лучше случайного (≥ 2,5 ×) и мастер не хуже осторожного', () => {
    expect(cautious.medianDepth).toBeGreaterThanOrEqual(2.5 * Math.max(1, random.medianDepth));
    expect(master.medianDepth).toBeGreaterThanOrEqual(cautious.medianDepth);
  });

  it('медиана партии осторожного — 90–180 с', () => {
    expect(cautious.medianSeconds).toBeGreaterThanOrEqual(90);
    expect(cautious.medianSeconds).toBeLessThanOrEqual(180);
  });

  it('давление мира ≥ 3 событий на 10 с, простой ≤ 4,5 с', () => {
    expect(cautious.eventsPer10s).toBeGreaterThanOrEqual(3);
    expect(cautious.maxQuietSec).toBeLessThanOrEqual(4.5);
  });

  it('первая ягода ≤ 4 с, первый сдвиг ≤ 5 с', () => {
    expect(cautious.medianFirstBerrySec).toBeLessThanOrEqual(4);
    for (let seed = 1; seed <= 6; seed++) expect(playSurvival('cautious', seed).firstScrollSec).toBeLessThanOrEqual(5);
  });

  it('сброс хвоста у осторожного (≥ 2 сегментов) в ≥ 30% партий', () => {
    expect(cautious.edgeCutShare2).toBeGreaterThanOrEqual(0.3);
  });

  it('честность: ни одного нового ряда без безопасного пути наверх', () => {
    expect(cautious.unfairRows).toBe(0);
    expect(master.unfairRows).toBe(0);
    expect(circler.unfairRows).toBe(0);
  });
});
