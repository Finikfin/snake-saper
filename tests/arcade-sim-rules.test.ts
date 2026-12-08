import { describe, expect, it } from 'vitest';
import { ALT } from '../src/camp/config';
import { ARENA_MODES, ARENA_PRESETS, arenaRules, seedFor, type ArenaRules } from '../src/arcade/sim/rules';

const diff = (a: ArenaRules, b: ArenaRules) =>
  (Object.keys(a) as (keyof ArenaRules)[]).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));

describe('arcade rules', () => {
  it('четыре пресета', () => {
    expect(ARENA_MODES).toEqual(['classic', 'endless', 'blitz', 'daily']);
  });
  it('пресеты различаются только значениями полей одного типа', () => {
    const keys = Object.keys(ARENA_PRESETS.classic).sort();
    for (const m of ARENA_MODES) expect(Object.keys(ARENA_PRESETS[m]).sort()).toEqual(keys);
    expect(diff(ARENA_PRESETS.classic, ARENA_PRESETS.endless)).toEqual(['waves', 'goal', 'durationSec']);
    expect(diff(ARENA_PRESETS.classic, ARENA_PRESETS.blitz).sort()).toEqual(['goal', 'regrowSpeed', 'tickMs'].sort());
    expect(diff(ARENA_PRESETS.classic, ARENA_PRESETS.daily)).toEqual(['seedPolicy', 'modifier']);
  });
  it('блиц: тик быстрее, зарастание ×2', () => {
    expect(ARENA_PRESETS.blitz.tickMs).toBeLessThan(ARENA_PRESETS.classic.tickMs);
    expect(ARENA_PRESETS.blitz.regrowSpeed).toBe(2 * ARENA_PRESETS.classic.regrowSpeed);
  });
  it('порог смерти из ALT', () => {
    for (const m of ARENA_MODES) expect(ARENA_PRESETS[m].minLength).toBe(ALT.minLength);
  });
  it('daily: один сид на дату, другая дата — другой сид', () => {
    const r = ARENA_PRESETS.daily;
    expect(seedFor(r, { date: '2026-12-08', entropy: 1 })).toBe(seedFor(r, { date: '2026-12-08', entropy: 999 }));
    expect(seedFor(r, { date: '2026-12-08', entropy: 1 })).not.toBe(seedFor(r, { date: '2026-12-09', entropy: 1 }));
  });
  it('остальные: новый сид на попытку', () => {
    for (const m of ['classic', 'endless', 'blitz'] as const) {
      const r = ARENA_PRESETS[m];
      expect(seedFor(r, { date: '2026-12-08', entropy: 11 })).not.toBe(seedFor(r, { date: '2026-12-08', entropy: 12 }));
    }
  });
  it('arenaRules не мутирует пресет', () => {
    const r = arenaRules('classic', { width: 9 });
    r.threats.push('x');
    expect(ARENA_PRESETS.classic.width).toBe(8);
    expect(ARENA_PRESETS.classic.threats).not.toContain('x');
  });
});
