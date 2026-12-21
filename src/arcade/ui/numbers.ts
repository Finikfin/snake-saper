/** Цифры сапёра поверх поля (T-314): крупнее и контрастнее родных цифр вида. */
import type { Run } from '../../evo/run';

export interface FieldNumber {
  x: number;
  y: number;
  n: number;
  /** На клетке ягода: цифру прижимаем к углу, чтобы не лежала на ягоде. */
  berry?: boolean;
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
  const berries = run.level?.alt?.berries;
  const out: FieldNumber[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!world.isOpen(x, y) || world.isMine(x, y) || occ.has(world.k(x, y))) continue;
      const n = world.number(x, y);
      if (n > 0) out.push({ x, y, n, berry: !!berries?.has(world.k(x, y)) });
    }
  }
  return out;
}

export function drawFieldNumbers(
  canvas: HTMLCanvasElement,
  nums: FieldNumber[],
  toScreen: (x: number, y: number) => { x: number; y: number },
  cell: number,
  field?: { w: number; h: number },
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
  if (field) maskOutsideField(ctx, r.width, r.height, toScreen, cell, field, Math.round(cell * 0.32));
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
    let px = p.x;
    let py = p.y + 1;
    if (it.berry) {
      // Ягода занимает центр клетки: цифра мельче и в верхнем левом углу.
      const sm = Math.max(16, Math.round(cell * 0.42));
      ctx.font = `800 ${sm}px "Unbounded", system-ui, sans-serif`;
      ctx.lineWidth = Math.max(2.5, sm * 0.16);
      px -= cell * 0.3;
      py -= cell * 0.3;
    }
    ctx.strokeText(t, px, py);
    ctx.fillStyle = NUM_FILL[Math.min(8, it.n)];
    ctx.fillText(t, px, py);
    if (it.berry) {
      ctx.font = `800 ${fs}px "Unbounded", system-ui, sans-serif`;
      ctx.lineWidth = Math.max(3, fs * 0.16);
    }
  }
}

/** Цвет фона вокруг поля: сплошной, чтобы копии тора за краем не читались как вторая змейка. */
export const OUTSIDE_FILL = '#2a1d36';

/** Закрывает всё за пределами поля (с отступом pad под свечение/шипы) сплошным цветом. */
export function maskOutsideField(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  toScreen: (x: number, y: number) => { x: number; y: number },
  _cell: number,
  field: { w: number; h: number },
  pad = 0,
): void {
  const a = toScreen(0, 0);
  const cell = toScreen(1, 0).x - a.x;
  const b = toScreen(field.w - 1, field.h - 1);
  const x0 = Math.max(0, Math.round(a.x - cell / 2 - pad));
  const y0 = Math.max(0, Math.round(a.y - cell / 2 - pad));
  const x1 = Math.min(W, Math.round(b.x + cell / 2 + pad));
  const y1 = Math.min(H, Math.round(b.y + cell / 2 + pad));
  ctx.fillStyle = OUTSIDE_FILL;
  ctx.fillRect(0, 0, W, y0);
  ctx.fillRect(0, y1, W, H - y1);
  ctx.fillRect(0, y0, x0, y1 - y0);
  ctx.fillRect(x1, y0, W - x1, y1 - y0);
}
