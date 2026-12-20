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

const { Arena, hitLoss } = await import('../src/arcade/sim/arena');
const { arenaRules } = await import('../src/arcade/sim/rules');
type Dir = import('../src/evo/run').Dir;

/** Кружильщик: ходит по кольцу 3×3 (8 шагов) и никуда не копает. */
const RING: Dir[] = ['right', 'down', 'down', 'left', 'left', 'up', 'up', 'right'];

function circle(a: InstanceType<typeof Arena>, ticks: number): void {
  for (let t = 0; t < ticks && a.outcome === 'playing'; t++) {
    a.input(RING[t % RING.length]);
    a.tick();
  }
}

const hits = (a: InstanceType<typeof Arena>) => a.log.filter((e) => e.type === 'hit' && e.kind === 'hunter');
const rulesOf = (over = {}) => arenaRules('classic', { goal: { kind: 'none' }, durationSec: 0, regrowIntervalSec: 0, ...over });

describe('арена: мина вылупляется в охотника', () => {
  beforeEach(() => mem.clear());

  it('нетронутая мина трескается за 2 с и вылупляется через hatchSec', () => {
    const rules = rulesOf();
    const a = new Arena(rules, 7);
    const warnAt = Math.round(((rules.hatchSec - rules.hatchWarnSec) * 1000) / rules.tickMs);
    const hatchAt = Math.round((rules.hatchSec * 1000) / rules.tickMs);
    let warned = -1;
    let hatched = -1;
    circle(a, 0);
    for (let t = 0; t < hatchAt + 10 && a.outcome === 'playing'; t++) {
      a.input(RING[t % RING.length]);
      a.tick();
      if (warned < 0 && a.hatchWarnings.length) warned = a.tickCount;
      if (hatched < 0 && a.hunters.length) hatched = a.tickCount;
    }
    expect(warned).toBeGreaterThan(0);
    expect(Math.abs(warned - warnAt)).toBeLessThanOrEqual(2);
    // Телеграф длится 2 с (в тиках), охотник появляется только после него.
    const warnTicks = Math.ceil((rules.hatchWarnSec * 1000) / rules.tickMs);
    expect(hatched - warned).toBeGreaterThanOrEqual(warnTicks - 1);
    expect(a.log.some((e) => e.type === 'threat' && e.kind === 'hunter')).toBe(true);
  });

  it('hatchSec = 0 — охотников нет', () => {
    const a = new Arena(rulesOf({ hatchSec: 0 }), 7);
    circle(a, 400);
    expect(a.hunters.length).toBe(0);
    expect(a.log.some((e) => e.kind === 'hunter')).toBe(false);
  });

  it('бот-кружильщик теряет длину: на месте больше не безопасно', () => {
    let withHunters = 0;
    let without = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const a = new Arena(rulesOf(), seed);
      const b = new Arena(rulesOf({ hatchSec: 0 }), seed);
      circle(a, 300);
      circle(b, 300);
      withHunters += hits(a).length;
      without += b.damageTaken;
      expect(b.outcome).toBe('playing');
    }
    expect(without).toBe(0);
    expect(withHunters).toBeGreaterThanOrEqual(3);
  });

  it('укус охотника отнимает половину длины', () => {
    let bitten = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const a = new Arena(rulesOf(), seed);
      for (let t = 0; t < 300 && a.outcome === 'playing'; t++) {
        const before = a.run.snake.length + a.run.pendingGrow;
        const n = hits(a).length;
        a.input(RING[t % RING.length]);
        a.tick();
        if (hits(a).length > n) {
          bitten++;
          // Смертельный укус (осталось меньше порога) длину не режет: змейка гибнет.
          if ((a.outcome as string) === 'dead') break;
          // Длина после укуса: половина (округлена вниз) осталась, ягоды в пути не потеряны.
          expect(a.run.snake.length + a.run.pendingGrow).toBeLessThanOrEqual(before - hitLoss(before) + 1);
          expect(a.run.snake.length + a.run.pendingGrow).toBeLessThan(before);
        }
      }
    }
    expect(bitten).toBeGreaterThan(0);
  });

  it('обвитый охотник лопается и сыплет ягоды', () => {
    const a = new Arena(rulesOf(), 3);
    const run = a.run;
    // Охотник в углу (0,0), тело закрывает обе стороны: стены и край поля — закрытые стороны.
    const priv = a as unknown as { hunterList: { k: number; born: number }[]; checkHunters(w: unknown): boolean };
    priv.hunterList.push({ k: run.world.k(0, 0), born: 0 });
    run.snake = [{ x: 0, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 0 }];
    const A = run.level!.alt!;
    const berries = A.berries.size;
    expect(priv.checkHunters(run.world)).toBe(false);
    expect(a.hunters.length).toBe(0);
    expect(a.log.some((e) => e.type === 'wrap' && e.kind === 'hunter')).toBe(true);
    expect(A.berries.size - berries).toBe(a.rules.hunterBerryDrop);
    expect(hits(a).length).toBe(0);
  });
});
