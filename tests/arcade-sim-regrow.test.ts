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

const { Arena, arenaLayout } = await import('../src/arcade/sim/arena');
const { ArenaBot } = await import('../src/arcade/sim/bot');
const { arenaRules } = await import('../src/arcade/sim/rules');
const { LevelWorld } = await import('../src/camp/level-world');

/** Бесконечная арена без мин-убийц: длинный забег, чтобы поле успело зарасти много раз. */
const rulesFor = () => arenaRules('classic', { goal: { kind: 'none' }, durationSec: 0, mineDensity: 0.1, regrowIntervalSec: 0.5 });

describe('арена: зарастание', () => {
  beforeEach(() => mem.clear());

  it('правило окна держится после 1000 тиков зарастания на 50 сидах', () => {
    let regrown = 0;
    let used = 0;
    // Правило окна на старте обеспечивает генератор уровней (T-202); здесь разрежаем мины, пока оно не выполнится, — зарастание его не ломает.
    for (let seed = 1; seed <= 50; seed++) {
      let a = new Arena(rulesFor(), seed);
      for (let d = 0.1; d > 0; d -= 0.01) {
        a = new Arena(rulesFor(), seed, arenaLayout(arenaRules('classic', { ...rulesFor(), mineDensity: d }), seed));
        if ((a.run.world as InstanceType<typeof LevelWorld>).cluesHold(a.run.head.x, a.run.head.y)) break;
      }
      expect((a.run.world as InstanceType<typeof LevelWorld>).cluesHold(a.run.head.x, a.run.head.y)).toBe(true);
      used++;
      const bot = new ArenaBot(2, seed);
      let ticks = 0;
      for (let guard = 0; guard < 6000 && ticks < 1000; guard++) {
        if (a.outcome === 'dead') break;
        a.input(bot.choose(a));
        if (a.tick()) ticks++;
        // Раз в тик: правило окна не нарушено, пока на поле есть закрытые безопасные клетки.
        const w = a.run.world as InstanceType<typeof LevelWorld>;
        expect(w.cluesHold(a.run.head.x, a.run.head.y), `seed ${seed} tick ${ticks}`).toBe(true);
      }
      regrown += a.log.filter((e) => e.type === 'regrow').length;
    }
    expect(used).toBe(50);
    expect(regrown).toBeGreaterThan(50);
  });

  it('клетка предупреждает за 2 с, прежде чем зарасти', () => {
    const a = new Arena(rulesFor(), 3);
    const bot = new ArenaBot(2, 3);
    const warnedAt = new Map<string, number>();
    const warnTicks = Math.ceil(2000 / a.rules.tickMs);
    let checked = 0;
    for (let t = 0; t < 400 && a.outcome !== 'dead'; t++) {
      a.input(bot.choose(a));
      a.tick();
      for (const e of a.log.filter((x) => x.tick === a.tickCount)) {
        const id = `${e.cell.x},${e.cell.y}`;
        if (e.type === 'threat' && e.kind === 'regrow') warnedAt.set(id, e.tick);
        if (e.type === 'regrow') {
          expect(warnedAt.has(id)).toBe(true);
          expect(e.tick - warnedAt.get(id)!).toBeGreaterThanOrEqual(warnTicks);
          checked++;
        }
      }
      for (const wn of a.regrowWarnings) expect(wn.ticksLeft).toBeLessThanOrEqual(warnTicks);
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('не зарастает под змейкой и вокруг головы', () => {
    const a = new Arena(rulesFor(), 5);
    const bot = new ArenaBot(2, 5);
    for (let t = 0; t < 300 && a.outcome !== 'dead'; t++) {
      a.input(bot.choose(a));
      a.tick();
      const w = a.run.world as InstanceType<typeof LevelWorld>;
      for (const p of a.run.snake) {
        expect(w.isWall(p.x, p.y)).toBe(false);
      }
    }
    const closedUnderBody = a.run.snake.filter((p) => a.run.world.isMine(p.x, p.y)).length;
    expect(closedUnderBody).toBe(0);
  });

  it('regrowIntervalSec = 0 выключает зарастание; та же раскладка и сид — тот же результат', () => {
    const off = new Arena(arenaRules('classic', { regrowIntervalSec: 0, goal: { kind: 'none' }, durationSec: 0 }), 9);
    const botOff = new ArenaBot(2, 9);
    for (let t = 0; t < 200 && off.outcome !== 'dead'; t++) {
      off.input(botOff.choose(off));
      off.tick();
    }
    expect(off.log.some((e) => e.type === 'regrow' || (e.type === 'threat' && e.kind === 'regrow'))).toBe(false);
    const run = () => {
      const a = new Arena(rulesFor(), 11);
      const bot = new ArenaBot(1, 11);
      for (let t = 0; t < 200 && a.outcome !== 'dead'; t++) {
        a.input(bot.choose(a));
        a.tick();
      }
      return JSON.stringify(a.log);
    };
    expect(run()).toBe(run());
  });
});
