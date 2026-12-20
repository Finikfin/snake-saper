import { afterEach, describe, expect, it, vi } from 'vitest';
import { haptic } from '../src/ui/haptic';

describe('haptic.bonusBreak', () => {
  afterEach(() => {
    haptic.enabled = true;
    haptic.reducedMotion = false;
    vi.unstubAllGlobals();
  });

  it('вибрирует коротким нечётным паттерном до 100 мс', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    haptic.bonusBreak(9);
    const p = vibrate.mock.calls[0][0] as number[];
    expect(p.length % 2).toBe(1);
    expect(p.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);
  });

  it('молчит при «Уменьшить анимации» и выключенной вибрации', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    haptic.reducedMotion = true;
    haptic.bonusBreak(2);
    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic.bonusBreak(2);
    expect(vibrate).not.toHaveBeenCalled();
  });
});
