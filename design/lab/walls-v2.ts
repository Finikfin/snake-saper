// Стены v2: прежний мультяшный стиль (подушки с бликом и вкраплениями, скруглённые углы),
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
const RIM = mix(BASE, '#120824', 0.42);
const OUTLINE = mix(BASE, '#0A0418', 0.7);
const HI = mix(BASE, '#FFFFFF', 0.18);

/** Сплошная фигура стен: скруглённые клетки + перемычки между соседями + заплатки в центрах 2×2. */
function wallPath(): Path2D {
  const p = new Path2D();
  const g = C * 0.06;
  const R = C * 0.26;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!closed(x, y)) continue;
    const px = x * C;
    const py = y * C;
    p.roundRect(px + g, py + g, C - 2 * g, C - 2 * g, R);
    if (closed(x + 1, y)) p.rect(px + C - g - R, py + g, 2 * g + 2 * R, C - 2 * g);
    if (closed(x, y + 1)) p.rect(px + g, py + C - g - R, C - 2 * g, 2 * g + 2 * R);
    if (closed(x + 1, y) && closed(x, y + 1) && closed(x + 1, y + 1)) p.rect(px + C - g - R, py + C - g - R, 2 * g + 2 * R, 2 * g + 2 * R);
  }
  return p;
}
const WALL = wallPath();

/** Трещины в координатах поля: проходят через общие точки на рёбрах, поэтому переходят с клетки на клетку. */
function cracks(): { pts: [number, number][]; x: number; y: number }[] {
  const out: { pts: [number, number][]; x: number; y: number }[] = [];
  const edgePt = (x: number, y: number, side: number): [number, number] => {
    // Точка на ребре — общая для двух соседних клеток.
    if (side === 0) return [x * C + C * (0.3 + 0.4 * hash(x, y, 11)), y * C];
    if (side === 1) return [(x + 1) * C, y * C + C * (0.3 + 0.4 * hash(x + 1, y, 12))];
    if (side === 2) return [x * C + C * (0.3 + 0.4 * hash(x, y + 1, 11)), (y + 1) * C];
    return [x * C, y * C + C * (0.3 + 0.4 * hash(x, y, 12))];
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!closed(x, y) || hash(x, y, 5) > 0.26) continue;
    const a = Math.floor(hash(x, y, 6) * 4);
    const b = (a + 1 + Math.floor(hash(x, y, 7) * 3)) % 4;
    const p0 = edgePt(x, y, a);
    const p2 = edgePt(x, y, b);
    const mx = x * C + C * (0.35 + 0.3 * hash(x, y, 8));
    const my = y * C + C * (0.35 + 0.3 * hash(x, y, 9));
    // Короткая веточка от середины.
    const br: [number, number] = [mx + (hash(x, y, 10) - 0.5) * C * 0.5, my + (hash(x, y, 13) - 0.5) * C * 0.5];
    out.push({ pts: [p0, [mx, my], p2], x, y }, { pts: [[mx, my], br], x, y });
  }
  return out;
}
const CRACKS = cracks();

type Variant = 'cracks' | 'fisheye' | 'blush' | 'combo';

/** Волна опасности: фаза зависит от места, поэтому пульс бежит по области, а не из одной точки. */
const wave = (x: number, y: number, t: number, r: number) => 0.5 + 0.5 * Math.sin((t / 1000) * (1.4 + 2.4 * r) - (x * 0.85 + y * 0.6));

function drawWalls(ctx: CanvasRenderingContext2D, t: number, v: Variant): void {
  const lw = C * 0.07;
  // Обводка: тёмная фигура, раздутая на lw во все стороны (без линий внутри массива).
  ctx.fillStyle = OUTLINE;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(Math.cos(a) * lw, Math.sin(a) * lw);
    ctx.fill(WALL);
    ctx.restore();
  }
  // Тёмная кромка снизу (подушки стоят на поле) и основное тело чуть выше.
  ctx.fillStyle = RIM;
  ctx.fill(WALL);
  ctx.save();
  ctx.clip(WALL);
  ctx.translate(0, -C * 0.07);
  ctx.fillStyle = BASE;
  ctx.fill(WALL);
  ctx.restore();

  ctx.save();
  ctx.clip(WALL);
  // Мягкие швы между склеенными клетками: видно, что это округлые клетки, слипшиеся друг с другом.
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
  // Клетки: блик и вкрапления как раньше; «рыбий глаз» — содержимое клетки вздувается волной.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!closed(x, y)) continue;
    const r = risk(x, y);
    const w = wave(x, y, t, r);
    const k = v === 'fisheye' || v === 'combo' ? 1 + (v === 'combo' ? 0.06 : 0.11) * r * w : 1;
    const cx = x * C + C / 2;
    const cy = y * C + C / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(k, k);
    ctx.fillStyle = HI;
    ctx.beginPath();
    ctx.roundRect(-C * 0.36, -C * 0.4, C * 0.72, C * 0.32, C * 0.14);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(C * (hash(x, y, 20 + i) - 0.5) * 0.6, C * (hash(x, y, 30 + i) - 0.5) * 0.5 + C * 0.08, C * (i === 0 ? 0.07 : 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // Краснота опасности (волной).
    if (r > 0.05) {
      const blush = v === 'blush' ? 0.18 + 0.42 * w : v === 'combo' ? 0.14 + 0.2 * w : 0.12;
      // Мягкое пятно больше клетки — соседние сливаются, квадратов не видно.
      const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, C * 0.95);
      gr.addColorStop(0, `rgba(160,20,45,${r * blush})`);
      gr.addColorStop(1, 'rgba(160,20,45,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(cx - C, cy - C, C * 2, C * 2);
    }
  }
  // Трещины: тёмные, в опасных местах внутри тлеет красное (волной по области).
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const cr of CRACKS) {
    const r = risk(cr.x, cr.y);
    const w = wave(cr.x, cr.y, t, r);
    ctx.beginPath();
    ctx.moveTo(cr.pts[0][0], cr.pts[0][1]);
    if (cr.pts.length === 3) ctx.quadraticCurveTo(cr.pts[1][0], cr.pts[1][1], cr.pts[2][0], cr.pts[2][1]);
    else ctx.lineTo(cr.pts[1][0], cr.pts[1][1]);
    ctx.strokeStyle = mix(BASE, '#1A0A2E', 0.45);
    ctx.lineWidth = C * 0.045;
    ctx.stroke();
    if ((v === 'cracks' || v === 'combo') && r > 0.1) {
      const a = r * (0.25 + 0.75 * w);
      ctx.strokeStyle = `rgba(255,70,70,${a * 0.45})`;
      ctx.lineWidth = C * 0.16;
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,${Math.round(150 - 80 * r)},${Math.round(120 - 70 * r)},${a})`;
      ctx.lineWidth = C * 0.05;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawField(ctx: CanvasRenderingContext2D, t: number, v: Variant): void {
  ctx.fillStyle = pal.open;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!closed(x, y)) ctx.strokeRect(x * C + 0.5, y * C + 0.5, C - 1, C - 1);
  drawWalls(ctx, t, v);
}

const VARIANTS: { v: Variant; title: string; note: string }[] = [
  { v: 'fisheye', title: '1. Рыбий глаз', note: 'ближе всего к прежнему: опасные клетки вздуваются волной' },
  { v: 'cracks', title: '2. Тлеющие трещины', note: 'внутри трещин пульсирует красное' },
  { v: 'blush', title: '3. Краснеет волной', note: 'красный оттенок бежит по области' },
  { v: 'combo', title: '4. Всё вместе, мягко', note: 'трещины + лёгкое вздутие + оттенок' },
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
