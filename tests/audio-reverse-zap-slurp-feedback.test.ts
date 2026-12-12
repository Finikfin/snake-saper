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

let base = 1e8;

describe('отклик разворота, угря и щупальца (T-536)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('sound.reverse / zap / slurp зовут свой haptic и стартуют сразу', () => {
    const { s, starts } = rigSound();
    const r = vi.spyOn(haptic, 'reverse');
    const z = vi.spyOn(haptic, 'zap');
    const l = vi.spyOn(haptic, 'slurp');
    s.reverse();
    s.zap();
    s.slurp();
    expect(r).toHaveBeenCalledTimes(1);
    expect(z).toHaveBeenCalledTimes(1);
    expect(l).toHaveBeenCalledTimes(1);
    expect(starts[0]).toBe(0);
  });

  it.each(['reverse', 'zap', 'slurp'] as const)('haptic.%s: нечётный короткий паттерн, троттлинг и выключатели', (name) => {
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
    expect(p.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);
    haptic.reducedMotion = true;
    haptic[name]();
    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic[name]();
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('в Telegram: reverse — warning, zap — rigid, slurp — heavy', () => {
    const notificationOccurred = vi.fn();
    const impactOccurred = vi.fn();
    vi.stubGlobal('window', { Telegram: { WebApp: { initData: 'ok', HapticFeedback: { notificationOccurred, impactOccurred } } } });
    vi.spyOn(performance, 'now').mockReturnValueOnce(1e9).mockReturnValueOnce(2e9).mockReturnValueOnce(3e9);
    haptic.reverse();
    haptic.zap();
    haptic.slurp();
    expect(notificationOccurred).toHaveBeenCalledWith('warning');
    expect(impactOccurred.mock.calls).toEqual([['rigid'], ['heavy']]);
  });
});
