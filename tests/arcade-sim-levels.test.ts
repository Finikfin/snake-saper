import { describe, expect, it } from 'vitest';
import { arcadeLevel, levelRules, MAX_LEVEL } from '../src/arcade/sim/levels';
import { isBonusKind, UNLOCKS, unlocksAt } from '../src/arcade/sim/unlocks';
import { Arena } from '../src/arcade/sim/arena';

describe('кривая открытий аркады', () => {
  it('каждый уровень 1–30 открывает ровно одно новое', () => {
    for (let n = 1; n <= MAX_LEVEL; n++) expect(unlocksAt(n).length, `уровень ${n}`).toBe(1);
  });
  it('открытия не повторяются, бонусы — настоящие BonusKind', () => {
    const ids = UNLOCKS.map((u) => `${u.kind}:${u.id}`);
    expect(new Set(ids).size).toBe(ids.length);
    for (const u of UNLOCKS.filter((x) => x.kind === 'bonus')) expect(isBonusKind(u.id)).toBe(true);
  });
  it('эпоха = 10 уровней, правила уровней различаются', () => {
    expect(arcadeLevel(10).epoch).toBe(0);
    expect(arcadeLevel(11).epoch).toBe(1);
    expect(arcadeLevel(30).epoch).toBe(2);
    const seen = new Set(Array.from({ length: MAX_LEVEL }, (_, i) => JSON.stringify(levelRules(i + 1))));
    expect(seen.size).toBe(MAX_LEVEL);
  });
  it('бонус на уровне 1 доступен и полоска короткая', () => {
    const r = levelRules(1);
    expect(r.bonuses.length).toBeGreaterThan(0);
    expect(r.xpNeed).toBeLessThanOrEqual(2);
    expect(() => new Arena(r, 7)).not.toThrow();
  });
});
