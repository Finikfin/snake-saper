/** Мир уровня на экранах интерфейса (T-345): фон — те же плитки-подушки, прорытая вода и пузыри, что в игре.
 * Всё рисуется кодом ОДИН раз: тайл уходит в CSS-переменную `--world-tile`, пулы — в статичные холсты. Без blur, filter и анимации — меню не тяжелее прежнего. */
// Порядок важен: world.css перекрывает остальные стили аркады, поэтому подключается строго после них.
import '../arcade.css';
import './tutorial.css';
import './screens.css';
import './modes.css';
import './world.css';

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

/** Бесшовный тайл 2×2 плитки (темнее, как внешний ободок поля) с пузырями в швах. data-URL. */
export function worldTileUrl(css = 64): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const dpr = 2;
    const cv = document.createElement('canvas');
    cv.width = cv.height = css * 2 * dpr;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = WORLD.seam;
    ctx.fillRect(0, 0, css * 2, css * 2);
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 2; i++) {
        const t = hash(i, j, 5);
        const shade = t < 0.5 ? '#3f2c4d' : '#47324f';
        cell(ctx, i * css, j * css, css, shade, 0.04 + 0.015 * hash(i, j, 6), i * 2 + j);
      }
    }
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
  const url = worldTileUrl();
  if (url) document.documentElement.style.setProperty('--world-tile', `url(${url})`);
}
installWorld();
