// Отрисовка режима «Эволюция»: камера за головой, кэшированные тайлы по биомам,
// арт эпох 0 (амёба и вирусы) и 1 (океан, кораллы, тёмная впадина), плавные тела для 2–8,
// векторные иконки полян и полированные маячки у краёв.
import { paintRisk, type RiskTier } from '../alt/art';
import { drawCrust, drawDeathRing, drawDoor, drawEntity, drawGolden, drawLevelUp, drawSelfBite, drawBlast, drawHurtDrops, recoil, HITSTOP_MS } from '../alt/juice';
import { loadTune } from '../camp/tune';
import { BrothWalls, brothWallColor } from '../alt/broth';
import { boomFrame, drawItemSprite, drawMineAura, drawMobSprite, heartbeat, mobVariant } from '../alt/sprites';
import { chargeColor, drawPearls } from '../alt/charge';
import { drawCreature, type CreatureEmotion } from '../render/creatures';
import { drawFugu, drawSpikeTips } from '../render/oceanfx';
import { at, type GladeType } from './config';
import { EPOCHS, GLADE_INFO, type Biome, type EpochPal } from './epochs';
import type { Run } from './run';
import { skinById, type AmoebaLook, type LizardLook } from './skins';
import { hash, key, type Glade } from './world';

const DXY = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
/** Насколько клетка опасна по ступени раскраски: 0 — мин точно нет, 1 — мина точно есть. */
const RISK: Record<string, number> = { safe: 0, d0: 0.08, d1: 0.16, d2: 0.26, r1: 0.35, r2: 0.55, r3: 0.78, r4: 1 };
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function hexToRgb(h: string): [number, number, number] {
  if (h.startsWith('rgb')) {
    const m = h.match(/\d+/g);
    if (m && m.length >= 3) return [+m[0], +m[1], +m[2]];
  }
  const v = parseInt(h.replace('#', ''), 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const u = clamp01(t);
  const hex = (i: number) => Math.max(0, Math.min(255, Math.round(A[i] + (B[i] - A[i]) * u))).toString(16).padStart(2, '0');
  return `#${hex(0)}${hex(1)}${hex(2)}`;
}
function rgba(h: string, a: number): string {
  const [r, g, b] = hexToRgb(h);
  return `rgba(${r},${g},${b},${a})`;
}

interface SpinePt {
  x: number;
  y: number;
  s: number;
  r: number;
  nx: number;
  ny: number;
}

/** Сглаживает углы ломаной квадратичными кривыми Безье. */
function smoothPolyline(raw: { x: number; y: number }[]): { x: number; y: number }[] {
  if (raw.length < 3) return raw;
  const out: { x: number; y: number }[] = [raw[0]];
  for (let k = 1; k < raw.length - 1; k++) {
    const prv = raw[k - 1];
    const cur = raw[k];
    const nxt = raw[k + 1];
    const d1 = Math.hypot(cur.x - prv.x, cur.y - prv.y);
    const d2 = Math.hypot(nxt.x - cur.x, nxt.y - cur.y);
    const cross = Math.abs((cur.x - prv.x) * (nxt.y - cur.y) - (cur.y - prv.y) * (nxt.x - cur.x));
    if (cross < 1e-2 || d1 < 2 || d2 < 2) {
      out.push(cur);
      continue;
    }
    const rPrev = k === 1 ? 0.42 : 0.48;
    const rNext = 0.48;
    const ax = cur.x + (prv.x - cur.x) * rPrev;
    const ay = cur.y + (prv.y - cur.y) * rPrev;
    const bx = cur.x + (nxt.x - cur.x) * rNext;
    const by = cur.y + (nxt.y - cur.y) * rNext;
    for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      const u = 1 - f;
      out.push({
        x: u * u * ax + 2 * u * f * cur.x + f * f * bx,
        y: u * u * ay + 2 * u * f * cur.y + f * f * by,
      });
    }
  }
  out.push(raw[raw.length - 1]);
  return out;
}

/** Строит плотный каркас вдоль сглаженной кривой с профилем радиуса и волной. */
function buildSpine(
  raw: { x: number; y: number }[],
  c: number,
  radiusAt: (u: number, s: number, totalLen: number) => number,
  waveAt: (u: number, s: number) => number,
): { sp: SpinePt[]; totalLen: number } {
  const poly = smoothPolyline(raw);
  let totalLen = 0;
  for (let k = 1; k < poly.length; k++) totalLen += Math.hypot(poly[k].x - poly[k - 1].x, poly[k].y - poly[k - 1].y);
  totalLen = Math.max(c * 1.1, totalLen);

  const step = Math.max(1.5, c * 0.08);
  const sp: SpinePt[] = [];
  let acc = 0;
  for (let k = 1; k < poly.length; k++) {
    const a = poly[k - 1];
    const b = poly[k];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 0.01) continue;
    const dx = (b.x - a.x) / L;
    const dy = (b.y - a.y) / L;
    const sub = Math.max(1, Math.ceil(L / step));
    for (let q = sp.length === 0 ? 0 : 1; q <= sub; q++) {
      const f = q / sub;
      const s = acc + L * f;
      const u = clamp01(s / totalLen);
      const w = waveAt(u, s);
      sp.push({
        x: a.x + (b.x - a.x) * f - dy * w,
        y: a.y + (b.y - a.y) * f + dx * w,
        s,
        r: radiusAt(u, s, totalLen),
        nx: -dy,
        ny: dx,
      });
    }
    acc += L;
  }
  for (let k = 0; k < sp.length; k++) {
    const a = sp[Math.max(0, k - 2)];
    const b = sp[Math.min(sp.length - 1, k + 2)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    sp[k].nx = -dy / len;
    sp[k].ny = dx / len;
  }
  return { sp, totalLen };
}

/** Обводит замкнутую оболочку вокруг позвоночника с радиусом rMul. */
/** Залить тело как объединение круглых отрезков вдоль оси (радиус r*rMul + extra). */
function tubeUnion(ctx: CanvasRenderingContext2D, sp: SpinePt[], rMul: number, col: string, extra = 0, offX = 0, offY = 0): void {
  // Одна заливка на всё тело: сотни отдельных обводок на кадр роняли частоту кадров.
  const rad = (p: SpinePt) => Math.max(1, p.r * rMul + extra);
  ctx.beginPath();
  for (let k = 0; k < sp.length; k++) {
    const b = sp[k];
    const rb = rad(b);
    const bx = b.x + offX;
    const by = b.y + offY;
    ctx.moveTo(bx + rb, by);
    ctx.arc(bx, by, rb, 0, Math.PI * 2);
    if (!k) continue;
    const a = sp[k - 1];
    const ax = a.x + offX;
    const ay = a.y + offY;
    const L = Math.hypot(bx - ax, by - ay);
    if (L < 0.01) continue;
    const ra = rad(a);
    const nx = -(by - ay) / L;
    const ny = (bx - ax) / L;
    ctx.moveTo(ax - nx * ra, ay - ny * ra);
    ctx.lineTo(bx - nx * rb, by - ny * rb);
    ctx.lineTo(bx + nx * rb, by + ny * rb);
    ctx.lineTo(ax + nx * ra, ay + ny * ra);
    ctx.closePath();
  }
  ctx.fillStyle = col;
  ctx.fill();
}

function traceTube(ctx: CanvasRenderingContext2D, sp: SpinePt[], rMul = 1, offX = 0, offY = 0): void {
  const left: { x: number; y: number }[] = [];
  const right: { x: number; y: number }[] = [];
  for (let k = 0; k < sp.length; k++) {
    const p = sp[k];
    const rr = Math.max(0.8, p.r * rMul);
    const tx = p.ny;
    const ty = -p.nx;
    const lx = p.x + offX + p.nx * rr;
    const ly = p.y + offY + p.ny * rr;
    const rx = p.x + offX - p.nx * rr;
    const ry = p.y + offY - p.ny * rr;
    if (!left.length || (lx - left[left.length - 1].x) * tx + (ly - left[left.length - 1].y) * ty >= 0.15) {
      left.push({ x: lx, y: ly });
    }
    if (!right.length || (rx - right[right.length - 1].x) * tx + (ry - right[right.length - 1].y) * ty >= 0.15) {
      right.push({ x: rx, y: ry });
    }
  }
  const first = sp[0];
  const last = sp[sp.length - 1];
  const fR = Math.max(0.8, first.r * rMul);
  const lR = Math.max(0.8, last.r * rMul);
  ctx.beginPath();
  ctx.arc(first.x + offX, first.y + offY, fR, Math.atan2(-first.ny, -first.nx), Math.atan2(first.ny, first.nx), true);
  for (let k = 0; k < left.length; k++) ctx.lineTo(left[k].x, left[k].y);
  ctx.arc(last.x + offX, last.y + offY, lR, Math.atan2(last.ny, last.nx), Math.atan2(-last.ny, -last.nx), true);
  for (let k = right.length - 1; k >= 0; k--) ctx.lineTo(right[k].x, right[k].y);
  ctx.closePath();
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const q = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
}

/** Векторная иконка типа поляны (без эмодзи и текстовых глифов). */
export function drawGladeIcon(
  ctx: CanvasRenderingContext2D,
  type: GladeType | 'exit',
  x: number,
  y: number,
  size: number,
  now: number,
): void {
  const col = GLADE_INFO[type].color;
  const r = size * 0.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (type) {
    case 'altar': {
      // Каменный постамент + парящий 4-лучевой кристалл мутации.
      ctx.fillStyle = mix(col, '#1E1233', 0.45);
      roundRectPath(ctx, -r * 0.68, r * 0.28, r * 1.36, r * 0.42, r * 0.14);
      ctx.fill();
      ctx.fillStyle = col;
      roundRectPath(ctx, -r * 0.52, r * 0.16, r * 1.04, r * 0.22, r * 0.08);
      ctx.fill();
      const hover = Math.sin(now / 420) * r * 0.08;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.85 + hover);
      ctx.lineTo(r * 0.42, -r * 0.25 + hover);
      ctx.lineTo(0, r * 0.14 + hover);
      ctx.lineTo(-r * 0.42, -r * 0.25 + hover);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      ctx.fillStyle = '#F3EAFF';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.62 + hover);
      ctx.lineTo(r * 0.16, -r * 0.26 + hover);
      ctx.lineTo(0, -r * 0.05 + hover);
      ctx.lineTo(-r * 0.16, -r * 0.26 + hover);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'chest': {
      // Округлый сундук сокровищ: тёплая крышка, золотой обод, замочная пластина.
      ctx.fillStyle = mix(col, '#3B2204', 0.42);
      roundRectPath(ctx, -r * 0.72, -r * 0.12, r * 1.44, r * 0.82, r * 0.18);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, -r * 0.08);
      ctx.quadraticCurveTo(-r * 0.72, -r * 0.66, 0, -r * 0.66);
      ctx.quadraticCurveTo(r * 0.72, -r * 0.66, r * 0.72, -r * 0.08);
      ctx.closePath();
      ctx.fill();
      // Полоса и замок.
      ctx.fillStyle = '#3B2204';
      ctx.fillRect(-r * 0.72, -r * 0.12, r * 1.44, r * 0.14);
      ctx.fillStyle = '#FFF3CC';
      roundRectPath(ctx, -r * 0.18, -r * 0.20, r * 0.36, r * 0.40, r * 0.08);
      ctx.fill();
      ctx.fillStyle = '#3B2204';
      ctx.beginPath();
      ctx.arc(0, -r * 0.02, r * 0.075, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'nest': {
      // Плетёная чаша гнезда с жемчужным яйцом в центре.
      ctx.fillStyle = mix(col, '#33140A', 0.48);
      ctx.beginPath();
      ctx.ellipse(0, r * 0.26, r * 0.80, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.4, r * 0.14);
      ctx.beginPath();
      ctx.arc(0, r * 0.08, r * 0.68, 0.2, Math.PI - 0.2);
      ctx.stroke();
      // Яйцо-сокровище.
      ctx.fillStyle = '#FFE4D1';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.06, r * 0.34, r * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(-r * 0.09, -r * 0.22, r * 0.08, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'spring': {
      // Источник: концентрические круги воды + капля энергии.
      ctx.strokeStyle = rgba(col, 0.78);
      ctx.lineWidth = Math.max(1.3, r * 0.12);
      ctx.beginPath();
      ctx.ellipse(0, r * 0.38, r * 0.72, r * 0.25, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.76);
      ctx.quadraticCurveTo(r * 0.56, -r * 0.06, r * 0.42, r * 0.24);
      ctx.arc(0, r * 0.16, r * 0.42, 0.2, Math.PI - 0.2);
      ctx.quadraticCurveTo(-r * 0.56, -r * 0.06, 0, -r * 0.76);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#E6FFFF';
      ctx.beginPath();
      ctx.ellipse(-r * 0.13, r * 0.06, r * 0.09, r * 0.16, -0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'beacon': {
      // Маяк: кристаллический обелиск + радиодуги сигнала.
      ctx.fillStyle = mix(col, '#11263B', 0.42);
      ctx.beginPath();
      ctx.moveTo(-r * 0.38, r * 0.68);
      ctx.lineTo(-r * 0.20, -r * 0.24);
      ctx.lineTo(r * 0.20, -r * 0.24);
      ctx.lineTo(r * 0.38, r * 0.68);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(0, -r * 0.32, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.3, r * 0.12);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(0, -r * 0.32, r * 0.52, s > 0 ? -0.65 : Math.PI - 0.65, s > 0 ? 0.65 : Math.PI + 0.65);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -r * 0.32, r * 0.78, s > 0 ? -0.55 : Math.PI - 0.55, s > 0 ? 0.55 : Math.PI + 0.55);
        ctx.stroke();
      }
      break;
    }
    case 'exit': {
      // Выход: вращающийся вихрь-портал из трёх дуг и светлое ядро.
      ctx.lineWidth = Math.max(1.8, r * 0.16);
      for (let i = 0; i < 3; i++) {
        const a0 = now / 700 + (i * Math.PI * 2) / 3;
        ctx.strokeStyle = rgba(col, 0.55 + 0.15 * i);
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.42 + i * 0.16), a0, a0 + Math.PI * 1.1);
        ctx.stroke();
      }
      ctx.fillStyle = '#E8FFF3';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'key': {
      // Ключ: кольцо-ушко, стержень и две бородки.
      ctx.save();
      ctx.rotate(-0.45);
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.8, r * 0.18);
      ctx.beginPath();
      ctx.arc(-r * 0.36, 0, r * 0.28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.08, 0);
      ctx.lineTo(r * 0.66, 0);
      ctx.moveTo(r * 0.36, 0);
      ctx.lineTo(r * 0.36, r * 0.26);
      ctx.moveTo(r * 0.60, 0);
      ctx.lineTo(r * 0.60, r * 0.32);
      ctx.stroke();
      ctx.restore();
      break;
    }
  }
  ctx.restore();
}

export interface OverlayCtx {
  ctx: CanvasRenderingContext2D;
  sx: (x: number) => number;
  sy: (y: number) => number;
  c: number;
  W: number;
  H: number;
  now: number;
  epoch: number;
  drawMine: (x: number, y: number, angry: boolean) => void;
}

/** Что слой режима «Альтернативный» получает для рисования. */
export interface AltDraw {
  ctx: CanvasRenderingContext2D;
  sx: (x: number) => number;
  sy: (y: number) => number;
  c: number;
  now: number;
  epoch: number;
  camX: number;
  camY: number;
  headX: number;
  headY: number;
  headAng: number;
  wallColor: string;
  bodyColor: string;
  /** Палитра змейки (с учётом облика) и облик амёбы: оверлей поедания повторяет голову drawAmoeba. */
  snakePal: { open: string; body: string; head: string };
  plainLook: boolean;
  scared: boolean;
  mineColor: string;
  /** Нарисовать мину эпохи с центром в точке холста. */
  mine: (x: number, y: number, angry: boolean) => void;
}

