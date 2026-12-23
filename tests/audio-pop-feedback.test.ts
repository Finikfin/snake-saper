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

describe('отклик появления ягоды / деления / схлопывания pop (T-762)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('sound.pop звучит музыкально по пентатонике (< 100 мс), с потолком и кэшем шума, зовёт haptic.pop и молчит при выключенном звуке', () => {
    const { s, osc, starts, stats } = rigSound();
    const popSpy = vi.spyOn(haptic, 'pop');
    s.pop(0);
    s.pop(3);
    expect(osc.length).toBe(4);
    expect(osc[2]).toBeGreaterThan(osc[0]);
    expect(starts[0]).toBe(0);
    expect(Math.max(...starts)).toBeLessThan(0.1);
    expect(stats()).toEqual({ buffers: 1, sources: 2 });
    expect(popSpy).toHaveBeenCalledTimes(2);

    const capped = rigSound();
    capped.s.pop(99);
    const maxStep = rigSound();
    maxStep.s.pop(7);
    expect(capped.osc).toEqual(maxStep.osc);

    const off = rigSound();
    off.s.enabled = false;
    off.s.pop(1);
    expect(off.osc.length).toBe(0);
    expect(off.stats().sources).toBe(0);
  });

  it('haptic.pop вибрирует лёгким двойным щелчком, троттлится и уважает выключатели', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(12e6)
      .mockReturnValueOnce(12e6 + 40)
      .mockReturnValueOnce(12e6 + 100);

    haptic.enabled = true;
    haptic.reducedMotion = false;
    haptic.pop();
    haptic.pop(); // отфильтровано троттлингом (< 90 мс)
    haptic.pop(); // прошло (>= 90 мс)
    expect(vibrate.mock.calls).toEqual([[[10, 18, 12]], [[10, 18, 12]]]);
    const p = vibrate.mock.calls[0][0] as number[];
    expect(p.length % 2).toBe(1);
    expect(p.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);

    haptic.reducedMotion = true;
    haptic.pop();
    expect(vibrate).toHaveBeenCalledTimes(2);

    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic.pop();
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('haptic.pop использует Telegram HapticFeedback при наличии initData', () => {
    const impactOccurred = vi.fn();
    vi.stubGlobal('window', { Telegram: { WebApp: { initData: 'ok', HapticFeedback: { impactOccurred } } } });
    vi.spyOn(performance, 'now').mockReturnValue(13e6);
    haptic.enabled = true;
    haptic.reducedMotion = false;
    haptic.pop();
    expect(impactOccurred).toHaveBeenCalledWith('light');
  });
});
