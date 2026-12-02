// Лаборатория раздела 9 (только эпоха 0):
// 1. Моб-вирус в трёх разных стилях A, B, C — единый цельный персонаж от первого кадра в норе до взрыва (без плоской мины).
// 2. Поедание стены и ягоды у амёбы (без зубов и челюстей) — 2 варианта: спокойнее и сочнее.
// Сигнатуры drawGrumble*/drawBurst*/drawBite* точно совпадают с src/alt/art.ts.
import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import {
  drawBerry,
  paintRisk,
  type BiteParams,
  type BurstParams,
  type GrumbleParams,
  type RiskTier,
} from '../../src/alt/art';
import { EPOCHS, type Biome, type EpochPal } from '../../src/evo/epochs';
import { drawAmoeba } from '../../src/evo/view';

type Ctx = CanvasRenderingContext2D;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function rnd(seed: number, k: number): number {
  const v = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function parseColor(col: string): [number, number, number] {
  if (col.startsWith('rgb')) {
    const m = col.match(/\d+/g);
    if (m && m.length >= 3) return [+m[0], +m[1], +m[2]];
  }
  const h = col.replace('#', '');
  const full = h.length === 3 ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h;
  const v = parseInt(full, 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function mixCol(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseColor(a);
  const [br, bg, bb] = parseColor(b);
  const u = clamp01(t);
  return `rgb(${Math.round(ar + (br - ar) * u)},${Math.round(ag + (bg - ag) * u)},${Math.round(ab + (bb - ab) * u)})`;
}

function rgba(col: string, a: number): string {
  const [r, g, b] = parseColor(col);
  return `rgba(${r},${g},${b},${a})`;
}

function drawFourPointStar(ctx: Ctx, x: number, y: number, r: number, rot = 0): void {
  const inner = r * 0.28;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = rot + (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : inner;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

// ============================================================================
// ОБЩИЕ ВСПОМОГАТЕЛЬНЫЕ ЭЛЕМЕНТЫ НОРЫ, ЭМОЦИЙ И ПОБЕДНЫХ ЭФФЕКТОВ
// ============================================================================

interface BurrowState {
  w: number;
  emerge: number;
  holeEase: number;
  popScale: number;
  riseEase: number;
  bounce: number;
  talk: number;
  angry: boolean;
  jx: number;
  jy: number;
  rot: number;
  pitX: number;
  pitY: number;
  pitRx: number;
  pitRy: number;
  wallDark: string;
  wallLight: string;
  pitDeep: string;
}

function computeBurrowState(p: GrumbleParams): BurrowState {
  const { c } = p;
  const w = clamp01(p.wrap);
  const emerge = clamp01(p.age / 600);
  const holeOpen = clamp01((p.age - 55) / 245);
  const holeEase = 1 - Math.pow(1 - holeOpen, 2.2);

  const popU = clamp01((p.age - 30) / 520);
  const riseEase = 1 - Math.pow(1 - popU, 2.5);
  const bounce = popU > 0.15 ? Math.sin(popU * Math.PI * 1.65) * (1 - popU) * 0.20 : 0;
  const popScale = popU <= 0 ? 0 : Math.min(1.12, 0.56 + 0.44 * riseEase + bounce * 0.45);

  const cycle = 2100;
  const phase = (p.age + p.seed * 190) % cycle;
  const talkRaw = phase < 950 ? Math.sin((phase / 950) * Math.PI) : 0;
  const talk = talkRaw * (1 - w * 0.65);
  const angry = talk > 0.05;

  const crackShake = !p.reduce && p.age < 260 ? Math.sin(p.age * 0.18 + p.seed) * c * 0.028 * (1 - p.age / 260) : 0;
  const stomp = emerge > 0.8 ? Math.abs(Math.sin(p.now / 145 + p.seed)) * talk * (1 - w) : 0;
  const shakeAmp = p.reduce ? 0 : talk * 0.025 * (1 - w) + w * 0.038;
  const jx = crackShake + Math.sin(p.now / (23 - w * 8) + p.seed) * c * shakeAmp;
  const jy = -stomp * c * 0.05 + (p.reduce ? 0 : Math.cos(p.now / 19 + p.seed * 2) * c * 0.024 * w);
  const rot = p.reduce ? 0 : Math.sin(p.now / 42 + p.seed) * 0.08 * talk * (1 - w) + Math.sin(p.now / 26 + p.seed) * 0.065 * w;

  const pitX = p.x + crackShake * 0.5;
  const pitY = p.y + c * 0.22;
  const pitRx = c * 0.37 * holeEase;
  const pitRy = c * 0.135 * holeEase;

  return {
    w,
    emerge,
    holeEase,
    popScale,
    riseEase,
    bounce,
    talk,
    angry,
    jx,
    jy,
    rot,
    pitX,
    pitY,
    pitRx,
    pitRy,
    wallDark: mixCol(p.wallColor, '#0A0610', 0.52),
    wallLight: mixCol(p.wallColor, '#FFFFFF', 0.14),
    pitDeep: mixCol(p.wallColor, '#050308', 0.86),
  };
}

function drawTileCrackAndPitBack(p: GrumbleParams, st: BurrowState): void {
  const { ctx, c } = p;
  if (p.age < 500) {
    const crA = Math.min(1, p.age / 70) * (1 - Math.max(0, p.age - 260) / 240);
    const crSpread = clamp01(p.age / 190);
    if (crA > 0.02) {
      ctx.save();
      ctx.globalAlpha = crA;
      ctx.translate(st.pitX, p.y + c * 0.14);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'miter';
      const crackAngles = [-2.75, -1.95, -0.55, 0.25, 1.55];
      for (let k = 0; k < crackAngles.length; k++) {
        const a = crackAngles[k] + (rnd(p.seed, k + 3) - 0.5) * 0.45;
        const len = c * (0.11 + rnd(p.seed, k + 11) * 0.11) * crSpread;
        const k1 = a + (k % 2 === 0 ? 0.38 : -0.38);
        const k2 = a + (k % 2 === 0 ? -0.24 : 0.24);
        ctx.strokeStyle = st.wallLight;
        ctx.lineWidth = Math.max(1.1, c * 0.040);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(k1) * len * 0.42, Math.sin(k1) * len * 0.42);
        ctx.lineTo(Math.cos(k2) * len * 0.76, Math.sin(k2) * len * 0.76);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.stroke();

        ctx.strokeStyle = '#120816';
        ctx.lineWidth = Math.max(0.9, c * 0.026);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  if (st.holeEase > 0.03) {
    ctx.save();
    for (let k = 0; k < 6; k++) {
      const frac = k / 5;
      const a = Math.PI + frac * Math.PI;
      const cx = st.pitX + Math.cos(a) * st.pitRx * 0.92;
      const cy = st.pitY + Math.sin(a) * st.pitRy * 0.92;
      const rw = c * (0.065 + rnd(p.seed, k + 30) * 0.045) * st.holeEase;
      const rh = c * (0.042 + rnd(p.seed, k + 38) * 0.03) * st.holeEase;
      ctx.fillStyle = k % 2 === 0 ? st.wallDark : p.wallColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, (frac - 0.5) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    const pitGrad = ctx.createRadialGradient(st.pitX, st.pitY - st.pitRy * 0.1, st.pitRx * 0.1, st.pitX, st.pitY, st.pitRx * 1.05);
    pitGrad.addColorStop(0, '#050208');
    pitGrad.addColorStop(0.75, st.pitDeep);
    pitGrad.addColorStop(1, st.wallDark);
    ctx.fillStyle = pitGrad;
    ctx.beginPath();
    ctx.ellipse(st.pitX, st.pitY, st.pitRx, st.pitRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawPitFrontAndClods(p: GrumbleParams, st: BurrowState): void {
  const { ctx, c } = p;
  if (st.holeEase > 0.03) {
    ctx.save();
    for (let k = 0; k < 7; k++) {
      const frac = k / 6;
      const a = frac * Math.PI;
      const cx = st.pitX + Math.cos(a) * st.pitRx * 0.95;
      const cy = st.pitY + Math.sin(a) * st.pitRy * 0.98 + c * 0.015;
      const rw = c * (0.072 + rnd(p.seed, k + 50) * 0.048) * st.holeEase;
      const rh = c * (0.044 + rnd(p.seed, k + 60) * 0.028) * st.holeEase;
      const tilt = (0.5 - frac) * 0.7;

      ctx.fillStyle = st.wallDark;
      ctx.beginPath();
      ctx.ellipse(cx, cy + c * 0.016, rw * 1.06, rh * 1.06, tilt, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = k % 2 === 0 ? p.wallColor : st.wallLight;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, tilt, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (p.age >= 45 && p.age <= 580) {
    const u = clamp01((p.age - 45) / 535);
    const clodN = p.reduce ? 4 : 8;
    ctx.save();
    ctx.globalAlpha = 1 - Math.pow(u, 1.8);
    for (let k = 0; k < clodN; k++) {
      const side = (k / (clodN - 1 || 1) - 0.5) * 2;
      const vx = side * c * (0.28 + rnd(p.seed, k + 80) * 0.34);
      const vy = -c * (0.55 + rnd(p.seed, k + 90) * 0.42);
      const cx = st.pitX + vx * u;
      const cy = st.pitY - c * 0.06 + vy * u + c * 0.92 * u * u;
      const sz = c * (0.045 + rnd(p.seed, k + 100) * 0.038) * (1 - u * 0.25);
      const cr = u * (k % 2 ? 4.2 : -4.2);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(cr);
      ctx.fillStyle = k % 3 === 0 ? st.wallLight : k % 2 === 0 ? p.wallColor : st.wallDark;
      ctx.beginPath();
      ctx.moveTo(-sz, -sz * 0.3);
      ctx.lineTo(sz * 0.2, -sz * 0.95);
      ctx.lineTo(sz * 0.95, sz * 0.1);
      ctx.lineTo(-sz * 0.25, sz * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

function drawEmoteFX(p: GrumbleParams, st: BurrowState): void {
  if (p.age <= 260) return;
  const { ctx, c } = p;
  const vis = clamp01((p.age - 260) / 160);
  const phase = (p.age + p.seed * 190) % 2100;

  if (st.w < 0.88) {
    const angerAlpha = vis * (1 - st.w);
    const vx = p.x - c * 0.36;
    const vy = p.y - c * 0.34;
    const vs = c * (0.075 + 0.02 * st.talk);
    ctx.save();
    ctx.translate(vx, vy);
    ctx.globalAlpha = angerAlpha * (0.55 + 0.45 * st.talk);
    ctx.lineCap = 'round';
    for (let q = 0; q < 2; q++) {
      ctx.strokeStyle = q === 0 ? '#24060E' : '#FF6B5E';
      ctx.lineWidth = q === 0 ? Math.max(2.0, c * 0.056) : Math.max(1.0, c * 0.030);
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        ctx.beginPath();
        ctx.moveTo(sx * vs * 0.28, sy * vs);
        ctx.quadraticCurveTo(sx * vs * 0.35, sy * vs * 0.35, sx * vs, sy * vs * 0.28);
        ctx.stroke();
      }
    }
    ctx.restore();

    if (st.talk > 0.06) {
      const steamCount = p.reduce ? 1 : 3;
      for (let k = 0; k < steamCount; k++) {
        const life = ((phase / 950) * 1.55 + k * 0.33) % 1;
        const sx = p.x - c * (0.10 + k * 0.09 + life * 0.06);
        const sy = p.y - c * (0.34 + life * 0.26);
        const sr = c * (0.032 + life * 0.034);
        ctx.save();
        ctx.globalAlpha = angerAlpha * Math.sin(life * Math.PI) * st.talk * 0.58;
        ctx.fillStyle = k % 2 === 0 ? '#FFE8E4' : '#FFB7AE';
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.arc(sx + sr * 0.55, sy + sr * 0.14, sr * 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = angerAlpha * st.talk;
      ctx.translate(p.x + c * 0.27, p.y - c * 0.37 - st.talk * c * 0.03);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const wob = p.reduce ? 0 : Math.sin(p.now / 52) * 0.20;
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass === 0 ? '#24060E' : '#FF6B5E';
        ctx.lineWidth = pass === 0 ? Math.max(1.9, c * 0.054) : Math.max(1.0, c * 0.028);
        ctx.beginPath();
        ctx.moveTo(-c * 0.09, c * 0.04);
        ctx.bezierCurveTo(-c * 0.13, -c * 0.06, -c * 0.02, -c * 0.08, -c * 0.04, c * 0.03);
        ctx.bezierCurveTo(-c * 0.05, c * 0.09, c * 0.04, c * 0.07, c * 0.03, -c * 0.04);
        ctx.bezierCurveTo(c * 0.02, -c * 0.08, c * 0.09, -c * 0.05, c * 0.07 + wob * c * 0.022, c * 0.04);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(c * 0.10, -c * 0.02);
        ctx.lineTo(c * 0.15, -c * 0.10);
        ctx.lineTo(c * 0.14, -c * 0.01);
        ctx.lineTo(c * 0.19, -c * 0.07);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  if (st.w > 0.12) {
    const panicAlpha = vis * clamp01((st.w - 0.12) / 0.45);
    const dropCount = p.reduce ? 2 : 3;
    for (let k = 0; k < dropCount; k++) {
      const dl = ((p.now / 540) + k * 0.37 + p.seed * 0.13) % 1;
      const side = k % 2 === 0 ? 1 : -1;
      const dx = p.x + side * c * (0.31 + dl * 0.17);
      const dy = p.y - c * (0.24 - k * 0.05) - Math.sin(dl * Math.PI) * c * 0.13 + dl * dl * c * 0.16;
      const dr = c * (0.048 + 0.016 * (1 - dl)) * (1 - dl * 0.45);
      ctx.save();
      ctx.globalAlpha = panicAlpha * Math.sin(dl * Math.PI);
      ctx.translate(dx, dy);
      ctx.rotate(side * (0.4 + dl * 0.65));
      ctx.fillStyle = '#0D263B';
      ctx.beginPath();
      ctx.moveTo(0, -dr * 1.4);
      ctx.quadraticCurveTo(dr * 1.15, dr * 0.35, 0, dr * 1.05);
      ctx.quadraticCurveTo(-dr * 1.15, dr * 0.35, 0, -dr * 1.4);
      ctx.fill();
      ctx.fillStyle = '#92EAFF';
      ctx.beginPath();
      ctx.moveTo(0, -dr * 1.1);
      ctx.quadraticCurveTo(dr * 0.85, dr * 0.3, 0, dr * 0.8);
      ctx.quadraticCurveTo(-dr * 0.85, dr * 0.3, 0, -dr * 1.1);
      ctx.fill();
      ctx.restore();
    }
  }
}

/** Общее основание норы + клип-зона моба: вызывает drawBody в локальной системе. */
function renderInBurrow(
  p: GrumbleParams,
  drawBody: (st: BurrowState) => void,
  drawFrontHands?: (st: BurrowState) => void,
): void {
  if (p.age <= 0) return;
  const { ctx, c } = p;
  const st = computeBurrowState(p);

  drawTileCrackAndPitBack(p, st);

  if (st.popScale > 0.02) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(st.pitX, st.pitY, Math.max(1, st.pitRx * 0.96), Math.max(1, st.pitRy * 0.92), 0, 0, Math.PI, false);
    ctx.lineTo(st.pitX - c * 1.35, st.pitY);
    ctx.lineTo(st.pitX - c * 1.35, p.y - c * 1.45);
    ctx.lineTo(st.pitX + c * 1.35, p.y - c * 1.45);
    ctx.lineTo(st.pitX + c * 1.35, st.pitY);
    ctx.closePath();
    ctx.clip();

    const startY = p.y + c * 0.54;
    const endY = p.y - c * 0.05;
    const mobY = startY + (endY - startY) * (st.riseEase + st.bounce * 0.35);

    ctx.translate(p.x + st.jx, mobY + st.jy);
    ctx.rotate(st.rot);
    const puffX = 1 + 0.075 * st.talk * (1 - st.w) - st.w * 0.03 * Math.sin(p.now / 60);
    const puffY = 1 - 0.065 * st.talk * (1 - st.w) + st.w * 0.03 * Math.sin(p.now / 60);
    ctx.scale(st.popScale * 0.94 * puffX, st.popScale * 0.94 * puffY);
    drawBody(st);
    ctx.restore();
  }

  drawPitFrontAndClods(p, st);
  if (drawFrontHands && st.popScale > 0.25 && st.holeEase > 0.2) {
    drawFrontHands(st);
  }
  drawEmoteFX(p, st);
}

/** Общие золотые кольца + искры + вспышка взрыва, к которым каждый вариант добавляет свои осколки и брызги. */
function drawVictoryFlashAndRings(ctx: Ctx, c: number, u: number, seed: number, reduce: boolean): void {
  const out = 1 - Math.pow(1 - u, 2.75);
  if (u < 0.24) {
    const fu = u / 0.24;
    const alpha = (reduce ? 0.28 : 0.90) * (1 - fu);
    const flashR = c * (0.68 + fu * 0.45);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, flashR);
    gr.addColorStop(0, `rgba(255,252,232,${alpha})`);
    gr.addColorStop(0.5, `rgba(255,201,120,${alpha * 0.70})`);
    gr.addColorStop(1, 'rgba(255,201,120,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(0, 0, flashR, 0, Math.PI * 2);
    ctx.fill();

    if (!reduce) {
      ctx.save();
      ctx.globalAlpha = (1 - fu) * 0.92;
      ctx.fillStyle = '#FFFDF0';
      ctx.beginPath();
      for (let i = 0; i < 20; i++) {
        const a = (i * Math.PI) / 10 + seed * 0.3;
        const r = (i % 2 === 0 ? c * 0.74 : c * 0.26) * (1 - fu * 0.25);
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.25);
  ctx.strokeStyle = '#FFC978';
  ctx.lineWidth = Math.max(1.6, c * 0.13 * (1 - u * 0.82));
  ctx.beginPath();
  ctx.arc(0, 0, c * (0.30 + out * 0.94), 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,248,220,0.90)';
  ctx.lineWidth = Math.max(1.1, c * 0.058 * (1 - u));
  ctx.beginPath();
  ctx.arc(0, 0, c * (0.16 + out * 0.64), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawGoldenSparkArcs(ctx: Ctx, c: number, u: number, seed: number, reduce: boolean): void {
  const sparkN = reduce ? 5 : 13;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.45);
  for (let k = 0; k < sparkN; k++) {
    const frac = k / (sparkN - 1 || 1);
    const a = -Math.PI * 0.94 + frac * Math.PI * 0.88 + (rnd(seed, k + 140) - 0.5) * 0.22;
    const vx = Math.cos(a) * c * (0.44 + rnd(seed, k + 150) * 0.68);
    const vy = Math.sin(a) * c * (0.70 + rnd(seed, k + 160) * 0.48);
    const g = c * 1.45;
    const sx = vx * u;
    const sy = vy * u + 0.5 * g * u * u;
    const r = c * (0.068 + rnd(seed, k + 180) * 0.046) * (1 - u * 0.45);

    if (!reduce && u > 0.06) {
      const prevU = Math.max(0, u - 0.14);
      ctx.strokeStyle = 'rgba(255,216,136,0.58)';
      ctx.lineWidth = Math.max(1.0, r * 0.50);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(vx * prevU, vy * prevU + 0.5 * g * prevU * prevU);
      ctx.lineTo(sx, sy);
      ctx.stroke();
    }
    ctx.fillStyle = k % 2 === 0 ? '#FFC978' : '#FFF6CC';
    drawFourPointStar(ctx, sx, sy, r, a + u * 2.2);
  }
  ctx.restore();
}

function drawGoldPressureCracks(ctx: Ctx, rad: number, c: number, s: number, seed: number): void {
  const glow = ctx.createRadialGradient(0, 0, rad * 0.05, 0, 0, rad * 1.15);
  glow.addColorStop(0, `rgba(255,248,215,${0.20 + 0.45 * s})`);
  glow.addColorStop(0.65, `rgba(255,201,120,${0.14 + 0.30 * s})`);
  glow.addColorStop(1, 'rgba(255,201,120,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, rad * 1.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineCap = 'round';
  ctx.lineJoin = 'miter';
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + seed * 0.6;
    const len = rad * (0.50 + 0.58 * s);
    ctx.strokeStyle = '#FFC978';
    ctx.lineWidth = Math.max(1.5, c * (0.030 + 0.028 * s));
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a + 0.22) * len * 0.38, Math.sin(a + 0.22) * len * 0.38);
    ctx.lineTo(Math.cos(a - 0.14) * len * 0.72, Math.sin(a - 0.14) * len * 0.72);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.stroke();

    ctx.strokeStyle = '#FFF9DF';
    ctx.lineWidth = Math.max(0.8, c * 0.015);
    ctx.stroke();
  }
}

// ============================================================================
// ВАРИАНТ A — «СУЩЕСТВО ЭПОХИ» (пузатый мультяшный вирус-ёжик в духе slither.io)
// Толстая мягкая обводка, пухлые булавы-отростки, тяжёлые веки, кривой оскал.
// ============================================================================

function drawVirusCharA(
  ctx: Ctx,
  c: number,
  now: number,
  seed: number,
  w: number,
  talk: number,
  angry: boolean,
  panicEyes = false,
  goldCracks = 0,
): void {
  const easeW = w * w * (3 - 2 * w);
  const bodyR = c * 0.29;
  const ink = '#1A050E';
  const baseCol = '#E84D47';
  const hiCol = '#FF8D82';
  const darkCol = '#6A1426';

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 6 пухлых вирусных булав-отростков (оставляем макушку чуть свободнее для пара и закорючек).
  const spikeAngles = [-2.72, -2.02, -1.16, -0.44, 0.22, 2.92];
  for (let i = 0; i < spikeAngles.length; i++) {
    const baseA = spikeAngles[i];
    const wig = Math.sin(now / (220 - easeW * 110) + seed + i * 1.4) * (0.06 + easeW * 0.12);
    const a = baseA + wig;
    const len = bodyR * (1.36 + (i % 2) * 0.12);
    const tx = Math.cos(a) * len;
    const ty = Math.sin(a) * len;
    const sx = Math.cos(a) * bodyR * 0.72;
    const sy = Math.sin(a) * bodyR * 0.72;
    const knobR = c * (0.064 + (i % 2) * 0.012);

    // Тёмная обводка стебелька и головки-булавы.
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(2.4, c * 0.095);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(tx, ty, knobR + c * 0.026, 0, Math.PI * 2);
    ctx.fill();

    // Цветная заливка булавы.
    ctx.strokeStyle = darkCol;
    ctx.lineWidth = Math.max(1.3, c * 0.050);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.fillStyle = i % 2 === 0 ? '#FF6B5E' : '#FF8678';
    ctx.beginPath();
    ctx.arc(tx, ty, knobR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,240,235,0.65)';
    ctx.beginPath();
    ctx.arc(tx - knobR * 0.25, ty - knobR * 0.25, knobR * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }

  // Пузатое тело вируса: толстый контур + мягкий мультяшный градиент.
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(0, c * 0.015, bodyR + c * 0.036, bodyR * 0.96 + c * 0.036, 0, 0, Math.PI * 2);
  ctx.fill();

  const bodyGrad = ctx.createRadialGradient(-bodyR * 0.28, -bodyR * 0.32, bodyR * 0.08, 0, c * 0.02, bodyR * 1.15);
  bodyGrad.addColorStop(0, hiCol);
  bodyGrad.addColorStop(0.50, baseCol);
  bodyGrad.addColorStop(1, darkCol);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, c * 0.015, bodyR, bodyR * 0.96, 0, 0, Math.PI * 2);
  ctx.fill();

  // Пара вирусных «веснушек»-пор на щеках для фактуры персонажа (не блики милости).
  ctx.fillStyle = 'rgba(72, 10, 24, 0.35)';
  ctx.beginPath();
  ctx.arc(-bodyR * 0.56, c * 0.09, c * 0.036, 0, Math.PI * 2);
  ctx.arc(bodyR * 0.58, c * 0.07, c * 0.028, 0, Math.PI * 2);
  ctx.fill();

  if (goldCracks > 0) {
    drawGoldPressureCracks(ctx, bodyR, c, goldCracks, seed);
  }

  // Глаза: как у «Сома-тупицы» — крупные, с тяжёлыми веками (при w=0) и выпученные при панике/взрыве.
  const lookX = panicEyes ? 0 : Math.max(-1, Math.min(1, Math.sin(now / 650 + seed * 2.1) * 1.4)) * (1 - easeW) + Math.sin(now / 140 + seed) * easeW;
  const lookY = panicEyes ? 0 : Math.cos(now / 170 + seed) * easeW * 0.5;
  const eyeX = c * 0.115;
  const eyeY = -c * 0.045;
  const ew = c * (0.082 + (panicEyes ? 0.032 : easeW * 0.018));
  const eh = c * (panicEyes ? 0.105 : 0.056 + easeW * 0.034);
  const pupilR = c * (panicEyes ? 0.028 : 0.030 - easeW * 0.008);

  for (const s of [-1, 1] as const) {
    ctx.save();
    ctx.translate(s * eyeX, eyeY);
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(0, 0, ew + c * 0.020, eh + c * 0.020, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFDF7';
    ctx.beginPath();
    ctx.ellipse(0, 0, ew, eh, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, ew, eh, 0, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#14040A';
    ctx.beginPath();
    ctx.arc(lookX * ew * 0.36, lookY * eh * 0.36, pupilR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(lookX * ew * 0.36 - pupilR * 0.35, lookY * eh * 0.36 - pupilR * 0.35, Math.max(0.8, pupilR * 0.38), 0, Math.PI * 2);
    ctx.fill();

    if (!panicEyes && easeW < 0.85) {
      ctx.fillStyle = darkCol;
      const drop = (1 - easeW) * eh * 0.58;
      ctx.beginPath();
      ctx.moveTo(-ew * 1.2, -eh * 1.3);
      ctx.lineTo(ew * 1.2, -eh * 1.3);
      ctx.lineTo(ew * 1.2, -eh + drop + s * eh * 0.38 * (1 - easeW));
      ctx.lineTo(-ew * 1.2, -eh + drop - s * eh * 0.38 * (1 - easeW));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Нависающие брови.
    const outY = -eh * (0.95 + 0.1 * easeW) + (panicEyes ? c * 0.025 : easeW * c * 0.032);
    const inY = panicEyes ? -eh * 1.22 : -eh * (0.36 + 0.78 * easeW) + (1 - easeW) * talk * c * 0.015;
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(2.0, c * 0.056);
    ctx.beginPath();
    ctx.moveTo(s * ew * 1.15, outY);
    ctx.lineTo(s * ew * 0.14, inY);
    ctx.stroke();
    ctx.restore();
  }

  // Рот: вредная ухмылка с торчащим клычком / бормотание / испуганный «О» при панике.
  const my = c * 0.125;
  const mw = c * 0.12;
  if (panicEyes || easeW > 0.42) {
    const pan = panicEyes ? 1 : clamp01((easeW - 0.42) / 0.58);
    const wob = Math.sin(now / 42 + seed) * c * 0.012 * pan;
    const oh = c * (0.035 + 0.048 * pan);
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(wob, my, mw * 0.85, oh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FF9C90';
    ctx.beginPath();
    ctx.ellipse(wob, my + oh * 0.35, mw * 0.45, oh * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (talk > 0.14 || angry) {
    const openH = c * (0.04 + 0.035 * Math.max(talk, 0.25) * Math.abs(Math.sin(now / 54)));
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(-mw, my);
    ctx.quadraticCurveTo(0, my - openH * 0.8, mw, my);
    ctx.quadraticCurveTo(0, my + openH * 1.2, -mw, my);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFF2EB';
    ctx.beginPath();
    ctx.moveTo(-mw * 0.55, my - openH * 0.2);
    ctx.lineTo(-mw * 0.25, my - openH * 0.2);
    ctx.lineTo(-mw * 0.40, my + openH * 0.38);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.8, c * 0.046);
    ctx.beginPath();
    ctx.moveTo(-mw * 0.9, my + c * 0.015);
    ctx.quadraticCurveTo(-c * 0.01, my - c * 0.03, mw * 0.85, my + c * 0.01);
    ctx.stroke();
    ctx.fillStyle = '#FFF2EB';
    ctx.beginPath();
    ctx.moveTo(mw * 0.25, my - c * 0.005);
    ctx.lineTo(mw * 0.52, my - c * 0.005);
    ctx.lineTo(mw * 0.38, my - c * 0.052);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawGrumbleA(p: GrumbleParams): void {
  const { ctx, c } = p;
  renderInBurrow(
    p,
    (st) => {
      drawVirusCharA(ctx, c, p.now, p.seed, st.w, st.talk, st.angry);
    },
    (st) => {
      // Короткие пухлые ручки вируса цепляются за край норы (при панике поднимаются вверх).
      const ink = '#1A050E';
      const handCol = '#FF8678';
      const wave = st.w > 0.35 ? Math.sin(p.now / 55 + p.seed) * c * 0.045 * st.w : 0;
      for (const s of [-1, 1] as const) {
        const hx = st.pitX + s * st.pitRx * 0.62;
        const hy = st.pitY - c * 0.02 - wave * s - st.w * c * 0.05;
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.ellipse(hx, hy, c * 0.080, c * 0.056, s * 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = handCol;
        ctx.beginPath();
        ctx.ellipse(hx, hy - c * 0.005, c * 0.056, c * 0.036, s * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  );
}

export function drawBurstA(p: BurstParams): void {
  const { ctx, c } = p;
  const t = clamp01(p.t);
  if (t <= 0 || t >= 1) return;

  ctx.save();
  ctx.translate(p.x, p.y);

  if (t < 0.14) {
    const s = t / 0.14;
    const ease = 1 - Math.pow(1 - s, 2.2);
    ctx.save();
    ctx.scale(1 + 0.30 * ease, 1 - 0.30 * ease);
    drawVirusCharA(ctx, c, p.t * 1000, p.seed, 1, 0, false, true);
    ctx.restore();

    ctx.strokeStyle = `rgba(255,201,120,${0.45 + 0.45 * ease})`;
    ctx.lineWidth = Math.max(1.4, c * 0.048);
    ctx.lineCap = 'round';
    const r = c * (0.48 - 0.08 * ease);
    ctx.beginPath();
    ctx.arc(0, 0, r, -0.75, 0.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI - 0.75, Math.PI + 0.75);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (t < 0.36) {
    const s = (t - 0.14) / 0.22;
    const scale = 0.94 + 0.58 * Math.pow(s, 0.72);
    const jx = p.reduce ? 0 : Math.sin(s * 42 + p.seed) * c * 0.042 * s;
    const jy = p.reduce ? 0 : Math.cos(s * 35 + p.seed) * c * 0.038 * s;
    ctx.translate(jx, jy);
    ctx.scale(scale, scale);
    drawVirusCharA(ctx, c, p.t * 1000, p.seed, 1, 0, true, true, s);
    ctx.restore();
    return;
  }

  const u = (t - 0.36) / 0.64;
  const out = 1 - Math.pow(1 - u, 2.75);
  drawVictoryFlashAndRings(ctx, c, u, p.seed, p.reduce);

  // Капли вирусного геля.
  const splashN = p.reduce ? 6 : 14;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.45);
  for (let k = 0; k < splashN; k++) {
    const a = (k / splashN) * Math.PI * 2 + rnd(p.seed, k) * 0.4;
    const d = c * out * (0.30 + rnd(p.seed, k + 20) * 0.70);
    const r = c * (0.050 + rnd(p.seed, k + 40) * 0.055) * (1 - u * 0.55);
    ctx.save();
    ctx.translate(Math.cos(a) * d, Math.sin(a) * d + c * 0.36 * u * u);
    ctx.rotate(a);
    ctx.fillStyle = '#1A050E';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.45, r * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = k % 3 === 0 ? '#FF9E94' : '#FF6B5E';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.20, r * 0.74, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Оторванные булавы-отростки и вылетевший мультяшный глаз.
  const partN = p.reduce ? 3 : 6;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.5);
  for (let k = 0; k < partN; k++) {
    const a = -Math.PI * 0.9 + (k / (partN - 1 || 1)) * Math.PI * 1.8 + rnd(p.seed, k + 55) * 0.3;
    const d = c * out * (0.32 + rnd(p.seed, k + 65) * 0.60);
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d * 0.82 - c * 0.18 * Math.sin(u * Math.PI) + c * 0.44 * u * u;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a + u * (k % 2 ? 4.4 : -4.4));
    if (k === 0 && !p.reduce && u < 0.78) {
      const sz = c * 0.105 * (1 - u * 0.3);
      ctx.fillStyle = '#1A050E';
      ctx.beginPath();
      ctx.arc(0, 0, sz, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFDF7';
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#14040A';
      ctx.beginPath();
      ctx.arc(sz * 0.18, 0, sz * 0.26, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const sz = c * (0.068 + rnd(p.seed, k + 75) * 0.03) * (1 - u * 0.3);
      ctx.strokeStyle = '#1A050E';
      ctx.lineWidth = Math.max(1.8, sz * 0.85);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-sz * 0.9, 0);
      ctx.lineTo(sz * 0.4, 0);
      ctx.stroke();
      ctx.fillStyle = '#1A050E';
      ctx.beginPath();
      ctx.arc(sz * 0.65, 0, sz * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FF6B5E';
      ctx.beginPath();
      ctx.arc(sz * 0.65, 0, sz * 0.56, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  drawGoldenSparkArcs(ctx, c, u, p.seed, p.reduce);
  ctx.restore();
}

// ============================================================================
// ВАРИАНТ B — «ПАКОСТНИК В НОРЕ» (сквозной вредный гремлин-копатель в капюшоне-вирусе)
// У каждой эпохи у него свой наряд; в эпохе 0 — колючий вирусный колпак с кривыми рожками,
// нос картошкой, хитрый прищур жёлтых глаз, ухмылка набок и цепкие когти на краю норы.
// ============================================================================

function drawVirusCharB(
  ctx: Ctx,
  c: number,
  now: number,
  seed: number,
  w: number,
  talk: number,
  angry: boolean,
  panicMode = false,
  goldCracks = 0,
): void {
  const easeW = w * w * (3 - 2 * w);
  const ink = '#190612';
  // Светлая тёплая розовато-кремовая кожа пакостника: резко читается на тёмной норе и на любом биоме!
  const skinMain = '#E3B4A6';
  const skinDark = '#B87E78';
  const hoodCol = '#FF6B5E';
  const hoodDark = '#9E2430';

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Сутулые плечи-воротник пакостника.
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(0, c * 0.14, c * 0.29, c * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4B1E33';
  ctx.beginPath();
  ctx.ellipse(0, c * 0.14, c * 0.26, c * 0.155, 0, 0, Math.PI * 2);
  ctx.fill();

  // Вирусный наряд эпохи 0: плотный колючий колпак с толстыми колбами-антеннами.
  const earTwitch = Math.sin(now / 260 + seed) * 0.08 * (1 + easeW * 1.4);
  for (const s of [-1, 1] as const) {
    for (const [ang, lenMul] of [[s * 0.42, 1.0], [s * 0.98, 0.86]] as const) {
      const a = -Math.PI * 0.5 + ang + earTwitch * s;
      const sx = s * c * 0.11;
      const sy = -c * 0.13;
      const ex = Math.cos(a) * c * 0.39 * lenMul;
      const ey = -c * 0.04 + Math.sin(a) * c * 0.36 * lenMul;

      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(2.3, c * 0.084);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo((sx + ex) * 0.55, sy - c * 0.06, ex, ey);
      ctx.stroke();

      ctx.strokeStyle = hoodDark;
      ctx.lineWidth = Math.max(1.4, c * 0.046);
      ctx.stroke();

      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(ex, ey, c * 0.064, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hoodCol;
      ctx.beginPath();
      ctx.arc(ex, ey, c * 0.044, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Шапка-капюшон (жёсткий 2-тоновый cel-shading).
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(0, -c * 0.05, c * 0.27, Math.PI * 0.92, Math.PI * 2.08);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = hoodCol;
  ctx.beginPath();
  ctx.arc(0, -c * 0.05, c * 0.245, Math.PI * 0.94, Math.PI * 2.06);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = hoodDark;
  ctx.beginPath();
  ctx.arc(0, -c * 0.05, c * 0.245, -0.35, Math.PI * 0.06);
  ctx.lineTo(0, -c * 0.05);
  ctx.closePath();
  ctx.fill();

  // Мордочка пакостника: широкая, светлая, выразительная.
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(0, c * 0.03, c * 0.24, c * 0.185, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = skinMain;
  ctx.beginPath();
  ctx.ellipse(0, c * 0.03, c * 0.215, c * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Тень под скулой (cel-shading).
  ctx.fillStyle = skinDark;
  ctx.beginPath();
  ctx.ellipse(c * 0.04, c * 0.095, c * 0.16, c * 0.075, 0, 0, Math.PI);
  ctx.fill();

  if (goldCracks > 0) {
    drawGoldPressureCracks(ctx, c * 0.27, c, goldCracks, seed);
  }

  // Хитрые асимметричные глаза: тёмная подводка + яркие янтарные/белые белки.
  const look = panicMode ? 0 : Math.max(-1, Math.min(1, Math.sin(now / 600 + seed * 1.9) * 1.3)) * (1 - easeW) + Math.sin(now / 130 + seed) * easeW;
  for (const s of [-1, 1] as const) {
    const ex = s * c * 0.096;
    const ey = -c * 0.015 + (s < 0 ? c * 0.008 : 0);
    const ew = c * (panicMode ? 0.078 : 0.068 + easeW * 0.014);
    const eh = c * (panicMode ? 0.092 : (s > 0 ? 0.050 : 0.040) + easeW * 0.038);

    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(ex, ey, ew + c * 0.018, eh + c * 0.018, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = panicMode || easeW > 0.45 ? '#FFFDF6' : '#FFE39C';
    ctx.beginPath();
    ctx.ellipse(ex, ey, ew, eh, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#12030A';
    ctx.beginPath();
    ctx.arc(ex + look * ew * 0.35, ey, c * (panicMode ? 0.022 : 0.025), 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.9, c * 0.050);
    ctx.beginPath();
    if (panicMode || easeW > 0.5) {
      ctx.moveTo(ex + s * ew * 1.0, ey - eh * 0.8);
      ctx.lineTo(ex - s * ew * 0.5, ey - eh * 1.5);
    } else {
      ctx.moveTo(ex + s * ew * 1.1, ey - eh * 1.15);
      ctx.lineTo(ex - s * ew * 0.8, ey - eh * 0.32 + talk * c * 0.014);
    }
    ctx.stroke();
  }

  // Крупный картофельный нос (главный силуэт морды пакостника).
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(0, c * 0.048, c * 0.072, c * 0.054, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FF7D70';
  ctx.beginPath();
  ctx.ellipse(-c * 0.006, c * 0.042, c * 0.054, c * 0.038, 0, 0, Math.PI * 2);
  ctx.fill();

  // Нахальная ухмылка набок / крик при панике.
  const my = c * (panicMode || easeW > 0.42 ? 0.142 : 0.132);
  if (panicMode || easeW > 0.42) {
    const pan = panicMode ? 1 : clamp01((easeW - 0.42) / 0.58);
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(Math.sin(now / 40) * c * 0.01 * pan, my, c * 0.086, c * (0.028 + 0.036 * pan), 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const open = (talk > 0.14 || angry) ? c * (0.030 + 0.025 * Math.abs(Math.sin(now / 52))) : 0;
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.6, c * 0.042);
    ctx.beginPath();
    ctx.moveTo(-c * 0.11, my);
    ctx.quadraticCurveTo(c * 0.02, my - c * 0.022 - open, c * 0.12, my - c * 0.015);
    if (open > 0) {
      ctx.quadraticCurveTo(0, my + open * 1.2, -c * 0.11, my);
      ctx.fill();
    } else {
      ctx.stroke();
    }
    ctx.fillStyle = '#FFF5EE';
    ctx.beginPath();
    ctx.moveTo(-c * 0.065, my - c * 0.005);
    ctx.lineTo(-c * 0.020, my - c * 0.005);
    ctx.lineTo(-c * 0.042, my - c * 0.045);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawGrumbleB(p: GrumbleParams): void {
  const { ctx, c } = p;
  renderInBurrow(
    p,
    (st) => {
      drawVirusCharB(ctx, c, p.now, p.seed, st.w, st.talk, st.angry);
    },
    (st) => {
      // Цепкие когтистые лапки пакостника держатся за край норы (стучат при ворчании, сжимаются при панике).
      const ink = '#190612';
      const tap = st.w < 0.4 ? Math.abs(Math.sin(p.now / 120 + p.seed)) * st.talk * c * 0.035 : 0;
      for (const s of [-1, 1] as const) {
        const hx = st.pitX + s * st.pitRx * 0.52;
        const hy = st.pitY + c * 0.01 - (s > 0 ? tap : 0);
        for (const f of [-1, 0, 1]) {
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.ellipse(hx + f * c * 0.032, hy, c * 0.022, c * 0.034, s * 0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#E3B4A6';
          ctx.beginPath();
          ctx.ellipse(hx + f * c * 0.032, hy - c * 0.004, c * 0.014, c * 0.024, s * 0.15, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
  );
}

export function drawBurstB(p: BurstParams): void {
  const { ctx, c } = p;
  const t = clamp01(p.t);
  if (t <= 0 || t >= 1) return;

  ctx.save();
  ctx.translate(p.x, p.y);

  if (t < 0.14) {
    const s = t / 0.14;
    const ease = 1 - Math.pow(1 - s, 2.2);
    ctx.save();
    ctx.scale(1 + 0.34 * ease, 1 - 0.34 * ease);
    drawVirusCharB(ctx, c, p.t * 1000, p.seed, 1, 0, false, true);
    ctx.restore();

    ctx.strokeStyle = `rgba(255,201,120,${0.45 + 0.45 * ease})`;
    ctx.lineWidth = Math.max(1.4, c * 0.048);
    ctx.lineCap = 'round';
    const r = c * (0.48 - 0.08 * ease);
    ctx.beginPath();
    ctx.arc(0, 0, r, -0.75, 0.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI - 0.75, Math.PI + 0.75);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (t < 0.36) {
    const s = (t - 0.14) / 0.22;
    const scale = 0.94 + 0.56 * Math.pow(s, 0.72);
    const jx = p.reduce ? 0 : Math.sin(s * 44 + p.seed) * c * 0.045 * s;
    const jy = p.reduce ? 0 : Math.cos(s * 36 + p.seed) * c * 0.040 * s;
    ctx.translate(jx, jy);
    ctx.scale(scale, scale);
    drawVirusCharB(ctx, c, p.t * 1000, p.seed, 1, 0, true, true, s);
    ctx.restore();
    return;
  }

  const u = (t - 0.36) / 0.64;
  const out = 1 - Math.pow(1 - u, 2.75);
  drawVictoryFlashAndRings(ctx, c, u, p.seed, p.reduce);

  // Сливовые и коралловые брызги + лоскуты вирусного колпака + вылетевший жёлтый глаз.
  const dropN = p.reduce ? 6 : 13;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.45);
  for (let k = 0; k < dropN; k++) {
    const a = (k / dropN) * Math.PI * 2 + rnd(p.seed, k) * 0.4;
    const d = c * out * (0.28 + rnd(p.seed, k + 20) * 0.68);
    const r = c * (0.046 + rnd(p.seed, k + 40) * 0.052) * (1 - u * 0.55);
    ctx.save();
    ctx.translate(Math.cos(a) * d, Math.sin(a) * d + c * 0.38 * u * u);
    ctx.rotate(a);
    ctx.fillStyle = k % 3 === 0 ? '#9B3A5E' : k % 2 === 0 ? '#FF6B5E' : '#581A32';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.35, r * 0.80, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  const scrapN = p.reduce ? 3 : 6;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.5);
  for (let k = 0; k < scrapN; k++) {
    const a = -Math.PI * 0.88 + (k / (scrapN - 1 || 1)) * Math.PI * 1.76 + rnd(p.seed, k + 50) * 0.3;
    const d = c * out * (0.34 + rnd(p.seed, k + 60) * 0.58);
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d * 0.82 - c * 0.20 * Math.sin(u * Math.PI) + c * 0.46 * u * u;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a + u * (k % 2 ? 4.6 : -4.6));
    if (k === 0 && !p.reduce && u < 0.78) {
      const sz = c * 0.095 * (1 - u * 0.3);
      ctx.fillStyle = '#190612';
      ctx.beginPath();
      ctx.arc(0, 0, sz, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFE39C';
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#190612';
      ctx.beginPath();
      ctx.arc(sz * 0.16, 0, sz * 0.25, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const sz = c * 0.088 * (1 - u * 0.3);
      // Лоскут колючего капюшона с рожком.
      ctx.fillStyle = '#190612';
      ctx.beginPath();
      ctx.moveTo(-sz, sz * 0.4);
      ctx.lineTo(0, -sz * 0.9);
      ctx.lineTo(sz, sz * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = k % 2 === 0 ? '#FF6B5E' : '#A42934';
      ctx.beginPath();
      ctx.moveTo(-sz * 0.72, sz * 0.28);
      ctx.lineTo(0, -sz * 0.65);
      ctx.lineTo(sz * 0.72, sz * 0.28);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  drawGoldenSparkArcs(ctx, c, u, p.seed, p.reduce);
  ctx.restore();
}

// ============================================================================
// ВАРИАНТ C — «СИЛУЭТНЫЙ БИО-ДУХ» (Alto's Odyssey плоский силуэт + контровый свет)
// Без чёрных обводок и градиентных шаров: цельный угольно-винный силуэт с коралловой
// контровой подсветкой, парящими спорами и светящимися прорезями глаз и кривого рта.
// ============================================================================

function drawVirusCharC(
  ctx: Ctx,
  c: number,
  now: number,
  seed: number,
  w: number,
  talk: number,
  angry: boolean,
  panicMode = false,
  goldCracks = 0,
): void {
  const easeW = w * w * (3 - 2 * w);
  const silDark = '#18050E';
  const rimGlow = goldCracks > 0 ? mixCol('#FF6B5E', '#FFC978', goldCracks) : '#FF6B5E';
  const coreCol = panicMode || easeW > 0.45 ? '#FFF3EA' : '#FFD3C8';

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Единый органический силуэт вируса с роговидными зубцами (один замкнутый путь — без швов).
  const pts = 24;
  const baseR = c * 0.28;
  const buildSilhouette = (scale: number, oy: number) => {
    ctx.beginPath();
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const lobe = Math.cos(a * 6 + seed * 0.4);
      const pulse = Math.sin(now / (260 - easeW * 120) + i * 0.9 + seed) * (0.04 + easeW * 0.06);
      const r = baseR * (1 + Math.max(0, lobe) * 0.42 + pulse) * scale;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r * 0.94 + oy;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  // Тонкий контровый ореол в стиле Alto.
  ctx.save();
  ctx.globalAlpha = 0.45 + 0.25 * easeW;
  ctx.fillStyle = rimGlow;
  buildSilhouette(1.09, -c * 0.018);
  ctx.fill();
  ctx.restore();

  // Основной плоский тёмный силуэт.
  ctx.fillStyle = silDark;
  buildSilhouette(1.0, 0);
  ctx.fill();

  // Чёткая светящаяся кромка сверху (rim light).
  ctx.strokeStyle = rimGlow;
  ctx.lineWidth = Math.max(1.2, c * 0.032);
  buildSilhouette(0.98, 0);
  ctx.stroke();

  // Парящие вокруг микро-споры (при панике разлетаются и дрожат).
  for (let k = 0; k < 4; k++) {
    const a = -Math.PI * 0.85 + k * 0.56 + Math.sin(now / (420 - easeW * 240) + k) * (0.18 + easeW * 0.25);
    const dist = baseR * (1.42 + easeW * 0.28 + (k % 2) * 0.14);
    const sx = Math.cos(a) * dist;
    const sy = Math.sin(a) * dist * 0.86;
    ctx.fillStyle = rimGlow;
    ctx.beginPath();
    ctx.arc(sx, sy, c * (0.026 + (k % 2) * 0.010), 0, Math.PI * 2);
    ctx.fill();
  }

  if (goldCracks > 0) {
    drawGoldPressureCracks(ctx, baseR, c, goldCracks, seed);
  }

  // Вырезанные светящиеся глаза — главный носитель характера (асимметричный испуг при панике, без мультяшной милоты).
  const look = panicMode ? Math.sin(now / 95 + seed) * 0.45 : Math.max(-1, Math.min(1, Math.sin(now / 650 + seed * 2) * 1.4)) * (1 - easeW) + Math.sin(now / 135 + seed) * easeW;
  const eyeX = c * 0.105;
  const eyeY = -c * 0.035;

  for (const s of [-1, 1] as const) {
    ctx.save();
    ctx.translate(s * eyeX, eyeY);
    if (panicMode || easeW > 0.45) {
      const pan = panicMode ? 1 : clamp01((easeW - 0.45) / 0.55);
      // Чуть разный размер глаз и верхний срез брови домиком — смешной перепуг, не кавай.
      const asym = s > 0 ? 1.08 : 0.88;
      const r = c * (0.056 + 0.030 * pan) * asym;
      ctx.fillStyle = coreCol;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.94, r * 1.06, s * -0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = silDark;
      ctx.beginPath();
      ctx.arc(look * r * 0.36, -r * 0.05, r * 0.30, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Клиновидные сердитые светящиеся глаза, переходящие от щели к кругу.
      const h = c * (0.048 + easeW * 0.032);
      const wEye = c * 0.088;
      ctx.fillStyle = coreCol;
      ctx.beginPath();
      ctx.moveTo(-s * wEye * 0.65, -h * (0.15 + easeW * 0.75));
      ctx.lineTo(s * wEye * 0.85, -h * (1.05 - easeW * 0.25));
      ctx.quadraticCurveTo(s * wEye * 0.55, h * 0.9, -s * wEye * 0.65, h * 0.55);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = silDark;
      ctx.beginPath();
      ctx.arc(look * wEye * 0.28, h * 0.05, c * 0.018, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Светящийся зигзаг-рот (кривая ехидная усмешка / бурчащий оскал / рваный О-крик).
  const my = c * 0.105;
  const mw = c * 0.125;
  ctx.fillStyle = rimGlow;
  if (panicMode || easeW > 0.45) {
    const pan = panicMode ? 1 : clamp01((easeW - 0.45) / 0.55);
    const oh = c * (0.030 + 0.045 * pan);
    ctx.beginPath();
    ctx.moveTo(-mw * 0.7, my);
    ctx.lineTo(-mw * 0.25, my - oh);
    ctx.lineTo(mw * 0.3, my - oh * 0.85);
    ctx.lineTo(mw * 0.72, my);
    ctx.lineTo(mw * 0.25, my + oh);
    ctx.lineTo(-mw * 0.28, my + oh * 0.85);
    ctx.closePath();
    ctx.fill();
  } else if (talk > 0.14 || angry) {
    const h = c * (0.030 + 0.030 * Math.abs(Math.sin(now / 52)));
    ctx.beginPath();
    ctx.moveTo(-mw, my);
    ctx.lineTo(-mw * 0.45, my - h);
    ctx.lineTo(0, my + h * 0.3);
    ctx.lineTo(mw * 0.45, my - h);
    ctx.lineTo(mw, my);
    ctx.lineTo(mw * 0.45, my + h);
    ctx.lineTo(0, my + h * 0.6);
    ctx.lineTo(-mw * 0.45, my + h);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.strokeStyle = rimGlow;
    ctx.lineWidth = Math.max(1.5, c * 0.038);
    ctx.beginPath();
    ctx.moveTo(-mw * 0.85, my + c * 0.015);
    ctx.lineTo(-mw * 0.25, my - c * 0.018);
    ctx.lineTo(mw * 0.25, my + c * 0.012);
    ctx.lineTo(mw * 0.82, my - c * 0.022);
    ctx.stroke();
  }
}

export function drawGrumbleC(p: GrumbleParams): void {
  renderInBurrow(p, (st) => {
    drawVirusCharC(p.ctx, p.c, p.now, p.seed, st.w, st.talk, st.angry);
  });
}

export function drawBurstC(p: BurstParams): void {
  const { ctx, c } = p;
  const t = clamp01(p.t);
  if (t <= 0 || t >= 1) return;

  ctx.save();
  ctx.translate(p.x, p.y);

  if (t < 0.14) {
    const s = t / 0.14;
    const ease = 1 - Math.pow(1 - s, 2.2);
    ctx.save();
    ctx.scale(1 + 0.30 * ease, 1 - 0.30 * ease);
    drawVirusCharC(ctx, c, p.t * 1000, p.seed, 1, 0, false, true);
    ctx.restore();

    ctx.strokeStyle = `rgba(255,201,120,${0.45 + 0.45 * ease})`;
    ctx.lineWidth = Math.max(1.4, c * 0.048);
    ctx.lineCap = 'round';
    const r = c * (0.48 - 0.08 * ease);
    ctx.beginPath();
    ctx.arc(0, 0, r, -0.75, 0.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI - 0.75, Math.PI + 0.75);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (t < 0.36) {
    const s = (t - 0.14) / 0.22;
    const scale = 0.94 + 0.60 * Math.pow(s, 0.72);
    const jx = p.reduce ? 0 : Math.sin(s * 40 + p.seed) * c * 0.040 * s;
    const jy = p.reduce ? 0 : Math.cos(s * 34 + p.seed) * c * 0.036 * s;
    ctx.translate(jx, jy);
    ctx.scale(scale, scale);
    drawVirusCharC(ctx, c, p.t * 1000, p.seed, 1, 0, true, true, s);
    ctx.restore();
    return;
  }

  const u = (t - 0.36) / 0.64;
  const out = 1 - Math.pow(1 - u, 2.75);
  drawVictoryFlashAndRings(ctx, c, u, p.seed, p.reduce);

  // Острые графичные осколки силуэта с коралловой каймой + рой тёмно-коралловых спор.
  const shardN = p.reduce ? 5 : 10;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.45);
  for (let k = 0; k < shardN; k++) {
    const a = (k / shardN) * Math.PI * 2 + rnd(p.seed, k + 10) * 0.38;
    const d = c * out * (0.36 + rnd(p.seed, k + 30) * 0.64);
    const sx = Math.cos(a) * d;
    const sy = Math.sin(a) * d + c * 0.34 * u * u;
    const sz = c * (0.092 + rnd(p.seed, k + 50) * 0.05) * (1 - u * 0.35);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a + u * (k % 2 ? 3.5 : -3.5));
    if (k === 0 && !p.reduce && u < 0.75) {
      // Потухающий светящийся глаз-осколок.
      ctx.fillStyle = '#18050E';
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF3EA';
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.52, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#18050E';
      ctx.strokeStyle = '#FF6B5E';
      ctx.lineWidth = Math.max(1.0, c * 0.025);
      ctx.beginPath();
      ctx.moveTo(sz * 1.1, 0);
      ctx.lineTo(-sz * 0.7, -sz * 0.55);
      ctx.lineTo(-sz * 0.35, sz * 0.60);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Тёмные и коралловые споры-капли.
  const sporeN = p.reduce ? 5 : 12;
  for (let k = 0; k < sporeN; k++) {
    const a = (k / sporeN) * Math.PI * 2 + rnd(p.seed, k + 90) * 0.5;
    const d = c * out * (0.24 + rnd(p.seed, k + 105) * 0.76);
    const r = c * (0.032 + rnd(p.seed, k + 115) * 0.032) * (1 - u * 0.5);
    ctx.fillStyle = k % 2 === 0 ? '#FF6B5E' : '#260814';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d + c * 0.28 * u * u, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  drawGoldenSparkArcs(ctx, c, u, p.seed, p.reduce);
  ctx.restore();
}

// ============================================================================
// ПОЕДАНИЕ СТЕНЫ И ЯГОДЫ У АМЁБЫ (ЭПОХА 0) — БЕЗ ЗУБОВ И ЧЕЛЮСТЕЙ
// Фагоцитоз: вытягивает две плавные ложноножки, обволакивает кусочек,
// мембрана смыкается, и внутри тела виден проглоченный комочек.
// ============================================================================

function drawEngulfedMorsel(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  kind: 'wall' | 'berry',
  alpha: number,
): void {
  if (alpha <= 0.02 || r <= 0.5) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  if (kind === 'berry') {
    const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.1, 0, 0, r);
    grad.addColorStop(0, '#FFF3BE');
    grad.addColorStop(0.55, '#FFC978');
    grad.addColorStop(1, '#CE7720');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(-r * 0.3, -r * 0.3, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Чёткий кусочек стены внутри пищеварительной вакуоли (не теряется на цитоплазме).
    ctx.fillStyle = '#33235C';
    ctx.strokeStyle = '#E0D6FA';
    ctx.lineWidth = Math.max(1.2, r * 0.22);
    ctx.beginPath();
    ctx.moveTo(-r * 0.92, -r * 0.18);
    ctx.lineTo(-r * 0.22, -r * 0.95);
    ctx.lineTo(r * 0.88, -r * 0.35);
    ctx.lineTo(r * 0.78, r * 0.68);
    ctx.lineTo(-r * 0.45, r * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawAmoebaPhagocytosis(p: BiteParams, juicy: boolean): void {
  const { ctx, c } = p;
  const t = clamp01(p.t);
  if (t <= 0 || t >= 1) return;

  // Цвета мембраны и цитоплазмы совпадают с живой амёбой, без шва поперёк головы и без перекрытия глаз.
  const bodyCol = mixCol('#473B72', p.color, 0.58);
  const rimCol = mixCol(p.color, '#FFFFFF', juicy ? 0.54 : 0.44);
  const darkOutline = mixCol(p.color, '#0C0818', 0.46);

  // Стадии:
  // 0..0.36: пухлые округлые ложноножки вытягиваются из передних скул (+0.24c) навстречу цели
  // 0.36..0.58: округлые кончики ложноножек смыкаются перед целью в мягкий купол
  // 0.58..0.74: внешняя мембрана полностью втягивается обратно в контур головы
  // 0.30..0.95: внутри головы (между глазами, y=0) плывёт вакуоль с проглоченным комочком
  const reach =
    t < 0.36
      ? Math.sin((t / 0.36) * Math.PI * 0.5)
      : t < 0.74
        ? Math.cos(((t - 0.36) / 0.38) * Math.PI * 0.5)
        : 0;

  const clasp = t < 0.30 ? 0 : t < 0.54 ? (t - 0.30) / 0.24 : 1;
  const maxReach = juicy ? 0.50 : 0.34;
  const tipX = c * (0.30 + reach * maxReach);
  const spreadY = c * (juicy ? 0.30 : 0.23) * (1 - clasp * 0.90);
  const lobeR = c * (juicy ? 0.145 : 0.105) * (0.55 + 0.45 * Math.min(1, reach * 1.4));

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.ang);

  // 1. Округлые пузырчатые ложноножки, растущие строго из передней кромки головы (не заходят на глаза!).
  if (reach > 0.03) {
    const drawFrontBlob = (pad: number, col: string) => {
      ctx.fillStyle = col;
      ctx.strokeStyle = col;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, (lobeR + pad) * 2);
      for (const s of [-1, 1] as const) {
        // Корень в передней скуле головы (x = +0.25c, y = ±0.26c), чтобы глаза на (+0.12c, ±0.18c) оставались чистыми.
        const bx = c * 0.25;
        const by = s * c * (juicy ? 0.26 : 0.21);
        const mx = c * (0.33 + reach * maxReach * 0.55);
        const my = s * (spreadY + c * (juicy ? 0.08 : 0.04));
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(mx, my, tipX, s * spreadY);
        ctx.stroke();
      }
      if (clasp > 0.12) {
        const domeR = c * (juicy ? 0.24 : 0.18) * Math.min(1, (clasp - 0.12) / 0.65) + pad;
        ctx.beginPath();
        ctx.ellipse(c * 0.30 + reach * c * maxReach * 0.52, 0, domeR * 0.90, domeR * 1.04, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    ctx.save();
    // Клип x >= +0.20c гарантирует, что ложноножки не рисуют шов поперёк затылка и не лезут на глаза.
    ctx.beginPath();
    ctx.rect(c * 0.20, -c, c * 1.4, c * 2);
    ctx.clip();

    ctx.globalAlpha = Math.min(1, reach * 2.2);
    drawFrontBlob(c * 0.026, rgba(darkOutline, 0.45));
    drawFrontBlob(c * 0.012, rimCol);
    drawFrontBlob(-c * 0.022, bodyCol);

    if (juicy && reach > 0.22) {
      ctx.fillStyle = 'rgba(255,255,255,0.44)';
      for (const s of [-1, 1] as const) {
        ctx.beginPath();
        ctx.ellipse(tipX - lobeR * 0.35, s * (spreadY + lobeR * 0.20), lobeR * 0.40, lobeR * 0.20, s * -0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Плавный «мостик» цитоплазмы у самой передней кромки (смягчает стык у x = +0.22c без светлой рамки).
    ctx.save();
    ctx.globalAlpha = Math.min(1, reach * 1.8);
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.ellipse(c * 0.24, 0, c * 0.10, c * (juicy ? 0.26 : 0.21), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Мягкий пузырьковый «чмок» при смыкании мембраны (только в сочном варианте).
  if (juicy && !p.reduce && t >= 0.44 && t <= 0.74) {
    const cu = (t - 0.44) / 0.30;
    ctx.save();
    ctx.globalAlpha = (1 - cu) * 0.55;
    ctx.strokeStyle = p.kind === 'berry' ? '#FFE89E' : rimCol;
    ctx.lineWidth = Math.max(1.2, c * 0.042 * (1 - cu * 0.6));
    ctx.beginPath();
    ctx.arc(c * 0.28, 0, c * (0.28 + cu * 0.14), -0.85, 0.85);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Пищеварительная вакуоль и проглоченный комочек внутри тела амёбы!
  // От переднего края (+0.34c при t=0.30) мягко уплывает вглубь головы (+0.04c к t=0.92).
  if (t >= 0.28) {
    const su = clamp01((t - 0.28) / 0.68);
    const easeIn = 1 - Math.pow(1 - su, 1.9);
    const lumpX = c * (0.34 - 0.30 * easeIn);
    const lumpR = c * (juicy ? 0.125 : 0.105) * (1 - Math.max(0, su - 0.74) * 1.4);
    const lumpAlpha = su > 0.76 ? 1 - (su - 0.76) / 0.24 : Math.min(1, (t - 0.28) / 0.12);

    if (lumpAlpha > 0.03) {
      const vacR = lumpR * (juicy ? 1.58 : 1.38);
      ctx.save();
      ctx.globalAlpha = lumpAlpha * (juicy ? 0.90 : 0.70);
      ctx.fillStyle = p.kind === 'berry' ? 'rgba(255,224,140,0.26)' : 'rgba(215,200,255,0.24)';
      ctx.strokeStyle = p.kind === 'berry' ? 'rgba(255,232,165,0.82)' : rgba(rimCol, 0.85);
      ctx.lineWidth = Math.max(1.1, c * (juicy ? 0.036 : 0.026));
      ctx.beginPath();
      ctx.arc(lumpX, 0, vacR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      drawEngulfedMorsel(ctx, lumpX, 0, lumpR, p.kind, lumpAlpha * 0.96);

      if (juicy) {
        ctx.save();
        ctx.globalAlpha = lumpAlpha * 0.76;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(lumpX - vacR * 0.36, -vacR * 0.36, vacR * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // 4. Крошки стены или сок ягоды снаружи при обхвате (t 0.26..0.96).
  if (t > 0.26) {
    const pu = (t - 0.26) / 0.70;
    const out = 1 - Math.pow(1 - pu, 2.2);
    const n = p.reduce ? (juicy ? 4 : 3) : juicy ? (p.kind === 'berry' ? 9 : 8) : 5;
    const wallLight = '#D4C8F2';
    const wallDark = '#5D4D8C';
    const ox = c * 0.44;

    ctx.save();
    ctx.globalAlpha = 1 - Math.pow(pu, 1.5);
    for (let k = 0; k < n; k++) {
      const spread = ((k / (n - 1 || 1)) - 0.5) * (juicy ? 2.4 : 1.8) + (k % 2 ? 0.15 : -0.15);
      const dist = c * (0.06 + out * (juicy ? 0.36 : 0.24) * (0.75 + (k % 3) * 0.2));
      const px = ox + Math.cos(spread) * dist;
      const py = Math.sin(spread) * dist + c * 0.12 * pu * pu;
      const sz = c * (juicy ? 0.052 : 0.036) * (0.8 + (k % 3) * 0.22) * (1 - pu * 0.35);

      if (p.kind === 'berry') {
        ctx.fillStyle = k === 0 ? '#6FD49A' : k % 2 ? '#FFF0B2' : '#FFC978';
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.fill();
        if (juicy && !p.reduce && k % 3 === 1 && pu < 0.75) {
          drawFourPointStar(ctx, px + sz * 1.4, py - sz, sz * 1.15, pu * 2);
        }
      } else {
        ctx.fillStyle = k % 2 ? wallLight : wallDark;
        ctx.beginPath();
        ctx.moveTo(px - sz, py);
        ctx.lineTo(px, py - sz * 0.92);
        ctx.lineTo(px + sz * 0.95, py + sz * 0.25);
        ctx.lineTo(px - sz * 0.2, py + sz * 0.95);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  ctx.restore();
}

export function drawBiteAmoebaCalm(p: BiteParams): void {
  drawAmoebaPhagocytosis(p, false);
}

export function drawBiteAmoebaJuicy(p: BiteParams): void {
  drawAmoebaPhagocytosis(p, true);
}

// ============================================================================
// ЛАБ-РЕНДЕР В DESIGN/LAB/MOB-VARIANTS.HTML
// ============================================================================

function palOf(epoch: number, b: Biome): EpochPal {
  const ep = EPOCHS[Math.min(epoch, EPOCHS.length - 1)];
  return b.pal ? ({ ...ep.pal, ...b.pal } as EpochPal) : ep.pal;
}

function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const q2 = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + q2, y);
  ctx.arcTo(x + w, y, x + w, y + h, q2);
  ctx.arcTo(x + w, y + h, x, y + h, q2);
  ctx.arcTo(x, y + h, x, y, q2);
  ctx.arcTo(x, y, x + w, y, q2);
  ctx.closePath();
}

function makeClosedTile(b: Biome, s: number, tier: RiskTier | null, variant = 0): HTMLCanvasElement {
  const pal = palOf(0, b);
  const cols = [pal.closed, pal.closed2, mixCol(pal.closed, pal.closed2, 0.5)];
  const base = cols[variant % 3];
  const cv = document.createElement('canvas');
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext('2d')!;
  const gap = Math.max(1.2, s * 0.045);
  const ox = gap;
  const oy = gap;
  const w = s - gap * 2;
  const r = w * 0.28;

  ctx.fillStyle = mixCol(base, '#120824', 0.32);
  roundRectPath(ctx, ox, oy, w, w, r);
  ctx.fill();
  ctx.fillStyle = base;
  roundRectPath(ctx, ox, oy, w, w * 0.92, r);
  ctx.fill();
  ctx.fillStyle = mixCol(base, '#FFFFFF', 0.16);
  roundRectPath(ctx, ox + w * 0.1, oy + w * 0.08, w * 0.8, w * 0.44, r * 0.7);
  ctx.fill();

  if (tier) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    paintRisk(ctx, s, tier, 0);
    ctx.restore();
  }
  return cv;
}

function drawOpenCell(ctx: Ctx, b: Biome, x: number, y: number, s: number, num = 0): void {
  const pal = palOf(0, b);
  ctx.fillStyle = pal.open;
  ctx.fillRect(x, y, s, s);
  ctx.strokeStyle = rgba(pal.line, 0.34);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
  if (num > 0) {
    const fs = Math.max(9, Math.round(s * 0.48));
    ctx.font = `800 ${fs}px "Unbounded", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = pal.num[num];
    ctx.fillText(String(num), x + s * 0.5, y + s * 0.53);
    ctx.globalAlpha = 1;
  }
}

const stage = typeof document !== 'undefined' ? document.getElementById('stage') : null;

function addCard(title: string, sub: string, w: number, h: number, draw: (ctx: Ctx) => void, notesHtml?: string): void {
  if (!stage) return;
  const card = document.createElement('div');
  card.className = 'card';
  const hdr = document.createElement('div');
  hdr.className = 'hdr';
  hdr.innerHTML = `<strong>${title}</strong><span>${sub}</span>`;
  const cv = document.createElement('canvas');
  const dpr = 2;
  cv.width = w * dpr;
  cv.height = h * dpr;
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  draw(ctx);
  card.append(hdr, cv);
  if (notesHtml) {
    const notes = document.createElement('div');
    notes.className = 'notes';
    notes.innerHTML = notesHtml;
    card.append(notes);
  }
  stage.append(card);
}

const VARIANTS = [
  { key: 'A', name: 'A: Вирус-ёжик (slither)', grumble: drawGrumbleA, burst: drawBurstA },
  { key: 'B', name: 'B: Пакостник в норе', grumble: drawGrumbleB, burst: drawBurstB },
  { key: 'C', name: 'C: Силуэт Alto', grumble: drawGrumbleC, burst: drawBurstC },
] as const;

function renderMobsOverview(): void {
  const b = EPOCHS[0].biomes[0];
  const pal = palOf(0, b);
  const W = 328;

  // 1. A, B, C рядом на поле 3×3.
  const gridS = 98;
  const c = 32;
  const gapX = (W - 3 * gridS) / 4;
  const H1 = gridS + 26;
  addCard(
    'Вирус (эпоха 0): A, B, C на поле 3×3',
    'ворчание (wrap=0), без плоской мины',
    W,
    H1,
    (ctx) => {
      ctx.fillStyle = '#070B11';
      ctx.fillRect(0, 0, W, H1);
      const nums = [
        [1, 1, 1],
        [1, 0, 2],
        [1, 2, 1],
      ];
      VARIANTS.forEach((v, idx) => {
        const gx = gapX + idx * (gridS + gapX);
        const gy = 6;
        ctx.save();
        roundRectPath(ctx, gx, gy, gridS, gridS, 6);
        ctx.clip();
        ctx.fillStyle = pal.bg;
        ctx.fillRect(gx, gy, gridS, gridS);
        for (let cy = 0; cy < 3; cy++) {
          for (let cx = 0; cx < 3; cx++) {
            const px = gx + 1 + cx * c;
            const py = gy + 1 + cy * c;
            if (cx === 1 && cy === 1) {
              ctx.drawImage(makeClosedTile(b, c * 2, 'r4', idx), px, py, c, c);
            } else {
              drawOpenCell(ctx, b, px, py, c, nums[cy][cx]);
            }
          }
        }
        v.grumble({
          ctx,
          x: gx + 1 + c * 1.5,
          y: gy + 1 + c * 1.5,
          c,
          now: 1480,
          age: 680,
          seed: idx + 3,
          epoch: 0,
          reduce: false,
          mine: () => {},
          wrap: 0,
          wallColor: pal.closed,
        });
        ctx.restore();
        ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#AFC4D8';
        ctx.fillText(v.name, gx + gridS / 2, gy + gridS + 12);
      });
    },
    `<div><b>A:</b> <span class="pro">+ родной змейкам мультяшный вирус</span> · <span class="con">− булавки мельчат на 30 px</span></div>
     <div><b>B:</b> <span class="pro">+ максимум характера, виден в норе</span> · <span class="con">− костюм впереди темы «вирус»</span></div>
     <div><b>C:</b> <span class="pro">+ чисто читается на 30 px, дух Alto</span> · <span class="con">− жестче, чем округлые змейки</span></div>`,
  );

  // 2. Появление (100 / 250 / 350 / 600 мс).
  const ages = [100, 250, 350, 600];
  const eCell = 40;
  const ePadX = (W - 40 - 4 * eCell) / 4;
  const eRowH = 50;
  const H2 = 16 + 3 * eRowH;
  addCard('Появление из плитки', 'age = 100 / 250 / 350 / 600 мс', W, H2, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, H2);
    ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ages.forEach((a, i) => {
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`${a} мс`, 38 + i * (eCell + ePadX) + eCell / 2, 10);
    });
    VARIANTS.forEach((v, r) => {
      const y = 16 + r * eRowH;
      ctx.font = '700 9px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFC978';
      ctx.fillText(v.key, 8, y + eCell / 2 + 6);
      ages.forEach((age, i) => {
        const x = 38 + i * (eCell + ePadX);
        ctx.drawImage(makeClosedTile(b, eCell * 2, 'r4', r + i), x, y + 5, eCell, eCell);
        v.grumble({
          ctx,
          x: x + eCell / 2,
          y: y + 5 + eCell / 2,
          c: eCell,
          now: 900 + age,
          age,
          seed: r * 7 + 3,
          epoch: 0,
          reduce: false,
          mine: () => {},
          wrap: 0,
          wallColor: pal.closed,
        });
      });
    });
  });

  // 3. Ворчание -> паника (wrap = 0 / 0.5 / 1).
  const wraps = [0, 0.5, 1];
  const wCell = 42;
  const wPadX = (W - 42 - 3 * wCell) / 3;
  const wRowH = 50;
  const H3 = 16 + 3 * wRowH;
  addCard('Ворчание → Паника', 'wrap = 0 / 0.5 / 1', W, H3, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, H3);
    ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    wraps.forEach((wv, i) => {
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`wrap=${wv}`, 40 + i * (wCell + wPadX) + wCell / 2, 10);
    });
    VARIANTS.forEach((v, r) => {
      const y = 16 + r * wRowH;
      ctx.font = '700 9px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFC978';
      ctx.fillText(v.key, 8, y + wCell / 2 + 6);
      wraps.forEach((wv, i) => {
        const x = 40 + i * (wCell + wPadX);
        ctx.drawImage(makeClosedTile(b, wCell * 2, 'r4', r + i), x, y + 5, wCell, wCell);
        v.grumble({
          ctx,
          x: x + wCell / 2,
          y: y + 5 + wCell / 2,
          c: wCell,
          now: 1480,
          age: 680,
          seed: r * 5 + 1,
          epoch: 0,
          reduce: false,
          mine: () => {},
          wrap: wv,
          wallColor: pal.closed,
        });
      });
    });
  });
}

function renderBurstAndBiomes(): void {
  const b = EPOCHS[0].biomes[0];
  const pal = palOf(0, b);
  const W = 328;
  const ts = [0.1, 0.25, 0.4, 0.6, 0.85];
  const colW = (W - 36) / 5;
  const cellS = 58;
  const c = 25;
  const rows = [
    { label: 'A', burst: drawBurstA, reduce: false },
    { label: 'B', burst: drawBurstB, reduce: false },
    { label: 'C', burst: drawBurstC, reduce: false },
    { label: 'A red.', burst: drawBurstA, reduce: true },
  ];
  const H1 = 18 + rows.length * cellS;

  addCard('Взрыв (drawBurst): A, B, C + reduce', 't = 0.1 / 0.25 / 0.4 / 0.6 / 0.85', W, H1, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, H1);
    ctx.font = '700 8px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ts.forEach((tv, i) => {
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`t=${tv}`, 36 + colW * (i + 0.5), 11);
    });
    rows.forEach((row, r) => {
      const y0 = 18 + r * cellS;
      ctx.fillStyle = '#FFC978';
      ctx.textAlign = 'left';
      ctx.fillText(row.label, 4, y0 + cellS * 0.5 + 3);
      ts.forEach((tv, i) => {
        const rx = 36 + i * colW;
        ctx.fillStyle = pal.open;
        ctx.fillRect(rx + 1.5, y0 + 1.5, colW - 3, cellS - 3);
        row.burst({
          ctx,
          x: rx + colW * 0.5,
          y: y0 + cellS * 0.5,
          c,
          t: tv,
          seed: r * 13 + 5,
          epoch: 0,
          color: pal.mine,
          reduce: row.reduce,
          mine: () => {},
        });
      });
    });
  });

  // Кислотное пятно + группа из 3 мобов рядом (проверка контраста и габаритов ~0.25c).
  const acidB = EPOCHS[0].biomes[2];
  const acidPal = palOf(0, acidB);
  const gC = 36;
  const H2 = 128;
  addCard('Биом «Кислотное пятно» и 3 моба рядом', 'контраст и габариты в группе при c=36 px', W, H2, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, H2);
    // Слева: A, B, C на кислотной плитке.
    VARIANTS.forEach((v, idx) => {
      const x = 14 + idx * 48;
      const y = 18;
      drawOpenCell(ctx, acidB, x - 4, y - 4, gC + 8, 0);
      ctx.drawImage(makeClosedTile(acidB, gC * 2, 'r4', idx), x, y, gC, gC);
      v.grumble({
        ctx,
        x: x + gC / 2,
        y: y + gC / 2,
        c: gC,
        now: 1480,
        age: 680,
        seed: idx + 10,
        epoch: 0,
        reduce: false,
        mine: () => {},
        wrap: idx === 2 ? 1 : 0,
        wallColor: acidPal.closed,
      });
      ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(v.key, x + gC / 2, y + gC + 16);
    });

    // Справа: 3 моба рядом (вариант A) в цитоплазме.
    const gx = 172;
    const gy = 10;
    const counts = [
      [1, 2, 2, 1],
      [1, 0, 0, 2],
      [1, 3, 0, 2],
    ];
    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 4; col++) {
        const px = gx + col * gC;
        const py = gy + r * gC;
        if ((col === 1 && r === 1) || (col === 2 && r === 1) || (col === 2 && r === 2)) {
          ctx.drawImage(makeClosedTile(b, gC * 2, 'r4', r + col), px, py, gC, gC);
        } else {
          drawOpenCell(ctx, b, px, py, gC, counts[r][col]);
        }
      }
    }
    const group: [number, number, number][] = [
      [1, 1, 0],
      [2, 1, 0.5],
      [2, 2, 1],
    ];
    group.forEach(([col, r, wv], k) => {
      drawGrumbleA({
        ctx,
        x: gx + (col + 0.5) * gC,
        y: gy + (r + 0.5) * gC,
        c: gC,
        now: 1480,
        age: 720,
        seed: k + 2,
        epoch: 0,
        reduce: false,
        mine: () => {},
        wrap: wv,
        wallColor: pal.closed,
      });
    });
  });
}

function renderAmoebaBite(): void {
  const b = EPOCHS[0].biomes[0];
  const pal = palOf(0, b);
  const W = 328;
  const ts = [0.1, 0.3, 0.55, 0.8];
  const colW = (W - 56) / 4;
  const rowH = 66;
  const c = 36;
  const rows: { label: string; sub: string; kind: 'wall' | 'berry'; fn: (p: BiteParams) => void }[] = [
    { label: 'Вар.1', sub: 'спок. стена', kind: 'wall', fn: drawBiteAmoebaCalm },
    { label: 'Вар.1', sub: 'спок. ягода', kind: 'berry', fn: drawBiteAmoebaCalm },
    { label: 'Вар.2', sub: 'сочн. стена', kind: 'wall', fn: drawBiteAmoebaJuicy },
    { label: 'Вар.2', sub: 'сочн. ягода', kind: 'berry', fn: drawBiteAmoebaJuicy },
  ];
  const H1 = 18 + rows.length * rowH;

  addCard(
    'Амёба (эпоха 0): поедание без зубов и челюстей',
    't = 0.1 / 0.3 / 0.55 / 0.8',
    W,
    H1,
    (ctx) => {
      ctx.fillStyle = '#070B11';
      ctx.fillRect(0, 0, W, H1);
      ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ts.forEach((tv, i) => {
        ctx.fillStyle = '#B4C7DB';
        ctx.fillText(`t=${tv}`, 56 + colW * (i + 0.5), 11);
      });

      rows.forEach((row, r) => {
        const y0 = 18 + r * rowH;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#FFC978';
        ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(row.label, 3, y0 + rowH * 0.42);
        ctx.fillStyle = '#9FB2C6';
        ctx.font = '600 7.8px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(row.sub, 3, y0 + rowH * 0.62);

        ts.forEach((tv, i) => {
          const rx = 56 + i * colW;
          const cy = y0 + rowH * 0.52;
          const headX = rx + colW * 0.36;

          ctx.save();
          roundRectPath(ctx, rx + 1.5, y0 + 2, colW - 3, rowH - 4, 5);
          ctx.clip();
          ctx.fillStyle = pal.open;
          ctx.fillRect(rx, y0, colW, rowH);
          ctx.strokeStyle = rgba(pal.line, 0.34);
          ctx.strokeRect(rx + 0.5, y0 + 0.5, colW - 1, rowH - 1);

          // Цель впереди головы (до полного обхвата t < 0.48).
          const targetX = headX + c * 0.56;
          if (row.kind === 'wall' && tv < 0.48) {
            const shrink = tv < 0.25 ? 1 : 1 - (tv - 0.25) / 0.23;
            const tw = c * 0.72 * (0.45 + 0.55 * shrink);
            ctx.save();
            ctx.globalAlpha = shrink;
            ctx.drawImage(makeClosedTile(b, c * 2, null, 0), targetX - tw * 0.5, cy - tw * 0.5, tw, tw);
            ctx.restore();
          } else if (row.kind === 'berry' && tv < 0.50) {
            drawBerry({
              ctx,
              x: targetX,
              y: cy,
              c,
              now: 1200,
              born: 1,
              eaten: tv < 0.25 ? 0 : (tv - 0.25) / 0.25,
              seed: 4,
              epoch: 0,
              reduce: false,
            });
          }

          // Настоящая амёба из игры!
          drawAmoeba({
            ctx,
            pts: [
              { x: headX, y: cy },
              { x: headX - c * 0.7, y: cy },
            ],
            headAng: 0,
            c,
            now: 1200,
            pal,
            emotion: tv > 0.45 ? 'happy' : 'normal',
            look: 'base',
          });

          row.fn({
            ctx,
            x: headX,
            y: cy,
            c,
            ang: 0,
            t: tv,
            kind: row.kind,
            color: pal.body,
            epoch: 0,
            reduce: false,
          });
          ctx.restore();
        });
      });
    },
    `<div><b>Вар.1 (Спокойнее):</b> <span class="pro">+ аккуратно, не шумит при быстрой копке</span> · <span class="con">− скромнее ягода</span></div>
     <div><b>Вар.2 (Сочнее):</b> <span class="pro">+ упругая мембрана, чёткая вакуоль, сок/крошки</span> · <span class="con">− заметнее перекрывает клетку</span></div>`,
  );

  // Доп. проверка: скин «Розовая амёба» и reduce=true при t=0.3 / 0.55.
  const rosePal: EpochPal = { ...pal, body: '#F08FB6', head: '#FFD3E4' };
  const H2 = 80;
  addCard('Проверка окраса (розовая) и reduce', 'Вар.2 (Сочнее) при t = 0.3 / 0.55', W, H2, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, H2);
    const checks: { label: string; t: number; kind: 'wall' | 'berry'; reduce: boolean }[] = [
      { label: 'ягода t=0.3', t: 0.3, kind: 'berry', reduce: false },
      { label: 'ягода t=0.55', t: 0.55, kind: 'berry', reduce: false },
      { label: 'стена t=0.3', t: 0.3, kind: 'wall', reduce: false },
      { label: 'reduce t=0.55', t: 0.55, kind: 'berry', reduce: true },
    ];
    const cw = W / 4;
    checks.forEach((ch, idx) => {
      const rx = idx * cw;
      const headX = rx + cw * 0.42;
      const cy = 36;
      ctx.save();
      roundRectPath(ctx, rx + 2, 4, cw - 4, 58, 5);
      ctx.clip();
      ctx.fillStyle = pal.open;
      ctx.fillRect(rx, 4, cw, 58);
      if (ch.kind === 'berry' && ch.t < 0.5) {
        drawBerry({ ctx, x: headX + c * 0.56, y: cy, c, now: 1200, born: 1, eaten: ch.t < 0.25 ? 0 : (ch.t - 0.25) / 0.25, seed: 7, epoch: 0, reduce: ch.reduce });
      } else if (ch.kind === 'wall' && ch.t < 0.48) {
        ctx.drawImage(makeClosedTile(b, c * 2, null, 0), headX + c * 0.24, cy - c * 0.32, c * 0.64, c * 0.64);
      }
      drawAmoeba({
        ctx,
        pts: [{ x: headX, y: cy }, { x: headX - c * 0.7, y: cy }],
        headAng: 0,
        c,
        now: 1200,
        pal: rosePal,
        emotion: ch.t > 0.45 ? 'happy' : 'normal',
        look: 'base',
      });
      drawBiteAmoebaJuicy({
        ctx,
        x: headX,
        y: cy,
        c,
        ang: 0,
        t: ch.t,
        kind: ch.kind,
        color: rosePal.body,
        epoch: 0,
        reduce: ch.reduce,
      });
      ctx.restore();
      ctx.font = '600 8px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(ch.label, rx + cw / 2, 74);
    });
  });
}

if (stage) {
  const q = new URLSearchParams(location.search);
  const shot = q.get('shot') ?? 'all';
  if (shot === 'mobs') {
    renderMobsOverview();
  } else if (shot === 'burst') {
    renderBurstAndBiomes();
  } else if (shot === 'bite') {
    renderAmoebaBite();
  } else {
    renderMobsOverview();
    renderBurstAndBiomes();
    renderAmoebaBite();
  }
}
