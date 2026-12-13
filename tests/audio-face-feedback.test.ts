import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio/audio';
import { haptic } from '../src/ui/haptic';

function rigSound() {
  const osc: number[] = [];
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
      node({
        type: '',
        frequency: {
          ...param(),
          setValueAtTime: (v: number) => osc.push(v),
          exponentialRampToValueAtTime() {},
        },
        start: (w = 0) => starts.push(w),
        stop() {},
      }),
    createBuffer: (_c: number, len: number) => ({ sampleRate: 8000, getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => node({ buffer: null, loop: false, start: (w = 0) => starts.push(w), stop() {} }),
    createBiquadFilter: () => node({ type: '', frequency: param(), Q: param() }),
  };
  const s = new Sound();
  (s as unknown as { ctx: unknown; master: unknown }).ctx = ctx;
  (s as unknown as { master: unknown }).master = node({ gain: param() });
  return { s, osc, starts };
}

let base = 3e8;

describe('отклик грани кубика diceFace (T-591)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('sound.face стартует мгновенно (< 100 мс), зовёт haptic.face и молчит при выключенном звуке', () => {
    for (const good of [true, false, null] as const) {
      const { s, osc, starts } = rigSound();
      const spy = vi.spyOn(haptic, 'face');
      s.face(good);
      expect(starts[0]).toBe(0);
      expect(osc.length).toBeGreaterThanOrEqual(1);
      expect(spy).toHaveBeenCalledWith(good);
      spy.mockRestore();
    }

    const off = rigSound();
    off.s.enabled = false;
    const spyOff = vi.spyOn(haptic, 'face');
    off.s.face(false);
    expect(off.osc.length).toBe(0);
    expect(off.starts.length).toBe(0);
    expect(spyOff).toHaveBeenCalledWith(false);
  });

  it('haptic.face: троттлинг, reduceMotion, выключатель и паттерны для баффа/дебаффа/нейтрали', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    base += 1e6;
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(base)
      .mockReturnValueOnce(base + 30)
      .mockReturnValueOnce(base + 120)
      .mockReturnValueOnce(base + 240);

    haptic.face(true);
    haptic.face(false); // в окне троттлинга (< 80 мс)
    haptic.face(false);
    haptic.face(null);
    expect(vibrate).toHaveBeenCalledTimes(3);

    const buff = vibrate.mock.calls[0][0] as number[];
    const debuff = vibrate.mock.calls[1][0] as number[];
    const neutral = vibrate.mock.calls[2][0] as number;
    expect(buff.length % 2).toBe(1);
    expect(debuff.length % 2).toBe(1);
    expect(buff.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(200);
    expect(debuff.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(200);
    expect(neutral).toBe(10);

    haptic.reducedMotion = true;
    haptic.face(true);
    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic.face(false);
    expect(vibrate).toHaveBeenCalledTimes(3);
  });

  it('в Telegram WebApp haptic.face различает бафф, дебафф и нейтраль', () => {
    const impactOccurred = vi.fn();
    const notificationOccurred = vi.fn();
    vi.stubGlobal('window', {
      Telegram: { WebApp: { initData: 'ok', HapticFeedback: { impactOccurred, notificationOccurred } } },
    });
    base += 1e6;
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(base)
      .mockReturnValueOnce(base + 100)
      .mockReturnValueOnce(base + 200);

    haptic.face(true);
    haptic.face(false);
    haptic.face(null);

    expect(notificationOccurred).toHaveBeenNthCalledWith(1, 'success');
    expect(notificationOccurred).toHaveBeenNthCalledWith(2, 'warning');
    expect(impactOccurred).toHaveBeenCalledWith('light');
  });
});
