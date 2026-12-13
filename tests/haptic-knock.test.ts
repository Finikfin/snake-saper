import { afterEach, describe, expect, it, vi } from 'vitest';
import { haptic } from '../src/ui/haptic';
import { Sound } from '../src/audio/audio';

function stubVibrate(): ReturnType<typeof vi.fn> {
  const vibrate = vi.fn();
  vi.stubGlobal('window', {});
  vi.stubGlobal('navigator', { vibrate });
  return vibrate;
}

afterEach(() => {
  vi.unstubAllGlobals();
  haptic.enabled = true;
  haptic.reducedMotion = false;
});

describe('вибро «рядом мина» (sense → knock)', () => {
  it('knock: короткий двойной тик, меньше 100 мс', () => {
    const v = stubVibrate();
    haptic.knock();
    expect(v).toHaveBeenCalledTimes(1);
    const p = v.mock.calls[0][0] as number[];
    expect(p.reduce((a, b) => a + b, 0)).toBeLessThan(100);
  });

  it('молчит при выключенном вибро и при «Уменьшить анимации»', () => {
    const v = stubVibrate();
    haptic.enabled = false;
    haptic.knock();
    haptic.enabled = true;
    haptic.reducedMotion = true;
    haptic.knock();
    expect(v).not.toHaveBeenCalled();
  });

  it('звук knock зовёт вибро, и без звука не падает', () => {
    const spy = vi.spyOn(haptic, 'knock').mockImplementation(() => {});
    const s = new Sound();
    expect(() => s.knock()).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
