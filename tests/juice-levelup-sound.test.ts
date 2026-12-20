import { describe, expect, it, vi } from 'vitest';

const levelUp = vi.fn();
vi.mock('../src/audio/audio', () => ({ sound: { levelUp: (t: number) => levelUp(t) } }));

import { drawLevelUp } from '../src/alt/juice';

function ctxMock(): CanvasRenderingContext2D {
  const g = { addColorStop: () => {} };
  return new Proxy({}, { get: (_o, k) => (k === 'createRadialGradient' ? () => g : () => {}), set: () => true }) as unknown as CanvasRenderingContext2D;
}

describe('отклик «уровень выше»', () => {
  it('звук один раз на вспышку, в первом кадре; новая вспышка — снова', () => {
    const pts = [{ x: 10, y: 10 }];
    const c = ctxMock();
    const start = 5000;
    for (let f = 1; f < 40; f++) drawLevelUp(c, pts, 30, (f * 16) / 1400, 2, start + f * 16);
    expect(levelUp).toHaveBeenCalledTimes(1);
    expect(levelUp).toHaveBeenCalledWith(2);
    drawLevelUp(c, pts, 30, 16 / 1400, 3, 9000 + 16);
    expect(levelUp).toHaveBeenCalledTimes(2);
  });
});

describe('haptic.levelUp', () => {
  it('reduceMotion — тишина, иначе растёт с tier', async () => {
    const { haptic } = await import('../src/ui/haptic');
    const v = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate: v });
    haptic.enabled = true;
    haptic.setReducedMotion(true);
    haptic.levelUp(3);
    expect(v).not.toHaveBeenCalled();
    haptic.setReducedMotion(false);
    haptic.levelUp(1);
    haptic.levelUp(3);
    expect(v.mock.calls[1][0].length).toBeGreaterThan(v.mock.calls[0][0].length);
  });
});
