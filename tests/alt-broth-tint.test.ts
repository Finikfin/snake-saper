import { describe, it, expect } from 'vitest';
import { makeTint, brothWallColor } from '../src/alt/broth';

// Эталон — прежняя реализация через строки hex.
const hexToRgb = (h: string): [number, number, number] => { const v = parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const mix = (a: string, b: string, t: number): string => {
  const [r1, g1, b1] = hexToRgb(a); const [r2, g2, b2] = hexToRgb(b);
  const f = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${f(r1, r2)}${f(g1, g2)}${f(b1, b2)}`;
};
const toRgb = (h: string) => { const [r, g, b] = hexToRgb(h); return `rgb(${r},${g},${b})`; };

describe('broth makeTint == прежний mix(mix())', () => {
  const base = '#6A5ACD';
  const tint = makeTint(base);
  const lit = makeTint(base, 0.18);
  it('совпадает на сетке риск × волна', () => {
    for (let r = 0; r <= 1.0001; r += 0.037) for (let k = 0; k <= 1.0001; k += 0.071) {
      const ref = mix(mix(base, '#7A2A50', 0.25 + r * 0.6), '#1A0614', r * 0.3 * k);
      expect(tint(r, k)).toBe(toRgb(ref));
      expect(lit(r, k)).toBe(toRgb(mix(ref, '#FFFFFF', 0.18)));
    }
  });
  it('brothWallColor не сломан', () => { expect(brothWallColor(base)).toMatch(/^#[0-9a-f]{6}$/); });
});
