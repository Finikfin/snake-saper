/** Мир уровня на экранах интерфейса (T-345): фон — те же плитки-подушки, прорытая вода и пузыри, что в игре.
 * Всё рисуется кодом ОДИН раз: тайл уходит в CSS-переменную `--world-tile`, пулы — в статичные холсты. Без blur, filter и анимации — меню не тяжелее прежнего. */
// Порядок важен: world.css перекрывает остальные стили аркады, поэтому подключается строго после них.
import '../arcade.css';
import './tutorial.css';
import './screens.css';
import './modes.css';
import './world.css';
import { mountMenuWorld } from './menu-world';

/** Цвета уровня (сняты со скрина живого уровня). */
export const WORLD = {
  ground: '#3a2a47', tile: '#8e5f98', seam: '#2a1d36', kerb: '#b9bde0', water: '#3b3a72',
} as const;

const hash = (x: number, y: number, k: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Одна плитка-подушка: цвет, светлая «таблетка» сверху, крошки. */
function cell(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, hi: number, seed: number): void {
  const g = Math.max(1.5, s * 0.04);
  ctx.fillStyle = color;
  rr(ctx, x + g, y + g, s - 2 * g, s - 2 * g, s * 0.16);
  ctx.fill();
  ctx.fillStyle = `rgba(255,255,255,${hi})`;
  rr(ctx, x + s * 0.16, y + s * 0.14, s * 0.5, s * 0.15, s * 0.07);
  ctx.fill();
  ctx.fillStyle = `rgba(255,255,255,${hi * 0.6})`;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(x + s * (0.14 + 0.72 * hash(seed, i, 1)), y + s * (0.4 + 0.46 * hash(seed, i, 2)), s * (0.012 + 0.02 * hash(seed, i, 3)), 0, 6.283);
    ctx.fill();
  }
}

function bubbles(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const x = w * (0.06 + 0.88 * hash(i, seed, 11));
    const y = h * (0.08 + 0.84 * hash(i, seed, 12));
    const r = 3 + 8 * hash(i, seed, 13) * hash(i, seed, 13);
    ctx.fillStyle = 'rgba(185,189,224,.10)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    ctx.strokeStyle = 'rgba(185,189,224,.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, Math.max(1, r * 0.22), 0, 6.283); ctx.fill();
  }
}

/** Фон меню (T-377): один нерповторяющийся участок уровня 390×844 — бульон с глубиной, плитки разных оттенков и размеров,
 * вскрытые поляны, два прорытых хода с кромкой, пузыри. Середина затемнена и приглушена, чтобы текст не лежал на швах. data-URL. */
