import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio/audio';
import { haptic } from '../src/ui/haptic';

function rig() {
  const osc: number[] = [];
  const starts: number[] = [];
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (extra = {}) => ({ connect: (n: unknown) => n, ...extra });
  const ctx = {
    currentTime: 0,
    state: 'running',
    createGain: () => node({ gain: param() }),
    createOscillator: () =>
      node({
        frequency: { ...param(), setValueAtTime: (v: number) => osc.push(v) },
        start: (w = 0) => starts.push(w),
        stop() {},
      }),
  };
  const s = new Sound();
  (s as unknown as { ctx: unknown }).ctx = ctx;
  (s as unknown as { master: unknown }).master = node({ gain: param() });
  return { s, osc, starts };
}

describe('отклик путевой точки waypoint (T-690)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('звук: две восходящие ноты, первая сразу, всё < 100 мс по старту; молчит при выключенном звуке', () => {
    const { s, osc, starts } = rig();
    const spy = vi.spyOn(haptic, 'waypoint');
    s.waypoint();
    expect(osc).toEqual([1200, 1800]);
    expect(starts[0]).toBe(0);
    expect(Math.max(...starts)).toBeLessThan(0.1);
    expect(spy).toHaveBeenCalledTimes(1);
    const off = rig();
    off.s.enabled = false;
    off.s.waypoint();
    expect(off.osc.length).toBe(0);
  });

  it('вибро: короткий тик-тик, троттлинг, reduceMotion и выключатель', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    vi.spyOn(performance, 'now').mockReturnValueOnce(1e6).mockReturnValueOnce(1e6 + 30).mockReturnValueOnce(1e6 + 200);
    haptic.waypoint();
    haptic.waypoint();
    haptic.waypoint();
    expect(vibrate.mock.calls).toEqual([[[10, 30, 16]], [[10, 30, 16]]]);
    haptic.reducedMotion = true;
    haptic.waypoint();
    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic.waypoint();
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('Telegram: impactOccurred("rigid")', () => {
    const impactOccurred = vi.fn();
    vi.stubGlobal('window', { Telegram: { WebApp: { initData: 'ok', HapticFeedback: { impactOccurred } } } });
    vi.spyOn(performance, 'now').mockReturnValueOnce(3e6);
    haptic.waypoint();
    expect(impactOccurred).toHaveBeenCalledWith('rigid');
  });
});
