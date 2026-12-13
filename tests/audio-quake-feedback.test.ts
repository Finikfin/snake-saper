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

describe('отклик землетрясения quake (T-581)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('sound.quake бьёт слышимым ударом < 100 мс, зовёт haptic.quake и молчит при выключенном звуке', () => {
    const { s, osc, starts } = rigSound();
    const spy = vi.spyOn(haptic, 'quake');
    s.quake();
    expect(osc[0]).toBe(220);
    expect(starts[0]).toBe(0);
    expect(starts.filter((t) => t < 0.1).length).toBeGreaterThanOrEqual(2);
    expect(spy).toHaveBeenCalledTimes(1);
    const off = rigSound();
    off.s.enabled = false;
    off.s.quake();
    expect(off.osc.length).toBe(0);
  });

  it('haptic.quake: затухающая дрожь до 200 мс, троттлинг, reduceMotion и выключатель', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    vi.spyOn(performance, 'now').mockReturnValueOnce(9e6).mockReturnValueOnce(9e6 + 40);
    haptic.quake();
    haptic.quake();
    expect(vibrate).toHaveBeenCalledTimes(1);
    const p = vibrate.mock.calls[0][0] as number[];
    expect(p.length % 2).toBe(1);
    expect(p.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(200);
    haptic.reducedMotion = true;
    haptic.quake();
    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic.quake();
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('в Telegram WebApp quake = impactOccurred("heavy")', () => {
    const impactOccurred = vi.fn();
    vi.stubGlobal('window', { Telegram: { WebApp: { initData: 'ok', HapticFeedback: { impactOccurred } } } });
    vi.spyOn(performance, 'now').mockReturnValueOnce(11e6);
    haptic.quake();
    expect(impactOccurred).toHaveBeenCalledWith('heavy');
  });
});
