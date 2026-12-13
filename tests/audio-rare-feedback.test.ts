import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio/audio';
import { haptic } from '../src/ui/haptic';

function rig(): { s: Sound; osc: number[] } {
  const osc: number[] = [];
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (extra = {}) => ({ connect: (n: unknown) => n, ...extra });
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    state: 'running',
    destination: node(),
    createGain: () => node({ gain: param() }),
    createOscillator: () =>
      node({ type: '', frequency: { ...param(), setValueAtTime: (v: number) => osc.push(v), exponentialRampToValueAtTime() {} }, start() {}, stop() {} }),
  };
  const s = new Sound();
  (s as unknown as { ctx: unknown; master: unknown }).ctx = ctx;
  (s as unknown as { master: unknown }).master = node({ gain: param() });
  return { s, osc };
}

describe('отклик редкого броска кубика rare (T-597)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('sound.rare играет 4 ноты и зовёт haptic.rare', () => {
    const { s, osc } = rig();
    const spy = vi.spyOn(haptic, 'rare');
    s.rare();
    expect(osc.length).toBe(4);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('haptic.rare: нечётный паттерн, уважает reduceMotion и выключатель', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    vi.spyOn(performance, 'now').mockReturnValue(9e6);
    haptic.rare();
    const p = vibrate.mock.calls[0][0] as number[];
    expect(p.length % 2).toBe(1);
    expect(p.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(150);
    haptic.reducedMotion = true;
    haptic.rare();
    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic.rare();
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
});
