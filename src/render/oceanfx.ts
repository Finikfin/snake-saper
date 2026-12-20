// Отрисовка эпохи «Первичный океан» (16.4–16.5, 16.8): фуги, события, помощь и сцены обучения.
// Стиль «Сумерки»: плоские силуэты, плоские цифры, без подложек. Язык цвета 16.2:
// опасное — коралловое и острое, безопасное — бирюзовое и круглое, цель — золотая.
import { config } from '../config';
import { isSolid, neighbors4, neighbors8 } from '../core/board';
import { closedAreas, type Area } from '../core/defuse';
import type { Game } from '../core/game';
import { LEFT, RIGHT, spikeCells } from '../core/ocean';
import { solve, type Solved } from '../core/solver';
import { DX, DY } from '../core/types';
import { LANG, SAND, mix, rgba } from './theme';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

export type FuguMood = 'calm' | 'puffed' | 'scared';

/** Облачко над объектом: не длиннее 4 слов, в цвете смысла. */
export interface Caption {
  cell: number;
  text: string;
  color: string;
  t0: number;
  until: number;
}

/** Что показывает обучение поверх поля (заполняет ui/tutorial.ts). */
export interface TutView {
  captions: Caption[];
  /** Золотые клетки вокруг фуги (шаг «Обвей»). */
  goldCells: number[];
  /** Мерцание противоположных краёв, когда голова у края. */
  edgeShimmer: boolean;
  /** Стрелки вокруг головы (кроме назад) — «свайпни». */
  arrows: boolean;
  /** Подсветка закрытых клеток вокруг цифры, рядом с которой голова. */
  nearNumbers: boolean;
  hideSnake: boolean;
  /** Сцена рождения: комета → яйцо → головастик. -1 — нет. */
  birthAt: number;
  birthCell: number;
  /** Фуга падает и зарывается (шаг 2). */
  fallAt: number;
  fallCell: number;
  /** Призрак головастика дважды обплывает фугу (шаг 4). */
  ghostAt: number;
  ghostCell: number;
  /** Жемчужина на месте обезвреженной фуги. */
  pearlAt: number;
  pearlCell: number;
}

export function newTutView(): TutView {
  return {
    captions: [], goldCells: [], edgeShimmer: false, arrows: false, nearNumbers: false, hideSnake: false,
    birthAt: -1, birthCell: -1, fallAt: -1, fallCell: -1, ghostAt: -1, ghostCell: -1, pearlAt: -1, pearlCell: -1,
  };
}

/** Длительности сцен обучения, мс. */
export const SCENE = { birth: 2500, fall: 2600, ghost: 2600 };

