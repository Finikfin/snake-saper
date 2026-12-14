import { describe, expect, it, vi } from 'vitest';
import { blastStarted } from '../src/alt/juice';
import { sound } from '../src/audio/audio';
import { haptic } from '../src/ui/haptic';

describe('звук взрыва мины', () => {
  it('срабатывает один раз на взрыв, новый взрыв — снова', () => {
    expect(blastStarted(0)).toBe(true);
    expect(blastStarted(0)).toBe(false); // второй вызов в том же кадре
    expect(blastStarted(16)).toBe(false);
    expect(blastStarted(300)).toBe(false);
    expect(blastStarted(4)).toBe(true); // следующая смерть
  });

  it('без аудио-контекста молчит, но вибро не падает; reduceMotion глушит вибро', () => {
    const vib = vi.fn();
    vi.stubGlobal('navigator', { vibrate: vib });
    vi.stubGlobal('window', {});
    haptic.enabled = true;
    haptic.setReducedMotion(false);
    expect(() => sound.blast()).not.toThrow();
    expect(vib).toHaveBeenCalledTimes(1);
    haptic.setReducedMotion(true);
    sound.blast();
    expect(vib).toHaveBeenCalledTimes(1);
    haptic.setReducedMotion(false);
    vi.unstubAllGlobals();
  });
});