/** Слой режима «Альтернативный» (src/alt/alt-view.ts). */
export interface AltLayer {
  /** Прозрачность цифр: стены уже раскрашены, поэтому цифры тусклее. */
  numAlpha: number;
  tier(k: number, now: number): RiskTier | null;
  isFound(k: number): boolean;
  lunge(now: number): number;
  /** Сдвиг сегмента i вдоль тела при поедании (клетки): волна от головы к хвосту (src/alt/eat.ts). */
  eatOffset?(now: number, i: number): number;
  shake(now: number): { x: number; y: number };
  /** Тело сжимает обвитую мину: куда сдвинуть сегмент (клетки). */
  squeeze?(now: number, q: { x: number; y: number }): { x: number; y: number };
  holdUntil?: number;
  under(v: AltDraw): void;
  over(v: AltDraw): void;
}

export class EvoView {
  private ctx: CanvasRenderingContext2D;
  private W = 0;
  private H = 0;
  private dpr = 1;
  camX = 0;
  camY = 0;
  zoom = 1;
  private prev: { x: number; y: number }[] = [];
  private last: { x: number; y: number }[] = [];
  private lastHead = NaN;
  private sniff = new Set<number>();
  private sniffAt = 0;
  flash = 0;
  /** Глаза-спирали (заражение). */
  private dizzy = false;
  /** Слежение за рождением дочерней клетки (отпочковывание ~450 мс) и хлопками splitPop. */
  private daughterActive = false;
  private daughterBornAt = 0;
  private splitPops: { x: number; y: number; at: number }[] = [];
  /** Слой обучения (подписи, призрак, прожектор) — рисуется поверх поля. */
  overlay: ((v: OverlayCtx) => void) | null = null;

  /** Режим «Альтернативный»: раскраска стен, ягоды, эффекты (null — обычный вид). */
  alt: AltLayer | null = null;

  /** Кэш спрайтов тайлов по биому/варианту/маске стен, на каноническом разрешении (без перестройки при зуме). */
  private sprites = new Map<string, HTMLCanvasElement>();
  private spriteSig = '';
  /** Низкоразмерный холст затемнения для «Тёмной впадины». */
  private darkCanvas: HTMLCanvasElement | null = null;

  /** Радиус светового пятна вокруг головы во «Тёмной впадине», клеток. */
  darkRadius = 3.3;
  /** Кампания: поле уровня целиком на экране, камера неподвижна в центре поля. */
  fixedField: { w: number; h: number } | null = null;
  /** Настройка «Уменьшить анимации». */
  reduce = false;
  /** Облегчённый режим для слабых телефонов (включает приложение по длительности кадров). */
  lite = false;
  private broth = new BrothWalls();
  /** Когда погибли (performance.now) или -1: сцена смерти. */
  deathAt = -1;
  /** Золотой плод бонуса (ключ клетки) или -1. */
  golden = -1;
  private levelUpAt = -1e9;
  private levelUpTier = 1;
  /** Ягоды до бонуса на самой змейке: плавное значение и момент, когда ягода доедет до рта. */
  charge = 0;
  chargeHoldUntil = 0;
  private chargeNeed = 0;
  /** Тело прошлого кадра (без сжатия): пока мину душат, отданный хвост тянется следом. */
  private held: { x: number; y: number }[] = [];

