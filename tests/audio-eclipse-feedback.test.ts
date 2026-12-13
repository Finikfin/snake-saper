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

describe('отклик затмения eclipse (T-527)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('sound.eclipse даёт мгновенную тень и слышимый на телефоне спад (< 100 мс) с кэшем шума, зовёт haptic.eclipse и молчит при выключенном звуке', () => {
    const { s, osc, starts, stats } = rigSound();
    const eclipseSpy = vi.spyOn(haptic, 'eclipse');
    s.eclipse();
    s.eclipse();
    expect(osc).toEqual([440, 150, 440, 150]);
    expect(starts[0]).toBe(0);
    expect(Math.max(...starts)).toBeLessThan(0.1);
    expect(stats()).toEqual({ buffers: 1, sources: 2 });
    expect(eclipseSpy).toHaveBeenCalledTimes(2);

    const off = rigSound();
    off.s.enabled = false;
    off.s.eclipse();
    expect(off.osc.length).toBe(0);
    expect(off.stats().sources).toBe(0);
  });

  it('haptic.eclipse вибрирует угасающим двойным импульсом, троттлится и уважает выключатели', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(9e6)
      .mockReturnValueOnce(9e6 + 40)
      .mockReturnValueOnce(9e6 + 100);

    haptic.enabled = true;
    haptic.reducedMotion = false;
    haptic.eclipse();
    haptic.eclipse(); // отфильтровано троттлингом (< 90 мс)
    haptic.eclipse(); // прошло (>= 90 мс)
    expect(vibrate.mock.calls).toEqual([[[28, 40, 18]], [[28, 40, 18]]]);
    const p = vibrate.mock.calls[0][0] as number[];
    expect(p.length % 2).toBe(1);
    expect(p.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);

    haptic.reducedMotion = true;
    haptic.eclipse();
    expect(vibrate).toHaveBeenCalledTimes(2);

    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic.eclipse();
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('haptic.eclipse в Telegram WebApp вызывает notificationOccurred("warning")', () => {
    const notificationOccurred = vi.fn();
    vi.stubGlobal('window', {
      Telegram: { WebApp: { initData: 'ok', HapticFeedback: { notificationOccurred } } },
    });
    vi.spyOn(performance, 'now').mockReturnValueOnce(10e6);

    haptic.eclipse();
    expect(notificationOccurred).toHaveBeenCalledWith('warning');
  });
});
