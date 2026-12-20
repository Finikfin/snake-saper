import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio/audio';
import { haptic } from '../src/ui/haptic';

function rigSound() {
  const osc: number[] = [];
  const starts: number[] = [];
  let buffers = 0;
  let sources = 0;
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (extra = {}) => ({ connect: (n: unknown) => n, ...extra });
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    state: 'running',
    destination: node(),
    createGain: () => node({ gain: param() }),
    createOscillator: () =>
      node({
        type: '',
        frequency: {
          ...param(),
          setValueAtTime: (v: number) => osc.push(v),
          exponentialRampToValueAtTime() {},
        },
        start: (when = 0) => starts.push(when),
        stop() {},
      }),
    createBuffer: (_c: number, len: number) => (
      buffers++, { sampleRate: 8000, getChannelData: () => new Float32Array(len) }
    ),
    createBufferSource: () => (
      sources++,
      node({
        buffer: null,
        loop: false,
        start: (when = 0) => starts.push(when),
        stop() {},
      })
    ),
    createBiquadFilter: () => node({ type: '', frequency: param(), Q: param() }),
  };
  const s = new Sound();
  (s as unknown as { ctx: unknown; master: unknown }).ctx = ctx;
  (s as unknown as { master: unknown }).master = node({ gain: param() });
  return { s, osc, starts, stats: () => ({ buffers, sources }) };
}

describe('отклик таяния сегмента melt (T-495)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('sound.melt даёт шипение и нисходящий спад (< 100 мс) без лишних аллокаций и молчит при выключенном звуке', () => {
    const { s, osc, starts, stats } = rigSound();
    const meltSpy = vi.spyOn(haptic, 'melt');
    s.melt();
    s.melt();
    expect(osc).toEqual([580, 240, 580, 240]);
    expect(starts[0]).toBe(0);
    expect(Math.max(...starts)).toBeLessThan(0.1);
    expect(stats()).toEqual({ buffers: 1, sources: 2 });
    expect(meltSpy).toHaveBeenCalledTimes(2);

    const off = rigSound();
    off.s.enabled = false;
    off.s.melt();
    expect(off.osc.length).toBe(0);
    expect(off.stats().sources).toBe(0);
  });

  it('haptic.melt вибрирует коротким спадающим двойным толчком, троттлится и уважает выключатели', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(1e6)
      .mockReturnValueOnce(1e6 + 30)
      .mockReturnValueOnce(1e6 + 90);

    haptic.enabled = true;
    haptic.reducedMotion = false;
    haptic.melt();
    haptic.melt(); // отфильтровано троттлингом (< 80 мс)
    haptic.melt(); // прошло (>= 80 мс)
    expect(vibrate.mock.calls).toEqual([[[14, 24, 10]], [[14, 24, 10]]]);
    const p = vibrate.mock.calls[0][0] as number[];
    expect(p.length % 2).toBe(1);
    expect(p.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);

    haptic.reducedMotion = true;
    haptic.melt();
    expect(vibrate).toHaveBeenCalledTimes(2);

    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic.melt();
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('haptic.melt в Telegram WebApp вызывает impactOccurred("light")', () => {
    const impactOccurred = vi.fn();
    vi.stubGlobal('window', {
      Telegram: { WebApp: { initData: 'ok', HapticFeedback: { impactOccurred } } },
    });
    vi.spyOn(performance, 'now').mockReturnValueOnce(2e6);

    haptic.melt();
    expect(impactOccurred).toHaveBeenCalledWith('light');
  });
});
