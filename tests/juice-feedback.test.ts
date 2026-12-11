import { describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio/audio';
import { haptic } from '../src/ui/haptic';

function rig() {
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
    createOscillator: () => {
      const f = param();
      const o = node({ type: '', frequency: { ...f, setValueAtTime: (v: number) => osc.push(v), exponentialRampToValueAtTime() {} }, start() {}, stop() {} });
      return o;
    },
    createBuffer: (_c: number, len: number) => (buffers++, { sampleRate: 8000, getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => (sources++, node({ buffer: null, loop: false, start() {}, stop() {} })),
    createBiquadFilter: () => node({ type: '', frequency: param(), Q: param() }),
  };
  const s = new Sound();
  (s as unknown as { ctx: unknown; master: unknown }).ctx = ctx;
  (s as unknown as { master: unknown }).master = node({ gain: param() });
  return { s, osc, stats: () => ({ buffers, sources }) };
}

describe('отклик T-332', () => {
  it('шум использует один общий буфер: без аллокаций на каждый звук', () => {
    const { s, stats } = rig();
    for (let i = 0; i < 20; i++) { s.bite(); s.dig(); }
    expect(stats().sources).toBe(40);
    expect(stats().buffers).toBe(1);
  });

  it('подбор рассыпанной длины: серия растёт, потолок ограничен, выключенный звук молчит', () => {
    const a = rig(); a.s.pickup(0);
    const b = rig(); b.s.pickup(3);
    const c = rig(); c.s.pickup(99);
    const d = rig(); d.s.pickup(7);
    expect(b.osc[0]).toBeGreaterThan(a.osc[0]);
    expect(c.osc).toEqual(d.osc);
    const off = rig(); off.s.enabled = false; off.s.pickup(1);
    expect(off.osc.length).toBe(0);
  });

  it('вибро подбора и потери различимы и уважают выключатель', () => {
    const calls: unknown[] = [];
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate: (p: unknown) => calls.push(p) });
    haptic.enabled = true;
    haptic.pickup();
    haptic.loss();
    expect(calls.length).toBe(2);
    expect(calls[0]).not.toEqual(calls[1]);
    haptic.enabled = false;
    haptic.pickup();
    haptic.loss();
    expect(calls.length).toBe(2);
    haptic.enabled = true;
    vi.unstubAllGlobals();
  });
});

describe('отклик комбо T-384', () => {
  it('нота комбо растёт по ступеням, потолок ограничен, выключенный звук молчит', () => {
    const f = (m: number) => { const r = rig(); r.s.combo(m); return r.osc[0]; };
    expect(f(2)).toBeGreaterThan(f(1));
    expect(f(5)).toBeGreaterThan(f(3));
    expect(f(99)).toBe(f(9));
    const off = rig(); off.s.enabled = false; off.s.combo(3);
    expect(off.osc.length).toBe(0);
  });

  it('вибро комбо растёт с множителем и уважает выключатель', () => {
    const calls: unknown[] = [];
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate: (p: unknown) => calls.push(p) });
    vi.spyOn(performance, 'now').mockReturnValueOnce(1e6).mockReturnValueOnce(2e6);
    haptic.enabled = true;
    haptic.combo(1);
    haptic.combo(6);
    expect(calls).toEqual([10, 20]);
    haptic.enabled = false;
    haptic.combo(3);
    expect(calls.length).toBe(2);
    haptic.enabled = true;
    vi.restoreAllMocks();
  });
});