/** Рыба-фуга: колючий глубоководный силуэт (спокойная — сдутая тёмная, иглы прижаты; опасная — раздутая, коралловые иглы; испуганная — иглы подрагивают). */
export function drawFugu(ctx: CanvasRenderingContext2D, cx: number, cy: number, c: number, mood: FuguMood, alpha = 1, now = 0): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  const puffed = mood === 'puffed';
  const scared = mood === 'scared';
  const jx = scared ? Math.sin(now / 28) * c * 0.025 : 0;
  const jy = scared ? Math.cos(now / 33) * c * 0.015 : 0;
  ctx.translate(cx + jx, cy + jy);

  if (mood === 'calm') {
    // Сдутый тёмный хищный силуэт рыбы-фуги: удлинённое тело, хвостовой и грудной плавники, прижатые шипы, тусклый глаз.
    const rx = c * 0.30;
    const ry = c * 0.20;
    // Хвостовой плавник (слева).
    ctx.fillStyle = '#202736';
    ctx.beginPath();
    ctx.moveTo(-rx * 0.82, 0);
    ctx.lineTo(-rx * 1.40, -ry * 0.78);
    ctx.quadraticCurveTo(-rx * 1.18, 0, -rx * 1.40, ry * 0.78);
    ctx.closePath();
    ctx.fill();
    // Прижатые назад иглы вдоль спины и брюха.
    ctx.fillStyle = '#181E2A';
    for (const [bx, by, dirY] of [
      [-0.45, -0.82, -1], [-0.08, -0.96, -1], [0.28, -0.88, -1],
      [-0.38, 0.82, 1], [0.02, 0.94, 1], [0.34, 0.84, 1],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(bx * rx + rx * 0.14, by * ry * 0.85);
      ctx.lineTo(bx * rx - rx * 0.36, by * ry + dirY * c * 0.055);
      ctx.lineTo(bx * rx - rx * 0.08, by * ry * 0.78);
      ctx.closePath();
      ctx.fill();
    }
    // Тело (приглушённый тёмно-аспидный силуэт — читается на тёмном дне, но выглядит затаившимся).
    ctx.fillStyle = '#2F384B';
    ctx.beginPath();
    ctx.moveTo(rx * 1.06, ry * 0.08);
    ctx.quadraticCurveTo(rx * 0.65, -ry * 1.02, -rx * 0.1, -ry * 0.98);
    ctx.quadraticCurveTo(-rx * 0.82, -ry * 0.86, -rx * 0.95, 0);
    ctx.quadraticCurveTo(-rx * 0.82, ry * 0.86, -rx * 0.1, ry * 0.95);
    ctx.quadraticCurveTo(rx * 0.68, ry * 0.96, rx * 1.06, ry * 0.08);
    ctx.closePath();
    ctx.fill();
    // Тёмная спинная тень и грудной плавник.
    ctx.fillStyle = '#1D2432';
    ctx.beginPath();
    ctx.moveTo(rx * 0.96, -ry * 0.06);
    ctx.quadraticCurveTo(rx * 0.52, -ry * 0.96, -rx * 0.1, -ry * 0.96);
    ctx.quadraticCurveTo(-rx * 0.78, -ry * 0.8, -rx * 0.9, -ry * 0.04);
    ctx.quadraticCurveTo(-rx * 0.1, -ry * 0.36, rx * 0.96, -ry * 0.06);
    ctx.fill();
    ctx.fillStyle = '#3C465C';
    ctx.beginPath();
    ctx.moveTo(rx * 0.16, ry * 0.24);
    ctx.lineTo(-rx * 0.22, ry * 0.76);
    ctx.lineTo(-rx * 0.26, ry * 0.30);
    ctx.closePath();
    ctx.fill();
    // Тусклый прищуренный глаз.
    ctx.fillStyle = '#8591A6';
    ctx.beginPath();
    ctx.ellipse(rx * 0.50, -ry * 0.18, c * 0.056, c * 0.020, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Раздутая ('puffed' — опасность) или напуганная ('scared' — иглы подрагивают) фуга.
  const r = c * (puffed ? 0.32 : 0.25);
  const body = puffed ? mix(LANG.danger, '#22080A', 0.32) : '#463B48';
  const dorsal = puffed ? mix(LANG.danger, '#120406', 0.58) : '#2B2430';

  // Задний хвостовой плавник и боковые плавники на кромке силуэта.
  ctx.fillStyle = dorsal;
  ctx.beginPath();
  ctx.moveTo(-r * 0.86, 0);
  ctx.lineTo(-r * 1.36, -r * 0.44);
  ctx.lineTo(-r * 1.14, 0);
  ctx.lineTo(-r * 1.36, r * 0.44);
  ctx.closePath();
  ctx.fill();

  // Радиальные коралловые иглы (опасность: #FF6B5E лучами; испуг: нервно подрагивают под разными углами).
  const n = puffed ? 14 : 11;
  for (let k = 0; k < n; k++) {
    const twitch = scared ? Math.sin(now / 22 + k * 2.7) * 0.22 : Math.sin(now / 140 + k * 1.7) * 0.02;
    const a = (k / n) * Math.PI * 2 + twitch;
    const alt = k % 2 === 0 ? 1 : 0.74;
    const len = (puffed ? c * 0.18 : c * 0.11 + (scared ? Math.sin(now / 29 + k * 3.1) * c * 0.032 : 0)) * alt;
    const w = puffed ? 0.135 : 0.11;
    ctx.fillStyle = puffed ? LANG.danger : mix(LANG.danger, '#D08B84', 0.25);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - w) * (r * 0.90), Math.sin(a - w) * (r * 0.90));
    ctx.lineTo(Math.cos(a) * (r + len), Math.sin(a) * (r + len));
    ctx.lineTo(Math.cos(a + w) * (r * 0.90), Math.sin(a + w) * (r * 0.90));
    ctx.closePath();
    ctx.fill();
  }

  // Напряжённый панцирный силуэт тела.
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.04, r * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();
  // Мягкая спинная тень строго внутри контура силуэта.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.04, r * 0.95, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = dorsal;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.62, r * 1.16, r * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Узкие светящиеся глаза хищной рыбы (без горизонтальной маски и без улыбки).
  for (const s of [-1, 1]) {
    const ex = s * r * 0.38;
    const ey = -r * 0.06;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(s * (puffed ? -0.32 : -0.10));
    ctx.fillStyle = puffed ? '#FFE6E0' : '#FFE0D8';
    ctx.beginPath();
    const ew = c * (puffed ? 0.070 : 0.072);
    const eh = c * (puffed ? 0.022 : 0.040);
    ctx.moveTo(-ew, 0);
    ctx.quadraticCurveTo(0, -eh, ew, 0);
    ctx.quadraticCurveTo(0, eh, -ew, 0);
    ctx.closePath();
    ctx.fill();
    if (scared) {
      ctx.fillStyle = '#1E0A10';
      ctx.beginPath();
      ctx.ellipse(0, 0, c * 0.011, eh * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Тёмный колючий силуэт выведенной фуги, проступающий сквозь песок (режим помощи). */
export function drawDeducedFugu(ctx: CanvasRenderingContext2D, cx: number, cy: number, c: number, alpha = 1, now = 0, nervous = false): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  const jx = nervous ? Math.sin(now / 30) * c * 0.02 : 0;
  const jy = nervous ? Math.cos(now / 37) * c * 0.014 : 0;
  const breath = 1 + 0.025 * Math.sin(now / 520 + cx * 0.07);
  ctx.translate(cx + jx, cy + jy);
  ctx.scale(breath, breath);

  const rx = c * 0.25;
  const ry = c * 0.22;

  // Мягкая тёмная тень в песке под силуэтом.
  ctx.fillStyle = rgba('#050B14', 0.34);
  ctx.beginPath();
  ctx.ellipse(0, c * 0.03, rx * 1.18, ry * 1.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Хвост слева.
  ctx.fillStyle = rgba('#111824', 0.72);
  ctx.beginPath();
  ctx.moveTo(-rx * 0.80, 0);
  ctx.lineTo(-rx * 1.32, -ry * 0.56);
  ctx.lineTo(-rx * 1.08, 0);
  ctx.lineTo(-rx * 1.32, ry * 0.56);
  ctx.closePath();
  ctx.fill();

  // Короткие радиальные иглы вокруг тела: тёмное основание и приглушённый коралловый кончик.
  const n = 10;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + 0.15;
    const alt = k % 2 === 0 ? 1 : 0.78;
    const len = c * 0.145 * alt;
    const w = 0.16;
    ctx.fillStyle = rgba(mix('#101723', LANG.danger, 0.40), 0.84);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - w) * rx * 0.85, Math.sin(a - w) * ry * 0.85);
    ctx.lineTo(Math.cos(a) * (rx + len), Math.sin(a) * (ry + len));
    ctx.lineTo(Math.cos(a + w) * rx * 0.85, Math.sin(a + w) * ry * 0.85);
    ctx.closePath();
    ctx.fill();
  }

  // Тёмный силуэт тела под песком.
  ctx.fillStyle = rgba('#101723', 0.80);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Лёгкая песчаная дымка поверх, чтобы силуэт читался «под песком».
  ctx.fillStyle = rgba(SAND[0], 0.20);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.92, ry * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/** Острые коралловые кончики игл из песка над точной фугой. */
export function drawSpikeTips(ctx: CanvasRenderingContext2D, x: number, y: number, c: number, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  const cx = x + c * 0.5;
  const by = y + c * 0.66;
  // Тёмный гребешок песка в основании шипов.
  ctx.fillStyle = rgba('#06101B', 0.65);
  ctx.beginPath();
  ctx.ellipse(cx, by + c * 0.02, c * 0.28, c * 0.065, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  // Четыре острых коралловых шипа под лёгким веерным углом.
  ctx.fillStyle = LANG.danger;
  for (const [dx, tipDx, h, hw] of [
    [-0.17, -0.23, 0.21, 0.042],
    [-0.05, -0.07, 0.29, 0.048],
    [0.07, 0.09, 0.26, 0.046],
    [0.18, 0.24, 0.18, 0.038],
  ] as const) {
    const bx = cx + dx * c;
    ctx.beginPath();
    ctx.moveTo(bx - hw * c, by);
    ctx.lineTo(cx + tipDx * c, by - h * c);
    ctx.lineTo(bx + hw * c, by);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Песчаная плита закрытой клетки (плоско, «Сумерки»): оттенок по номеру. */
export function drawSandTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number, r: number, variant: number): void {
  const base = SAND[variant % SAND.length];
  const rr = (x: number, y: number, w: number, h: number, q: number) => {
    ctx.beginPath();
    ctx.moveTo(x + q, y);
    ctx.arcTo(x + w, y, x + w, y + h, q);
    ctx.arcTo(x + w, y + h, x, y + h, q);
    ctx.arcTo(x, y + h, x, y, q);
    ctx.arcTo(x, y, x + w, y, q);
    ctx.closePath();
  };
  ctx.fillStyle = mix(base, '#4A351D', 0.24);
  rr(ox, oy, s, s, r);
  ctx.fill();
  ctx.fillStyle = base;
  rr(ox, oy, s, s * 0.92, r);
  ctx.fill();
  // Зёрна песка.
  ctx.fillStyle = rgba('#FFF8E6', 0.10);
  for (let k = 0; k < 5; k++) {
    const px = ox + s * (0.18 + ((k * 37 + variant * 13) % 64) / 100);
    const py = oy + s * (0.2 + ((k * 53 + variant * 29) % 58) / 100);
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.6, s * 0.025), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Мягкая подсветка безопасной песчаной плиты в режиме помощи: приподнятый светлый песок, бирюзовый край и спокойная точка-блик. */
export function drawSafeSandMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  c: number,
  cellIndex: number,
  now: number,
  reduceMotion = false,
): void {
  const gap = Math.max(1, Math.round(c * 0.04));
  const s = c - gap * 2;
  const ox = x + gap;
  const oy = y + gap;
  const r = c * 0.14;
  const topH = s * 0.92;
  const pulse = reduceMotion ? 0.88 : 0.78 + 0.22 * Math.sin(now / 650 + cellIndex * 0.85);

  const rr = (rx: number, ry: number, w: number, h: number, q: number) => {
    ctx.beginPath();
    ctx.moveTo(rx + q, ry);
    ctx.arcTo(rx + w, ry, rx + w, ry + h, q);
    ctx.arcTo(rx + w, ry + h, rx, ry + h, q);
    ctx.arcTo(rx, ry + h, rx, ry, q);
    ctx.arcTo(rx, ry, rx + w, ry, q);
    ctx.closePath();
  };

  ctx.save();
  rr(ox, oy, s, topH, r);
  const grad = ctx.createLinearGradient(ox, oy, ox, oy + topH);
  grad.addColorStop(0, rgba('#F2E8D2', 0.19));
  grad.addColorStop(0.65, rgba('#E6D9C0', 0.11));
  grad.addColorStop(1, rgba(LANG.safe, 0.05));
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = rgba(LANG.safe, 0.26);
  ctx.lineWidth = Math.max(1, c * 0.03);
  rr(ox + 0.6, oy + 0.6, s - 1.2, topH - 1.2, Math.max(1, r - 0.6));
  ctx.stroke();

  const bx = ox + s * 0.5;
  const by = oy + topH * 0.5;
  const halo = ctx.createRadialGradient(bx, by, 0, bx, by, c * 0.18);
  halo.addColorStop(0, rgba(LANG.safe, 0.28 * pulse));
  halo.addColorStop(1, rgba(LANG.safe, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(bx, by, c * 0.18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = rgba(LANG.safe, 0.76 * pulse);
  ctx.beginPath();
  ctx.arc(bx, by, Math.max(1.5, c * 0.048), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Пульсирующий маркер подсказки «здесь опасность» на песчаной плите (без силуэта рыбы). */
export function drawFuguHintMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  c: number,
  elapsed: number,
  reduceMotion = false,
): void {
  const dur = 2400;
  if (elapsed < 0 || elapsed >= dur) return;
  const env = clamp01(elapsed / 160) * clamp01((dur - elapsed) / 360);
  if (env <= 0) return;

  const gap = Math.max(1, Math.round(c * 0.04));
  const s = c - gap * 2;
  const ox = x + gap;
  const oy = y + gap;
  const r = c * 0.14;
  const topH = s * 0.92;
  const bx = ox + s * 0.5;
  const by = oy + topH * 0.5;
  const cycle = 800;
  const beat = reduceMotion ? 0.75 : 0.5 + 0.5 * Math.sin((elapsed / cycle) * Math.PI * 2);

  const rr = (rx: number, ry: number, w: number, h: number, q: number) => {
    ctx.beginPath();
    ctx.moveTo(rx + q, ry);
    ctx.arcTo(rx + w, ry, rx + w, ry + h, q);
    ctx.arcTo(rx + w, ry + h, rx, ry + h, q);
    ctx.arcTo(rx, ry + h, rx, ry, q);
    ctx.arcTo(rx, ry, rx + w, ry, q);
    ctx.closePath();
  };

  ctx.save();

  // 1. Мягкий коралловый отсвет и тонкая кайма на песчаной плите.
  rr(ox, oy, s, topH, r);
  const tint = ctx.createRadialGradient(bx, by, 0, bx, by, s * 0.65);
  tint.addColorStop(0, rgba(LANG.danger, (0.24 + 0.10 * beat) * env));
  tint.addColorStop(1, rgba(LANG.danger, 0.07 * env));
  ctx.fillStyle = tint;
  ctx.fill();

  ctx.strokeStyle = rgba(LANG.danger, (0.50 + 0.28 * beat) * env);
  ctx.lineWidth = Math.max(1, c * 0.032);
  rr(ox + 0.6, oy + 0.6, s - 1.2, topH - 1.2, Math.max(1, r - 0.6));
  ctx.stroke();

  // 2. Коралловый «пинг»-пульс волнами от центра плиты.
  if (reduceMotion) {
    ctx.strokeStyle = rgba(LANG.danger, 0.55 * env);
    ctx.lineWidth = Math.max(1.4, c * 0.045);
    ctx.beginPath();
    ctx.arc(bx, by, c * 0.42, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    for (const offset of [0, 400]) {
      if (elapsed < offset * 0.5) continue;
      const p = ((elapsed + offset) % cycle) / cycle;
      const rad = c * (0.22 + 0.46 * easeOut(p));
      const alpha = (1 - p) * (offset === 0 ? 0.85 : 0.48) * env;
      ctx.strokeStyle = rgba(LANG.danger, alpha);
      ctx.lineWidth = Math.max(1.2, c * (0.065 - 0.036 * p));
      ctx.beginPath();
      ctx.arc(bx, by, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 3. Небольшой острый значок «!» в центре плиты: коралловый ромб с тёмным контуром и знаком «!».
  const badgeScale = reduceMotion ? 1 : 1 + 0.06 * Math.sin((elapsed / cycle) * Math.PI * 2);
  const half = c * 0.20 * badgeScale;
  const halo = ctx.createRadialGradient(bx, by, 0, bx, by, c * 0.34);
  halo.addColorStop(0, rgba(LANG.danger, 0.42 * env));
  halo.addColorStop(1, rgba(LANG.danger, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(bx, by, c * 0.34, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(Math.PI / 4);
  rr(-half, -half, half * 2, half * 2, half * 0.28);
  ctx.fillStyle = rgba(LANG.danger, 0.96 * env);
  ctx.fill();
  ctx.strokeStyle = rgba('#071522', 0.85 * env);
  ctx.lineWidth = Math.max(1.4, c * 0.038);
  ctx.stroke();
  ctx.restore();

  // Геометрический «!» (высокий контраст на коралловом фоне, ровный на любом DPR).
  ctx.fillStyle = rgba('#071522', 0.96 * env);
  const sw = Math.max(2, c * 0.060 * badgeScale);
  const sh = c * 0.130 * badgeScale;
  const sy = by - c * 0.100 * badgeScale;
  rr(bx - sw / 2, sy, sw, sh, sw / 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(bx, by + c * 0.080 * badgeScale, Math.max(1.3, c * 0.032 * badgeScale), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export class OceanPainter {
  /** Показывать помощь (подсвеченный песок на безопасных клетках и силуэты точных фуг). */
  help = false;
  tut: TutView | null = null;
  /** Клетка, куда ведёт следующий ход и где фуга (обучение: клетка дрожит). */
  scaredCell = -1;
  /** Уровни-обучалки: при первом контуре обвития призрак-змейка показывает, как обвить. */
  teachGhost = false;
  /** Фуги, которые игроку уже показали (момент «Это фуга!», удар): только их видно силуэтом. */
  shown = new Set<number>();
  /** Призрак начал показ обвития (для облачка и паузы). */
  onGhost: ((cell: number, now: number) => void) | null = null;
  private ghostSeen = new Set<string>();
  private ghost: { loop: number[]; at: number; path?: boolean } | null = null;
  /** Подсказка «застрял»: пульсирующий коралловый маркер «!» поверх плиты. */
  private hintCell = -1;
  private hintAt = -1e9;
  hint(cell: number, now: number): void {
    this.hintCell = cell;
    this.hintAt = now;
  }
  /** Показать призрака по готовому контуру (обучение: «как обезвредить»). */
  showGhost(loop: number[], now: number): void {
    if (loop.length >= 2) this.ghost = { loop, at: now };
  }
  /** Призрак проплывает по пути (не по кругу): «сюда можно плыть». */
  showGhostPath(path: number[], now: number): void {
    if (path.length >= 2) this.ghost = { loop: path, at: now, path: true };
  }
  /** Новый уровень: забыть призраков и подсказки. */
  resetTeach(): void {
    this.ghostSeen.clear();
    this.ghost = null;
    this.hintCell = -1;
    this.shown.clear();
    this.onGhost = null;
  }
  private solved: Solved | null = null;
  private solvedKey = '';
  private boltAt = -1;
  private boltCells: number[] = [];

  /** Знакомство с событием: поле чуть темнеет, объект — в луче прожектора (1,5 с). */
  private spotAt = -1e9;
  private spotCell = -1;
  spot(cell: number, now: number): void {
    this.spotAt = now;
    this.spotCell = cell;
  }

  /** Разряд угря: вспышка вдоль линии. */
  bolt(cells: number[], now: number): void {
    this.boltAt = now;
    this.boltCells = cells;
  }

  private solvedFor(game: Game): Solved {
    const key = `${game.tickCount}|${game.board.size}|${game.minesOnField}`;
    if (!this.solved || key !== this.solvedKey || this.solvedBoard !== game.board) {
      this.solved = solve(game.board);
      this.solvedKey = key;
      this.solvedBoard = game.board;
    }
    return this.solved;
  }
  private solvedBoard: unknown = null;

  /** Всё океанское поверх поля (после света): помощь, события, сцены. headPx — центр головы на экране. */
  draw(ctx: CanvasRenderingContext2D, c: number, game: Game, now: number, clock: number, headPx: { x: number; y: number } | null, reduceMotion = false): void {
    const b = game.board;
    const S = b.size;
    const o = game.ocean;
    const dice = game.dice;
    const playing = game.state === 'playing';
    const cx = (i: number) => ((i % S) + 0.5) * c;
    const cy = (i: number) => (Math.floor(i / S) + 0.5) * c;
    const warnP = (f: string) => (dice && dice.phase === 'warning' && dice.face === f && playing ? clamp01(1 - dice.timer / dice.phaseMs) : -1);
    const active = (f: string) => !!dice && dice.phase === 'active' && dice.face === f;

    const occ = game.occupancy();
    const sHelp = this.help && (playing || game.state === 'ready') ? this.solvedFor(game) : null;
    const touchedFugus = new Set<number>();
    const visibleFugus = new Set<number>();
    for (const i of o.exposed) if (b.cells[i].mine && !b.cells[i].open) visibleFugus.add(i);
    if (active('puff')) for (const i of o.puff) if (b.cells[i].mine && !b.cells[i].open) visibleFugus.add(i);
    if (o.reveal.length && clock < o.revealUntil) for (const i of o.reveal) if (b.cells[i].mine && !b.cells[i].open) visibleFugus.add(i);
    for (const i of o.marked) if (b.cells[i].mine && !b.cells[i].open) visibleFugus.add(i);
    // Фуги скрыты: вычисленную помощью видно, только если её уже показали игроку.
    if (sHelp) for (const i of sHelp.mines) if (!b.cells[i].open && this.shown.has(i)) visibleFugus.add(i);
    for (const i of game.highlights) if (b.cells[i].mine && !b.cells[i].open) visibleFugus.add(i);
    // Контур обвития появляется и у вычислимой (но не показанной) фуги — сам силуэт при этом скрыт.
    const wrapFugus = new Set<number>(visibleFugus);
    if (sHelp) for (const i of sHelp.mines) if (!b.cells[i].open) wrapFugus.add(i);
    for (const m of wrapFugus) {
      if (neighbors4(b, m).some((n) => !isSolid(b.cells[n]) && occ.has(n))) touchedFugus.add(m);
    }

    // ---------- помощь ----------
    if (sHelp) {
      for (const i of sHelp.safe) {
        if (b.cells[i].open) continue;
        drawSafeSandMarker(ctx, (i % S) * c, Math.floor(i / S) * c, c, i, now, reduceMotion);
      }
      for (const i of sHelp.mines) {
        if (!b.cells[i].open && !o.exposed.has(i) && this.shown.has(i)) {
          drawDeducedFugu(ctx, cx(i), cy(i), c, 0.95, now, touchedFugus.has(i));
        }
      }
    }
    // Навсегда отмеченные фуги (раздувались) — кончики игл.
    for (const i of o.marked) if (b.cells[i].mine && !b.cells[i].open && !o.spikes.has(i)) drawSpikeTips(ctx, (i % S) * c, Math.floor(i / S) * c, c, 0.85);
    // Обучение: фуга, в которую врезались, видна раздутой; при касании телом — нервничает.
    for (const i of o.exposed) {
      if (!b.cells[i].mine || b.cells[i].open) continue;
      const wrapPhase = game.highlights.includes(i) || touchedFugus.has(i);
      drawFugu(ctx, cx(i), cy(i), c, wrapPhase ? 'scared' : 'puffed', 1, now);
    }

    // ---------- обучение: подсветка у цифры и дрожь клетки с фугой ----------
    const tv = this.tut;
    if (tv?.nearNumbers && playing) {
      const h = game.headIndex;
      const near = neighbors8(b, h).filter((i) => b.cells[i].open && b.cells[i].number > 0);
      ctx.fillStyle = rgba(LANG.safe2, 0.12);
      for (const n of near) for (const j of neighbors8(b, n)) if (!b.cells[j].open && !isSolid(b.cells[j])) ctx.fillRect((j % S) * c + 2, Math.floor(j / S) * c + 2, c - 4, c - 4);
    }
    if (this.scaredCell >= 0 && !b.cells[this.scaredCell].open) {
      const i = this.scaredCell;
      const jx = Math.sin(now / 30) * c * 0.04;
      drawSpikeTips(ctx, (i % S) * c + jx, Math.floor(i / S) * c - c * 0.05, c, 0.7);
    }

    // ---------- пилот: рыбка плывёт по пути, оставляя бирюзовый след ----------
    if (o.pilot.length && clock < o.pilotUntil) {
      const fade = clamp01((o.pilotUntil - clock) / 600);
      const swim = clamp01((clock - o.pilotAt) / config.ocean.pilotSwimMs);
      const shown = Math.ceil(swim * o.pilot.length);
      if (shown > 1) {
        ctx.save();
        ctx.strokeStyle = rgba(LANG.safe, 0.36 * fade);
        ctx.lineWidth = Math.max(3, c * 0.19);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let k = 0; k < shown; k++) {
          const px = cx(o.pilot[k]);
          const py = cy(o.pilot[k]);
          if (k === 0) ctx.moveTo(px, py);
          else {
            const prev = o.pilot[k - 1];
            const wrap = Math.abs(cx(prev) - px) > c * 1.5 || Math.abs(cy(prev) - py) > c * 1.5;
            if (wrap) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
        ctx.restore();
      }
      for (let k = 0; k < shown; k++) {
        const px = cx(o.pilot[k]);
        const py = cy(o.pilot[k]);
        ctx.fillStyle = rgba(LANG.safe, 0.24 * fade);
        ctx.beginPath();
        ctx.arc(px, py, c * 0.20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba(LANG.safe, 0.90 * fade);
        ctx.beginPath();
        ctx.arc(px, py, c * 0.105, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba('#E6FFFF', 0.8 * fade);
        ctx.beginPath();
        ctx.arc(px, py, c * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
      if (swim < 1) {
        const f = swim * (o.pilot.length - 1);
        const a = o.pilot[Math.floor(f)];
        const bb = o.pilot[Math.min(o.pilot.length - 1, Math.floor(f) + 1)];
        const t = f - Math.floor(f);
        const x = cx(a) + (cx(bb) - cx(a)) * (Math.abs(cx(bb) - cx(a)) > c * 1.5 ? 0 : t);
        const y = cy(a) + (cy(bb) - cy(a)) * (Math.abs(cy(bb) - cy(a)) > c * 1.5 ? 0 : t);
        this.smallFish(ctx, x, y, c * 0.46, Math.atan2(cy(bb) - cy(a), cx(bb) - cx(a)), LANG.safe, true);
      }
    }

    // ---------- мальки: три бирюзовые рыбки выстраиваются у головы стрелками (вперёд, влево, вправо) ----------
    const fryW = warnP('fry');
    if (fryW >= 0 && headPx) {
      const W = S * c;
      const pulse = reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now / 150);
      const dirs = [game.snake.dir, LEFT[game.snake.dir], RIGHT[game.snake.dir]];
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, W);
      ctx.clip();
      for (const ox of [-W, 0, W]) {
        for (const oy of [-W, 0, W]) {
          const hx = headPx.x + ox;
          const hy = headPx.y + oy;
          if (hx < -c * 2 || hx > W + c * 2 || hy < -c * 2 || hy > W + c * 2) continue;
          for (const d of dirs) {
            const ang = Math.atan2(DY[d], DX[d]);
            const ux = DX[d];
            const uy = DY[d];
            // Закруглённые бирюзовые стрелки-шевроны на линии выстрела.
            for (const step of [1.22, 1.66]) {
              const ax = hx + ux * c * step;
              const ay = hy + uy * c * step;
              ctx.save();
              ctx.translate(ax, ay);
              ctx.rotate(ang);
              ctx.fillStyle = rgba(LANG.safe, step < 1.4 ? 0.85 : 0.48 + 0.25 * pulse);
              ctx.strokeStyle = rgba('#04111E', 0.55);
              ctx.lineWidth = Math.max(1.5, c * 0.05);
              ctx.beginPath();
              ctx.moveTo(c * 0.16, 0);
              ctx.quadraticCurveTo(c * 0.02, -c * 0.13, -c * 0.10, -c * 0.13);
              ctx.quadraticCurveTo(-c * 0.03, 0, -c * 0.10, c * 0.13);
              ctx.quadraticCurveTo(c * 0.02, c * 0.13, c * 0.16, 0);
              ctx.closePath();
              ctx.stroke();
              ctx.fill();
              ctx.restore();
            }
            const dist = c * (0.72 + (reduceMotion ? 0 : 0.05 * pulse));
            this.smallFish(ctx, hx + ux * dist, hy + uy * dist, c * 0.38, ang, LANG.safe, false);
          }
        }
      }
      ctx.restore();
    }
    for (const f of o.fry) {
      const t = playing ? game.tickProgress : 0;
      const ang = f.dir === 'right' ? 0 : f.dir === 'left' ? Math.PI : f.dir === 'down' ? Math.PI / 2 : -Math.PI / 2;
      const x = (f.x + 0.5 + Math.cos(ang) * (t - 0.5) * 0.6) * c;
      const y = (f.y + 0.5 + Math.sin(ang) * (t - 0.5) * 0.6) * c;
      ctx.fillStyle = rgba(LANG.safe, 0.35);
      ctx.beginPath();
      ctx.arc(x - Math.cos(ang) * c * 0.28, y - Math.sin(ang) * c * 0.28, c * 0.08, 0, Math.PI * 2);
      ctx.fill();
      this.smallFish(ctx, x, y, c * 0.38, ang, LANG.safe, false);
    }

    // ---------- угорь: коралловая штриховка зоны, тень угря у края, искры и разряд ----------
    const eelW = warnP('eel');
    if (eelW >= 0 && o.eel.length) {
      this.drawDangerHatch(ctx, o.eel, S, c, eelW, now, reduceMotion);
      for (const i of o.eel) {
        const k = (now / 75 + i * 3.7) % 1;
        const jx = reduceMotion ? 0 : Math.sin(now / 50 + i) * c * 0.22;
        const jy = reduceMotion ? 0 : Math.cos(now / 60 + i) * c * 0.22;
        const sx = cx(i) + jx;
        const sy = cy(i) + jy;
        ctx.strokeStyle = k < 0.5 ? rgba('#FFE066', 0.9) : rgba(LANG.danger, 0.9);
        ctx.lineWidth = Math.max(1.5, c * 0.055);
        ctx.beginPath();
        ctx.moveTo(sx - c * 0.09, sy - c * 0.04);
        ctx.lineTo(sx, sy + c * 0.05);
        ctx.lineTo(sx + c * 0.09, sy - c * 0.05);
        ctx.stroke();
      }
      const first = o.eel[0];
      const last = o.eel[o.eel.length - 1];
      const horiz = o.eel.length > 1 ? Math.floor(first / S) === Math.floor(last / S) : true;
      const hx = horiz ? c * (0.28 + 0.34 * eelW) : cx(first);
      const hy = horiz ? cy(first) : c * (0.28 + 0.34 * eelW);
      this.eelHead(ctx, hx, hy, c, horiz ? 0 : Math.PI / 2, eelW, reduceMotion ? 0 : now);
    }
    if (this.boltAt > 0 && now - this.boltAt < 450) {
      const p = (now - this.boltAt) / 450;
      ctx.save();
      ctx.strokeStyle = rgba(LANG.danger, 0.75 * (1 - p));
      ctx.lineWidth = c * 0.28 * (1 - p);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = '#FFE066';
      ctx.shadowBlur = c * 0.85;
      ctx.beginPath();
      this.boltCells.forEach((i, k) => {
        const jx = (Math.sin(i * 12.9 + now / 20) * c) / 6;
        if (k) ctx.lineTo(cx(i) + jx, cy(i) - jx);
        else ctx.moveTo(cx(i), cy(i));
      });
      ctx.stroke();
      ctx.strokeStyle = rgba('#FFF8B8', 1 - p);
      ctx.lineWidth = c * 0.12 * (1 - p);
      ctx.stroke();
      ctx.restore();
    }
    if (o.reveal.length && clock < o.revealUntil) {
      const a = clamp01((o.revealUntil - clock) / 500);
      for (const i of o.reveal) if (b.cells[i].mine && !b.cells[i].open) drawFugu(ctx, cx(i), cy(i), c, touchedFugus.has(i) ? 'scared' : 'calm', 0.85 * a, now);
    }

    // ---------- фуги раздуваются: коралловый крест из 5 клеток ----------
    const puffW = warnP('puff');
    if (puffW >= 0 && o.puff.length) {
      const cross = spikeCells(b, o.puff);
      this.drawDangerHatch(ctx, cross, S, c, puffW, now, reduceMotion);
      for (const m of o.puff) {
        const jx = reduceMotion ? 0 : Math.sin(now / 28 + m) * c * 0.04;
        drawFugu(ctx, cx(m) + jx, cy(m), c, 'puffed', 0.35 + 0.45 * puffW, now);
        drawSpikeTips(ctx, (m % S) * c + jx, Math.floor(m / S) * c, c, 0.7 + 0.3 * puffW);
      }
    }
    if (active('puff')) {
      this.drawDangerHatch(ctx, o.spikes, S, c, 0.85, now, reduceMotion);
      for (const i of o.spikes) {
        if (o.puff.includes(i)) continue;
        // Острые коралловые иглы в клетке креста.
        ctx.fillStyle = LANG.danger;
        for (let k = 0; k < 3; k++) {
          const bx = (i % S) * c + c * (0.25 + k * 0.25);
          const by = Math.floor(i / S) * c + c * 0.72;
          ctx.beginPath();
          ctx.moveTo(bx - c * 0.065, by);
          ctx.lineTo(bx, by - c * 0.32);
          ctx.lineTo(bx + c * 0.065, by);
          ctx.closePath();
          ctx.fill();
        }
      }
      for (const m of o.puff) if (b.cells[m].mine) drawFugu(ctx, cx(m), cy(m), c, touchedFugus.has(m) ? 'scared' : 'puffed', 1, now);
    }

    // ---------- щупальце: коралловая штриховка полосы, тень присосок, удар и стена ----------
    const tenW = warnP('tentacle');
    if (tenW >= 0 && o.tentacle.length) {
      this.drawDangerHatch(ctx, o.tentacle, S, c, tenW, now, reduceMotion);
      const first = o.tentacle[0];
      const last = o.tentacle[o.tentacle.length - 1];
      const fx = cx(first);
      const fy = cy(first);
      const lx = cx(last);
      const ly = cy(last);
      const reach = 0.4 + 0.6 * tenW;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgba('#0D0412', 0.56 + 0.30 * tenW);
      ctx.lineWidth = c * 0.58;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + (lx - fx) * reach, fy + (ly - fy) * reach);
      ctx.stroke();
      ctx.restore();
      for (const i of o.tentacle) {
        ctx.fillStyle = rgba('#0F0416', 0.62 + 0.30 * tenW);
        ctx.strokeStyle = rgba(LANG.danger, 0.48 + 0.32 * tenW);
        ctx.lineWidth = Math.max(1.2, c * 0.04);
        for (const [dx, dy] of [[-0.17, -0.12], [0.16, 0.11], [-0.04, 0.22]]) {
          ctx.beginPath();
          ctx.arc(cx(i) + dx * c, cy(i) + dy * c, c * 0.115, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.fillStyle = rgba('#48142E', 0.92);
      ctx.strokeStyle = rgba(LANG.danger, 0.85);
      ctx.lineWidth = Math.max(1.5, c * 0.045);
      ctx.beginPath();
      ctx.arc(fx, fy, c * 0.20 * (0.65 + tenW * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (o.tentacleWall && o.tentacle.length) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#3B1024';
      ctx.lineWidth = c * 0.84;
      ctx.beginPath();
      o.tentacle.forEach((i, k) => (k ? ctx.lineTo(cx(i), cy(i)) : ctx.moveTo(cx(i), cy(i))));
      ctx.stroke();
      ctx.strokeStyle = '#8E3A5A';
      ctx.lineWidth = c * 0.72;
      ctx.stroke();
      ctx.fillStyle = '#E8A9C0';
      for (const i of o.tentacle) {
        ctx.beginPath();
        ctx.arc(cx(i), cy(i), c * 0.13, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ---------- пузырь на голове (бирюзовый, круглый, блестит) ----------
    if (game.hasBubble && headPx) {
      const left = game.ocean.bubbleUntil - clock;
      const blink = left < config.ocean.bubbleBlinkMs && Math.floor(now / 180) % 2 === 0;
      if (!blink) {
        const pulse = reduceMotion ? 1 : 1 + 0.03 * Math.sin(now / 320);
        const br = c * 0.74 * pulse;
        ctx.save();
        const grad = ctx.createRadialGradient(headPx.x - br * 0.25, headPx.y - br * 0.25, br * 0.1, headPx.x, headPx.y, br);
        grad.addColorStop(0, rgba(LANG.safe, 0.03));
        grad.addColorStop(0.7, rgba(LANG.safe, 0.14));
        grad.addColorStop(1, rgba(LANG.safe2, 0.34));
        ctx.fillStyle = grad;
        ctx.strokeStyle = rgba(LANG.safe, 0.92);
        ctx.lineWidth = Math.max(1.8, c * 0.055);
        ctx.beginPath();
        ctx.arc(headPx.x, headPx.y, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = rgba('#ffffff', 0.78);
        ctx.lineWidth = Math.max(1.5, c * 0.05);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(headPx.x, headPx.y, br * 0.72, -Math.PI * 0.85, -Math.PI * 0.45);
        ctx.stroke();
        ctx.fillStyle = rgba('#ffffff', 0.85);
        ctx.beginPath();
        ctx.arc(headPx.x - br * 0.38, headPx.y - br * 0.48, Math.max(1.5, c * 0.045), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // ---------- золотой контур обвития при касании видимой фуги ----------
    const wrapCells = new Set<number>();
    const drawWrapCell = (i: number, occupied: boolean) => {
      if (wrapCells.has(i)) return;
      wrapCells.add(i);
      const x = (i % S) * c;
      const y = Math.floor(i / S) * c;
      const pad = Math.max(2, c * 0.07);
      const r = Math.max(3, c * 0.14);
      const drawRR = (ox: number, oy: number, w: number, h: number, rad: number) => {
        ctx.beginPath();
        ctx.moveTo(ox + rad, oy);
        ctx.arcTo(ox + w, oy, ox + w, oy + h, rad);
        ctx.arcTo(ox + w, oy + h, ox, oy + h, rad);
        ctx.arcTo(ox, oy + h, ox, oy, rad);
        ctx.arcTo(ox, oy, ox + w, oy, rad);
        ctx.closePath();
      };
      if (occupied) {
        ctx.fillStyle = rgba(LANG.goal, 0.38);
        drawRR(x + pad * 0.7, y + pad * 0.7, c - pad * 1.4, c - pad * 1.4, r);
        ctx.fill();
      }
      ctx.save();
      ctx.setLineDash([c * 0.14, c * 0.09]);
      ctx.lineDashOffset = -now / 45;
      ctx.strokeStyle = rgba(LANG.goal, occupied ? 1 : 0.92);
      ctx.lineWidth = Math.max(2, c * 0.065);
      drawRR(x + pad, y + pad, c - pad * 2, c - pad * 2, r);
      ctx.stroke();
      ctx.restore();
    };

    // Контур обвития = граница закрытой области вокруг фуги (для пары по диагонали — вокруг всего блока 2×2).
    // Показывается при касании телом, а для фуг уровня-обучалки (highlights) — сразу, как приглашение.
    const invite = new Set<number>([...touchedFugus, ...game.highlights.filter((i) => visibleFugus.has(i))]);
    if (invite.size) {
      const areas = closedAreas(b, occ);
      const done = new Set<Area>();
      for (const m of invite) {
        const area = areas.find((a) => a.cells.includes(m));
        if (!area || done.has(area)) continue;
        done.add(area);
        const nbs = area.border.filter((n) => !isSolid(b.cells[n]));
        let filled = 0;
        for (const n of nbs) {
          const isOcc = occ.has(n);
          if (isOcc) filled++;
          drawWrapCell(n, isOcc);
        }
        // Первый раз видим этот контур на обучалке — призрак проплывает по нему.
        const key = area.cells.slice().sort((p, q) => p - q).join(',');
        if (this.teachGhost && filled === 0 && !this.ghostSeen.has(key)) {
          this.ghostSeen.add(key);
          const mx = area.cells.reduce((a, i) => a + (i % S), 0) / area.cells.length;
          const my = area.cells.reduce((a, i) => a + Math.floor(i / S), 0) / area.cells.length;
          const loop = nbs.slice().sort((p, q) => Math.atan2(Math.floor(p / S) - my, (p % S) - mx) - Math.atan2(Math.floor(q / S) - my, (q % S) - mx));
          this.ghost = { loop, at: now };
          this.onGhost?.(area.cells.find((i) => b.cells[i].mine) ?? area.cells[0], now);
        }
        if (filled > 0 && nbs.length > 0) {
          ctx.save();
          ctx.strokeStyle = rgba(LANG.goal, 0.92);
          ctx.lineWidth = Math.max(2, c * 0.08);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(cx(m), cy(m), c * 0.44, -Math.PI / 2, -Math.PI / 2 + (filled / nbs.length) * Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Призрак-змейка: два круга по контуру обвития за 2,6 с (полупрозрачная, цвета тела).
    if (this.ghost) {
      const GH = 2600;
      const t = (now - this.ghost.at) / GH;
      const L = this.ghost.loop;
      if (t >= 1 || L.length < 2) this.ghost = null;
      else {
        const fade = Math.min(1, t * 6, (1 - t) * 6);
        const path = !!this.ghost.path;
        const pos = (u: number) => {
          const f = path ? Math.max(0, Math.min(L.length - 1.001, u)) : ((u % L.length) + L.length) % L.length;
          const k = Math.floor(f);
          const a = L[k];
          const z = L[(k + 1) % L.length];
          const e = f - k;
          return { x: cx(a) + (cx(z) - cx(a)) * e, y: cy(a) + (cy(z) - cy(a)) * e };
        };
        const head = path ? t * (L.length - 1) * 1.15 : t * 2 * L.length;
        for (let k = 7; k >= 0; k--) {
          const p = pos(head - k * 0.35);
          ctx.fillStyle = rgba('#DDD3FF', fade * (k === 0 ? 0.6 : 0.42 * (1 - k / 9)));
          ctx.beginPath();
          ctx.arc(p.x, p.y, c * (k === 0 ? 0.4 : 0.34 - k * 0.025), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Подсказка «застрял»: коралловый пинг-маркер «!» поверх плиты (без рыбы).
    const ht = now - this.hintAt;
    if (this.hintCell >= 0 && ht >= 0 && ht < 2400 && !b.cells[this.hintCell]?.open) {
      drawFuguHintMarker(ctx, (this.hintCell % S) * c, Math.floor(this.hintCell / S) * c, c, ht, reduceMotion);
    }

    // Прожектор момента обучения: мягкая виньетка, лёгкое обесцвечивание фона, рамка фокуса и знак паузы.
    const spotElapsed = now - this.spotAt;
    const spotCaption = tv?.captions.find((q) => Math.abs(q.t0 - this.spotAt) < 50);
    const spotDur = spotCaption ? Math.min(3200, Math.max(config.ocean.introMs, spotCaption.until - spotCaption.t0 - 350)) : config.ocean.introMs;
    if (spotElapsed >= 0 && spotElapsed < spotDur && this.spotCell >= 0) {
      const env = clamp01(spotElapsed / 180) * clamp01((spotDur - spotElapsed) / 320);
      const x = cx(this.spotCell);
      const y = cy(this.spotCell);
      const W = S * c;
      const spotColor = spotCaption?.color ?? LANG.safe2;

      // Лёгкое обесцвечивание вне луча — время на паузе ради подсказки.
      ctx.save();
      ctx.globalCompositeOperation = 'saturation';
      const sat = ctx.createRadialGradient(x, y, c * 0.65, x, y, Math.max(W * 0.72, c * 3.0));
      sat.addColorStop(0, 'rgba(128,128,128,0)');
      sat.addColorStop(0.55, `rgba(128,128,128,${0.36 * env})`);
      sat.addColorStop(1, `rgba(128,128,128,${0.54 * env})`);
      ctx.fillStyle = sat;
      ctx.fillRect(0, 0, W, W);
      ctx.restore();

      // Мягкая виньетка глубокого океана вокруг выбранной клетки.
      const vig = ctx.createRadialGradient(x, y, c * 0.62, x, y, Math.max(W * 0.75, c * 3.1));
      vig.addColorStop(0, 'rgba(4,16,28,0)');
      vig.addColorStop(0.42, `rgba(4,16,28,${0.26 * env})`);
      vig.addColorStop(1, `rgba(4,16,28,${0.48 * env})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, W);

      // Чёткая рамка прожектора вокруг клетки в цвете подсказки + мягкий внутренний свет.
      const lift = ctx.createRadialGradient(x, y, 0, x, y, c * 0.72);
      lift.addColorStop(0, `rgba(232,248,255,${0.12 * env})`);
      lift.addColorStop(1, 'rgba(232,248,255,0)');
      ctx.fillStyle = lift;
      ctx.beginPath();
      ctx.arc(x, y, c * 0.72, 0, Math.PI * 2);
      ctx.fill();

      const pulse = reduceMotion ? 0 : Math.sin(spotElapsed / 240) * c * 0.022;
      const pad = c * 0.055 + pulse;
      const fx = (this.spotCell % S) * c - pad;
      const fy = Math.floor(this.spotCell / S) * c - pad;
      const fw = c + pad * 2;
      const fr = c * 0.18;
      const rrFrame = () => {
        ctx.beginPath();
        ctx.moveTo(fx + fr, fy);
        ctx.arcTo(fx + fw, fy, fx + fw, fy + fw, fr);
        ctx.arcTo(fx + fw, fy + fw, fx, fy + fw, fr);
        ctx.arcTo(fx, fy + fw, fx, fy, fr);
        ctx.arcTo(fx, fy, fx + fw, fy, fr);
        ctx.closePath();
      };
      ctx.save();
      ctx.strokeStyle = rgba(spotColor, 0.28 * env);
      ctx.lineWidth = Math.max(3, c * 0.11);
      rrFrame();
      ctx.stroke();
      ctx.strokeStyle = rgba(spotColor, 0.95 * env);
      ctx.lineWidth = Math.max(1.6, c * 0.048);
      rrFrame();
      ctx.restore();

      // Крошечный значок паузы в правом верхнем углу поля: пауза намеренная.
      const pw = Math.max(20, Math.round(c * 0.58));
      const ph = Math.max(18, Math.round(c * 0.50));
      const px = W - pw - Math.max(6, Math.round(c * 0.16));
      const py = Math.max(6, Math.round(c * 0.16));
      const pr = ph / 2;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(px + pr, py);
      ctx.arcTo(px + pw, py, px + pw, py + ph, pr);
      ctx.arcTo(px + pw, py + ph, px, py + ph, pr);
      ctx.arcTo(px, py + ph, px, py, pr);
      ctx.arcTo(px, py, px + pw, py, pr);
      ctx.closePath();
      ctx.fillStyle = `rgba(6,16,28,${0.78 * env})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(220,238,255,${0.36 * env})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      const bw = Math.max(2, pw * 0.12);
      const bh = ph * 0.46;
      const gap = pw * 0.14;
      const by = py + (ph - bh) / 2;
      ctx.fillStyle = rgba('#E6F4FF', 0.88 * env);
      ctx.fillRect(px + pw / 2 - gap / 2 - bw, by, bw, bh);
      ctx.fillRect(px + pw / 2 + gap / 2, by, bw, bh);
      ctx.restore();
    }
    if (tv) this.drawTut(ctx, c, game, now, tv, headPx, wrapCells, reduceMotion);
  }

  /** Сцены и подсказки обучения. */
  private drawTut(ctx: CanvasRenderingContext2D, c: number, game: Game, now: number, tv: TutView, headPx: { x: number; y: number } | null, wrapCells: Set<number>, reduceMotion = false): void {
    const b = game.board;
    const S = b.size;
    const W = S * c;
    const cx = (i: number) => ((i % S) + 0.5) * c;
    const cy = (i: number) => (Math.floor(i / S) + 0.5) * c;

    // Мерцание противоположных краёв: сквозной край.
    if (tv.edgeShimmer && headPx) {
      const h = game.snake.head;
      const a = 0.35 + 0.3 * Math.sin(now / 120);
      ctx.fillStyle = rgba(LANG.safe, a);
      const t = Math.max(3, c * 0.1);
      if (h.x === 0 || h.x === S - 1) {
        ctx.fillRect(0, 0, t, W);
        ctx.fillRect(W - t, 0, t, W);
      }
      if (h.y === 0 || h.y === S - 1) {
        ctx.fillRect(0, 0, W, t);
        ctx.fillRect(0, W - t, W, t);
      }
    }

    // Золотые клетки вокруг фуги (обучение): рисуем только ещё не нарисованные общим контуром.
    if (tv.goldCells.length) {
      const occ = game.occupancy();
      for (const i of tv.goldCells) {
        if (wrapCells.has(i)) continue;
        const x = (i % S) * c;
        const y = Math.floor(i / S) * c;
        if (occ.has(i)) {
          ctx.fillStyle = rgba(LANG.goal, 0.38);
          ctx.fillRect(x + 2, y + 2, c - 4, c - 4);
        }
        ctx.save();
        ctx.setLineDash([c * 0.14, c * 0.09]);
        ctx.lineDashOffset = -now / 45;
        ctx.strokeStyle = rgba(LANG.goal, 0.92);
        ctx.lineWidth = Math.max(2, c * 0.065);
        ctx.strokeRect(x + 3, y + 3, c - 6, c - 6);
        ctx.restore();
      }
    }

    // Призрак головастика обплывает фугу дважды.
    if (tv.ghostAt >= 0 && tv.ghostCell >= 0) {
      const p = (now - tv.ghostAt) / SCENE.ghost;
      if (p >= 0 && p < 1) {
        const fx = cx(tv.ghostCell);
        const fy = cy(tv.ghostCell);
        for (let k = 0; k < 6; k++) {
          const a = p * Math.PI * 4 - k * 0.22;
          const x = fx + Math.cos(a) * c * 1.05;
          const y = fy + Math.sin(a) * c * 1.05;
          ctx.fillStyle = rgba('#DDD3FF', (k === 0 ? 0.55 : 0.35) * (1 - k / 7));
          ctx.beginPath();
          ctx.arc(x, y, c * (k === 0 ? 0.42 : 0.34 - k * 0.04), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Фуга падает, лучи к цифрам, зарывается.
    if (tv.fallAt >= 0 && tv.fallCell >= 0) {
      const t = now - tv.fallAt;
      const fx = cx(tv.fallCell);
      const fy = cy(tv.fallCell);
      if (t < SCENE.fall) {
        const drop = easeOut(clamp01(t / 520));
        const sink = clamp01((t - 1900) / 500);
        const y = -c + (fy + c) * drop + sink * c * 0.35;
        if (t > 520 && t < 1900) {
          ctx.save();
          ctx.setLineDash([c * 0.1, c * 0.08]);
          ctx.strokeStyle = rgba(LANG.goal, 0.75);
          ctx.lineWidth = Math.max(1.5, c * 0.05);
          for (const n of neighbors8(b, tv.fallCell)) {
            if (!b.cells[n].open || b.cells[n].number === 0) continue;
            ctx.beginPath();
            ctx.moveTo(fx, fy);
            ctx.lineTo(cx(n), cy(n));
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, sink > 0 ? fy + c * 0.5 : W);
        ctx.clip();
        drawFugu(ctx, fx, y, c, 'calm', 1 - sink * 0.9, now);
        ctx.restore();
        if (sink > 0 && sink < 1) {
          ctx.fillStyle = rgba(SAND[0], 0.7 * (1 - sink));
          for (let k = 0; k < 6; k++) {
            ctx.beginPath();
            ctx.arc(fx + Math.cos(k) * c * 0.4 * sink, fy + c * 0.2 - sink * c * 0.3 * Math.abs(Math.sin(k)), c * 0.1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // Жемчужина на месте фуги.
    if (tv.pearlAt >= 0 && tv.pearlCell >= 0) {
      const p = clamp01((now - tv.pearlAt) / 450);
      const x = cx(tv.pearlCell);
      const y = cy(tv.pearlCell);
      const r = c * 0.24 * (0.4 + 0.6 * easeOut(p));
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, '#F4EEFF');
      g.addColorStop(1, '#C9C1E0');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Рождение: комета падает в клетку старта, вспышка, яйцо трескается, головастик выскакивает.
    if (tv.birthAt >= 0 && tv.birthCell >= 0) this.drawBirth(ctx, c, now - tv.birthAt, cx(tv.birthCell), cy(tv.birthCell), W);

    // Облачка.
    tv.captions = tv.captions.filter((q) => now < q.until);
    for (const q of tv.captions) {
      const a = clamp01((now - q.t0) / 180) * clamp01((q.until - now) / 250);
      this.caption(ctx, c, W, cx(q.cell), cy(q.cell), q.text, q.color, a, now - q.t0, reduceMotion);
    }
  }

  private drawBirth(ctx: CanvasRenderingContext2D, c: number, t: number, x: number, y: number, W: number): void {
    if (t < 0 || t > SCENE.birth) return;
    // 0–600 мс: комета наискосок.
    if (t < 600) {
      const p = t / 600;
      const sx = x - W * 0.8 * (1 - p);
      const sy = y - W * 0.9 * (1 - p);
      const g = ctx.createLinearGradient(sx, sy, sx - W * 0.25, sy - W * 0.28);
      g.addColorStop(0, rgba('#FFF2C4', 0.95));
      g.addColorStop(1, rgba('#FFC978', 0));
      ctx.strokeStyle = g;
      ctx.lineWidth = c * 0.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - W * 0.25, sy - W * 0.28);
      ctx.stroke();
      ctx.fillStyle = '#FFF6DA';
      ctx.beginPath();
      ctx.arc(sx, sy, c * 0.26, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    // 600–900: вспышка и кольцо.
    if (t < 1000) {
      const p = (t - 600) / 400;
      ctx.strokeStyle = rgba(LANG.safe2, 1 - p);
      ctx.lineWidth = c * 0.12;
      ctx.beginPath();
      ctx.arc(x, y, c * (0.4 + p * 2.2), 0, Math.PI * 2);
      ctx.stroke();
    }
    // 900–2000: яйцо качается и трескается.
    if (t < 2000) {
      const wob = Math.sin(t / 70) * 0.18 * clamp01((t - 900) / 300);
      ctx.save();
      ctx.translate(x, y + c * 0.08);
      ctx.rotate(wob);
      ctx.fillStyle = '#F3EEDC';
      ctx.beginPath();
      ctx.ellipse(0, 0, c * 0.3, c * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      if (t > 1500) {
        ctx.strokeStyle = '#7A6D58';
        ctx.lineWidth = Math.max(1, c * 0.04);
        ctx.beginPath();
        ctx.moveTo(-c * 0.28, -c * 0.02);
        ctx.lineTo(-c * 0.12, -c * 0.12);
        ctx.lineTo(0, 0);
        ctx.lineTo(c * 0.12, -c * 0.12);
        ctx.lineTo(c * 0.28, -c * 0.02);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    // 2000–2500: скорлупки разлетаются (головастик рисуется самой змейкой с упругим масштабом).
    const p = (t - 2000) / 500;
    ctx.fillStyle = rgba('#F3EEDC', 1 - p);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(x + s * c * (0.3 + p * 0.6), y + c * (0.1 + p * 0.5), c * 0.18, c * 0.12, s * p * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Облачко-подсказка со стрелкой к клетке (не перекрывает поле: маленькое, у объекта). */
  private caption(ctx: CanvasRenderingContext2D, c: number, W: number, x: number, y: number, text: string, color: string, a: number, age = 200, reduceMotion = false): void {
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    const fs = Math.max(11, Math.round(c * 0.33));
    ctx.font = `800 ${fs}px "Segoe UI", system-ui, -apple-system, sans-serif`;
    const padX = fs * 0.85;
    const h = Math.round(fs * 1.82);
    const r = Math.min(h / 2, fs * 0.72);
    const tailH = Math.max(6, Math.round(c * 0.18));
    const tailW = Math.max(5, Math.round(c * 0.16));
    const w = Math.max((r + tailW + 4) * 2, Math.ceil(ctx.measureText(text).width + padX * 2));

    const tipOffset = c * 0.65;
    let below = false;
    let tipY = y - tipOffset;
    let by = tipY - tailH - h;
    if (by < 6) {
      below = true;
      tipY = y + tipOffset;
      by = tipY + tailH;
    }
    let bx = Math.max(6, Math.min(W - w - 6, x - w / 2));
    const pauseReserve = Math.max(34, c * 0.9);
    if (by < 32 && bx + w > W - pauseReserve) bx = Math.max(6, W - pauseReserve - w);
    const px = Math.max(bx + r + tailW + 1, Math.min(bx + w - r - tailW - 1, x));

    const pop = reduceMotion ? 1 : 0.92 + 0.08 * easeOut(clamp01(age / 180));
    if (pop < 1) {
      ctx.translate(px, tipY);
      ctx.scale(pop, pop);
      ctx.translate(-px, -tipY);
    }

    ctx.beginPath();
    ctx.moveTo(bx + r, by);
    if (below) {
      ctx.lineTo(px - tailW, by);
      ctx.lineTo(px, tipY);
      ctx.lineTo(px + tailW, by);
    }
    ctx.arcTo(bx + w, by, bx + w, by + r, r);
    ctx.arcTo(bx + w, by + h, bx + w - r, by + h, r);
    if (!below) {
      ctx.lineTo(px + tailW, by + h);
      ctx.lineTo(px, tipY);
      ctx.lineTo(px - tailW, by + h);
    }
    ctx.arcTo(bx, by + h, bx, by + h - r, r);
    ctx.arcTo(bx, by, bx + r, by, r);
    ctx.closePath();

    ctx.save();
    ctx.shadowColor = 'rgba(2,8,16,0.58)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = 'rgba(7,20,34,0.94)';
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = rgba(color, 0.92);
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + w / 2, by + h / 2 + 0.5);
    ctx.restore();
  }

  /** Коралловая/красная штриховка опасной зоны и её внешний контур за ~2 с до удара. */
  private drawDangerHatch(
    ctx: CanvasRenderingContext2D,
    cells: Iterable<number>,
    S: number,
    c: number,
    progress: number,
    now: number,
    reduceMotion: boolean,
  ): void {
    const set = new Set<number>();
    for (const i of cells) if (i >= 0 && i < S * S) set.add(i);
    if (!set.size) return;

    const pulse = reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now / (progress > 0.72 ? 85 : 170));
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    ctx.save();
    ctx.beginPath();
    for (const i of set) {
      const x = (i % S) * c;
      const y = Math.floor(i / S) * c;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x + c > maxX) maxX = x + c;
      if (y + c > maxY) maxY = y + c;
      ctx.rect(x + 0.5, y + 0.5, c - 1, c - 1);
    }
    ctx.fillStyle = rgba(LANG.danger, 0.13 + 0.10 * progress + 0.06 * pulse);
    ctx.fill();
    ctx.clip();

    const h = maxY - minY;
    const step = Math.max(6, c * 0.28);
    ctx.strokeStyle = rgba(LANG.danger, 0.48 + 0.28 * progress);
    ctx.lineWidth = Math.max(1.5, c * 0.055);
    ctx.beginPath();
    for (let x = minX - h; x < maxX + h; x += step) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x + h, maxY);
    }
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = rgba(LANG.danger, 0.78 + 0.22 * progress);
    ctx.lineWidth = Math.max(2, c * 0.065);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const i of set) {
      const col = i % S;
      const row = Math.floor(i / S);
      const x = col * c;
      const y = row * c;
      if (row === 0 || !set.has(i - S)) {
        ctx.moveTo(x, y + 1);
        ctx.lineTo(x + c, y + 1);
      }
      if (row === S - 1 || !set.has(i + S)) {
        ctx.moveTo(x, y + c - 1);
        ctx.lineTo(x + c, y + c - 1);
      }
      if (col === 0 || !set.has(i - 1)) {
        ctx.moveTo(x + 1, y);
        ctx.lineTo(x + 1, y + c);
      }
      if (col === S - 1 || !set.has(i + 1)) {
        ctx.moveTo(x + c - 1, y);
        ctx.lineTo(x + c - 1, y + c);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  private smallFish(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, ang: number, color: string, stripes: boolean): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 0, len * 0.5, len * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-len * 0.42, 0);
    ctx.lineTo(-len * 0.78, -len * 0.24);
    ctx.lineTo(-len * 0.78, len * 0.24);
    ctx.closePath();
    ctx.fill();
    if (stripes) {
      ctx.fillStyle = rgba('#0D2E45', 0.78);
      for (const k of [-0.15, 0.08]) ctx.fillRect(len * k, -len * 0.24, len * 0.08, len * 0.48);
    }
    ctx.fillStyle = '#06182A';
    ctx.beginPath();
    ctx.arc(len * 0.26, -len * 0.06, len * 0.065, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private eelHead(ctx: CanvasRenderingContext2D, x: number, y: number, c: number, ang: number, p = 0.5, now = 0): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    const sway = now ? Math.sin(now / 120) * c * 0.04 : 0;
    // Тень угря у края поля.
    ctx.fillStyle = rgba('#030B14', 0.65);
    ctx.beginPath();
    ctx.ellipse(-c * 0.22, sway * 0.5, c * 0.62, c * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    // Тёмный силуэт тела с коралловым контуром угрозы.
    ctx.fillStyle = '#0D1E2E';
    ctx.strokeStyle = rgba(LANG.danger, 0.55 + 0.35 * p);
    ctx.lineWidth = Math.max(1.5, c * 0.045);
    ctx.beginPath();
    ctx.moveTo(-c * 0.78, -c * 0.16 + sway);
    ctx.quadraticCurveTo(-c * 0.2, -c * 0.27, c * 0.32, -c * 0.14);
    ctx.quadraticCurveTo(c * 0.54, 0, c * 0.32, c * 0.14);
    ctx.quadraticCurveTo(-c * 0.2, c * 0.27, -c * 0.78, c * 0.16 + sway);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Глаз и искра у пасти.
    ctx.fillStyle = '#FFE066';
    ctx.beginPath();
    ctx.ellipse(c * 0.18, -c * 0.06, c * 0.065, c * 0.032, -0.2, 0, Math.PI * 2);
    ctx.fill();
    if (now) {
      ctx.strokeStyle = rgba('#FFE066', 0.85);
      ctx.lineWidth = Math.max(1, c * 0.035);
      ctx.beginPath();
      ctx.moveTo(c * 0.44, -c * 0.06);
      ctx.lineTo(c * 0.55, sway);
      ctx.lineTo(c * 0.46, c * 0.08);
      ctx.stroke();
    }
    ctx.restore();
  }
}
