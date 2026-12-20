// Раскраска закрытых клеток по угрозе (режим «Альтернативный»).
// На границе — только то, что игрок и сам видит по цифрам. В глубине — грубая подсказка по участкам с шумом:
// понятно, где мин больше, но конкретную клетку по цвету не найти.
import type { LevelWorld } from '../camp/level-world';
import { hash } from '../evo/world';
import type { RiskTier } from './art';
import { around, numbersOf } from './clues';

/** Сторона участка глубины, клеток. */
const PATCH = 3;

/** Участок глубины для каждой клетки: ячейки Вороного со сдвинутыми центрами. */
function patches(w: number, h: number, seed: number): number[] {
  const pts: { x: number; y: number }[] = [];
  for (let y = 0; y * PATCH < h; y++) {
    for (let x = 0; x * PATCH < w; x++) {
      pts.push({ x: (x + 0.15 + 0.7 * hash(seed, x, y, 501)) * PATCH, y: (y + 0.15 + 0.7 * hash(seed, x, y, 502)) * PATCH });
    }
  }
  return Array.from({ length: w * h }, (_, i) => {
    const x = (i % w) + 0.5;
    const y = Math.floor(i / w) + 0.5;
    let best = 0;
    pts.forEach((p, k) => {
      if (Math.hypot(p.x - x, p.y - y) < Math.hypot(pts[best].x - x, pts[best].y - y)) best = k;
    });
    return best;
  });
}

const patchCache = new WeakMap<LevelWorld, number[]>();

/** Вид каждой закрытой клетки: ключ клетки → ступень. */
export function riskTiers(world: LevelWorld): Map<number, RiskTier> {
  const g = world.clueGrid();
  const num = numbersOf(g);
  const n = g.w * g.h;
  // Участки за уровень не меняются.
  const patch = patchCache.get(world) ?? patches(g.w, g.h, world.seed);
  patchCache.set(world, patch);
  const size = new Map<number, number>();
  const mines = new Map<number, number>();
  let all = 0;
  let free = 0;
  for (let i = 0; i < n; i++) {
    if (g.wall[i]) continue;
    free++;
    size.set(patch[i], (size.get(patch[i]) ?? 0) + 1);
    if (!g.mine[i]) continue;
    all++;
    mines.set(patch[i], (mines.get(patch[i]) ?? 0) + 1);
  }
  const out = new Map<number, RiskTier>();
  for (let i = 0; i < n; i++) {
    if (g.open[i] || g.wall[i]) continue;
    const k = world.k(i % g.w, Math.floor(i / g.w));
    const shown = around(g, i).filter((j) => g.open[j] && !g.wall[j]);
    if (!shown.length) {
      const p = patch[i];
      const noise = (hash(world.seed, p, 7, 503) - 0.5) * 0.1;
      const d = 0.7 * ((mines.get(p) ?? 0) / (size.get(p) ?? 1)) + 0.3 * (all / Math.max(1, free)) + noise;
      out.set(k, d < 0.07 ? 'd0' : d < 0.17 ? 'd1' : 'd2');
      continue;
    }
    if (shown.some((j) => num[j] === 0)) {
      out.set(k, 'safe');
      continue;
    }
    // Доля мин среди закрытых соседей каждой цифры: среднее, а если хоть одна цифра говорит «точно мина» — 1.
    const ratio = shown.map((j) => num[j] / around(g, j).filter((q) => !g.open[q] && !g.wall[q]).length);
    const p = ratio.some((r) => r >= 1) ? 1 : ratio.reduce((a, b) => a + b, 0) / ratio.length;
    out.set(k, p >= 1 ? 'r4' : p >= 0.4 ? 'r3' : p >= 0.25 ? 'r2' : 'r1');
  }
  return out;
}
