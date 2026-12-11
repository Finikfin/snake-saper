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

describe('отклик раскопки dig (T-426)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    haptic.enabled = true;
    haptic.reducedMotion = false;
  });

  it('sound.dig даёт хруст и низкий удар без лишних аллокаций и молчит при выключенном звуке', () => {
    const { s, osc, stats } = rigSound();
    const digSpy = vi.spyOn(haptic, 'dig');
    s.dig();
    s.dig();
    expect(osc).toEqual([170, 170]);
    expect(stats()).toEqual({ buffers: 1, sources: 2 });
    expect(digSpy).toHaveBeenCalledTimes(2);

    const off = rigSound();
    off.s.enabled = false;
    off.s.dig();
    expect(off.osc.length).toBe(0);
    expect(off.stats().sources).toBe(0);
  });

  it('haptic.dig вибрирует мягким импульсом, троттлится и уважает выключатели', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(1e6)
      .mockReturnValueOnce(1e6 + 20)
      .mockReturnValueOnce(1e6 + 60);

    haptic.enabled = true;
    haptic.reducedMotion = false;
    haptic.dig();
    haptic.dig(); // отфильтровано троттлингом (< 50 мс)
    haptic.dig(); // прошло (>= 50 мс)
    expect(vibrate.mock.calls).toEqual([[10], [10]]);

    haptic.reducedMotion = true;
    haptic.dig();
    expect(vibrate).toHaveBeenCalledTimes(2);

    haptic.reducedMotion = false;
    haptic.enabled = false;
    haptic.dig();
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('haptic.dig в Telegram WebApp вызывает impactOccurred("soft")', () => {
    const impactOccurred = vi.fn();
    vi.stubGlobal('window', {
      Telegram: { WebApp: { initData: 'ok', HapticFeedback: { impactOccurred } } },
    });
    vi.spyOn(performance, 'now').mockReturnValueOnce(2e6);

    haptic.dig();
    expect(impactOccurred).toHaveBeenCalledWith('soft');
  });

  it('аркада вызывает sound.dig при событии dig', () => {
    const files = import.meta.glob('../src/arcade/fx/index.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const src = Object.values(files)[0] ?? '';
    expect(src).toMatch(/case 'dig':[\s\S]*?sound\.dig\(\)/);
  });
});
