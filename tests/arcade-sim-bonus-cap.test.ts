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
const { arenaRules } = await import('../src/arcade/sim/rules');
const { BONUS_TIER, BONUS_CAP } = await import('../src/evo/run');
type BonusKind = import('../src/evo/run').BonusKind;
type Shut = { shutAround(R: number): unknown[] };

describe('I.8: потолок разрушения бонусом', () => {
  it('потолок — 15%', () => expect(BONUS_CAP).toBe(0.15));

  for (const kind of Object.keys(BONUS_TIER) as BonusKind[]) {
    it(`${kind}: ≤ 15% закрытых клеток за срабатывание на 50 сидах`, () => {
      for (let seed = 1; seed <= 50; seed++) {
        const rules = arenaRules('classic', { bonuses: [kind], durationSec: 0, goal: { kind: 'none' } });
        const a = new Arena(rules, seed);
        const run = a.run;
        const closed = (run as unknown as Shut).shutAround(40).length;
        const before = run.world.opened.size;
        run.fireBonus(run.level!.alt!, kind);
        // метеориты долетают через ~650 мс: сдвигаем часы и приземляем их без движения змейки
        const priv = run as unknown as { clock: number; landMeteors(A: unknown): void };
        priv.clock += 5000;
        priv.landMeteors(run.level!.alt!);
        const broken = Math.max(0, run.world.opened.size - before);
        expect(broken, `${kind} seed ${seed}`).toBeLessThanOrEqual(Math.max(1, Math.floor(closed * BONUS_CAP)));
      }
    });
  }
});
