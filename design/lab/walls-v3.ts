// Стены v3 (без трещин и без красного света): прежний мультяшный стиль (подушки с бликом и вкраплениями, скруглённые углы),
// но сплошные соседи плавно склеиваются, по краю массива — обводка, лёгкие трещины через клетки.
// Опасность — анимация волной по области, 4 варианта.
import { EPOCHS } from '../../src/evo/epochs';

const pal = EPOCHS[0].pal;
const N = 9;
const C = 34;
const SIZE = N * C;

function hexToRgb(h: string): [number, number, number] {
  const v = parseInt(h.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const f = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${f(r1, r2)}${f(g1, g2)}${f(b1, b2)}`;
}
const hash = (x: number, y: number, k: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

// Поле: коридор открытых клеток, остальное — стена.
const ROWS = [
  '#########',
  '#########',
  '##....###',
  '##.##.###',
  '...##....',
  '##.##.###',
  '##....###',
  '#########',
  '#########',
];
const closed = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && ROWS[y][x] === '#';
// Риск: «где-то справа сверху и снизу» мины; у открытых клеток с нулём — безопасно.
const risk = (x: number, y: number) => {
  const d1 = Math.hypot(x - 7.5, y - 1);
  const d2 = Math.hypot(x - 7, y - 7.5);
  const d3 = Math.hypot(x - 0.5, y - 8);
  return Math.max(0, Math.min(1, Math.max(1.15 - d1 / 3.2, 1 - d2 / 3, 0.8 - d3 / 2.6)));
};

const BASE = pal.closed;
const OUTLINE = mix(BASE, '#0A0418', 0.7);
/** Цвет подушки по риску: темнее и краснее (сам цвет, не подсветка). */
const tint = (r: number, k: number) => mix(mix(BASE, '#6E2A4E', r * 0.85), '#1A0614', r * 0.35 * k);

type Variant = 'heave' | 'ripple' | 'lens';
/** Волна опасности: фаза зависит от места — бежит по области. */
const wave = (x: number, y: number, t: number, r: number) => 0.5 + 0.5 * Math.sin((t / 1000) * (1.3 + 2.2 * r) - (x * 0.85 + y * 0.6));

/** Фигура стен; grow(x, y) — на сколько клетка раздута (доля клетки). */
function wallPath(grow: (x: number, y: number) => number): Path2D {
  const p = new Path2D();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!closed(x, y)) continue;
    const s = grow(x, y);
    const g = C * (0.06 - s);
    const R = C * (0.26 + s);
    const px = x * C;
    const py = y * C;
    p.roundRect(px + g, py + g, C - 2 * g, C - 2 * g, R);
    if (closed(x + 1, y)) p.rect(px + C - g - R, py + g, 2 * g + 2 * R, C - 2 * g);
    if (closed(x, y + 1)) p.rect(px + g, py + C - g - R, C - 2 * g, 2 * g + 2 * R);
    if (closed(x + 1, y) && closed(x, y + 1) && closed(x + 1, y + 1)) p.rect(px + C - g - R, py + C - g - R, 2 * g + 2 * R, 2 * g + 2 * R);
  }
  return p;
}
const STILL = wallPath(() => 0);

function cellLayer(ctx: CanvasRenderingContext2D, t: number, v: Variant, shape: Path2D): void {
  const lw = C * 0.07;
  ctx.fillStyle = OUTLINE;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(Math.cos(a) * lw, Math.sin(a) * lw);
    ctx.fill(shape);
    ctx.restore();
  }
  ctx.save();
  ctx.clip(shape);
  // Цвет — плавное поле (клетка = пиксель маленькой картинки, растянутой со сглаживанием):
  // переход между клетками мягкий, квадратов не видно.
  const lo = document.createElement('canvas');
  lo.width = N;
  lo.height = N;
  const l = lo.getContext('2d')!;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = closed(x, y) ? risk(x, y) : 0;
    l.fillStyle = tint(r, v === 'heave' ? wave(x, y, t, r) : 0.5);
    l.fillRect(x, y, 1, 1);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.filter = 'brightness(0.62)';
  ctx.drawImage(lo, 0, 0, SIZE, SIZE);
  ctx.filter = 'none';
  ctx.save();
  ctx.translate(0, -C * 0.07);
  ctx.clip(shape);
  ctx.drawImage(lo, 0, C * 0.07, SIZE, SIZE);
  ctx.restore();
  // Мягкие швы.
  ctx.strokeStyle = 'rgba(40,16,70,0.22)';
  ctx.lineWidth = C * 0.05;
  ctx.lineCap = 'round';
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!closed(x, y)) continue;
    if (closed(x + 1, y)) {
      ctx.beginPath();
      ctx.moveTo((x + 1) * C, y * C + C * 0.3);
      ctx.lineTo((x + 1) * C, y * C + C * 0.7);
      ctx.stroke();
    }
    if (closed(x, y + 1)) {
      ctx.beginPath();
      ctx.moveTo(x * C + C * 0.3, (y + 1) * C);
      ctx.lineTo(x * C + C * 0.7, (y + 1) * C);
      ctx.stroke();
    }
  }
  // Блик и вкрапления; «бурлит» — они колышутся, как поверхность жидкости.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!closed(x, y)) continue;
    const r = risk(x, y);
    const cx = x * C + C / 2;
    const cy = y * C + C / 2;
    const rp = v === 'ripple' ? r : 0;
    const ph = t / 1000 * (1.5 + 2.5 * r);
    const hx = Math.sin(ph + x * 1.3) * C * 0.06 * rp;
    const hy = Math.cos(ph * 0.8 + y * 1.1) * C * 0.035 * rp;
    ctx.fillStyle = mix(tint(r, 0.5), '#FFFFFF', 0.18);
    ctx.beginPath();
    ctx.roundRect(cx - C * 0.36 + hx, cy - C * 0.4 + hy, C * 0.72, C * (0.32 + 0.06 * rp * Math.sin(ph * 1.7 + x)), C * 0.14);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let i = 0; i < 3; i++) {
      const bob = Math.sin(ph * (1.2 + i * 0.4) + i * 2 + x + y) * C * 0.08 * rp;
      ctx.beginPath();
      ctx.arc(cx + C * (hash(x, y, 20 + i) - 0.5) * 0.6 + bob * 0.5, cy + C * (hash(x, y, 30 + i) - 0.5) * 0.5 + C * 0.08 - bob, C * (i === 0 ? 0.07 : 0.045) * (1 + 0.35 * rp * Math.sin(ph + i)), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

let still: HTMLCanvasElement | null = null;

function drawField(ctx: CanvasRenderingContext2D, t: number, v: Variant): void {
  ctx.fillStyle = pal.open;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!closed(x, y)) ctx.strokeRect(x * C + 0.5, y * C + 0.5, C - 1, C - 1);
  if (v === 'heave') {
    // Вздымается: опасные клетки раздуваются и опадают волной — массив «дышит».
    cellLayer(ctx, t, v, wallPath((x, y) => risk(x, y) * 0.045 * wave(x, y, t, risk(x, y))));
    return;
  }
  if (v === 'ripple') {
    cellLayer(ctx, t, v, STILL);
    return;
  }
  // Линза: неподвижный слой + по опасной области плывут «рыбьи глаза», увеличивающие поверхность.
  if (!still) {
    still = document.createElement('canvas');
    still.width = SIZE * 2;
    still.height = SIZE * 2;
    const s = still.getContext('2d')!;
    s.setTransform(2, 0, 0, 2, 0, 0);
    s.fillStyle = pal.open;
    s.fillRect(0, 0, SIZE, SIZE);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!closed(x, y)) {
      s.strokeStyle = 'rgba(255,255,255,0.07)';
      s.strokeRect(x * C + 0.5, y * C + 0.5, C - 1, C - 1);
    }
    cellLayer(s, 0, 'lens', STILL);
  }
  ctx.drawImage(still, 0, 0, SIZE, SIZE);
  ctx.save();
  ctx.clip(STILL);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = closed(x, y) ? risk(x, y) : 0;
    if (r < 0.15) continue;
    const w = wave(x, y, t, r);
    const cx = x * C + C / 2 + Math.sin(t / 1300 + y) * C * 0.15;
    const cy = y * C + C / 2 + Math.cos(t / 1100 + x) * C * 0.15;
    // Кольца с убывающим увеличением — выпуклость, как у рыбьего глаза.
    for (const [rad, zoom] of [[0.62, 1.08], [0.46, 1.16], [0.3, 1.24]]) {
      const z = 1 + (zoom - 1) * r * w;
      const R = C * rad;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();
      const sr = R / z;
      ctx.drawImage(still, (cx - sr) * 2, (cy - sr) * 2, sr * 4, sr * 4, cx - R, cy - R, R * 2, R * 2);
      ctx.restore();
    }
  }
  ctx.restore();
}

const VARIANTS: { v: Variant; title: string; note: string }[] = [
  { v: 'heave', title: '1. Вздымается', note: 'опасные подушки раздуваются и опадают волной' },
  { v: 'ripple', title: '2. Бурлит', note: 'блики и вкрапления колышутся, как жидкость' },
  { v: 'lens', title: '3. Линза (рыбий глаз)', note: 'по опасной области плывут выпуклые линзы' },
];
const host = document.getElementById('grid')!;
const canvases = VARIANTS.map(({ title, note }) => {
  const box = document.createElement('div');
  box.className = 'card';
  box.innerHTML = `<b>${title}</b><small>${note}</small>`;
  const cv = document.createElement('canvas');
  cv.width = SIZE * 2;
  cv.height = SIZE * 2;
  cv.style.width = `${SIZE}px`;
  cv.style.height = `${SIZE}px`;
  box.appendChild(cv);
  host.appendChild(box);
  return cv.getContext('2d')!;
});

function frame(t: number): void {
  canvases.forEach((ctx, i) => {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    drawField(ctx, t, VARIANTS[i].v);
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
