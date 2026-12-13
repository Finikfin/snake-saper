import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio/audio';
import { haptic } from '../src/ui/haptic';

function rigSound() {
  const starts: number[] = [];
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (extra = {}) => ({ connect: (n: unknown) => n, ...extra });
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    state: 'running',
    destination: node(),
    createGain: () => node({ gain: param() }),
    createOscillator: () =>
      node({ type: '', frequency: param(), start: (w = 0) => starts.push(w), stop() {} }),
    createBuffer: (_c: number, len: number) => ({ sampleRate: 8000, getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => node({ buffer: null, loop: false, start: (w = 0) => starts.push(w), stop() {} }),
    createBiquadFilter: () => node({ type: '', frequency: param(), Q: param() }),
  };
  const s = new Sound();
  (s as unknown as { ctx: unknown; master: unknown }).ctx = ctx;
  (s as unknown as { master: unknown }).master = node({ gain: param() });
  return { s, starts };
}

let base = 2e8;

describe('отклик: замедление, щит, свист метеорита (T-552)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('sound.slow / shield / meteorWhistle зовут свой haptic и стартуют сразу', () => {
    const { s, starts } = rigSound();
    const a = vi.spyOn(haptic, 'slow');
    const b = vi.spyOn(haptic, 'shield');
    const c = vi.spyOn(haptic, 'meteorWarn');
    s.slow();
    s.shield();
    s.meteorWhistle();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(c).toHaveBeenCalledTimes(1);
    expect(starts[0]).toBe(0);
  });

  it.each(['slow', 'shield', 'meteorWarn'] as const)('haptic.%s: нечётный паттерн, троттлинг, reduceMotion и выключатель', (name) => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    base += 1e6;
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(base)
      .mockReturnValueOnce(base + 40)
      .mockReturnValueOnce(base + 200);
    haptic[name]();
    haptic[name]();
    haptic[name]();
    expect(vibrate).toHaveBeenCalledTimes(2);
    const p = vibrate.mock.calls[0][0] as number[];
    expect(p.length % 2).toBe(1);
    expect(p.reduce((x, y) => x + y, 0)).toBeLessThanOrEqual(300);
    haptic.reducedMotion = true;
    haptic[name]();
    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic[name]();
    expect(vibrate).toHaveBeenCalledTimes(2);
  });
});
