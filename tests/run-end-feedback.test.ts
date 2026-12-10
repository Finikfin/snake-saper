import { afterEach, describe, expect, it, vi } from 'vitest';
import { RUN_END_PATTERN, haptic } from '../src/ui/haptic';
import { Sound } from '../src/audio/audio';

describe('отклик итога забега (T-343)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    haptic.enabled = true;
  });

  it('паттерны победы и поражения разные, нечётной длины, до 600 мс', () => {
    expect(RUN_END_PATTERN.won).not.toEqual(RUN_END_PATTERN.lost);
    for (const p of [RUN_END_PATTERN.won, RUN_END_PATTERN.lost]) {
      expect(p.length % 2).toBe(1);
      expect(p.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(600);
    }
  });

  it('runEnd вибрирует по своему паттерну и молчит при выключенной вибрации', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    haptic.runEnd(true);
    haptic.runEnd(false);
    expect(vibrate.mock.calls).toEqual([[[...RUN_END_PATTERN.won]], [[...RUN_END_PATTERN.lost]]]);
    haptic.enabled = false;
    haptic.runEnd(true);
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('звуки победы и поражения различаются и молчат без контекста', () => {
    const s = new Sound();
    expect(() => {
      s.runEnd(true);
      s.runEnd(false);
    }).not.toThrow();
    const win = vi.spyOn(s, 'win');
    const death = vi.spyOn(s, 'death');
    s.runEnd(true);
    s.runEnd(false);
    expect(win).toHaveBeenCalledTimes(1);
    expect(death).toHaveBeenCalledTimes(1);
  });
});
