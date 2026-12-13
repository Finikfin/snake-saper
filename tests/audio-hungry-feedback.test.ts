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

describe('отклик предупреждения о голоде hungry (T-506)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('sound.hungry даёт двойное низкое урчание (< 100 мс), зовёт haptic.hungry и молчит при выключенном звуке', () => {
    const { s, osc, starts, stats } = rigSound();
    const hungrySpy = vi.spyOn(haptic, 'hungry');
    s.hungry();
    expect(osc).toEqual([195, 155]);
    expect(starts[0]).toBe(0);
    expect(Math.max(...starts)).toBeLessThan(0.1);
    expect(stats()).toEqual({ buffers: 0, sources: 0 });
    expect(hungrySpy).toHaveBeenCalledTimes(1);

    const off = rigSound();
    off.s.enabled = false;
    off.s.hungry();
    expect(off.osc.length).toBe(0);
  });

  it('haptic.hungry вибрирует мягким двойным пульсом, троттлится и уважает выключатели', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(3e6)
      .mockReturnValueOnce(3e6 + 40)
      .mockReturnValueOnce(3e6 + 100);

    haptic.enabled = true;
    haptic.reducedMotion = false;
    haptic.hungry();
    haptic.hungry(); // отфильтровано троттлингом (< 90 мс)
    haptic.hungry(); // прошло (>= 90 мс)
    expect(vibrate.mock.calls).toEqual([[[12, 36, 18]], [[12, 36, 18]]]);
    const p = vibrate.mock.calls[0][0] as number[];
    expect(p.length % 2).toBe(1);
    expect(p.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);

    haptic.reducedMotion = true;
    haptic.hungry();
    expect(vibrate).toHaveBeenCalledTimes(2);

    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic.hungry();
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('haptic.hungry в Telegram WebApp вызывает impactOccurred("soft")', () => {
    const impactOccurred = vi.fn();
    vi.stubGlobal('window', {
      Telegram: { WebApp: { initData: 'ok', HapticFeedback: { impactOccurred } } },
    });
    vi.spyOn(performance, 'now').mockReturnValueOnce(4e6);

    haptic.hungry();
    expect(impactOccurred).toHaveBeenCalledWith('soft');
  });
});
