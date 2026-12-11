import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio/audio';
import { haptic } from '../src/ui/haptic';

function rigSound() {
  const osc: number[] = [];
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
        start() {},
        stop() {},
      }),
    createBuffer: (_c: number, len: number) => (
      buffers++, { sampleRate: 8000, getChannelData: () => new Float32Array(len) }
    ),
    createBufferSource: () => (sources++, node({ buffer: null, loop: false, start() {}, stop() {} })),
    createBiquadFilter: () => node({ type: '', frequency: param(), Q: param() }),
  };
  const s = new Sound();
  (s as unknown as { ctx: unknown; master: unknown }).ctx = ctx;
  (s as unknown as { master: unknown }).master = node({ gain: param() });
  return { s, osc, stats: () => ({ buffers, sources }) };
}

describe('отклик отката при упирании bump/rollback (T-445)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('sound.rollback даёт упругий нисходящий толчок без лишних аллокаций и молчит при выключенном звуке', () => {
    const { s, osc, stats } = rigSound();
    const rbSpy = vi.spyOn(haptic, 'rollback');
    s.rollback();
    s.rollback();
    expect(osc).toEqual([680, 150, 680, 150]);
    expect(stats()).toEqual({ buffers: 0, sources: 0 });
    expect(rbSpy).toHaveBeenCalledTimes(2);

    const off = rigSound();
    off.s.enabled = false;
    off.s.rollback();
    expect(off.osc.length).toBe(0);
    expect(off.stats().sources).toBe(0);
  });

  it('haptic.rollback вибрирует коротким двойным толчком, троттлится и уважает выключатели', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(1e6)
      .mockReturnValueOnce(1e6 + 30)
      .mockReturnValueOnce(1e6 + 90);

    haptic.enabled = true;
    haptic.reducedMotion = false;
    haptic.rollback();
    haptic.rollback(); // отфильтровано троттлингом (< 80 мс)
    haptic.rollback(); // прошло (>= 80 мс)
    expect(vibrate.mock.calls).toEqual([[[24, 32, 16]], [[24, 32, 16]]]);
    const p = vibrate.mock.calls[0][0] as number[];
    expect(p.length % 2).toBe(1);
    expect(p.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);

    haptic.reducedMotion = true;
    haptic.rollback();
    expect(vibrate).toHaveBeenCalledTimes(2);

    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic.rollback();
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('haptic.rollback в Telegram WebApp вызывает impactOccurred("medium")', () => {
    const impactOccurred = vi.fn();
    vi.stubGlobal('window', {
      Telegram: { WebApp: { initData: 'ok', HapticFeedback: { impactOccurred } } },
    });
    vi.spyOn(performance, 'now').mockReturnValueOnce(2e6);

    haptic.rollback();
    expect(impactOccurred).toHaveBeenCalledWith('medium');
  });
});
