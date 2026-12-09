import { describe, expect, it } from 'vitest';
import { CARD_MS, discoveryFor, epochStrip } from '../src/arcade/ui/discovery';
import { MAX_LEVEL, UNLOCKS } from '../src/arcade/sim/unlocks';

describe('аркада: карточка «Новое!» и полоса эпохи', () => {
  it('на каждом из 30 уровней есть карточка: подпись ≤4 слов, живёт ≤2 с', () => {
    expect(CARD_MS).toBeLessThanOrEqual(2000);
    for (let l = 1; l <= MAX_LEVEL; l++) {
      const c = discoveryFor(l)!;
      expect(c).not.toBeNull();
      expect(c.label.split(/\s+/).length).toBeLessThanOrEqual(4);
      expect(c.glyph.length).toBeGreaterThan(0);
    }
    expect(UNLOCKS.length).toBe(MAX_LEVEL);
    expect(discoveryFor(99)).toBeNull();
  });
  it('полоса: 10 клеток, текущая одна, следующая форма = эпоха+1', () => {
    const s = epochStrip(1);
    expect(s.cells).toHaveLength(10);
    expect(s.cells.filter((c) => c === 'cur')).toHaveLength(1);
    expect(s.cells[0]).toBe('cur');
    const e = epochStrip(14);
    expect(e.epoch).toBe(1);
    expect(e.step).toBe(4);
    expect(e.cells.filter((c) => c === 'done')).toHaveLength(3);
    expect(e.nextForm).toBe(2);
    expect(epochStrip(10).step).toBe(10);
    expect(epochStrip(11).step).toBe(1);
  });
  it('T-315: пузырь-щит — спрайт, а не ★; название не рвётся по дефису', () => {
    const c = discoveryFor(1)!;
    expect(c.sprite).toMatch(/\.png$/);
    expect(c.label).not.toContain('-');
    expect(c.label.replace('‑', '')).toBe('Пузырьщит');
  });
});
