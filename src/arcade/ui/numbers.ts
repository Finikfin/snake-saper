/** Цифры сапёра поверх поля (T-314): крупнее и контрастнее родных цифр вида. */
import type { Run } from '../../evo/run';

export interface FieldNumber {
  x: number;
  y: number;
  n: number;
}

/** Фон под цифрой — тёмная обводка; заливка каждой цифры даёт с ней контраст ≥ 4.5:1. */
export const NUM_STROKE = '#14102a';
export const NUM_FILL = ['', '#9fd0ff', '#7df0ae', '#ffb98a', '#d9b8ff', '#ff9aa6', '#7fe8e8', '#f2f2f2', '#d0d0d0'];
/** Минимальный размер цифры в px (обводка и заливка вместе читаются на 360 px). */
export const NUM_MIN_PX = 24;

export function numberFontPx(cell: number): number {
  return Math.max(NUM_MIN_PX, Math.round(cell * 0.62));
}

/** Открытые клетки поля с цифрой > 0, кроме занятых змейкой. */
export function fieldNumbers(run: Run, w: number, h: number): FieldNumber[] {
  const world = run.world;
  const occ = new Set(run.snake.map((p) => world.k(p.x, p.y)));
  for (const k of run.occupancy()) occ.add(k);
  const out: FieldNumber[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!world.isOpen(x, y) || world.isMine(x, y) || occ.has(world.k(x, y))) continue;
      const n = world.number(x, y);
      if (n > 0) out.push({ x, y, n });
    }
  }
  return out;
}

export function drawFieldNumbers(
  canvas: HTMLCanvasElement,
  nums: FieldNumber[],
  toScreen: (x: number, y: number) => { x: number; y: number },
  cell: number,
): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const r = canvas.getBoundingClientRect();
  const bw = Math.round(r.width * dpr);
  const bh = Math.round(r.height * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  const fs = numberFontPx(cell);
  ctx.font = `800 ${fs}px "Unbounded", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, fs * 0.16);
  ctx.strokeStyle = NUM_STROKE;
  for (const it of nums) {
    const p = toScreen(it.x, it.y);
    if (p.x < -cell || p.x > r.width + cell || p.y < -cell || p.y > r.height + cell) continue;
    const t = String(it.n);
    ctx.strokeText(t, p.x, p.y + 1);
    ctx.fillStyle = NUM_FILL[Math.min(8, it.n)];
    ctx.fillText(t, p.x, p.y + 1);
  }
}