export function worldSceneUrl(): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const W = 390, H = 844, k = 1.5;
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * k); cv.height = Math.round(H * k);
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.scale(k, k);
    // бульон: светлее у поверхности, глубже книзу
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#4b3a66'); g.addColorStop(0.45, '#3a2a47'); g.addColorStop(1, '#231a30');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // тёплое и холодное пятна бульона — фон не одноцветный
    const glow = (x: number, y: number, r: number, c: string) => {
      const q = ctx.createRadialGradient(x, y, 0, x, y, r);
      q.addColorStop(0, c); q.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = q; ctx.fillRect(0, 0, W, H);
    };
    glow(40, 120, 260, 'rgba(90,120,150,.30)');
    glow(360, 640, 300, 'rgba(150,90,80,.22)');
    glow(300, 60, 200, 'rgba(110,80,160,.25)');
    // плитки: полосы разной крупности (дальше — мельче), со сдвигом рядов и пропусками
    const hues = ['#6f4c7e', '#5c4a82', '#7a5470', '#4f5a86', '#68507a', '#6a4a62', '#4d6a84'];
    let y = -10, row = 0;
    while (y < H) {
      const s = 34 + Math.round(26 * (y / H)) + Math.round(8 * hash(row, 3, 21));
      let x = -Math.round(s * hash(row, 4, 22));
      let i = 0;
      while (x < W) {
        if (hash(i, row, 24) > 0.1) cell(ctx, x, y, s, hues[Math.floor(hash(i, row, 25) * hues.length)], 0.025 + 0.02 * hash(i, row, 26), i * 7 + row);
        x += s; i++;
      }
      y += s; row++;
    }
    // вскрытые поляны: тёмный грунт без плиток, с крошкой
    const clearing = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.fillStyle = '#2d2140'; rr(ctx, x, y, w, h, r); ctx.fill();
      ctx.strokeStyle = 'rgba(185,189,224,.18)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = 'rgba(185,189,224,.16)';
      for (let n = 0; n < 14; n++) { ctx.beginPath(); ctx.arc(x + w * hash(n, 1, 31), y + h * hash(n, 2, 31), 1 + 1.6 * hash(n, 3, 31), 0, 6.283); ctx.fill(); }
    };
    clearing(-20, 150, 120, 96, 34); clearing(270, 330, 150, 80, 30); clearing(40, 560, 160, 110, 40); clearing(250, 740, 170, 120, 38);
    // прорытые ходы: кромка, вода, пузыри
    const tunnel = (pts: number[][], wd: number) => {
      const path = () => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); } ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]); };
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      path(); ctx.strokeStyle = '#1f1530'; ctx.lineWidth = wd + 12; ctx.stroke();
      path(); ctx.strokeStyle = 'rgba(185,189,224,.42)'; ctx.lineWidth = wd + 6; ctx.stroke();
      path(); ctx.strokeStyle = '#34336a'; ctx.lineWidth = wd; ctx.stroke();
    };
    tunnel([[-20, 70], [90, 40], [200, 100], [330, 60], [420, 120]], 20);
    tunnel([[420, 500], [300, 540], [250, 640], [120, 700], [-20, 690]], 26);
    tunnel([[110, 250], [140, 340], [90, 430], [150, 520]], 14);
    bubbles(ctx, W, H, 26, 7);
    // спокойная середина: тёмная вуаль под текстом, плитки по краям читаются, в центре — нет
    const v = ctx.createLinearGradient(0, 0, 0, H);
    v.addColorStop(0, 'rgba(28,18,40,.15)'); v.addColorStop(0.3, 'rgba(28,18,40,.5)'); v.addColorStop(0.7, 'rgba(28,18,40,.55)'); v.addColorStop(1, 'rgba(20,12,30,.55)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    const edge = ctx.createRadialGradient(W / 2, H / 2, W * 0.4, W / 2, H / 2, H * 0.75);
    edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(12,6,20,.45)');
    ctx.fillStyle = edge; ctx.fillRect(0, 0, W, H);
    return cv.toDataURL('image/png');
  } catch {
    return null;
  }
}

/** Прорытый пул: вода, кромка из бледных плиток по периметру, пузыри. `kerb` — размер плитки кромки в CSS-px. */
export function paintPool(cv: HTMLCanvasElement, kerb = 22, seed = 1): void {
  const w = Math.round(cv.clientWidth);
  const h = Math.round(cv.clientHeight);
  if (w < 10 || h < 10) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = w * dpr;
  cv.height = h * dpr;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  const k = Math.min(kerb, Math.floor(Math.min(w, h) / 3));
  ctx.fillStyle = WORLD.water;
  rr(ctx, k * 0.5, k * 0.5, w - k, h - k, k * 1.4);
  ctx.fill();
  bubbles(ctx, w, h, Math.max(5, Math.round((w * h) / 9000)), seed);
  const nx = Math.max(2, Math.round(w / k));
  const ny = Math.max(2, Math.round(h / k));
  const sx = w / nx;
  const sy = h / ny;
  const put = (i: number, j: number) => {
    ctx.save();
    ctx.translate(i * sx, j * sy);
    ctx.scale(sx / k, sy / k);
    cell(ctx, 0, 0, k, WORLD.kerb, 0.32, i * 31 + j);
    ctx.restore();
  };
  // углы пропущены: пул округлый, как прорытая каверна, а не рамка
  for (let i = 1; i < nx - 1; i++) { put(i, 0); put(i, ny - 1); }
  for (let j = 1; j < ny - 1; j++) { put(0, j); put(nx - 1, j); }
}

/** Нарисовать все `canvas[data-pool]` внутри root (после вставки в документ). */
export function paintPools(root: ParentNode): void {
  root.querySelectorAll<HTMLCanvasElement>('canvas[data-pool]').forEach((cv, i) => paintPool(cv, Number(cv.dataset.pool) || 22, i + 1));
}

let installed = false;
/** Положить тайл мира в `--world-tile` на :root. Вызывается один раз при загрузке модуля. */
export function installWorld(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const url = worldSceneUrl();
  if (url) document.documentElement.style.setProperty('--world-tile', `url(${url})`);
  // T-398: за меню — живой мир (запасная картинка остаётся, если мир не завёлся).
  mountMenuWorld();
}
installWorld();