  /** Вспышка «уровень выше» при бонусе. */
  levelUp(now: number, tier: number): void {
    if (!loadTune().levelUpGlow) return;
    this.levelUpAt = now;
    this.levelUpTier = tier;
  }
  private shiftSeq = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(this.lite ? 1 : 1.5, window.devicePixelRatio || 1);
    this.W = r.width;
    this.H = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
  }

  /** Клетка ~11 по ширине, не меньше 30px. */
  get baseCell(): number {
    return Math.max(30, this.W / 11);
  }

  snapCamera(run: Run): void {
    this.camX = run.head.x + 0.5;
    this.camY = run.head.y + 0.5;
    this.prev = this.last = run.snake.map((p) => ({ ...p }));
    this.lastHead = key(run.head.x, run.head.y);
    this.daughterActive = false;
    this.splitPops = [];
  }

  /** Регистрирует короткий хлопок распада дочерней клетки (из Run.fx splitPop). */
  addSplitPop(x: number, y: number, now = performance.now()): void {
    this.splitPops.push({ x, y, at: now });
  }

  // ---------- кэш спрайтов тайлов ----------

  private get tilePx(): number {
    return Math.max(48, Math.round(this.baseCell * this.dpr));
  }

  private sprite(epoch: number, id: string, draw: (ctx: CanvasRenderingContext2D, s: number) => void): HTMLCanvasElement {
    const sig = `${epoch}|${this.tilePx}`;
    if (sig !== this.spriteSig) {
      this.sprites.clear();
      this.spriteSig = sig;
    }
    let cv = this.sprites.get(id);
    if (cv) return cv;
    const s = this.tilePx;
    cv = document.createElement('canvas');
    cv.width = s;
    cv.height = s;
    const octx = cv.getContext('2d')!;
    draw(octx, s);
    this.sprites.set(id, cv);
    return cv;
  }

  private palOf(epPal: EpochPal, b: Biome): EpochPal {
    return b.pal ? ({ ...epPal, ...b.pal } as EpochPal) : epPal;
  }

  private openSprite(epoch: number, epPal: EpochPal, b: Biome): HTMLCanvasElement {
    const pal = this.palOf(epPal, b);
    return this.sprite(epoch, `open:${b.id}`, (ctx, s) => {
      ctx.fillStyle = pal.open;
      ctx.fillRect(0, 0, s, s);
      if (epoch === 0) {
        // Чистая плазма: едва заметная сетка и микропузырьки.
        ctx.strokeStyle = rgba(pal.line, 0.28);
        ctx.lineWidth = Math.max(1, s * 0.02);
        ctx.strokeRect(0.5, 0.5, s - 1, s - 1);
        ctx.fillStyle = b.id === 'acid' ? 'rgba(155,220,60,0.08)' : 'rgba(220,235,255,0.07)';
        ctx.beginPath();
        ctx.arc(s * 0.28, s * 0.32, s * 0.055, 0, Math.PI * 2);
        ctx.arc(s * 0.72, s * 0.68, s * 0.038, 0, Math.PI * 2);
        ctx.fill();
      } else if (epoch === 1) {
        // Океанское дно; на отмели — мягкие блики-каустики.
        ctx.strokeStyle = rgba(pal.line, 0.22);
        ctx.lineWidth = Math.max(1, s * 0.02);
        ctx.strokeRect(0.5, 0.5, s - 1, s - 1);
        if (b.id === 'shallows') {
          ctx.strokeStyle = 'rgba(175,242,255,0.12)';
          ctx.lineWidth = Math.max(1.2, s * 0.035);
          ctx.beginPath();
          ctx.moveTo(s * 0.14, s * 0.35);
          ctx.quadraticCurveTo(s * 0.48, s * 0.18, s * 0.84, s * 0.42);
          ctx.stroke();
        }
      } else if (epoch === 2) {
        ctx.strokeStyle = rgba(pal.line, 0.34);
        ctx.lineWidth = Math.max(1, s * 0.024);
        ctx.strokeRect(0.5, 0.5, s - 1, s - 1);
      } else {
        ctx.strokeStyle = rgba(pal.line, 0.32);
        ctx.lineWidth = Math.max(1, s * 0.02);
        ctx.strokeRect(0.5, 0.5, s - 1, s - 1);
      }
    });
  }

  private closedSprite(epoch: number, epPal: EpochPal, b: Biome, v: number): HTMLCanvasElement {
    const pal = this.palOf(epPal, b);
    const cols = [pal.closed, pal.closed2, mix(pal.closed, pal.closed2, 0.5)];
    const base = cols[v % 3];
    return this.sprite(epoch, `closed:${b.id}:${v}`, (ctx, s) => {
      const gap = Math.max(1.5, s * 0.045);
      const ox = gap;
      const oy = gap;
      const w = s - gap * 2;
      if (epoch === 0) {
        // Клеточная ткань: мягкая подушечка с ободком и крошечными включениями.
        const r = w * 0.28;
        ctx.fillStyle = mix(base, '#120824', 0.32);
        roundRectPath(ctx, ox, oy, w, w, r);
        ctx.fill();
        ctx.fillStyle = base;
        roundRectPath(ctx, ox, oy, w, w * 0.92, r);
        ctx.fill();
        // Мягкий клеточный блик-мембрана сверху.
        ctx.fillStyle = mix(base, '#FFFFFF', 0.16);
        roundRectPath(ctx, ox + w * 0.1, oy + w * 0.08, w * 0.8, w * 0.44, r * 0.7);
        ctx.fill();
        // Крошечные органеллы / включения.
        const dotCol = b.id === 'acid' ? 'rgba(175,245,70,0.34)' : 'rgba(255,255,255,0.16)';
        ctx.fillStyle = dotCol;
        for (let k = 0; k < 3; k++) {
          const px = ox + w * (0.26 + ((k * 29 + v * 17) % 48) / 100);
          const py = oy + w * (0.30 + ((k * 43 + v * 23) % 46) / 100);
          ctx.beginPath();
          ctx.arc(px, py, Math.max(1.2, w * (k === 0 ? 0.075 : 0.045)), 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }
      if (epoch === 1) {
        // Одобренная песчаная плита (в стиле drawSandTile).
        const r = w * 0.16;
        ctx.fillStyle = mix(base, '#2E2012', 0.32);
        roundRectPath(ctx, ox, oy, w, w, r);
        ctx.fill();
        ctx.fillStyle = base;
        roundRectPath(ctx, ox, oy, w, w * 0.92, r);
        ctx.fill();
        ctx.fillStyle = b.id === 'trench' ? 'rgba(170,185,205,0.08)' : 'rgba(255,248,230,0.12)';
        for (let k = 0; k < 5; k++) {
          const px = ox + w * (0.18 + ((k * 37 + v * 13) % 64) / 100);
          const py = oy + w * (0.2 + ((k * 53 + v * 29) % 58) / 100);
          ctx.beginPath();
          ctx.arc(px, py, Math.max(0.8, w * 0.026), 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }
      if (epoch === 2) {
        // Плиты суши с тёмной фаской, верхним бликом и мелкими вкраплениями породы.
        const r = w * 0.18;
        ctx.fillStyle = mix(base, '#0A0806', 0.36);
        roundRectPath(ctx, ox, oy, w, w, r);
        ctx.fill();
        ctx.fillStyle = base;
        roundRectPath(ctx, ox, oy, w, w * 0.91, r);
        ctx.fill();
        ctx.fillStyle = mix(base, '#FFFFFF', 0.11);
        roundRectPath(ctx, ox + w * 0.08, oy + w * 0.07, w * 0.84, w * 0.22, r * 0.6);
        ctx.fill();
        ctx.fillStyle = rgba(mix(base, '#000000', 0.45), 0.24);
        for (let k = 0; k < 3; k++) {
          const px = ox + w * (0.24 + ((k * 31 + v * 19) % 52) / 100);
          const py = oy + w * (0.34 + ((k * 47 + v * 23) % 44) / 100);
          ctx.beginPath();
          ctx.arc(px, py, Math.max(0.9, w * (k === 0 ? 0.036 : 0.024)), 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }
      // Эпохи 3–8: чистая скошенная плитка.
      const r = w * 0.18;
      ctx.fillStyle = mix(base, '#000000', 0.3);
      roundRectPath(ctx, ox, oy, w, w, r);
      ctx.fill();
      ctx.fillStyle = mix(base, '#FFFFFF', 0.12);
      roundRectPath(ctx, ox, oy, w, w * 0.92, r);
      ctx.fill();
      ctx.fillStyle = base;
      roundRectPath(ctx, ox + w * 0.05, oy + w * 0.06, w * 0.9, w * 0.82, r * 0.8);
      ctx.fill();
    });
  }

  /** Закрытая клетка с раскраской по угрозе (режим «Альтернативный»). */
  private riskSprite(epoch: number, epPal: EpochPal, b: Biome, v: number, tier: RiskTier): HTMLCanvasElement {
    const plain = this.closedSprite(epoch, epPal, b, v);
    return this.sprite(epoch, `risk:${b.id}:${v}:${tier}`, (ctx, s) => {
      ctx.drawImage(plain, 0, 0);
      ctx.globalCompositeOperation = 'source-atop';
      paintRisk(ctx, s, tier, epoch);
    });
  }

  private wallSprite(epoch: number, epPal: EpochPal, b: Biome, mask: number): HTMLCanvasElement {
    const pal = this.palOf(epPal, b);
    return this.sprite(epoch, `wall:${b.id}:${mask}`, (ctx, s) => {
      const m = s * 0.5;
      const n = (mask & 1) !== 0;
      const e = (mask & 2) !== 0;
      const so = (mask & 4) !== 0;
      const w = (mask & 8) !== 0;

      const strokeBranches = (width: number, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(m, m);
        ctx.lineTo(m + 0.01, m);
        if (n) { ctx.moveTo(m, m); ctx.lineTo(m, 0); }
        if (e) { ctx.moveTo(m, m); ctx.lineTo(s, m); }
        if (so) { ctx.moveTo(m, m); ctx.lineTo(m, s); }
        if (w) { ctx.moveTo(m, m); ctx.lineTo(0, m); }
        ctx.stroke();
      };

      if (b.walls === 'membrane' || epoch === 0) {
        // Органические мембраны: тёмная межклеточная подложка + двойная липидная стенка.
        ctx.fillStyle = mix(pal.bg, '#090414', 0.45);
        ctx.fillRect(0, 0, s, s);
        strokeBranches(s * 0.72, mix(pal.wall, '#2D144D', 0.62));
        strokeBranches(s * 0.50, pal.wall);
        strokeBranches(s * 0.22, mix(pal.wall, '#F2DCFF', 0.45));
        // Белковый узелок на стыке.
        ctx.fillStyle = mix(pal.wall, '#FFFFFF', 0.35);
        ctx.beginPath();
        ctx.arc(m, m, s * 0.09, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      if (b.walls === 'coral' || epoch === 1) {
        // Коралловый риф: сплошное тёмное скальное основание + коралловые гребни и полипы.
        ctx.fillStyle = '#12101A';
        ctx.fillRect(0, 0, s, s);
        strokeBranches(s * 0.86, '#271A29');
        strokeBranches(s * 0.64, mix(pal.wall, '#471E20', 0.38));
        strokeBranches(s * 0.44, pal.wall);
        // Органические наросты-ветви вдоль рёбер, чтобы риф читался как живой коралл.
        const drawLobe = (lx: number, ly: number, lr: number, col: string) => {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(s * lx, s * ly, s * lr, 0, Math.PI * 2);
          ctx.fill();
        };
        const darkCoral = mix(pal.wall, '#471E20', 0.35);
        const hiCoral = mix(pal.wall, '#FFD4C9', 0.30);
        if (n) { drawLobe(0.32, 0.22, 0.13, darkCoral); drawLobe(0.68, 0.16, 0.11, pal.wall); }
        if (e) { drawLobe(0.78, 0.30, 0.12, pal.wall); drawLobe(0.84, 0.68, 0.11, darkCoral); }
        if (so) { drawLobe(0.34, 0.80, 0.12, pal.wall); drawLobe(0.66, 0.76, 0.13, darkCoral); }
        if (w) { drawLobe(0.18, 0.34, 0.12, darkCoral); drawLobe(0.24, 0.68, 0.11, pal.wall); }
        drawLobe(0.50, 0.50, 0.22, pal.wall);
        drawLobe(0.46, 0.44, 0.12, hiCoral);
        drawLobe(0.64, 0.58, 0.085, hiCoral);
        ctx.fillStyle = 'rgba(30,12,16,0.38)';
        ctx.beginPath();
        ctx.arc(m - s * 0.05, m - s * 0.04, s * 0.042, 0, Math.PI * 2);
        ctx.arc(m + s * 0.08, m + s * 0.05, s * 0.032, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      if (b.walls === 'rock' || b.walls === 'roots' || epoch === 2) {
        // Связанные валуны, вулканические глыбы и мшистые корни суши.
        ctx.fillStyle = mix(pal.bg, '#040404', 0.42);
        ctx.fillRect(0, 0, s, s);
        strokeBranches(s * 0.80, mix(pal.wall, '#080808', 0.48));
        strokeBranches(s * 0.58, pal.wall);
        const lobe = (lx: number, ly: number, lr: number, col: string) => {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(s * lx, s * ly, s * lr, 0, Math.PI * 2);
          ctx.fill();
        };
        const darkRock = mix(pal.wall, '#080808', 0.36);
        const hiRock = mix(pal.wall, '#FFFFFF', 0.16);
        const accent = pal.wallAccent ?? mix(pal.wall, '#1A1410', 0.36);
        if (n) { lobe(0.28, 0.22, 0.14, darkRock); lobe(0.70, 0.18, 0.12, pal.wall); }
        if (e) { lobe(0.80, 0.28, 0.13, pal.wall); lobe(0.82, 0.72, 0.12, darkRock); }
        if (so) { lobe(0.32, 0.80, 0.13, pal.wall); lobe(0.68, 0.76, 0.14, darkRock); }
        if (w) { lobe(0.20, 0.32, 0.13, darkRock); lobe(0.24, 0.70, 0.12, pal.wall); }
        lobe(0.46, 0.54, 0.24, darkRock);
        lobe(0.50, 0.48, 0.23, pal.wall);
        lobe(0.42, 0.42, 0.12, hiRock);
        lobe(0.64, 0.56, 0.11, accent);
        return;
      }

      // Прочие эпохи: каменный барьер.
      ctx.fillStyle = mix(pal.bg, '#000000', 0.45);
      ctx.fillRect(0, 0, s, s);
      strokeBranches(s * 0.72, mix(pal.wall, '#000000', 0.35));
      strokeBranches(s * 0.52, pal.wall);
    });
  }

  // ---------- основной кадр ----------

  draw(run: Run, now: number, dt: number): void {
    // Смерть: мир замирает на мгновение взрыва.
    const deadFor = run.state === 'dead' && this.deathAt >= 0 ? now - this.deathAt : -1;
    if (deadFor >= 0 && deadFor < HITSTOP_MS && !this.reduce) now = this.deathAt;
    const A = run.level?.alt;
    this.chargeNeed = this.alt && A ? A.rules.xpNeed : 0;
    if (A && now >= this.chargeHoldUntil) {
      // Полная — пока бонус не сработал, потом плавно в начало.
      const want = A.events ? A.rules.xpNeed : A.xp;
      this.charge += (want - this.charge) * (1 - Math.exp(-dt / (want < this.charge ? 260 : 140)));
    }
    const ctx = this.ctx;
    const w = run.world;
    const ep = EPOCHS[Math.min(run.epoch, EPOCHS.length - 1)];

    // Сквозное поле: змейку перенесли на другую сторону — переносим и прошлые позиции, чтобы движение было плавным.
    if (run.shiftSeq !== this.shiftSeq) {
      this.shiftSeq = run.shiftSeq;
      const { x: ox, y: oy } = run.lastShift;
      for (const arr of [this.prev, this.last]) for (const q of arr) {
        q.x += ox;
        q.y += oy;
      }
      if (this.last[0]) this.lastHead = key(this.last[0].x, this.last[0].y);
    }
    // Интерполяция змейки между тиками.
    const hk = key(run.head.x, run.head.y);
    if (hk !== this.lastHead) {
      this.prev = this.last;
      this.last = run.snake.map((p) => ({ ...p }));
      this.lastHead = hk;
    } else if (this.last.length !== run.snake.length) {
      this.last = run.snake.map((p) => ({ ...p }));
    }
    // Упёрлась или остановилась: ход закончен там, где змейка есть, без отката на клетку назад.
    if (run.state === 'ready') this.prev = this.last;
    const tune = loadTune();
    // Уровень кампании: корка, ворота и сущности (src/camp/level-world.ts).
    const lw = run.world as typeof run.world & {
      isCrust?: (x: number, y: number) => boolean;
      isDoor?: (x: number, y: number) => boolean;
      itemMap?: Map<number, { at: number; kind: string; to?: number }>;
      keyOf?: (i: number) => number;
    };
    const dying =run.state === 'dead' && this.deathAt >= 0 && !!run.level;
    // Смерть: змейка стоит там, где была (без рывка на клетку назад).
    const p = dying ? 1 : run.tickProgress;
    let segs = this.last.map((s, i) => {
      const a = this.prev[i] ?? s;
      if (Math.abs(a.x - s.x) > 1 || Math.abs(a.y - s.y) > 1) return { x: s.x, y: s.y };
      return { x: a.x + (s.x - a.x) * p, y: a.y + (s.y - a.y) * p };
    });
    const [ddx, ddy] = DXY[run.dir];
    const lunge = this.alt?.lunge(now) ?? 0;
    if (lunge && segs[0]) segs[0] = { x: segs[0].x + ddx * lunge, y: segs[0].y + ddy * lunge };
    // Камера следит за головой без пружины поедания, иначе дёргается всё поле.
    const camHead = segs[0];
    // Поедание: замах, бросок на еду, затухающая пружина по телу — вдоль локальной касательной (и на повороте).
    if (this.alt?.eatOffset && run.state !== 'dead') {
      const src = segs;
      segs = src.map((q, i) => {
        const j = this.alt!.eatOffset!(now, i);
        if (!j) return q;
        let tx = ddx;
        let ty = ddy;
        if (i > 0) {
          const ex = src[i - 1].x - q.x;
          const ey = src[i - 1].y - q.y;
          const len = Math.hypot(ex, ey);
          if (len > 1e-3 && len < 1.6) {
            tx = ex / len;
            ty = ey / len;
          }
        }
        return { x: q.x + tx * j, y: q.y + ty * j };
      });
    }
    // Смерть на мине — любая причина, кроме своего хвоста и событий (угорь, щупальце, иглы).
    const mineDeath = dying && run.deathCell >= 0 && !['себя', 'угорь', 'щупальце', 'иглы'].includes(run.deathCause);
    const dt0 = deadFor;
    if (now < (this.alt?.holdUntil ?? -1e9) && this.held.length > segs.length && !dying) {
      const body = segs.slice();
      for (let i = body.length; i < this.held.length; i++) {
        const lead = body[i - 1];
        const old = this.held[i];
        const d = Math.hypot(old.x - lead.x, old.y - lead.y);
        const k = d > 1 && d < 3 ? 1 / d : 1;
        body.push({ x: lead.x + (old.x - lead.x) * k, y: lead.y + (old.y - lead.y) * k });
      }
      segs = body;
    }
    this.held = segs;
    if (this.alt?.squeeze && !dying) segs = segs.map((q) => this.alt!.squeeze!(now, q));
    if (mineDeath) segs = recoil(segs, ddx, ddy, this.reduce ? 2000 : dt0);
    else if (dying && segs[0]) {
      // Свой хвост: голова въезжает в него.
      const k = Math.min(1, dt0 / 80);
      segs[0] = { x: segs[0].x + ddx * 0.45 * k, y: segs[0].y + ddy * 0.45 * k };
    }
    const head = segs[0] ?? run.head;
    const aim = dying ? head : (camHead ?? head);

    // Камера: за головой с упреждением.
    const tx = aim.x + 0.5 + ddx * 1.5;
    const ty = aim.y + 0.5 + ddy * 1.5;
    const k = 1 - Math.pow(0.002, dt / 1000);
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * k;
    const wantZoom = run.clock < run.zoomUntil || run.clock < run.beaconUntil ? 0.5 : 1;
    this.zoom += (wantZoom - this.zoom) * (1 - Math.pow(0.02, dt / 1000));

    const W = this.W;
    const H = this.H;
    const ff = this.fixedField;
    if (ff) {
      this.camX = ff.w / 2;
      this.camY = ff.h / 2;
    }
    const c = ff ? Math.min(W / (ff.w + 0.7), H / (ff.h + 0.7)) : this.baseCell * this.zoom;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const centerBiome = w.biomeAt(Math.round(this.camX), Math.round(this.camY));
    ctx.fillStyle = this.palOf(ep.pal, centerBiome).bg;
    ctx.fillRect(0, 0, W, H);
    const shake = this.alt?.shake(now);
    if (shake) ctx.translate(shake.x * c, shake.y * c);
    if (mineDeath && !this.reduce) {
      // Ударная тряска: сразу полный размах.
      const q = Math.max(0, 1 - Math.max(0, dt0 - HITSTOP_MS) / 340);
      const a = c * 0.26 * q * q;
      if (a > 0) ctx.translate(dt0 < HITSTOP_MS ? a * 0.8 : Math.sin(dt0 / 17) * a, dt0 < HITSTOP_MS ? -a * 0.5 : Math.cos(dt0 / 13) * a);
    }

    const sx = (x: number) => W / 2 + (x - this.camX) * c;
    const sy = (y: number) => H / 2 + (y - this.camY) * c;
    const x0 = Math.floor(this.camX - W / 2 / c) - 1;
    const x1 = Math.ceil(this.camX + W / 2 / c) + 1;
    const y0 = Math.floor(this.camY - H / 2 / c) - 1;
    const y1 = Math.ceil(this.camY + H / 2 / c) + 1;

    if (run.has('sniff') && now - this.sniffAt > 300) {
      this.sniffAt = now;
      this.sniff = w.solveLocal(run.head.x, run.head.y, 9).mines;
    }

    const dead = run.state === 'dead';
    const puffActive = run.diceWarn?.kind === 'puff' || run.spikes.size > 0;
    const visible = puffActive ? new Set(run.puffMines) : new Set<number>();
    const glades = w.gladesNear(this.camX, this.camY, Math.max(W, H) / c);

    // Проход 1: тайлы (открытая плазма/вода, закрытые клетки, связанные стены),
    // собираем цифры и видимые мины/метки, чтобы рисовать их поверх тьмы без смены шрифта.
    const nums: { x: number; y: number; n: number; k: number }[] = [];
    const mines: { px: number; py: number; angry: boolean }[] = [];
    const alt = this.alt;
    const sniffs: { px: number; py: number }[] = [];
    let hasDark = false;
    const darkCells: { px: number; py: number; a: number }[] = [];

    const wallStyle: 'none' | 'old' | 'broth' = alt ? (tune.brothWalls ? 'broth' : 'old') : 'none';
    if (wallStyle === 'old' && tune.fillCorners) {
      // Сплошной массив: заливаем зазоры и уголки между соседними стенами, у прокопанного края остаются круглыми.
      const shut = (ax: number, ay: number) => !w.isOpen(ax, ay) && !w.isWall(ax, ay);
      const g = c * 0.045;
      const r = c * 0.255;
      const mass = new Path2D();
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (!shut(x, y)) continue;
          const px = sx(x);
          const py = sy(y);
          mass.roundRect(px + g, py + g, c - 2 * g, c - 2 * g, r);
          if (shut(x + 1, y)) mass.rect(px + c - g - r, py + g, 2 * (g + r), c - 2 * g);
          if (shut(x, y + 1)) mass.rect(px + g, py + c - g - r, c - 2 * g, 2 * (g + r));
          if (shut(x + 1, y) && shut(x, y + 1) && shut(x + 1, y + 1)) mass.rect(px + c - g - r, py + c - g - r, 2 * (g + r), 2 * (g + r));
        }
      }
      ctx.fillStyle = mix(this.palOf(ep.pal, centerBiome).closed, this.palOf(ep.pal, centerBiome).closed2, 0.5);
      ctx.fill(mass, 'nonzero');
    }

    for (let y = y0; y <= y1; y++) {
      const py = sy(y);
      for (let x = x0; x <= x1; x++) {
        const px = sx(x);
        const { b, next, t } = w.biomeMix(x, y);
        const dw = (b.dark ? 1 - t : 0) + (next.dark ? t : 0);
        if (dw > 0.01) {
          hasDark = true;
          darkCells.push({ px, py, a: dw });
        }

        if (w.isWall(x, y)) {
          let mask = 0;
          if (w.isWall(x, y - 1)) mask |= 1;
          if (w.isWall(x + 1, y)) mask |= 2;
          if (w.isWall(x, y + 1)) mask |= 4;
          if (w.isWall(x - 1, y)) mask |= 8;
          ctx.drawImage(this.wallSprite(run.epoch, ep.pal, b, mask), px, py, c + 0.6, c + 0.6);
          if (lw.isCrust?.(x, y)) drawCrust(ctx, px, py, c);
          else if (lw.isDoor?.(x, y)) drawDoor(ctx, px, py, c);
          continue;
        }

        if (!w.isOpen(x, y)) {
          const v = Math.floor(hash(w.seed, x, y, 40) * 3);
          const mk = w.k(x, y);
          const tier = alt?.tier(mk, now);
          if (wallStyle === 'broth') {
            // «Бульон»: все закрытые клетки рисуются одним проходом после цикла (src/alt/broth.ts).
          } else {
            if (wallStyle === 'old') {
              // «Старые» с перемычками: соседние закрытые клетки срастаются.
              const shut = (ax: number, ay: number) => !w.isOpen(ax, ay) && !w.isWall(ax, ay);
              ctx.fillStyle = this.palOf(ep.pal, b).closed;
              if (shut(x + 1, y)) ctx.fillRect(px + c * 0.6, py + c * 0.2, c * 0.8, c * 0.56);
              if (shut(x, y + 1)) ctx.fillRect(px + c * 0.2, py + c * 0.6, c * 0.6, c * 0.8);
            }
            const sprite = tier ? this.riskSprite(run.epoch, ep.pal, b, v, tier) : this.closedSprite(run.epoch, ep.pal, b, v);
            const r = wallStyle === 'old' && tier ? RISK[tier] ?? 0 : 0;
            if (r > 0.1 && !this.reduce && !this.lite) {
              // Трещины трясутся и пульсируют — у каждой клетки свой такт: «возня то тут, то там».
              const hz = 1.5 + 4 * hash(w.seed, x, y, 77);
              const ph = hash(w.seed, x, y, 78) * 6.283;
              const burst = Math.max(0, Math.sin((now / 1000) * (0.4 + hash(w.seed, x, y, 79) * 0.6) * 6.283 + ph));
              const jx = Math.sin((now / 1000) * hz * 6.283 + ph) * c * 0.055 * r * burst;
              const jy = Math.cos((now / 1000) * hz * 5.1 + ph) * c * 0.04 * r * burst;
              const k = 1 + 0.06 * r * burst * Math.sin((now / 1000) * hz * 3.1 + ph);
              ctx.drawImage(sprite, px + jx + (c - c * k) / 2, py + jy + (c - c * k) / 2, c * k, c * k);
            } else ctx.drawImage(sprite, px, py, c, c);
          }
          if (t > 0.02 && next.id !== b.id) {
            ctx.globalAlpha = t;
            ctx.drawImage(this.closedSprite(run.epoch, ep.pal, next, v), px, py, c, c);
            ctx.globalAlpha = 1;
          }
          if (alt?.isFound(mk)) continue; // вычисленные мины рисует слой режима
          if (w.isMine(x, y) && (dead || visible.has(mk) || w.exposed.has(mk) || (w.gladeAt(x, y)?.nest.includes(mk) ?? false))) {
            mines.push({ px: px + c / 2, py: py + c / 2, angry: visible.has(mk) || dead });
          } else if (this.sniff.has(mk)) {
            sniffs.push({ px, py });
          }
          continue;
        }

        ctx.drawImage(this.openSprite(run.epoch, ep.pal, b), px, py, c + 0.5, c + 0.5);
        if (t > 0.02 && next.id !== b.id) {
          ctx.globalAlpha = t;
          ctx.drawImage(this.openSprite(run.epoch, ep.pal, next), px, py, c + 0.5, c + 0.5);
          ctx.globalAlpha = 1;
        }
        const n = w.number(x, y);
        if (n > 0) nums.push({ x: px + c / 2, y: py + c / 2 + 1, n, k: w.k(x, y) });
      }
    }

    if (wallStyle === 'broth') {
      this.broth.draw({
        ctx, x0, y0, x1, y1, sx, sy, c, now, dpr: this.dpr,
        closed: (ax, ay) => !w.isOpen(ax, ay) && !w.isWall(ax, ay),
        risk: (ax, ay) => {
          const tr = alt?.tier(w.k(ax, ay), now);
          return tr ? (RISK[tr] === 0 ? 0 : 0.15 + 0.85 * (RISK[tr] ?? 0)) : 0.15;
        },
        base: this.palOf(ep.pal, centerBiome).closed,
        still: this.reduce || this.lite,
      });
    }

    const altDraw: AltDraw | null = alt && {
      ctx, sx, sy, c, now, epoch: run.epoch, camX: this.camX, camY: this.camY,
      headX: sx(head.x + 0.5), headY: sy(head.y + 0.5), headAng: Math.atan2(ddy, ddx),
      wallColor: wallStyle === 'broth' ? brothWallColor(this.palOf(ep.pal, centerBiome).closed) : this.palOf(ep.pal, centerBiome).closed,
      bodyColor: skinById(run.skin)?.pal?.body ?? ep.pal.body,
      snakePal: this.chargePal({ open: ep.pal.open, body: skinById(run.skin)?.pal?.body ?? ep.pal.body, head: skinById(run.skin)?.pal?.head ?? ep.pal.head }, now),
      plainLook: (skinById(run.skin)?.look ?? 'base') !== 'base' || this.dizzy || run.state === 'dead',
      scared: !!run.diceWarn || run.spikes.size > 0,
      mineColor: ep.pal.mine,
      mine: (x, y, angry) => this.drawMine(run.epoch, x, y, c, now, angry),
    };
    if (alt && altDraw) alt.under(altDraw);

    // Проход 2: змейка рисуется до затемнения впадины (голова в световом пятне остаётся яркой, дальний хвост уходит в тень).
    const nearDanger = !!run.diceWarn || run.spikes.size > 0;
    // Сквозное поле: змейка видна и в соседних копиях поля (бесшовный тор).
    const per = w.period;
    if (per) {
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (!ox && !oy) continue;
          const sh = segs.map((q) => ({ x: q.x + ox * per.w, y: q.y + oy * per.h }));
          if (!sh.some((q) => sx(q.x) > -c * 2 && sx(q.x) < W + c * 2 && sy(q.y) > -c * 2 && sy(q.y) < H + c * 2)) continue;
          this.drawSnake(run, sh, sx, sy, c, now, ep.pal, nearDanger);
        }
      }
    }
    this.drawSnake(run, segs, sx, sy, c, now, ep.pal, nearDanger);

    // Проход 3: тьма «Тёмной впадины» — плавная, свет около головы и светящихся полян.
    if (hasDark) {
      this.drawTrenchDarkness(ctx, darkCells, c, sx(head.x + 0.5), sy(head.y + 0.5), glades, w.visited, w.claimed, sx, sy);
    }

    // Проход 4: цифры — всегда чёткие и читаемые даже во впадине.
    if (nums.length) {
      const fs = Math.max(10, Math.round(c * 0.5));
      ctx.font = `800 ${fs}px "Unbounded", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let lastCol = '';
      // Ручка «Тусклость цифр»: прозрачнее и ближе к серому.
      const dim = alt ? tune.dimNumbers : 0;
      ctx.globalAlpha = (alt?.numAlpha ?? 1) * (1 - 0.55 * dim);
      // Под змейкой цифры не рисуем — иначе они ложатся на тело и голову.
      const occ = new Set(segs.map((p) => w.k(Math.round(p.x), Math.round(p.y))));
      for (const k of run.occupancy()) occ.add(k);
      for (const item of nums) {
        if (occ.has(item.k)) continue;
        const col = dim ? mix(ep.pal.num[item.n], '#A8AEBE', Math.min(1, dim * 1.1)) : ep.pal.num[item.n];
        if (col !== lastCol) {
          ctx.fillStyle = col;
          lastCol = col;
        }
        ctx.fillText(String(item.n), item.x, item.y);
      }
      ctx.globalAlpha = 1;
    }

    // Проход 5: мягкое цветное свечение полян и векторные иконки.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const g of glades) {
      if (g.type === 'start' || w.claimed.has(g.id)) continue;
      const col = GLADE_INFO[g.type].color;
      const pulse = 0.78 + 0.22 * Math.sin(now / 600 + g.x);
      const R = (g.r + run.cfg.glowRadius) * c;
      const gx = sx(g.x + 0.5);
      const gy = sy(g.y + 0.5);
      const gr = ctx.createRadialGradient(gx, gy, c * 0.3, gx, gy, R);
      const peak = (w.visited.has(g.id) ? 0.14 : 0.36) * pulse;
      gr.addColorStop(0, rgba(col, peak));
      gr.addColorStop(0.45, rgba(col, peak * 0.42));
      gr.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = gr;
      ctx.fillRect(gx - R, gy - R, R * 2, R * 2);
    }
    ctx.restore();

    for (const g of glades) {
      if (g.type === 'start' || w.claimed.has(g.id)) continue;
      const info = GLADE_INFO[g.type];
      const gx = sx(g.x + 0.5);
      const gy = sy(g.y + 0.5) + Math.sin(now / 480 + g.x) * c * 0.04;
      ctx.fillStyle = rgba(info.color, 0.18);
      ctx.beginPath();
      ctx.arc(gx, gy, c * 0.54, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(info.color, 0.65);
      ctx.lineWidth = Math.max(1.4, c * 0.05);
      ctx.stroke();
      drawGladeIcon(ctx, g.type, gx, gy, c * 0.62, now);
    }

    // Проход 6: мины, метки «чуткого носа», предупреждения кубика и иглы.
    const boomKey = mineDeath ? run.deathCell : -1;
    for (const m of mines) {
      if (boomKey >= 0) {
        const q = w.near(boomKey, this.camX - 0.5, this.camY - 0.5);
        if (Math.hypot(sx(q.x + 0.5) - m.px, sy(q.y + 0.5) - m.py) < 1) continue;
      }
      // Эпоха 0 в «Альтернативном»: открытые мины — нарисованные мобы-вирусы.
      const sd = Math.floor(hash(17, Math.round(m.px), Math.round(m.py), 9) * 1000);
      if (!(alt && run.epoch === 0 && drawMobSprite(ctx, m.px, m.py, c, mobVariant(sd), 5000, m.angry ? 0.8 : 0, now, sd, this.reduce))) this.drawMine(run.epoch, m.px, m.py, c, now, m.angry);
    }
    for (const sf of sniffs) {
      ctx.fillStyle = rgba(ep.pal.mine, 0.92);
      ctx.beginPath();
      ctx.moveTo(sf.px + c * 0.5, sf.py + c * 0.16);
      ctx.lineTo(sf.px + c * 0.64, sf.py + c * 0.42);
      ctx.lineTo(sf.px + c * 0.36, sf.py + c * 0.42);
      ctx.closePath();
      ctx.fill();
    }

    if (alt && altDraw) alt.over(altDraw);

    const warn = run.diceWarn;
    if (warn) {
      const a = 0.24 + 0.18 * Math.sin(now / 90);
      ctx.fillStyle = `rgba(255,107,94,${a})`;
      ctx.strokeStyle = 'rgba(255,107,94,0.8)';
      ctx.lineWidth = Math.max(1.5, c * 0.05);
      for (const k2 of warn.cells) {
        const q = w.near(k2, this.camX - 0.5, this.camY - 0.5);
        const wx = sx(q.x);
        const wy = sy(q.y);
        ctx.fillRect(wx, wy, c, c);
        ctx.strokeRect(wx + 1, wy + 1, c - 2, c - 2);
      }
    }
    if (run.spikes.size) {
      for (const k2 of run.spikes) {
        const q = w.near(k2, this.camX - 0.5, this.camY - 0.5);
        const x = sx(q.x);
        const y = sy(q.y);
        if (run.epoch === 1) drawSpikeTips(ctx, x, y, c, 0.95);
        else {
          ctx.fillStyle = '#FF6B5E';
          const cx = x + c / 2;
          const cy = y + c / 2;
          for (let i = 0; i < 6; i++) {
            const an = (i / 6) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(an - 0.18) * c * 0.14, cy + Math.sin(an - 0.18) * c * 0.14);
            ctx.lineTo(cx + Math.cos(an) * c * 0.36, cy + Math.sin(an) * c * 0.36);
            ctx.lineTo(cx + Math.cos(an + 0.18) * c * 0.14, cy + Math.sin(an + 0.18) * c * 0.14);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
    }

    // Лоцман: светящаяся тропа безопасных клеток впереди.
    if (run.pilot && run.clock < run.pilot.until) {
      const fade = Math.min(1, (run.pilot.until - run.clock) / 600);
      run.pilot.cells.forEach((k2, i) => {
        const q = w.near(k2, this.camX - 0.5, this.camY - 0.5);
        const px = sx(q.x + 0.5);
        const py = sy(q.y + 0.5) + Math.sin(now / 220 + i) * c * 0.05;
        const a = fade * (0.55 + 0.35 * Math.sin(now / 260 - i * 0.7));
        const gl = ctx.createRadialGradient(px, py, 0, px, py, c * 0.5);
        gl.addColorStop(0, `rgba(127,224,224,${0.55 * a})`);
        gl.addColorStop(1, 'rgba(127,224,224,0)');
        ctx.fillStyle = gl;
        ctx.fillRect(px - c * 0.5, py - c * 0.5, c, c);
        // Маленькая рыбка-лоцман: тельце и хвостик.
        ctx.fillStyle = `rgba(196,250,240,${a})`;
        ctx.beginPath();
        ctx.ellipse(px, py, c * 0.13, c * 0.07, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(px - c * 0.11, py);
        ctx.lineTo(px - c * 0.22, py - c * 0.07);
        ctx.lineTo(px - c * 0.22, py + c * 0.07);
        ctx.closePath();
        ctx.fill();
      });
    }
    // Щупальца: фиолетовые извивающиеся стенки (непроходимы, пока не уйдут).
    if (run.tentacle && run.clock < run.tentacle.until) {
      const left = run.tentacle.until - run.clock;
      const fade = Math.min(1, left / 400, (run.clock - run.tentacle.from) / 250);
      run.tentacle.cells.forEach((k2, i) => {
        const q = w.near(k2, this.camX - 0.5, this.camY - 0.5);
        const px = sx(q.x + 0.5);
        const py = sy(q.y + 0.5);
        const wob = Math.sin(now / 160 + i * 1.3) * c * 0.08;
        ctx.globalAlpha = fade;
        ctx.fillStyle = '#7A3E8C';
        ctx.beginPath();
        ctx.ellipse(px + wob, py, c * 0.42, c * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#B06BC6';
        ctx.beginPath();
        ctx.ellipse(px + wob - c * 0.08, py - c * 0.1, c * 0.2, c * 0.12, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F1D2F7';
        for (const [ox2, oy2] of [[-0.14, 0.12], [0.1, 0.16], [0.2, -0.02]]) {
          ctx.beginPath();
          ctx.arc(px + wob + ox2 * c, py + oy2 * c, c * 0.045, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      });
    }

    // Эффекты вокруг головы: пузырь-щит и свечение готовности к эволюции.
    if (run.hasBubble) {
      const hx = sx(head.x + 0.5);
      const hy = sy(head.y + 0.5);
      const left = (run.bubbleUntil - run.clock) / 1000;
      ctx.strokeStyle = `rgba(143,201,255,${left < 5 && Math.sin(now / 80) > 0 ? 0.3 : 0.85})`;
      ctx.lineWidth = Math.max(2, c * 0.07);
      ctx.beginPath();
      ctx.arc(hx, hy, c * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (run.canEvolve) {
      const hx = sx(head.x + 0.5);
      const hy = sy(head.y + 0.5);
      const g2 = ctx.createRadialGradient(hx, hy, 0, hx, hy, c * 2.2);
      g2.addColorStop(0, `rgba(255,201,120,${0.35 + 0.15 * Math.sin(now / 200)})`);
      g2.addColorStop(1, 'rgba(255,201,120,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(hx - c * 2.2, hy - c * 2.2, c * 4.4, c * 4.4);
    }

    // Проход 7: полированные маячки полян у краёв экрана.
    const R = run.clock < run.beaconUntil ? 40 : run.detectRadius;
    for (const g of ff ? [] : w.gladesNear(run.head.x, run.head.y, R)) {
      if (g.type === 'start' || w.claimed.has(g.id)) continue;
      const gx = sx(g.x + 0.5);
      const gy = sy(g.y + 0.5);
      if (gx > 0 && gx < W && gy > 0 && gy < H) continue;
      this.drawEdgeBeacon(ctx, g, gx, gy, W, H, now);
    }

    const tail = segs[segs.length - 1] ?? head;
    this.drawMolecularEvents(run, sx, sy, sx(head.x + 0.5), sy(head.y + 0.5), sx(tail.x + 0.5), sy(tail.y + 0.5), c, now);

    if (ff) {
      const fx0 = sx(0);
      const fy0 = sy(0);
      const fx1 = sx(ff.w);
      const fy1 = sy(ff.h);
      ctx.fillStyle = w.period ? 'rgba(4,8,16,0.55)' : 'rgba(4,8,16,0.35)';
      ctx.fillRect(0, 0, W, fy0);
      ctx.fillRect(0, fy1, W, H - fy1);
      ctx.fillRect(0, fy0, fx0, fy1 - fy0);
      ctx.fillRect(fx1, fy0, W - fx1, fy1 - fy0);
      ctx.strokeStyle = w.period ? 'rgba(234,242,248,0.35)' : 'rgba(234,242,248,0.18)';
      ctx.lineWidth = 1.5;
      if (w.period) ctx.setLineDash([c * 0.18, c * 0.14]);
      ctx.strokeRect(fx0, fy0, fx1 - fx0, fy1 - fy0);
      ctx.setLineDash([]);
    }

    // Экспериментальные сущности.
    if (lw.itemMap && lw.keyOf) {
      for (const it of lw.itemMap.values()) {
        const q = w.near(lw.keyOf(it.at), this.camX - 0.5, this.camY - 0.5);
        if (!drawItemSprite(ctx, it.kind, sx(q.x + 0.5), sy(q.y + 0.5), c, now, it.to ?? 0)) drawEntity(ctx, it.kind, sx(q.x + 0.5), sy(q.y + 0.5), c, now, it.to ?? 0);
      }
    }
    // Золотой плод бонуса.
    if (this.golden >= 0) {
      const q = w.near(this.golden, this.camX - 0.5, this.camY - 0.5);
      drawGolden(ctx, sx(q.x + 0.5), sy(q.y + 0.5), c, now);
    }
    // «Уровень выше» за бонус: змейка вспыхивает.
    const lu = (now - this.levelUpAt) / 1400;
    if (lu > 0 && lu < 1) drawLevelUp(ctx, segs.map((q) => ({ x: sx(q.x + 0.5), y: sy(q.y + 0.5) })), c, lu, this.levelUpTier, now);
    // Сцена смерти: что именно убило змейку.
    if (dying && run.deathCell >= 0) {
      const q = w.near(run.deathCell, this.camX - 0.5, this.camY - 0.5);
      const dx = sx(q.x + 0.5);
      const dy = sy(q.y + 0.5);
      if (mineDeath) {
        const sd = Math.floor(hash(w.seed, q.x, q.y, 7) * 1000);
        const body = skinById(run.skin)?.pal?.body ?? ep.pal.body;
        drawBlast(ctx, dx, dy, c, dt0, sd, boomFrame);
        drawHurtDrops(ctx, sx(head.x + 0.5), sy(head.y + 0.5), c, dt0, body, Math.atan2(ddy, ddx));
        // Белая вспышка на весь экран в первый кадр, потом красный отсвет.
        const white = this.reduce ? 0 : dt0 < 45 ? 0.7 : Math.max(0, 0.4 * (1 - (dt0 - 45) / 90));
        ctx.fillStyle = `rgba(255,70,50,${Math.max(0, 0.3 * (1 - dt0 / 600))})`;
        ctx.fillRect(-c, -c, W + 2 * c, H + 2 * c);
        if (white > 0) {
          ctx.fillStyle = `rgba(255,250,235,${white})`;
          ctx.fillRect(-c, -c, W + 2 * c, H + 2 * c);
          // Взрыв виден и сквозь вспышку.
          if (dt0 < HITSTOP_MS) drawBlast(ctx, dx, dy, c, dt0, sd, boomFrame);
        }
      } else if (run.deathCause === 'себя') drawSelfBite(ctx, dx, dy, c, dt0, W, H);
      else drawDeathRing(ctx, dx, dy, c, dt0);
    }

    this.overlay?.({
      ctx, sx, sy, c, W, H, now, epoch: run.epoch,
      // Подсказки («Опасность! Сверни» и т. п.) показывают того же моба, что и поле.
      drawMine: (x, y, angry) => {
        // Подсказка не рисуется там, где мины уже нет или уже лежит змейка.
        const hk = w.k(x, y);
        if (!w.isMine(x, y) || run.snake.some((q) => w.k(q.x, q.y) === hk)) return;
        if (!(alt && run.epoch === 0 && drawMobSprite(ctx, sx(x + 0.5), sy(y + 0.5), c, mobVariant(0), 5000, angry ? 0.8 : 0, now, x * 31 + y, this.reduce))) this.drawMine(run.epoch, sx(x + 0.5), sy(y + 0.5), c, now, angry);
      },
    });

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,107,94,${this.flash * 0.35})`;
      ctx.fillRect(0, 0, W, H);
      this.flash = Math.max(0, this.flash - dt / 600);
    }
  }

  private drawTrenchDarkness(
    ctx: CanvasRenderingContext2D,
    darkCells: { px: number; py: number; a: number }[],
    c: number,
    hx: number,
    hy: number,
    glades: Glade[],
    visited: Set<string>,
    claimed: Set<string>,
    sx: (x: number) => number,
    sy: (y: number) => number,
  ): void {
    const scale = 0.25;
    const lw = Math.max(16, Math.ceil(this.W * scale));
    const lh = Math.max(16, Math.ceil(this.H * scale));
    if (!this.darkCanvas || this.darkCanvas.width !== lw || this.darkCanvas.height !== lh) {
      this.darkCanvas = document.createElement('canvas');
      this.darkCanvas.width = lw;
      this.darkCanvas.height = lh;
    }
    const dctx = this.darkCanvas.getContext('2d')!;
    dctx.setTransform(scale, 0, 0, scale, 0, 0);
    dctx.globalCompositeOperation = 'source-over';
    dctx.clearRect(0, 0, this.W, this.H);

    // Плавная тьма только на клетках впадины (~78% затемнения => ~22% видимости).
    for (const dc of darkCells) {
      dctx.fillStyle = `rgba(2,6,14,${0.80 * dc.a})`;
      dctx.fillRect(dc.px - 0.5, dc.py - 0.5, c + 1, c + 1);
    }

    dctx.globalCompositeOperation = 'destination-out';
    const cutLight = (lx: number, ly: number, r: number) => {
      const gr = dctx.createRadialGradient(lx, ly, r * 0.25, lx, ly, r);
      gr.addColorStop(0, 'rgba(0,0,0,1)');
      gr.addColorStop(0.55, 'rgba(0,0,0,0.62)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      dctx.fillStyle = gr;
      dctx.beginPath();
      dctx.arc(lx, ly, r, 0, Math.PI * 2);
      dctx.fill();
    };

    cutLight(hx, hy, c * this.darkRadius);
    for (const g of glades) {
      if (g.type === 'start' || claimed.has(g.id) || visited.has(g.id)) continue;
      cutLight(sx(g.x + 0.5), sy(g.y + 0.5), (g.r + 1.8) * c);
    }

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.darkCanvas, 0, 0, this.W, this.H);
    ctx.restore();
  }

  private drawEdgeBeacon(
    ctx: CanvasRenderingContext2D,
    g: Glade,
    gx: number,
    gy: number,
    W: number,
    H: number,
    now: number,
  ): void {
    const ang = Math.atan2(gy - H / 2, gx - W / 2);
    const kx2 = Math.cos(ang);
    const ky2 = Math.sin(ang);
    const padX = Math.min(22, W * 0.08);
    const padTop = Math.min(22, H * 0.08);
    const padBot = Math.min(22, H * 0.08);
    const cx0 = W / 2;
    const cy0 = H / 2;
    const tx = kx2 > 0 ? (W - padX - cx0) / kx2 : kx2 < 0 ? (padX - cx0) / kx2 : 1e6;
    const ty = ky2 > 0 ? (H - padBot - cy0) / ky2 : ky2 < 0 ? (padTop - cy0) / ky2 : 1e6;
    const s = Math.min(Math.abs(tx), Math.abs(ty));
    const bx = cx0 + kx2 * s;
    const by = cy0 + ky2 * s;

    if (g.type === 'start') return;
    const info = GLADE_INFO[g.type];
    const pulse = 0.85 + 0.15 * Math.sin(now / 450 + g.x);
    ctx.save();
    ctx.translate(bx, by);

    // Мягкое внешнее свечение маячка.
    const halo = ctx.createRadialGradient(0, 0, 8, 0, 0, 24);
    halo.addColorStop(0, rgba(info.color, 0.34 * pulse));
    halo.addColorStop(1, rgba(info.color, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();

    // Направленная каплевидная основа.
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(7,15,28,0.88)';
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0.42, Math.PI * 2 - 0.42);
    ctx.lineTo(23, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    drawGladeIcon(ctx, g.type, 0, 0, 14, now);
    ctx.restore();
  }

  /** Вариант «оттенок»: тело перекрашивается по числу набранных ягод. */
  private chargePal<T extends { body: string; head: string }>(pal: T, now: number): T {
    if (!this.chargeNeed || loadTune().bonusShow !== 'hue' || this.charge < 0.02) return pal;
    return { ...pal, body: chargeColor(pal.body, this.charge, this.chargeNeed, now), head: chargeColor(pal.head, this.charge, this.chargeNeed, now) };
  }

  drawMine(epoch: number, x: number, y: number, c: number, now: number, angry: boolean): void {
    const ctx = this.ctx;
    // Крупнее клетки, пульсирует и светится красным: видно и страшно.
    const beat = this.reduce ? 0 : heartbeat(now + x * 7 + y * 3, angry ? 520 : 1100);
    drawMineAura(ctx, x, y, c * loadTune().mineScale, beat);
    c *= loadTune().mineScale * (1 + 0.12 * beat);
    if (epoch === 1) {
      drawFugu(ctx, x, y, c, angry ? 'puffed' : 'calm', 1, now);
      return;
    }
    if (epoch === 0) {
      // Вирус: шестигранный капсид с острыми шипами и злым прищуром.
      const r = c * (angry ? 0.27 : 0.24);
      const col = EPOCHS[0].pal.mine;
      const rot = now / 3200;
      const spikes = 8;
      ctx.save();
      ctx.translate(x, y);
      // Шипы с острыми коронками.
      ctx.fillStyle = col;
      for (let i = 0; i < spikes; i++) {
        const a = rot + (i / spikes) * Math.PI * 2;
        const len = r * (angry ? 1.72 : 1.56);
        const w = 0.18;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - w) * r * 0.78, Math.sin(a - w) * r * 0.78);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.lineTo(Math.cos(a + w) * r * 0.78, Math.sin(a + w) * r * 0.78);
        ctx.closePath();
        ctx.fill();
      }
      // Шестигранный капсид.
      ctx.fillStyle = angry ? '#5A162B' : '#3C1223';
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.5, c * 0.055);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = rot + (i / 6) * Math.PI * 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Внутренний узор капсида и злобные узкие глаза.
      ctx.fillStyle = rgba(col, 0.35);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = angry ? '#FFF0EE' : '#FFD0CA';
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * r * 0.36, -r * 0.06);
        ctx.rotate(s * -0.26);
        ctx.beginPath();
        ctx.ellipse(0, 0, c * 0.05, c * (angry ? 0.024 : 0.018), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    if (epoch === 2) {
      // Яйцо-ловушка (только вскрытое состояние): раскрытый стручок с коралловыми шипами.
      const col = EPOCHS[2].pal.mine;
      const rx = c * 0.27;
      const ry = c * 0.36;
      const pulse = angry ? 1.06 + 0.08 * Math.sin(now / 110) : 1;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(pulse, pulse);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.fillStyle = 'rgba(0,0,0,0.36)';
      ctx.beginPath();
      ctx.ellipse(0, ry * 0.88, rx * 1.05, ry * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = col;
      for (const [ang, len] of [
        [-0.75, 0.40],
        [-0.28, 0.44],
        [0.28, 0.44],
        [0.75, 0.40],
      ] as const) {
        ctx.save();
        ctx.translate(0, -c * 0.08);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(-c * 0.065, 0);
        ctx.lineTo(0, -c * len);
        ctx.lineTo(c * 0.065, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = angry ? '#43191D' : '#2B191B';
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.6, c * 0.048);
      ctx.beginPath();
      ctx.ellipse(0, c * 0.05, rx * 0.96, ry * 0.84, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(0, -c * 0.05, rx * 0.52, ry * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Эпохи 3–8: колючая мина цвета эпохи.
    const col = EPOCHS[Math.min(epoch, EPOCHS.length - 1)].pal.mine;
    const r = c * 0.24;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = col;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + now / 2400;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.16) * r * 0.8, Math.sin(a - 0.16) * r * 0.8);
      ctx.lineTo(Math.cos(a) * r * 1.6, Math.sin(a) * r * 1.6);
      ctx.lineTo(Math.cos(a + 0.16) * r * 0.8, Math.sin(a + 0.16) * r * 0.8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = mix(col, '#140C10', 0.48);
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.5, c * 0.05);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawSnake(
    run: Run,
    segs: { x: number; y: number }[],
    sx: (x: number) => number,
    sy: (y: number) => number,
    c: number,
    now: number,
    pal: EpochPal,
    nearDanger: boolean,
  ): void {
    const ctx = this.ctx;
    if (!segs.length) return;
    // Облик героя: перекраска или вариант рыбы.
    const skin = skinById(run.skin);
    if (skin?.pal) pal = { ...pal, ...skin.pal };
    const pts = segs.map((s) => ({ x: sx(s.x + 0.5), y: sy(s.y + 0.5) }));
    const [dx, dy] = DXY[run.dir];
    const headAng = Math.atan2(dy, dx);
    pal = this.chargePal(pal, now);
    const show = this.chargeNeed ? loadTune().bonusShow : 'bar';
    // «Толщина»: с каждой ягодой тело полнее.
    const cb = show === 'size' ? c * (1 + 0.24 * Math.min(1, this.charge / this.chargeNeed)) : c;
    const pearls = () => {
      if (show === 'pearls' && run.state !== 'dead') drawPearls(ctx, pts, c, this.charge, this.chargeNeed, now);
    };
    const emo: CreatureEmotion = run.state === 'dead' ? 'hurt' : nearDanger ? 'scared' : run.canEvolve ? 'happy' : 'normal';

    if (run.epoch === 1) {
      const dense: { x: number; y: number }[] = [];
      for (let i = 0; i < pts.length; i++) {
        dense.push(pts[i]);
        if (i + 1 < pts.length && Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y) < c * 1.5) {
          for (let k = 1; k < 4; k++) {
            dense.push({
              x: pts[i].x + ((pts[i + 1].x - pts[i].x) * k) / 4,
              y: pts[i].y + ((pts[i + 1].y - pts[i].y) * k) / 4,
            });
          }
        }
      }
      if (dense.length === 1) dense.push({ x: pts[0].x - dx * c * 0.65, y: pts[0].y - dy * c * 0.65 });
      drawCreature({
        ctx,
        variant: skin?.variant ?? 'catboss',
        chunks: [dense],
        hx: pts[0].x,
        hy: pts[0].y,
        headAng,
        c: cb,
        tint: show === 'hue' && this.charge >= 0.02 ? chargeColor('#7A5687', this.charge, this.chargeNeed, now) : undefined,
        emotion: emo,
        now,
        reduceMotion: false,
        blink: false,
      });
      pearls();
      return;
    }

    if (run.epoch === 0) {
      drawAmoeba({
        ctx,
        pts,
        headAng,
        c: cb,
        now,
        pal,
        emotion: emo,
        look: skin?.look,
        dizzy: this.dizzy,
      });
      pearls();
      return;
    }

    if (run.epoch === 2) {
      const stepPhase = 0.65 + (run.clock / Math.max(120, run.tickMs)) * Math.PI;
      drawLizard({
        ctx,
        pts,
        headAng,
        c: cb,
        now,
        pal,
        emotion: emo,
        look: skin?.lizardLook,
        stepPhase,
      });
      pearls();
      return;
    }

    this.drawSmoothSnake(ctx, pts, dx, dy, headAng, cb, now, pal, emo);
    pearls();
  }

  /** Эпохи 2–8: единое плавное сужающееся тело без отдельных шаров. */
  private drawSmoothSnake(
    ctx: CanvasRenderingContext2D,
    pts: { x: number; y: number }[],
    dx: number,
    dy: number,
    headAng: number,
    c: number,
    now: number,
    pal: EpochPal,
    emo: CreatureEmotion,
  ): void {
    const raw = pts.length >= 2 ? pts : [pts[0], { x: pts[0].x - dx * c * 0.65, y: pts[0].y - dy * c * 0.65 }];
    const { sp } = buildSpine(
      raw,
      c,
      (u) => lerp(c * 0.40, c * 0.13, Math.pow(u, 0.85)),
      (u, s) => Math.pow(u, 1.45) * Math.sin(now / 170 - (s / c) * 1.2) * c * 0.055,
    );
    if (sp.length < 2) return;

    // Объединение круглых отрезков: на крутых разворотах тело не выворачивается.
    tubeUnion(ctx, sp, 1.02, mix(pal.open, '#000000', 0.28), 0, 0, c * 0.05);
    tubeUnion(ctx, sp, 1.0, mix(pal.body, '#000000', 0.42));
    tubeUnion(ctx, sp, 0.88, pal.body);
    tubeUnion(ctx, sp, 0.48, mix(pal.body, pal.head, 0.35));

    // Плавная голова без ступеньки.
    const h = sp[0];
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(headAng);
    ctx.fillStyle = mix(pal.head, '#000000', 0.38);
    ctx.beginPath();
    ctx.ellipse(c * 0.03, 0, c * 0.43, c * 0.41, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.head;
    ctx.beginPath();
    ctx.ellipse(c * 0.02, -c * 0.015, c * 0.38, c * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawCartoonEyes(ctx, h.x, h.y, headAng, c, emo, now, '#10141C', this.dizzy);
  }

  /** События молекулярного мира: дочерняя клетка, прыжок вируса, заражение. */
  private drawMolecularEvents(
    run: Run,
    sx: (x: number) => number,
    sy: (y: number) => number,
    hx: number,
    hy: number,
    tx: number,
    ty: number,
    c: number,
    now: number,
  ): void {
    const ctx = this.ctx;
    const pal = EPOCHS[Math.min(run.epoch, EPOCHS.length - 1)].pal;
    this.dizzy = run.infected;
    // Дочерняя клетка: отпочковывание с мембранной перетяжкой (~450 мс) и амёба, ползущая от хвоста.
    const d = run.daughter;
    if (d) {
      if (!this.daughterActive) {
        this.daughterActive = true;
        this.daughterBornAt = now;
      }
      const ageMs = Math.max(0, now - this.daughterBornAt);
      const budT = clamp01(ageMs / 450);

      const [ddx, ddy] = DXY[d.dir];
      const ang = Math.atan2(ddy, ddx);
      const p = Math.min(1, d.acc / 160);
      const x = sx(d.x + 0.5 + ddx * p);
      const y = sy(d.y + 0.5 + ddy * p);

      // 1) Мембранная перетяжка и разрыв с каплями первые ~450 мс.
      const vx = x - tx;
      const vy = y - ty;
      const dist = Math.hypot(vx, vy);
      if (budT < 1 && dist > c * 0.08 && dist < c * 5.2) {
        const ux = vx / dist;
        const uy = vy / dist;
        const nx = -uy;
        const ny = ux;
        const mx = (tx + x) * 0.5;
        const my = (ty + y) * 0.5;

        if (budT <= 0.68) {
          const pinch = clamp01(budT / 0.68);
          const waistR = lerp(c * 0.21, c * 0.016, Math.pow(pinch, 0.82));
          const rA = lerp(c * 0.25, c * 0.12, pinch * 0.65);
          const rB = lerp(c * 0.26, c * 0.14, pinch * 0.65);
          const wob = Math.sin(now / 65) * c * 0.02 * (1 - pinch * 0.5);
          const wx = mx + nx * wob;
          const wy = my + ny * wob;

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(tx + nx * rA, ty + ny * rA);
          ctx.quadraticCurveTo(wx + nx * waistR, wy + ny * waistR, x + nx * rB, y + ny * rB);
          ctx.lineTo(x - nx * rB, y - ny * rB);
          ctx.quadraticCurveTo(wx - nx * waistR, wy - ny * waistR, tx - nx * rA, ty - ny * rA);
          ctx.closePath();
          ctx.fillStyle = rgba(pal.body, 0.54 * (1 - pinch * 0.22));
          ctx.fill();

          ctx.strokeStyle = rgba(pal.head, 0.86 * (1 - pinch * 0.20));
          ctx.lineWidth = Math.max(1.1, c * (0.048 - 0.022 * pinch));
          ctx.beginPath();
          ctx.moveTo(tx + nx * rA, ty + ny * rA);
          ctx.quadraticCurveTo(wx + nx * waistR, wy + ny * waistR, x + nx * rB, y + ny * rB);
          ctx.moveTo(tx - nx * rA, ty - ny * rA);
          ctx.quadraticCurveTo(wx - nx * waistR, wy - ny * waistR, x - nx * rB, y - ny * rB);
          ctx.stroke();

          ctx.strokeStyle = rgba(pal.head, 0.26 * (1 - pinch));
          ctx.lineWidth = Math.max(1, c * 0.08 * (1 - pinch));
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.quadraticCurveTo(wx, wy, x, y);
          ctx.stroke();
          ctx.restore();
        }

        // Разрыв перемычки и мелкие цитоплазменные капли.
        if (budT >= 0.58) {
          const snapP = clamp01((budT - 0.58) / 0.42);
          const easeSnap = 1 - Math.pow(1 - snapP, 3);
          const ringR = c * (0.05 + easeSnap * 0.24);
          ctx.save();
          ctx.strokeStyle = rgba(pal.head, (1 - snapP) * 0.72);
          ctx.lineWidth = Math.max(1, c * 0.035 * (1 - snapP));
          ctx.beginPath();
          ctx.arc(mx, my, ringR, 0, Math.PI * 2);
          ctx.stroke();

          const baseAng = Math.atan2(ny, nx);
          for (let i = 0; i < 6; i++) {
            const side = i % 2 === 0 ? 1 : -1;
            const spread = ((i >> 1) - 1) * 0.48;
            const dAng = baseAng + (side > 0 ? 0 : Math.PI) + spread;
            const dDist = c * (0.06 + easeSnap * (0.22 + (i % 3) * 0.08));
            const dr = Math.max(0.8, c * (0.052 - 0.038 * snapP));
            const dx2 = mx + Math.cos(dAng) * dDist;
            const dy2 = my + Math.sin(dAng) * dDist;
            ctx.fillStyle = rgba(i % 3 === 0 ? pal.head : pal.body, (1 - snapP) * 0.90);
            ctx.beginPath();
            ctx.arc(dx2, dy2, dr, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // 2) Дочерняя амёба в едином стиле с героем (цитоплазма, мембрана, ядро, вакуоли, глаза).
      const perpX = -ddy;
      const perpY = ddx;
      const stepOsc = Math.sin((d.acc / 160) * Math.PI);
      const budPull = budT < 0.7 ? (1 - budT / 0.7) * 0.14 : 0;
      const tailLen = c * (0.34 + budPull);
      const headExt = c * (0.14 + stepOsc * 0.05);
      const tailWob = Math.sin(now / 150) * c * 0.06;

      const dPts = [
        { x: x + ddx * headExt, y: y + ddy * headExt },
        { x: x - ddx * c * 0.10, y: y - ddy * c * 0.10 },
        { x: x - ddx * tailLen + perpX * tailWob, y: y - ddy * tailLen + perpY * tailWob },
      ];
      const { sp } = buildSpine(
        dPts,
        c * 0.72,
        (u, s) => {
          const base = lerp(c * 0.30, c * 0.19, Math.pow(u, 0.8));
          const lobe = Math.sin(now / 230 - (s / c) * 3.1) * c * 0.028 + Math.cos(now / 390 + u * 4.5) * c * 0.018;
          return base + lobe;
        },
        (u, s) => Math.pow(u, 0.75) * Math.sin(now / 260 - (s / c) * 1.5) * c * 0.035,
      );

      if (sp.length >= 2) {
        ctx.save();
        // Мягкая тень под дочерней клеткой.
        ctx.fillStyle = 'rgba(10,6,24,0.20)';
        traceTube(ctx, sp, 1.02, 0, c * 0.04);
        ctx.fill();

        // Цитоплазма + мембранный контур.
        ctx.fillStyle = rgba(pal.body, 0.62);
        traceTube(ctx, sp, 1.0);
        ctx.fill();
        ctx.strokeStyle = rgba(pal.head, 0.92);
        ctx.lineWidth = Math.max(1.3, c * 0.046);
        ctx.stroke();

        // Эндоплазма.
        ctx.fillStyle = rgba(pal.head, 0.28);
        traceTube(ctx, sp, 0.66);
        ctx.fill();

        // Вакуоли.
        ctx.fillStyle = rgba(pal.head, 0.50);
        for (const frac of [0.48, 0.76]) {
          const pt = sp[Math.min(sp.length - 1, Math.floor(sp.length * frac))];
          const vw = Math.sin(now / 360 + frac * 10) * pt.r * 0.2;
          ctx.beginPath();
          ctx.arc(pt.x + pt.nx * vw, pt.y + pt.ny * vw, Math.max(1.2, pt.r * 0.22), 0, Math.PI * 2);
          ctx.fill();
        }

        // Клеточное ядро.
        const h = sp[0];
        ctx.save();
        ctx.translate(h.x - ddx * c * 0.16, h.y - ddy * c * 0.16);
        ctx.rotate(ang + Math.sin(now / 520) * 0.16);
        ctx.fillStyle = rgba(mix(pal.body, '#0E382C', 0.62), 0.74);
        ctx.beginPath();
        ctx.ellipse(0, 0, c * 0.135, c * 0.105, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba('#0B2A22', 0.74);
        ctx.beginPath();
        ctx.arc(c * 0.025, 0, c * 0.048, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Глаза в стиле героя-амёбы.
        ctx.save();
        ctx.translate(h.x - ddx * c * 0.03, h.y - ddy * c * 0.03);
        ctx.rotate(ang);
        for (const s2 of [-1, 1] as const) {
          const ex = c * 0.095;
          const ey = s2 * c * 0.115;
          const er = c * 0.078;
          ctx.fillStyle = '#F4F7FC';
          ctx.beginPath();
          ctx.arc(ex, ey, er, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#132B24';
          ctx.beginPath();
          ctx.arc(ex + er * 0.28, ey, er * 0.56, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(ex + er * 0.14, ey - er * 0.22, Math.max(0.8, er * 0.24), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        ctx.restore();
      }
    } else {
      this.daughterActive = false;
    }

    // 3) Короткий хлопок распада дочерней клетки (splitPop).
    if (this.splitPops.length) {
      const POP_MS = 480;
      this.splitPops = this.splitPops.filter((pop) => now - pop.at < POP_MS);
      for (const pop of this.splitPops) {
        const pt = clamp01((now - pop.at) / POP_MS);
        const ep = 1 - Math.pow(1 - pt, 3);
        const px = sx(pop.x + 0.5);
        const py = sy(pop.y + 0.5);

        ctx.save();
        const halo = ctx.createRadialGradient(px, py, 1, px, py, c * (0.34 + ep * 0.72));
        halo.addColorStop(0, rgba(pal.head, (1 - pt) * 0.48));
        halo.addColorStop(1, rgba(pal.body, 0));
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(px, py, c * (0.34 + ep * 0.72), 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = rgba(pal.head, (1 - pt) * 0.94);
        ctx.lineWidth = Math.max(1.4, c * 0.072 * (1 - pt));
        ctx.beginPath();
        ctx.arc(px, py, c * (0.20 + ep * 0.68), 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = rgba('#FFC978', (1 - pt) * 0.80);
        ctx.lineWidth = Math.max(1.1, c * 0.045 * (1 - pt));
        ctx.beginPath();
        ctx.arc(px, py, c * (0.10 + ep * 0.42), 0, Math.PI * 2);
        ctx.stroke();

        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + 0.25;
          const dist = c * (0.14 + ep * (0.54 + (i % 2) * 0.16));
          const dr = Math.max(1.1, c * (0.095 - 0.078 * pt));
          ctx.fillStyle = rgba(i % 2 === 0 ? pal.head : pal.body, (1 - pt) * 0.94);
          ctx.beginPath();
          ctx.arc(px + Math.cos(a) * dist, py + Math.sin(a) * dist, dr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    // Вирус целится: дрожит на месте, красная дуга полёта и кольцо-метка на цели.
    const v = run.virusJump;
    const arc = (from: number, to: number) => {
      const fq = run.world.near(from, this.camX - 0.5, this.camY - 0.5);
      const tq = run.world.near(to, this.camX - 0.5, this.camY - 0.5);
      const ax = sx(fq.x + 0.5);
      const ay = sy(fq.y + 0.5);
      const bx = sx(tq.x + 0.5);
      const by = sy(tq.y + 0.5);
      const mx = (ax + bx) / 2;
      const my = Math.min(ay, by) - Math.max(c * 1.2, Math.hypot(bx - ax, by - ay) * 0.45);
      return { ax, ay, bx, by, mx, my };
    };
    if (v) {
      const g = arc(v.from, v.to);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,107,94,0.85)';
      ctx.lineWidth = Math.max(1.5, c * 0.06);
      ctx.setLineDash([c * 0.18, c * 0.14]);
      ctx.lineDashOffset = -now / 30;
      ctx.beginPath();
      ctx.moveTo(g.ax, g.ay);
      ctx.quadraticCurveTo(g.mx, g.my, g.bx, g.by);
      ctx.stroke();
      ctx.setLineDash([]);
      const pulse = 0.5 + 0.5 * Math.sin(now / 90);
      ctx.strokeStyle = `rgba(255,107,94,${0.55 + 0.4 * pulse})`;
      ctx.lineWidth = Math.max(2, c * 0.08);
      ctx.beginPath();
      ctx.arc(g.bx, g.by, c * (0.34 + 0.06 * pulse), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      const shake = c * 0.06;
      this.drawMine(run.epoch, g.ax + Math.sin(now / 23) * shake, g.ay + Math.cos(now / 29) * shake, c, now, true);
    }
    // Полёт вируса (0,35 с после прыжка).
    const f = run.virusFlight;
    if (f && run.clock - f.at < 350) {
      const t = (run.clock - f.at) / 350;
      const g = arc(f.from, f.to);
      const x = (1 - t) * (1 - t) * g.ax + 2 * (1 - t) * t * g.mx + t * t * g.bx;
      const y = (1 - t) * (1 - t) * g.ay + 2 * (1 - t) * t * g.my + t * t * g.by;
      this.drawMine(run.epoch, x, y, c * (1 - 0.3 * t), now, true);
    }
    // Заражение: видно только радиус 2 от головы, лёгкая зелёная волна.
    if (run.infected) {
      const left = run.infectUntil - run.clock;
      const a = Math.min(1, (5000 - left) / 250, left / 300);
      const R = c * 2.5;
      ctx.save();
      const g = ctx.createRadialGradient(hx, hy, R * 0.75, hx, hy, R * 1.15);
      g.addColorStop(0, 'rgba(4,10,8,0)');
      g.addColorStop(1, `rgba(4,10,8,${0.94 * a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.W, this.H);
      const wy = ((now / 6) % (this.H + 200)) - 100;
      const wave = ctx.createLinearGradient(0, wy - 90, 0, wy + 90);
      wave.addColorStop(0, 'rgba(120,230,110,0)');
      wave.addColorStop(0.5, `rgba(120,230,110,${0.16 * a})`);
      wave.addColorStop(1, 'rgba(120,230,110,0)');
      ctx.fillStyle = wave;
      ctx.fillRect(0, wy - 90, this.W, 180);
      ctx.restore();
    }
  }

  /** Есть ли у клетки экранные координаты (для всплывающих подписей). */
  toScreen(x: number, y: number): { x: number; y: number } {
    const ff = this.fixedField;
    const c = ff ? Math.min(this.W / (ff.w + 0.7), this.H / (ff.h + 0.7)) : this.baseCell * this.zoom;
    return { x: this.W / 2 + (x + 0.5 - this.camX) * c, y: this.H / 2 + (y + 0.5 - this.camY) * c };
  }
}

export interface DrawAmoebaParams {
  ctx: CanvasRenderingContext2D;
  pts: { x: number; y: number }[];
  headAng: number;
  c: number;
  now: number;
  pal: EpochPal;
  emotion?: CreatureEmotion;
  look?: AmoebaLook;
  dizzy?: boolean;
  reduceMotion?: boolean;
}

/** Возвращает точку на позвоночнике амёбы по доле длины u ∈ [0..1]. */
function spineAt(sp: SpinePt[], totalLen: number, u: number): SpinePt {
  const target = clamp01(u) * totalLen;
  for (let i = 1; i < sp.length; i++) {
    if (sp[i].s >= target) return sp[i];
  }
  return sp[sp.length - 1];
}

/** Детали «Плазменной» амёбы: мягкое свечение цитоплазмы и дрейфующие гранулы. */
function drawAmoebaPlasma(ctx: CanvasRenderingContext2D, sp: SpinePt[], totalLen: number, c: number, t: number, pal: EpochPal): void {
  const h = sp[0];
  const glow = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, c * 0.65);
  glow.addColorStop(0, 'rgba(240, 248, 255, 0.30)');
  glow.addColorStop(0.55, rgba(pal.head, 0.14));
  glow.addColorStop(1, rgba(pal.body, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(h.x, h.y, c * 0.65, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 9; i++) {
    const baseU = 0.18 + i * 0.088;
    const u = clamp01(baseU + Math.sin(t / (920 + i * 110) + i * 2.1) * 0.035);
    const p = spineAt(sp, totalLen, u);
    const off = Math.cos(t / (610 + i * 85) + i * 1.7) * p.r * 0.44;
    const gx = p.x + p.nx * off;
    const gy = p.y + p.ny * off;
    const r = Math.max(1.2, p.r * (i % 2 === 0 ? 0.16 : 0.12));
    ctx.fillStyle = rgba(mix(pal.body, '#1A3566', 0.45), 0.32);
    ctx.beginPath();
    ctx.arc(gx, gy, r * 2.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : mix(pal.body, '#B4DCFF', 0.55);
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Детали «Мембранной» амёбы: полосатая пелликула и белковые узелки вдоль двойной стенки. */
function drawAmoebaMembrane(ctx: CanvasRenderingContext2D, sp: SpinePt[], totalLen: number, c: number, pal: EpochPal): void {
  const grooveCol = mix(pal.body, '#1D0A3B', 0.56);
  const ridgeCol = rgba(mix(pal.head, '#FFFFFF', 0.30), 0.46);
  const step = Math.max(4, c * 0.25);

  ctx.save();
  ctx.lineCap = 'round';
  for (let s = c * 0.48; s < totalLen - c * 0.16; s += step) {
    const p = spineAt(sp, totalLen, s / totalLen);
    const w = p.r * 0.65;
    if (w < 2) continue;
    const tx = p.ny;
    const ty = -p.nx;
    const bend = p.r * 0.24;
    const x1 = p.x - p.nx * w;
    const y1 = p.y - p.ny * w;
    const x2 = p.x + p.nx * w;
    const y2 = p.y + p.ny * w;
    const cx = p.x + tx * bend;
    const cy = p.y + ty * bend;

    ctx.strokeStyle = grooveCol;
    ctx.lineWidth = Math.max(1.2, c * 0.055);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();

    ctx.strokeStyle = ridgeCol;
    ctx.lineWidth = Math.max(0.8, c * 0.024);
    ctx.beginPath();
    ctx.moveTo(x1 - tx * c * 0.03, y1 - ty * c * 0.03);
    ctx.quadraticCurveTo(cx - tx * c * 0.03, cy - ty * c * 0.03, x2 - tx * c * 0.03, y2 - ty * c * 0.03);
    ctx.stroke();
  }

  // Белковые узелки по периметру двойной мембраны.
  ctx.fillStyle = mix(pal.head, '#FFFFFF', 0.35);
  for (let i = 0; i < 5; i++) {
    const u = 0.20 + i * 0.16;
    const p = spineAt(sp, totalLen, u);
    const side = i % 2 === 0 ? 1 : -1;
    ctx.beginPath();
    ctx.arc(p.x + p.nx * side * p.r * 0.90, p.y + p.ny * side * p.r * 0.90, Math.max(1.2, c * 0.042), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Детали «Кислотной» амёбы: пузырящаяся поверхность и едкие капли. */
function drawAmoebaAcid(ctx: CanvasRenderingContext2D, sp: SpinePt[], totalLen: number, c: number, t: number, pal: EpochPal, reduceMotion: boolean): void {
  const rimCol = mix(pal.head, '#F4FFCC', 0.30);
  const fillCol = mix(pal.body, pal.head, 0.44);
  const dripCol = mix(pal.body, pal.head, 0.30);

  // Едкие капли, стекающие с нижней кромки.
  for (let i = 0; i < 3; i++) {
    const u = 0.25 + i * 0.26;
    const p = spineAt(sp, totalLen, u);
    const dp = reduceMotion ? (0.38 + i * 0.23) % 1 : (t / 1500 + i * 0.37) % 1;
    const ax = p.x;
    const ay = p.y + p.r * 0.80;
    const len = c * (0.14 + dp * 0.22);
    const bulbR = Math.max(1.6, c * (0.072 - dp * 0.018));

    ctx.fillStyle = dripCol;
    ctx.beginPath();
    ctx.moveTo(ax - bulbR * 0.72, ay);
    ctx.quadraticCurveTo(ax - bulbR * 0.22, ay + len * 0.55, ax - bulbR * 0.85, ay + len);
    ctx.arc(ax, ay + len, bulbR, Math.PI, 0, true);
    ctx.quadraticCurveTo(ax + bulbR * 0.22, ay + len * 0.55, ax + bulbR * 0.72, ay);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = rimCol;
    ctx.beginPath();
    ctx.arc(ax - bulbR * 0.26, ay + len - bulbR * 0.22, Math.max(0.8, bulbR * 0.34), 0, Math.PI * 2);
    ctx.fill();

    if (dp > 0.52) {
      const f = (dp - 0.52) / 0.48;
      const dy = ay + len + c * (0.09 + f * 0.13);
      const dr = Math.max(0.9, c * 0.046 * (1 - f * 0.65));
      ctx.fillStyle = rgba(rimCol, 0.85 * (1 - f * 0.5));
      ctx.beginPath();
      ctx.arc(ax, dy, dr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Выступающие пузырьки по контуру тела.
  for (let i = 0; i < 6; i++) {
    const u = 0.20 + i * 0.13;
    const p = spineAt(sp, totalLen, u);
    const side = i % 2 === 0 ? 1 : -1;
    const pulse = reduceMotion ? 0.65 : Math.sin(((t / 850 + i * 0.31) % 1) * Math.PI);
    const r = Math.max(1.8, p.r * (0.24 + 0.13 * pulse));
    const bx = p.x + p.nx * side * p.r * 0.86;
    const by = p.y + p.ny * side * p.r * 0.86;

    ctx.fillStyle = rimCol;
    ctx.beginPath();
    ctx.arc(bx, by, r + Math.max(0.8, c * 0.025), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = fillCol;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F6FFD6';
    ctx.beginPath();
    ctx.arc(bx - r * 0.28, by - r * 0.28, Math.max(0.8, r * 0.30), 0, Math.PI * 2);
    ctx.fill();
  }

  // Мелкие шипящие пузырьки внутри тела.
  ctx.strokeStyle = rgba('#F4FFCF', 0.68);
  ctx.lineWidth = Math.max(0.9, c * 0.026);
  for (let i = 0; i < 4; i++) {
    const p = spineAt(sp, totalLen, 0.28 + i * 0.18);
    const wob = Math.sin(t / 340 + i * 3.1) * p.r * 0.26;
    const br = Math.max(1.4, p.r * (0.14 + (i % 2) * 0.05));
    ctx.fillStyle = rgba(pal.head, 0.32);
    ctx.beginPath();
    ctx.arc(p.x + p.nx * wob, p.y + p.ny * wob, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

/** Радиус головы амёбы (px) в последнем кадре drawAmoeba: по нему оверлей поедания (src/alt/eat.ts) повторяет контур без нахлёста. */
let lastAmoebaHeadR = 0;
export const amoebaHeadR = (): number => lastAmoebaHeadR;

/** Рисует амёбу эпохи 0 (используется и в игре, и в превью выбора облика). */
export function drawAmoeba(p: DrawAmoebaParams): void {
  const { ctx, pts, headAng, c, now, pal, emotion = 'normal', look = 'base', dizzy = false, reduceMotion = false } = p;
  if (!pts.length) return;
  const dx = Math.cos(headAng);
  const dy = Math.sin(headAng);
  const t = reduceMotion ? 700 : now;
  const raw = pts.length >= 2 ? pts : [pts[0], { x: pts[0].x - dx * c * 0.6, y: pts[0].y - dy * c * 0.6 }];

  const { sp, totalLen } = buildSpine(
    raw,
    c,
    (u, s) => {
      const base = lerp(c * 0.47, c * 0.27, Math.pow(u, 0.8));
      if (look === 'acid') {
        return base + Math.sin(t / 240 - (s / c) * 3.5) * c * 0.055 + Math.cos(t / 410 + u * 6.4) * c * 0.032;
      }
      if (look === 'membrane') {
        return base + Math.sin(t / 340 - (s / c) * 2.4) * c * 0.030 + Math.cos(t / 540 + u * 4.8) * c * 0.018;
      }
      return base + Math.sin(t / 320 - (s / c) * 2.8) * c * 0.045 + Math.cos(t / 510 + u * 5.2) * c * 0.028;
    },
    (u, s) => Math.pow(u, 0.7) * Math.sin(t / 380 - (s / c) * 1.4) * c * (look === 'membrane' ? 0.045 : 0.06),
  );
  if (sp.length < 2) return;
  lastAmoebaHeadR = (sp[0].r + sp[1].r) / 2;

  // Тело — объединение круглых отрезков вдоль оси: на крутых разворотах и при касании себя
  // не выворачивается. Цвета непрозрачные, смешаны с полом, чтобы наложения не темнели.
  const lw = Math.max(1.5, c * 0.055);
  if (look === 'plasma') {
    const body = mix(pal.open, pal.body, 0.58);
    tubeUnion(ctx, sp, 1.14, mix(pal.open, pal.body, 0.22), lw * 0.4);
    tubeUnion(ctx, sp, 1.02, mix(pal.open, pal.head, 0.80), lw * 0.35);
    tubeUnion(ctx, sp, 1.0, body, -lw * 0.35);
    tubeUnion(ctx, sp, 0.76, mix(body, pal.head, 0.42));
    tubeUnion(ctx, sp, 0.48, mix(pal.head, '#FFFFFF', 0.22));
    tubeUnion(ctx, sp, 0.22, mix(pal.head, '#FFFFFF', 0.42));
    drawAmoebaPlasma(ctx, sp, totalLen, c, t, pal);
  } else if (look === 'membrane') {
    const body = mix(pal.open, pal.body, 0.76);
    tubeUnion(ctx, sp, 1.05, mix(pal.open, '#090414', 0.38), 0, 0, c * 0.05);
    tubeUnion(ctx, sp, 1.03, mix(pal.head, '#FFFFFF', 0.20), lw * 0.55);
    tubeUnion(ctx, sp, 0.93, mix(pal.body, '#1A0B33', 0.72));
    tubeUnion(ctx, sp, 0.81, pal.head);
    tubeUnion(ctx, sp, 0.72, body);
    drawAmoebaMembrane(ctx, sp, totalLen, c, pal);
  } else if (look === 'acid') {
    const body = mix(pal.open, pal.body, 0.76);
    const rim = mix(pal.head, '#F4FFCC', 0.26);
    tubeUnion(ctx, sp, 1.02, mix(pal.open, '#091202', 0.36), 0, 0, c * 0.05);
    tubeUnion(ctx, sp, 1.0, rim, lw * 0.52);
    tubeUnion(ctx, sp, 1.0, body, -lw * 0.45);
    tubeUnion(ctx, sp, 0.54, mix(pal.body, '#3A590C', 0.44));
    drawAmoebaAcid(ctx, sp, totalLen, c, t, pal, reduceMotion);
  } else {
    const body = mix(pal.open, pal.body, 0.58);
    const rim = mix(pal.open, pal.head, 0.88);
    tubeUnion(ctx, sp, 1.02, mix(pal.open, '#0A0618', 0.22), 0, 0, c * 0.05);
    tubeUnion(ctx, sp, 1.0, rim, lw / 2);
    tubeUnion(ctx, sp, 1.0, body, -lw / 2);
    tubeUnion(ctx, sp, 0.68, mix(body, pal.head, 0.28));

    // Крошечные вакуоли внутри тела.
    ctx.fillStyle = rgba(pal.head, 0.48);
    for (const frac of [0.38, 0.60, 0.80]) {
      const idx = Math.min(sp.length - 1, Math.floor(sp.length * frac));
      const pt = sp[idx];
      const wob = Math.sin(t / 450 + frac * 12) * pt.r * 0.22;
      ctx.beginPath();
      ctx.arc(pt.x + pt.nx * wob, pt.y + pt.ny * wob, Math.max(1.5, pt.r * 0.20), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Ядро клетки внутри передней части тела, слегка покачивается.
  const h = sp[0];
  const nx = h.x - dx * c * 0.24 + Math.sin(t / 420) * c * 0.025;
  const ny = h.y - dy * c * 0.24 + Math.cos(t / 490) * c * 0.025;
  const nucDark = mix(pal.body, '#0E121E', 0.66);
  const nucCore = mix(pal.body, '#080B12', 0.80);
  ctx.save();
  ctx.translate(nx, ny);
  ctx.rotate(headAng + Math.sin(t / 700) * 0.15);
  ctx.fillStyle = rgba(nucDark, 0.76);
  ctx.beginPath();
  ctx.ellipse(0, 0, c * 0.21, c * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  if (look === 'membrane') {
    ctx.strokeStyle = rgba(pal.head, 0.78);
    ctx.lineWidth = Math.max(1.1, c * 0.036);
    ctx.stroke();
  } else if (look === 'plasma') {
    ctx.strokeStyle = rgba('#FFFFFF', 0.55);
    ctx.lineWidth = Math.max(1.0, c * 0.032);
    ctx.stroke();
  }
  ctx.fillStyle = look === 'plasma' ? rgba('#FFFFFF', 0.82) : rgba(nucCore, 0.76);
  ctx.beginPath();
  ctx.arc(c * 0.04, 0, c * 0.075, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const pupilCol = mix(pal.body, '#0B1018', 0.84);
  drawCartoonEyes(ctx, h.x - dx * c * 0.04, h.y - dy * c * 0.04, headAng, c, emotion, t, pupilCol, dizzy);
}

function drawCartoonEyes(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  emo: CreatureEmotion,
  now: number,
  pupilCol: string,
  dizzy = false,
): void {
  if (dizzy) {
    // Заражение: глаза-спирали крутятся.
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(headAng);
    for (const s of [-1, 1] as const) {
      const ex = c * 0.16;
      const ey = s * c * 0.18;
      const r = c * 0.125;
      ctx.fillStyle = '#F4F7FC';
      ctx.beginPath();
      ctx.arc(ex, ey, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pupilCol;
      ctx.lineWidth = Math.max(1, c * 0.028);
      ctx.beginPath();
      const rot = (now / 160) * s;
      for (let t = 0; t <= 1; t += 0.04) {
        const a = rot + t * Math.PI * 5;
        const rr = r * 0.85 * t;
        const px = ex + Math.cos(a) * rr;
        const py = ey + Math.sin(a) * rr;
        if (t === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  const blinkNow = emo === 'normal' && now % 3600 < 120;
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);
  for (const s of [-1, 1] as const) {
    const ex = c * 0.16;
    const ey = s * c * 0.18;
    const r = c * (emo === 'scared' ? 0.135 : 0.115);
    if (emo === 'hurt') {
      ctx.strokeStyle = pupilCol;
      ctx.lineWidth = Math.max(1.5, c * 0.045);
      ctx.lineCap = 'round';
      const xr = r * 0.7;
      ctx.beginPath();
      ctx.moveTo(ex - xr, ey - xr);
      ctx.lineTo(ex + xr, ey + xr);
      ctx.moveTo(ex + xr, ey - xr);
      ctx.lineTo(ex - xr, ey + xr);
      ctx.stroke();
      continue;
    }
    if (blinkNow) {
      ctx.strokeStyle = pupilCol;
      ctx.lineWidth = Math.max(1.5, c * 0.045);
      ctx.beginPath();
      ctx.moveTo(ex, ey - r * 0.7);
      ctx.lineTo(ex, ey + r * 0.7);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = '#F4F7FC';
    ctx.beginPath();
    ctx.arc(ex, ey, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pupilCol;
    ctx.beginPath();
    ctx.arc(ex + r * 0.28, ey, r * (emo === 'scared' ? 0.38 : 0.56), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + r * 0.14, ey - r * 0.22, Math.max(0.9, r * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export interface DrawLizardParams {
  ctx: CanvasRenderingContext2D;
  pts: { x: number; y: number }[];
  headAng: number;
  c: number;
  now: number;
  pal: EpochPal;
  emotion?: CreatureEmotion;
  look?: LizardLook;
  stepPhase?: number;
  reduceMotion?: boolean;
}

interface LizardLegGeom {
  sx: number;
  sy: number;
  kx: number;
  ky: number;
  fx: number;
  fy: number;
  rLeg: number;
  rFoot: number;
}

const LIZARD_STYLES: Record<
  LizardLook,
  {
    belly: string;
    pattern: string;
    shadow: string;
    snoutMul: number;
    cheekMul: number;
    lidBias: number;
    browTilt: number;
    asymLid: boolean;
    tongue: boolean;
    tailClub: boolean;
    mouthStyle: 'smug' | 'grump';
  }
> = {
  base: {
    belly: '#CE8B52',
    pattern: '#6C3D1A',
    shadow: '#09120D',
    snoutMul: 0.50,
    cheekMul: 0.44,
    lidBias: 0.44,
    browTilt: -0.22,
    asymLid: true,
    tongue: false,
    tailClub: false,
    mouthStyle: 'smug',
  },
  canopy: {
    belly: '#9EC262',
    pattern: '#3C541E',
    shadow: '#081209',
    snoutMul: 0.54,
    cheekMul: 0.44,
    lidBias: 0.42,
    browTilt: -0.30,
    asymLid: false,
    tongue: true,
    tailClub: false,
    mouthStyle: 'smug',
  },
  ash: {
    belly: '#B87E62',
    pattern: '#2B2428',
    shadow: '#080709',
    snoutMul: 0.52,
    cheekMul: 0.45,
    lidBias: 0.38,
    browTilt: -0.26,
    asymLid: false,
    tongue: false,
    tailClub: false,
    mouthStyle: 'smug',
  },
  rustfen: {
    belly: '#88C49E',
    pattern: '#244F37',
    shadow: '#08120E',
    snoutMul: 0.46,
    cheekMul: 0.46,
    lidBias: 0.46,
    browTilt: 0.12,
    asymLid: false,
    tongue: false,
    tailClub: true,
    mouthStyle: 'grump',
  },
};

function buildLizardLegs(sp: SpinePt[], totalLen: number, c: number, stepPhase: number): LizardLegGeom[] {
  const legs: LizardLegGeom[] = [];
  const pairs: [number, boolean][] = [
    [0.21, true],
    [0.67, false],
  ];
  for (const [u, isFront] of pairs) {
    const p = spineAt(sp, totalLen, u);
    const tx = -p.ny;
    const ty = p.nx;
    for (const side of [-1, 1] as const) {
      const phase = stepPhase + (isFront ? 0 : Math.PI) + (side > 0 ? 0 : Math.PI);
      const stride = Math.sin(phase);
      const lift = Math.max(0, Math.cos(phase));
      const nx = p.nx * side;
      const ny = p.ny * side;

      const hipOff = p.r * 0.55;
      const sx = p.x + nx * hipOff;
      const sy = p.y + ny * hipOff;

      const reachOut = c * (isFront ? 0.34 : 0.36) + lift * c * 0.025;
      const baseFwd = isFront ? c * 0.06 : -c * 0.06;
      const fwd = baseFwd + stride * c * 0.13;

      const kx = sx + nx * reachOut * 0.56 + tx * (fwd * 0.45 + (isFront ? -c * 0.05 : c * 0.05));
      const ky = sy + ny * reachOut * 0.56 + ty * (fwd * 0.45 + (isFront ? -c * 0.05 : c * 0.05));
      const fx = sx + nx * reachOut + tx * fwd;
      const fy = sy + ny * reachOut + ty * fwd;

      legs.push({
        sx,
        sy,
        kx,
        ky,
        fx,
        fy,
        rLeg: Math.max(2.2, c * 0.088),
        rFoot: Math.max(2.6, c * 0.095),
      });
    }
  }
  return legs;
}

function drawLizardLegPass(
  ctx: CanvasRenderingContext2D,
  leg: LizardLegGeom,
  color: string,
  extra: number,
  offX = 0,
  offY = 0,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = (leg.rLeg + extra) * 2;
  ctx.beginPath();
  ctx.moveTo(leg.sx + offX, leg.sy + offY);
  ctx.lineTo(leg.kx + offX, leg.ky + offY);
  ctx.lineTo(leg.fx + offX, leg.fy + offY);
  ctx.stroke();

  const toeR = leg.rFoot * 0.48 + extra * 0.72;
  const dist = leg.rFoot * 0.62;
  const angBase = Math.atan2(leg.fy - leg.ky, leg.fx - leg.kx);
  for (const da of [-0.62, 0, 0.62]) {
    const a = angBase + da;
    ctx.beginPath();
    ctx.arc(leg.fx + offX + Math.cos(a) * dist, leg.fy + offY + Math.sin(a) * dist, toeR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Рисует ящера эпохи 2 («Игуан-наглец» и биомные облики). */
export function drawLizard(p: DrawLizardParams): void {
  const { ctx, pts, headAng, c, now, pal, emotion = 'normal', look = 'base', stepPhase = 0.65, reduceMotion = false } = p;
  if (!pts.length) return;
  const st = LIZARD_STYLES[look] ?? LIZARD_STYLES.base;
  const dx = Math.cos(headAng);
  const dy = Math.sin(headAng);
  const raw = pts.length >= 2 ? pts : [pts[0], { x: pts[0].x - dx * c * 0.65, y: pts[0].y - dy * c * 0.65 }];
  const phase = reduceMotion ? 0.65 : stepPhase;

  const { sp, totalLen } = buildSpine(
    raw,
    c,
    (u) => {
      if (st.tailClub) {
        const main = lerp(c * 0.40, c * 0.14, Math.pow(u, 0.85));
        const tailBulb = u > 0.78 ? Math.sin(((u - 0.78) / 0.22) * Math.PI) * c * 0.06 : 0;
        return main + tailBulb;
      }
      return lerp(c * 0.41, c * 0.12, Math.pow(u, 0.82));
    },
    (u, s) => Math.pow(u, 1.35) * Math.sin((reduceMotion ? 0.8 : now / 190) - (s / c) * 1.15) * c * 0.045,
  );
  if (sp.length < 2) return;

  const bodyCol = pal.body;
  const headCol = pal.head;
  const outline = mix(bodyCol, '#0B0B0B', 0.56);
  const outExtra = Math.max(1.2, c * 0.04);
  const hasLegs = pts.length > 2;
  const legs = hasLegs ? buildLizardLegs(sp, totalLen, c, phase) : [];
  const legFill = mix(bodyCol, st.pattern, 0.14);

  // 1. Тень, единая тёмная обводка, заливка лапок, тело и брюшко.
  tubeUnion(ctx, sp, 1.04, rgba(st.shadow, 0.34), 0, 0, c * 0.055);
  for (const leg of legs) drawLizardLegPass(ctx, leg, rgba(st.shadow, 0.32), 0, 0, c * 0.055);

  tubeUnion(ctx, sp, 1.0, outline, outExtra);
  for (const leg of legs) drawLizardLegPass(ctx, leg, outline, outExtra);

  for (const leg of legs) drawLizardLegPass(ctx, leg, legFill, 0);
  tubeUnion(ctx, sp, 1.0, bodyCol);
  tubeUnion(ctx, sp, 0.52, st.belly);

  // 2. Узор на спине (отличается по облику, но простой и читаемый в масштабе клетки).
  if (look === 'canopy') {
    ctx.fillStyle = st.pattern;
    for (let i = 0; i < 6; i++) {
      const pt = spineAt(sp, totalLen, 0.20 + i * 0.125);
      const side = i % 2 === 0 ? 0.28 : -0.28;
      ctx.beginPath();
      ctx.arc(pt.x + pt.nx * pt.r * side, pt.y + pt.ny * pt.r * side, Math.max(1.4, pt.r * 0.30), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (look === 'rustfen') {
    ctx.strokeStyle = st.pattern;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const pt = spineAt(sp, totalLen, 0.20 + i * 0.145);
      ctx.lineWidth = Math.max(1.6, pt.r * 0.34);
      ctx.beginPath();
      ctx.moveTo(pt.x - pt.nx * pt.r * 0.56, pt.y - pt.ny * pt.r * 0.56);
      ctx.lineTo(pt.x + pt.nx * pt.r * 0.56, pt.y + pt.ny * pt.r * 0.56);
      ctx.stroke();
    }
  } else if (look === 'ash') {
    ctx.strokeStyle = st.pattern;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const pt = spineAt(sp, totalLen, 0.21 + i * 0.14);
      ctx.lineWidth = Math.max(1.7, pt.r * 0.32);
      ctx.beginPath();
      ctx.moveTo(pt.x - pt.nx * pt.r * 0.60, pt.y - pt.ny * pt.r * 0.60);
      ctx.lineTo(pt.x + pt.nx * pt.r * 0.60, pt.y + pt.ny * pt.r * 0.60);
      ctx.stroke();
    }
    ctx.fillStyle = mix(headCol, '#E6D6CE', 0.22);
    for (let i = 0; i < 4; i++) {
      const pt = spineAt(sp, totalLen, 0.16 + i * 0.14);
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, Math.max(1.6, pt.r * 0.28), Math.max(1.2, pt.r * 0.18), Math.atan2(pt.ny, pt.nx) + Math.PI / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Базовый «Игуан-наглец»: поперечные овалы + волнистый гребень-полоса по шее.
    ctx.fillStyle = st.pattern;
    for (let i = 0; i < 5; i++) {
      const pt = spineAt(sp, totalLen, 0.22 + i * 0.14);
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, Math.max(1.5, pt.r * 0.32), Math.max(2.2, pt.r * 0.62), Math.atan2(pt.ny, pt.nx), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = st.pattern;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2.4, c * 0.13);
    ctx.beginPath();
    for (let u = 0.08; u <= 0.38; u += 0.03) {
      const pt = spineAt(sp, totalLen, u);
      const wob = Math.sin(u * 48) * c * 0.025;
      const gx = pt.x + pt.nx * wob;
      const gy = pt.y + pt.ny * wob;
      if (u === 0.08) ctx.moveTo(gx, gy);
      else ctx.lineTo(gx, gy);
    }
    ctx.stroke();
  }

  // 3. Бесшовная голова ящера.
  const h = sp[0];
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(headAng);

  const snoutLen = c * st.snoutMul;
  const cheekW = c * st.cheekMul;
  const lw = Math.max(1.2, c * 0.042);

  if (st.tongue && emotion !== 'scared' && emotion !== 'hurt') {
    ctx.strokeStyle = '#C94D5C';
    ctx.lineWidth = Math.max(1.3, c * 0.036);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c * 0.48, c * 0.04);
    ctx.quadraticCurveTo(c * 0.56, c * 0.07, c * 0.62, c * 0.05);
    ctx.moveTo(c * 0.62, c * 0.05);
    ctx.lineTo(c * 0.67, c * 0.01);
    ctx.moveTo(c * 0.62, c * 0.05);
    ctx.lineTo(c * 0.67, c * 0.10);
    ctx.stroke();
  }

  const drawHeadShape = (extra: number) => {
    ctx.beginPath();
    ctx.moveTo(-c * 0.24 - extra, -cheekW * 0.78 - extra);
    ctx.quadraticCurveTo(c * 0.04, -cheekW - extra, c * 0.26, -cheekW * 0.70 - extra);
    ctx.quadraticCurveTo(snoutLen + extra, -cheekW * 0.42 - extra, snoutLen + extra, 0);
    ctx.quadraticCurveTo(snoutLen + extra, cheekW * 0.42 + extra, c * 0.26, cheekW * 0.70 + extra);
    ctx.quadraticCurveTo(c * 0.04, cheekW + extra, -c * 0.24 - extra, cheekW * 0.78 + extra);
    ctx.quadraticCurveTo(-c * 0.38 - extra, 0, -c * 0.24 - extra, -cheekW * 0.78 - extra);
    ctx.closePath();
  };

  ctx.fillStyle = outline;
  drawHeadShape(lw);
  ctx.fill();

  ctx.fillStyle = headCol;
  drawHeadShape(0);
  ctx.fill();

  // Щиток морды.
  ctx.fillStyle = st.belly;
  ctx.beginPath();
  ctx.ellipse(c * 0.22, 0, snoutLen * 0.46, cheekW * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ноздри.
  ctx.fillStyle = outline;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(snoutLen * 0.80, s * c * 0.11, Math.max(1.1, c * 0.028), 0, Math.PI * 2);
    ctx.fill();
  }

  // Рот / ухмылка / испуг.
  ctx.strokeStyle = outline;
  ctx.lineWidth = Math.max(1.4, c * 0.042);
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (emotion === 'scared' || emotion === 'hurt') {
    ctx.fillStyle = '#1E0D10';
    ctx.ellipse(snoutLen * 0.64, c * 0.02, c * 0.075, c * 0.105, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (emotion === 'happy') {
    ctx.moveTo(c * 0.26, -c * 0.12);
    ctx.quadraticCurveTo(snoutLen * 0.78, 0, c * 0.28, c * 0.14);
    ctx.stroke();
    ctx.fillStyle = '#F6F7F2';
    ctx.beginPath();
    ctx.moveTo(c * 0.34, c * 0.07);
    ctx.lineTo(c * 0.39, c * 0.14);
    ctx.lineTo(c * 0.29, c * 0.11);
    ctx.closePath();
    ctx.fill();
  } else if (st.mouthStyle === 'grump') {
    ctx.moveTo(c * 0.28, -c * 0.13);
    ctx.quadraticCurveTo(c * 0.23, 0, c * 0.28, c * 0.13);
    ctx.stroke();
  } else {
    ctx.moveTo(c * 0.28, -c * 0.05);
    ctx.quadraticCurveTo(c * 0.34, c * 0.08, c * 0.26, c * 0.15);
    ctx.stroke();
  }

  // 4. Надглазные дуги и мультяшные глаза с эмоциями.
  const blinkNow = emotion === 'normal' && !reduceMotion && now % 3600 < 120;
  for (const s of [-1, 1] as const) {
    const ex = c * 0.12;
    const ey = s * c * 0.23;
    const er = c * (emotion === 'scared' ? 0.15 : 0.13);

    ctx.fillStyle = outline;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 1.24, 0, Math.PI * 2);
    ctx.fill();

    if (emotion === 'hurt') {
      ctx.fillStyle = '#F6F7F2';
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111612';
      ctx.lineWidth = Math.max(1.4, c * 0.042);
      const xr = er * 0.56;
      ctx.beginPath();
      ctx.moveTo(ex - xr, ey - xr);
      ctx.lineTo(ex + xr, ey + xr);
      ctx.moveTo(ex + xr, ey - xr);
      ctx.lineTo(ex - xr, ey + xr);
      ctx.stroke();
      continue;
    }

    if (blinkNow) {
      ctx.fillStyle = headCol;
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1.3, c * 0.04);
      ctx.beginPath();
      ctx.moveTo(ex - er * 0.72, ey);
      ctx.lineTo(ex + er * 0.72, ey);
      ctx.stroke();
      continue;
    }

    ctx.fillStyle = '#F6F7F2';
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();

    const pr = er * (emotion === 'scared' ? 0.34 : 0.50);
    ctx.fillStyle = '#111612';
    ctx.beginPath();
    ctx.arc(ex + er * 0.26, ey, pr, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + er * 0.12, ey - er * 0.24, Math.max(0.9, er * 0.20), 0, Math.PI * 2);
    ctx.fill();

    if (emotion !== 'scared') {
      const lidBias = emotion === 'happy' ? 0.20 : st.asymLid && s === -1 ? 0.18 : st.lidBias;
      const tilt = s * st.browTilt;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ex, ey, er * 1.05, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(ex, ey);
      ctx.rotate(tilt);
      ctx.fillStyle = headCol;
      ctx.fillRect(-er * 1.4, -er * 1.3, er * 2.8, er * 1.3 * lidBias + er * 0.45);
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1.2, c * 0.038);
      ctx.beginPath();
      ctx.moveTo(-er * 1.2, -er * (0.85 - lidBias * 1.1));
      ctx.lineTo(er * 1.2, -er * (0.85 - lidBias * 1.1));
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

export const tickOf = (run: Run): number => at(run.cfg.tickMs, run.epoch);
export type { Glade };
