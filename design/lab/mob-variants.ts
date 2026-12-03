// Лаборатория раздела 9 (эпоха 0 — вторая попытка):
// 1. Три новых цельных варианта моба-вируса (A, B, C) в стиле змеек игры: чистые векторные кривые,
//    ровная толщина обводки, единый образ от появления в норе до взрыва, без плоской мины.
// 2. Два варианта поедания у амёбы (без зубов): ложноножки обволакивают кусок и смыкаются,
//    проглоченный комочек виден внутри, весь эффект остаётся внутри клетки.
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
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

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
// ОБЩАЯ ЧИСТАЯ НОРА, ТРЕЩИНЫ ПОЯВЛЕНИЯ, КОМЬЯ И ЭМОЦИОНАЛЬНЫЕ МАРКЕРЫ
// ============================================================================

interface BurrowState {
  w: number;
  easeW: number;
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
  const easeW = w * w * (3 - 2 * w);
  const emerge = clamp01(p.age / 600);
  const holeOpen = clamp01((p.age - 35) / 245);
  const holeEase = 1 - Math.pow(1 - holeOpen, 2.2);

  const popU = clamp01((p.age - 30) / 510);
  const riseEase = 1 - Math.pow(1 - popU, 2.5);
  const bounce = popU > 0.18 ? Math.sin(popU * Math.PI * 1.55) * (1 - popU) * 0.16 : 0;
  const popScale = popU <= 0 ? 0 : Math.min(1.08, 0.54 + 0.46 * riseEase + bounce * 0.4);

  const cycle = 2100;
  const phase = (p.age + p.seed * 190) % cycle;
  const talkRaw = phase < 950 ? Math.sin((phase / 950) * Math.PI) : 0;
  const talk = talkRaw * (1 - w * 0.65);
  const angry = talk > 0.05;

  const crackShake = !p.reduce && p.age < 240 ? Math.sin(p.age * 0.18 + p.seed) * c * 0.022 * (1 - p.age / 240) : 0;
  const stomp = emerge > 0.8 ? Math.abs(Math.sin(p.now / 150 + p.seed)) * talk * (1 - w) : 0;
  const shakeAmp = p.reduce ? 0 : talk * 0.018 * (1 - w) + w * 0.030;
  const jx = crackShake + Math.sin(p.now / (24 - w * 8) + p.seed) * c * shakeAmp;
  const jy = -stomp * c * 0.042 + (p.reduce ? 0 : Math.cos(p.now / 20 + p.seed * 2) * c * 0.018 * w);
  const rot = p.reduce ? 0 : Math.sin(p.now / 45 + p.seed) * 0.06 * talk * (1 - w) + Math.sin(p.now / 28 + p.seed) * 0.05 * w;

  const pitX = p.x + crackShake * 0.5;
  const pitY = p.y + c * 0.235;
  const pitRx = c * 0.355 * holeEase;
  const pitRy = c * 0.115 * holeEase;

  return {
    w,
    easeW,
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
    wallDark: mixCol(p.wallColor, '#0A0610', 0.56),
    wallLight: mixCol(p.wallColor, '#FFFFFF', 0.24),
    pitDeep: mixCol(p.wallColor, '#040208', 0.88),
  };
}

/** Аккуратные радиальные трещины плитки строго ПОД мобом (исчезают, когда яма открылась). */
function drawTileCracks(p: GrumbleParams, st: BurrowState): void {
  if (p.age >= 380) return;
  const { ctx, c } = p;
  const crA = Math.min(1, p.age / 60) * (1 - Math.max(0, p.age - 150) / 230);
  const spread = clamp01(p.age / 160);
  if (crA <= 0.02) return;

  ctx.save();
  ctx.globalAlpha = crA;
  ctx.translate(st.pitX, st.pitY - c * 0.02);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const rays = [
    { a: -2.50, len: 0.26 },
    { a: -1.57, len: 0.20 },
    { a: -0.64, len: 0.26 },
    { a: 0.26, len: 0.21 },
    { a: 2.88, len: 0.21 },
  ];

  for (const r of rays) {
    const L = c * r.len * spread;
    const mx = Math.cos(r.a + 0.06) * L * 0.55;
    const my = Math.sin(r.a + 0.06) * L * 0.55;
    const ex = Math.cos(r.a) * L;
    const ey = Math.sin(r.a) * L;

    ctx.strokeStyle = st.wallLight;
    ctx.lineWidth = Math.max(1.0, c * 0.030);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();

    ctx.strokeStyle = '#130718';
    ctx.lineWidth = Math.max(0.8, c * 0.018);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBurrowBack(ctx: Ctx, c: number, st: BurrowState, wallColor: string): void {
  if (st.holeEase <= 0.03) return;
  ctx.save();
  // Задний чистый ободок-валик норы.
  ctx.fillStyle = st.wallDark;
  ctx.beginPath();
  ctx.ellipse(st.pitX, st.pitY - c * 0.01, st.pitRx * 1.12, st.pitRy * 1.24, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = mixCol(wallColor, st.wallDark, 0.35);
  ctx.beginPath();
  ctx.ellipse(st.pitX, st.pitY - c * 0.005, st.pitRx * 1.05, st.pitRy * 1.12, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Глубокая яма с ровным краем.
  const pitGrad = ctx.createRadialGradient(
    st.pitX,
    st.pitY - st.pitRy * 0.15,
    st.pitRx * 0.08,
    st.pitX,
    st.pitY,
    st.pitRx * 1.04,
  );
  pitGrad.addColorStop(0, '#050208');
  pitGrad.addColorStop(0.75, st.pitDeep);
  pitGrad.addColorStop(1, st.wallDark);
  ctx.fillStyle = pitGrad;
  ctx.beginPath();
  ctx.ellipse(st.pitX, st.pitY, st.pitRx, st.pitRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function beginBurrowClip(ctx: Ctx, p: GrumbleParams, st: BurrowState): void {
  const { c } = p;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(st.pitX, st.pitY, Math.max(1, st.pitRx * 0.98), Math.max(1, st.pitRy * 0.94), 0, 0, Math.PI, false);
  ctx.lineTo(st.pitX - c * 1.35, st.pitY);
  ctx.lineTo(st.pitX - c * 1.35, p.y - c * 1.45);
  ctx.lineTo(st.pitX + c * 1.35, p.y - c * 1.45);
  ctx.lineTo(st.pitX + c * 1.35, st.pitY);
  ctx.closePath();
  ctx.clip();
}

function drawBurrowFront(ctx: Ctx, c: number, st: BurrowState, wallColor: string): void {
  if (st.holeEase <= 0.03) return;
  ctx.save();
  // Чёткая передняя губа норы: тонкая дуга из 1 плавного полумесяца + 4 аккуратных камешка по бокам.
  ctx.strokeStyle = st.wallDark;
  ctx.lineWidth = Math.max(1.8, c * 0.075) * st.holeEase;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(st.pitX, st.pitY + c * 0.015, st.pitRx * 1.03, st.pitRy * 1.04, 0, 0.08, Math.PI - 0.08);
  ctx.stroke();

  ctx.strokeStyle = wallColor;
  ctx.lineWidth = Math.max(1.2, c * 0.044) * st.holeEase;
  ctx.beginPath();
  ctx.ellipse(st.pitX, st.pitY + c * 0.012, st.pitRx * 1.02, st.pitRy * 1.02, 0, 0.12, Math.PI - 0.12);
  ctx.stroke();

  // Четыре чистых круглых камешка по краям входа (симметрично и без грязи).
  const stones = [
    { x: -0.92, y: 0.25, rx: 0.056, ry: 0.036 },
    { x: -0.52, y: 0.88, rx: 0.048, ry: 0.030 },
    { x: 0.52, y: 0.88, rx: 0.048, ry: 0.030 },
    { x: 0.92, y: 0.25, rx: 0.056, ry: 0.036 },
  ];
  for (const s of stones) {
    const sx = st.pitX + s.x * st.pitRx;
    const sy = st.pitY + s.y * st.pitRy + c * 0.015;
    const rw = c * s.rx * st.holeEase;
    const rh = c * s.ry * st.holeEase;
    ctx.fillStyle = st.wallDark;
    ctx.beginPath();
    ctx.ellipse(sx, sy + c * 0.008, rw * 1.18, rh * 1.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = st.wallLight;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBurrowClods(p: GrumbleParams, st: BurrowState): void {
  if (p.age < 40 || p.age > 480) return;
  const { ctx, c } = p;
  const u = clamp01((p.age - 40) / 440);
  // Комья летят в стороны от края ямы, не перекрывая мордочку в центре!
  const clods = p.reduce
    ? [-0.95, -0.68, 0.68, 0.95]
    : [-1.05, -0.82, -0.58, 0.58, 0.82, 1.05];

  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.75);
  for (let k = 0; k < clods.length; k++) {
    const side = clods[k];
    const vx = side * c * 0.38;
    const vy = -c * (0.42 + (1.1 - Math.abs(side)) * 0.22);
    const cx = st.pitX + side * st.pitRx * 0.55 + vx * u;
    const cy = st.pitY - c * 0.04 + vy * u + c * 0.72 * u * u;
    const sz = c * (0.032 + (k % 2) * 0.010) * (1 - u * 0.35);

    ctx.fillStyle = st.wallDark;
    ctx.beginPath();
    ctx.arc(cx, cy, sz * 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = k % 2 === 0 ? st.wallLight : p.wallColor;
    ctx.beginPath();
    ctx.arc(cx, cy, sz, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Чистые минималистичные значки эмоций по краям головы (не залезают на лицо). */
function drawMoodEmotes(p: GrumbleParams, st: BurrowState): void {
  if (p.age <= 280) return;
  const { ctx, c } = p;
  const vis = clamp01((p.age - 280) / 160);

  // Жилка злости при ворчании (wrap < 0.75).
  if (st.w < 0.75) {
    const a = vis * (1 - st.w / 0.75);
    const vx = p.x - c * 0.35;
    const vy = p.y - c * 0.34;
    const vs = c * (0.068 + 0.016 * st.talk);
    ctx.save();
    ctx.translate(vx, vy);
    ctx.globalAlpha = a * (0.65 + 0.35 * st.talk);
    ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? '#1A0814' : '#FF6B5E';
      ctx.lineWidth = pass === 0 ? Math.max(2.0, c * 0.056) : Math.max(1.0, c * 0.028);
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(sx * vs * 0.30, sy * vs);
        ctx.quadraticCurveTo(sx * vs * 0.34, sy * vs * 0.34, sx * vs, sy * vs * 0.30);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Два чистых пузырька пара/ворчания справа сверху.
    if (st.talk > 0.12) {
      const nPuff = p.reduce ? 1 : 2;
      for (let k = 0; k < nPuff; k++) {
        const life = ((p.now / 700) + k * 0.5) % 1;
        const px = p.x + c * (0.28 + life * 0.08 + k * 0.07);
        const py = p.y - c * (0.30 + life * 0.18 + k * 0.05);
        const pr = c * (0.036 - life * 0.012);
        ctx.save();
        ctx.globalAlpha = a * Math.sin(life * Math.PI) * st.talk * 0.78;
        ctx.fillStyle = '#1A0814';
        ctx.beginPath();
        ctx.arc(px, py, pr * 1.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFD6CF';
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Чистые капли пота при панике (wrap > 0.25).
  if (st.w > 0.25) {
    const panicA = vis * clamp01((st.w - 0.25) / 0.45);
    const sides = p.reduce ? [1] : [-1, 1];
    for (let k = 0; k < sides.length; k++) {
      const side = sides[k];
      const dl = ((p.now / 520) + k * 0.48) % 1;
      const dx = p.x + side * c * (0.32 + dl * 0.13);
      const dy = p.y - c * 0.25 - Math.sin(dl * Math.PI) * c * 0.11 + dl * dl * c * 0.14;
      const dr = c * 0.044 * (1 - dl * 0.35);

      ctx.save();
      ctx.globalAlpha = panicA * Math.sin(dl * Math.PI);
      ctx.translate(dx, dy);
      ctx.rotate(side * (0.38 + dl * 0.55));

      ctx.fillStyle = '#0D2236';
      ctx.beginPath();
      ctx.moveTo(0, -dr * 1.45);
      ctx.quadraticCurveTo(dr * 1.15, dr * 0.35, 0, dr * 1.05);
      ctx.quadraticCurveTo(-dr * 1.15, dr * 0.35, 0, -dr * 1.45);
      ctx.fill();

      ctx.fillStyle = '#8FE8FF';
      ctx.beginPath();
      ctx.moveTo(0, -dr * 1.12);
      ctx.quadraticCurveTo(dr * 0.84, dr * 0.30, 0, dr * 0.80);
      ctx.quadraticCurveTo(-dr * 0.84, dr * 0.30, 0, -dr * 1.12);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-dr * 0.22, dr * 0.12, Math.max(0.7, dr * 0.22), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

/** Общие победные кольца и золотые дуги искр для фаз 3-4 взрыва. */
function drawVictoryBurstFrame(
  p: BurstParams,
  u: number,
  out: number,
  drawShards: (u: number, out: number) => void,
): void {
  const { ctx, c } = p;

  if (u < 0.24) {
    const fu = u / 0.24;
    const alpha = (p.reduce ? 0.28 : 0.90) * (1 - fu);
    const flashR = c * (0.64 + fu * 0.44);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, flashR);
    gr.addColorStop(0, `rgba(255,252,232,${alpha})`);
    gr.addColorStop(0.5, `rgba(255,201,120,${alpha * 0.72})`);
    gr.addColorStop(1, 'rgba(255,201,120,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(0, 0, flashR, 0, Math.PI * 2);
    ctx.fill();

    if (!p.reduce) {
      ctx.save();
      ctx.globalAlpha = (1 - fu) * 0.92;
      ctx.fillStyle = '#FFFDF0';
      const rays = 8;
      ctx.beginPath();
      for (let i = 0; i < rays * 2; i++) {
        const a = (i * Math.PI) / rays;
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

  // Двойное победное кольцо.
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.25);
  ctx.strokeStyle = '#FFC978';
  ctx.lineWidth = Math.max(1.5, c * 0.13 * (1 - u * 0.80));
  ctx.beginPath();
  ctx.arc(0, 0, c * (0.28 + out * 0.94), 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,248,220,0.88)';
  ctx.lineWidth = Math.max(1.0, c * 0.055 * (1 - u));
  ctx.beginPath();
  ctx.arc(0, 0, c * (0.14 + out * 0.62), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  drawShards(u, out);

  // Золотые 4-лучевые искры по чистым параболам.
  const sparkN = p.reduce ? 4 : 10;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.45);
  ctx.fillStyle = '#FFC978';
  for (let k = 0; k < sparkN; k++) {
    const frac = k / (sparkN - 1 || 1);
    const a = -Math.PI * 0.92 + frac * Math.PI * 0.84;
    const vx = Math.cos(a) * c * (0.52 + (k % 3) * 0.22);
    const vy = Math.sin(a) * c * (0.76 + (k % 2) * 0.26);
    const sx = vx * u;
    const sy = vy * u + c * 0.72 * u * u;
    const sr = c * (0.068 + (k % 2) * 0.022) * (1 - u * 0.45);
    drawFourPointStar(ctx, sx, sy, sr, u * (k % 2 ? 2.5 : -2.5));
  }
  ctx.restore();
}

// Чистый мультяшный глаз в стиле creatures.ts (с ровной обводкой сокета, клип-веком и бликом).
function drawCleanEye(
  ctx: Ctx,
  ex: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  lookX: number,
  lookY: number,
  lidCover: number,
  browSlant: number,
  lidColor: string,
  socketColor: string,
  outlineW: number,
  panic = 0,
): void {
  const r = Math.max(rx, ry);
  ctx.save();
  ctx.translate(ex, ey);

  // Внешний тёмный сокет равномерной толщины.
  ctx.fillStyle = socketColor;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx + outlineW * 0.72, ry + outlineW * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();

  // Белок.
  ctx.fillStyle = '#F7F8FC';
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Зрачок + веко внутри clip().
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.clip();

  const pr = r * lerp(0.46, 0.30, panic);
  const px = lookX * rx * 0.34;
  const py = lookY * ry * 0.30;
  ctx.fillStyle = '#130612';
  ctx.beginPath();
  ctx.arc(px, py, pr, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(px - pr * 0.34, py - pr * 0.34, Math.max(0.7, pr * 0.32), 0, Math.PI * 2);
  ctx.fill();

  if (lidCover > 0.02) {
    ctx.save();
    ctx.rotate(side * browSlant);
    const lidBottom = -ry + ry * 2 * lidCover;
    ctx.fillStyle = lidColor;
    ctx.fillRect(-r * 1.5, -r * 1.5, r * 3.0, lidBottom + r * 1.5);
    ctx.strokeStyle = socketColor;
    ctx.lineWidth = Math.max(1.0, outlineW * 0.85);
    ctx.beginPath();
    ctx.moveTo(-r * 1.5, lidBottom);
    ctx.lineTo(r * 1.5, lidBottom);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  ctx.restore();
}

// ============================================================================
// ВАРИАНТ A — «ВИРУС-СЛИЗНЯК» (SLITHER / CATBOSS: ПУХЛЫЕ РОЖКИ-ПРИСОСКИ, ГЛАДКИЙ ГЛЯНЕЦ)
// ============================================================================

const HORN_ANGLES_A = [-2.92, -2.24, -1.5708, -0.90, -0.22];

function traceHornA(ctx: Ctx, angle: number, baseR: number, tipR: number, baseW: number, tipW: number): void {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const nx = -sa;
  const ny = ca;

  const bx = ca * baseR;
  const by = sa * baseR;
  const tx = ca * tipR;
  const ty = sa * tipR;
  const midR = lerp(baseR, tipR, 0.56);
  const midW = lerp(baseW, tipW, 0.26);

  ctx.beginPath();
  ctx.moveTo(bx + nx * baseW, by + ny * baseW);
  ctx.quadraticCurveTo(ca * midR + nx * midW, sa * midR + ny * midW, tx + nx * tipW, ty + ny * tipW);
  ctx.arc(tx, ty, tipW, angle + Math.PI * 0.5, angle - Math.PI * 0.5, true);
  ctx.quadraticCurveTo(ca * midR - nx * midW, sa * midR - ny * midW, bx - nx * baseW, by - ny * baseW);
  ctx.closePath();
}

function drawVirusBodyA(
  ctx: Ctx,
  c: number,
  easeW: number,
  talk: number,
  lookX: number,
  lookY: number,
  glowCrack = 0,
): void {
  const lw = Math.max(1.4, c * 0.048);
  const outline = '#1A0814';
  const bodyCol = '#E44644';
  const shadowCol = '#AF262E';
  const hiCol = '#FF9280';
  const spotCol = '#B42830';

  const rx = c * 0.275;
  const ry = c * 0.255;
  const hornBaseR = c * 0.21;
  const hornTipR = c * 0.355;
  const hornBaseW = c * 0.036;
  const hornTipW = c * 0.052;

  // Pass 1: Единый ровный контур (строго ровной толщины lw вокруг каждого рожка и тела).
  ctx.fillStyle = outline;
  ctx.strokeStyle = outline;
  ctx.lineWidth = lw * 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (let i = 0; i < HORN_ANGLES_A.length; i++) {
    const a = HORN_ANGLES_A[i];
    const rScale = i === 2 ? 1.03 : i === 0 || i === 4 ? 0.96 : 1.0;
    traceHornA(ctx, a, hornBaseR, hornTipR * rScale, hornBaseW, hornTipW);
    ctx.stroke();
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(0, c * 0.015, rx + lw, ry + lw, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pass 2a: Заливка рожек + чёткий глянцевый блик сверху-слева на каждом кончике.
  for (let i = 0; i < HORN_ANGLES_A.length; i++) {
    const a = HORN_ANGLES_A[i];
    const rScale = i === 2 ? 1.03 : i === 0 || i === 4 ? 0.96 : 1.0;
    const tr = hornTipR * rScale;
    ctx.fillStyle = bodyCol;
    traceHornA(ctx, a, hornBaseR, tr, hornBaseW, hornTipW);
    ctx.fill();

    const hx = Math.cos(a) * tr - hornTipW * 0.24;
    const hy = Math.sin(a) * tr - hornTipW * 0.26;
    ctx.fillStyle = hiCol;
    ctx.beginPath();
    ctx.arc(hx, hy, hornTipW * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pass 2b: Тело (база + клип-тень снизу + глянцевый полумесяц сверху + 2 чистых пятна).
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, c * 0.015, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = bodyCol;
  ctx.fill();
  ctx.clip();

  ctx.fillStyle = shadowCol;
  ctx.beginPath();
  ctx.ellipse(0, c * 0.20, rx * 1.1, ry * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = hiCol;
  ctx.beginPath();
  ctx.ellipse(-c * 0.055, -c * 0.145, rx * 0.58, ry * 0.26, -0.18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = spotCol;
  ctx.beginPath();
  ctx.arc(-c * 0.185, c * 0.09, c * 0.042, 0, Math.PI * 2);
  ctx.arc(c * 0.195, c * 0.075, c * 0.036, 0, Math.PI * 2);
  ctx.fill();

  if (glowCrack > 0.02) {
    ctx.strokeStyle = '#FFC978';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.4, c * 0.036 * (0.6 + glowCrack * 0.6));
    for (let k = 0; k < 5; k++) {
      const a = -Math.PI * 0.85 + k * 0.68;
      const r1 = c * (0.14 + glowCrack * 0.14);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(a + 0.18) * r1 * 0.55, Math.sin(a + 0.18) * r1 * 0.55, Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Глаза: при ворчании насуплены тяжёлым веком (catboss), при панике раскрываются широко.
  const eyeX = c * 0.105;
  const eyeY = -c * 0.035;
  const eyeR = c * lerp(0.068, 0.082, easeW);
  const lidCover = lerp(0.42, 0.0, clamp01(easeW * 1.25));
  const browSlant = lerp(-0.34, 0.15, easeW);

  for (const side of [-1, 1] as const) {
    drawCleanEye(
      ctx,
      side * eyeX,
      eyeY,
      side,
      eyeR,
      eyeR * lerp(0.92, 1.05, easeW),
      lookX,
      lookY,
      lidCover,
      browSlant,
      '#C63132',
      outline,
      lw,
      easeW,
    );
  }

  // Рот: вредная ухмылка -> сжатая нервная гримаса на 0.5 -> "О"-рот при панике.
  const my = c * 0.115;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (easeW > 0.62) {
    const pan = clamp01((easeW - 0.62) / 0.38);
    const mw = c * lerp(0.085, 0.072, pan);
    const mh = c * lerp(0.030, 0.064, pan);
    ctx.fillStyle = outline;
    ctx.beginPath();
    ctx.ellipse(0, my, mw + lw * 0.65, mh + lw * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#330A14';
    ctx.beginPath();
    ctx.ellipse(0, my, mw, mh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FF8A7E';
    ctx.beginPath();
    ctx.ellipse(0, my + mh * 0.42, mw * 0.52, mh * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (easeW > 0.25) {
    // Нервный сжатый волнистый рот при полу-обвитии (wrap=0.5).
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.4, c * 0.042);
    ctx.beginPath();
    ctx.moveTo(-c * 0.09, my);
    ctx.quadraticCurveTo(-c * 0.04, my - c * 0.025, 0, my);
    ctx.quadraticCurveTo(c * 0.04, my + c * 0.025, c * 0.09, my);
    ctx.stroke();
  } else if (talk > 0.16) {
    const ch = talk * (1 - easeW);
    const mw = c * 0.095;
    const mh = c * (0.026 + 0.026 * ch);
    ctx.fillStyle = outline;
    ctx.beginPath();
    ctx.ellipse(0, my, mw + lw * 0.55, mh + lw * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#330A14';
    ctx.beginPath();
    ctx.ellipse(0, my, mw, mh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFF7F2';
    ctx.beginPath();
    ctx.roundRect(-c * 0.055, my - mh * 0.85, c * 0.036, mh * 0.55, c * 0.01);
    ctx.fill();
  } else {
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.5, c * 0.044);
    ctx.beginPath();
    ctx.moveTo(-c * 0.10, my + c * 0.015);
    ctx.quadraticCurveTo(0, my - c * 0.038, c * 0.10, my + c * 0.01);
    ctx.stroke();

    ctx.fillStyle = '#FFF7F2';
    ctx.beginPath();
    ctx.moveTo(-c * 0.068, my - c * 0.004);
    ctx.lineTo(-c * 0.030, my - c * 0.010);
    ctx.lineTo(-c * 0.048, my - c * 0.045);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawGrumbleA(p: GrumbleParams): void {
  const { ctx, c } = p;
  if (p.age <= 0) return;
  const st = computeBurrowState(p);

  drawTileCracks(p, st);
  drawBurrowBack(ctx, c, st, p.wallColor);

  if (st.popScale > 0.02) {
    beginBurrowClip(ctx, p, st);
    const startY = p.y + c * 0.52;
    const endY = p.y - c * 0.035;
    const mobY = lerp(startY, endY, st.riseEase + st.bounce * 0.35);

    ctx.translate(p.x + st.jx, mobY + st.jy);
    ctx.rotate(st.rot);
    const puffX = 1 + 0.065 * st.talk * (1 - st.w) - st.w * 0.025 * Math.sin(p.now / 65);
    const puffY = 1 - 0.055 * st.talk * (1 - st.w) + st.w * 0.025 * Math.sin(p.now / 65);
    ctx.scale(st.popScale * puffX, st.popScale * puffY);

    const slowLook = Math.max(-1, Math.min(1, Math.sin(p.now / 720 + p.seed) * 1.4));
    const lookX = lerp(slowLook, Math.sin(p.now / 145 + p.seed), st.easeW);
    const lookY = Math.cos(p.now / 180 + p.seed) * st.easeW * 0.6;
    drawVirusBodyA(ctx, c, st.easeW, st.talk, lookX, lookY, 0);
    ctx.restore();
  }

  drawBurrowFront(ctx, c, st, p.wallColor);
  drawBurrowClods(p, st);
  drawMoodEmotes(p, st);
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
    ctx.scale(1 + 0.30 * ease, 1 - 0.28 * ease);
    drawVirusBodyA(ctx, c, 1, 0, 0, 0, 0);
    ctx.restore();

    ctx.strokeStyle = `rgba(255,201,120,${0.48 + 0.45 * ease})`;
    ctx.lineWidth = Math.max(1.4, c * 0.048);
    ctx.lineCap = 'round';
    const r = c * (0.48 - 0.07 * ease);
    ctx.beginPath();
    ctx.arc(0, 0, r, -0.7, 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI - 0.7, Math.PI + 0.7);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (t < 0.36) {
    const s = (t - 0.14) / 0.22;
    const scale = 0.96 + 0.56 * Math.pow(s, 0.72);
    const jx = p.reduce ? 0 : Math.sin(s * 40 + p.seed) * c * 0.036 * s;
    const jy = p.reduce ? 0 : Math.cos(s * 34 + p.seed) * c * 0.032 * s;
    ctx.translate(jx, jy);
    ctx.scale(scale, scale);
    drawVirusBodyA(ctx, c, 1, 0, 0, 0, s);
    ctx.restore();
    return;
  }

  const u = (t - 0.36) / 0.64;
  const out = 1 - Math.pow(1 - u, 2.7);
  drawVictoryBurstFrame(p, u, out, (uu, oo) => {
    // 10 круглых брызг + 5 отлетающих рожек-присосок + 1 глаз!
    const dropN = p.reduce ? 5 : 10;
    ctx.save();
    ctx.globalAlpha = 1 - Math.pow(uu, 1.45);
    for (let k = 0; k < dropN; k++) {
      const a = (k / dropN) * Math.PI * 2 + 0.25;
      const d = c * oo * (0.34 + (k % 3) * 0.22);
      const r = c * (0.056 + (k % 2) * 0.024) * (1 - uu * 0.5);
      const sx = Math.cos(a) * d;
      const sy = Math.sin(a) * d + c * 0.36 * uu * uu;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(a);
      ctx.fillStyle = '#1A0814';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.35 + c * 0.015, r * 0.9 + c * 0.015, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = k % 3 === 0 ? '#FF8D7C' : '#E44644';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.28, r * 0.84, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5 отлетевших рожек.
    for (let i = 0; i < HORN_ANGLES_A.length; i++) {
      const a = HORN_ANGLES_A[i];
      const d = c * (0.28 + oo * 0.62);
      const hx = Math.cos(a) * d;
      const hy = Math.sin(a) * d + c * 0.34 * uu * uu;
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(a + uu * (i % 2 ? 2.8 : -2.8));
      const r = c * 0.068 * (1 - uu * 0.35);
      ctx.fillStyle = '#1A0814';
      ctx.beginPath();
      ctx.arc(0, 0, r + c * 0.02, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E44644';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FF8D7C';
      ctx.beginPath();
      ctx.arc(-r * 0.25, -r * 0.25, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (!p.reduce && uu < 0.78) {
      const ex = -c * (0.14 + oo * 0.50);
      const ey = -c * (0.18 + oo * 0.26) + c * 0.42 * uu * uu;
      const er = c * 0.072 * (1 - uu * 0.3);
      ctx.fillStyle = '#1A0814';
      ctx.beginPath();
      ctx.arc(ex, ey, er * 1.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F7F8FC';
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#130612';
      ctx.beginPath();
      ctx.arc(ex + er * 0.2, ey, er * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  ctx.restore();
}

// ============================================================================
// ВАРИАНТ B — «ПАНЦИРНЫЙ ПАКОСТНИК» (ПАРАЗИТ В ХИТИНОВОЙ КАСКЕ С КОГТЯМИ НА КРАЮ НОРЫ)
// ============================================================================

function traceShellContourB(ctx: Ctx, c: number): void {
  const w = c * 0.305;
  const topY = -c * 0.245;
  const browY = -c * 0.045;

  // Математически точный симметричный панцирь-каска с 3 гладкими роговыми гребнями.
  ctx.beginPath();
  ctx.moveTo(-w, c * 0.04);
  ctx.quadraticCurveTo(-w * 1.04, -c * 0.10, -c * 0.25, -c * 0.155);
  ctx.quadraticCurveTo(-c * 0.34, -c * 0.25, -c * 0.28, -c * 0.32);
  ctx.quadraticCurveTo(-c * 0.19, -c * 0.24, -c * 0.11, -c * 0.22);
  ctx.quadraticCurveTo(-c * 0.055, topY - c * 0.11, 0, topY - c * 0.13);
  ctx.quadraticCurveTo(c * 0.055, topY - c * 0.11, c * 0.11, -c * 0.22);
  ctx.quadraticCurveTo(c * 0.19, -c * 0.24, c * 0.28, -c * 0.32);
  ctx.quadraticCurveTo(c * 0.34, -c * 0.25, c * 0.25, -c * 0.155);
  ctx.quadraticCurveTo(w * 1.04, -c * 0.10, w, c * 0.04);
  ctx.quadraticCurveTo(c * 0.16, -c * 0.095, 0, browY);
  ctx.quadraticCurveTo(-c * 0.16, -c * 0.095, -w, c * 0.04);
  ctx.closePath();
}

function drawShellBugBodyB(
  ctx: Ctx,
  c: number,
  easeW: number,
  talk: number,
  lookX: number,
  lookY: number,
  glowCrack = 0,
): void {
  const lw = Math.max(1.4, c * 0.048);
  const outline = '#180712';
  const faceCol = '#842840';
  const faceDark = '#561529';
  const shellCol = '#DF4944';
  const shellDark = '#AB262B';
  const shellHi = '#FF8D7C';

  const bodyRx = c * 0.265;
  const bodyRy = c * 0.215;
  const bodyY = c * 0.055;
  const hoodLift = -easeW * c * 0.045;

  // 1. Тёмная обводка нижней тушки + каски (строго равномерный stroke(lw*2) на точном контуре!).
  ctx.fillStyle = outline;
  ctx.beginPath();
  ctx.ellipse(0, bodyY, bodyRx + lw, bodyRy + lw, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(0, hoodLift);
  traceShellContourB(ctx, c);
  ctx.strokeStyle = outline;
  ctx.lineWidth = lw * 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.fillStyle = outline;
  ctx.fill();
  ctx.restore();

  // 2. Лицо/туловище под панцирем.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, bodyY, bodyRx, bodyRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = faceCol;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = faceDark;
  ctx.beginPath();
  ctx.ellipse(0, bodyY + bodyRy * 0.72, bodyRx * 1.1, bodyRy * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3. Глаза под козырьком.
  const eyeX = c * 0.112;
  const eyeY = -c * 0.005;
  const eyeR = c * lerp(0.068, 0.082, easeW);
  const lidCover = lerp(0.32, 0.0, clamp01(easeW * 1.3));
  for (const side of [-1, 1] as const) {
    drawCleanEye(
      ctx,
      side * eyeX,
      eyeY,
      side,
      eyeR,
      eyeR * lerp(0.92, 1.06, easeW),
      lookX,
      lookY,
      lidCover,
      lerp(-0.26, 0.12, easeW),
      '#681C31',
      outline,
      lw,
      easeW,
    );
  }

  // 4. Вредный зубастый рот -> испуганный "О"-рот при панике.
  const my = c * 0.135;
  if (easeW > 0.55) {
    const pan = clamp01((easeW - 0.55) / 0.45);
    const mw = c * lerp(0.088, 0.072, pan);
    const mh = c * lerp(0.030, 0.058, pan);
    ctx.fillStyle = outline;
    ctx.beginPath();
    ctx.ellipse(0, my, mw + lw * 0.6, mh + lw * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#250610';
    ctx.beginPath();
    ctx.ellipse(0, my, mw, mh, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (easeW > 0.25) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.4, c * 0.042);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-c * 0.09, my);
    ctx.quadraticCurveTo(0, my + c * 0.025, c * 0.09, my);
    ctx.stroke();
  } else {
    const mw = c * 0.115;
    const mh = c * (0.022 + 0.024 * talk);
    ctx.fillStyle = outline;
    ctx.beginPath();
    ctx.ellipse(0, my, mw + lw * 0.5, mh + lw * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#250610';
    ctx.beginPath();
    ctx.ellipse(0, my, mw, Math.max(c * 0.014, mh), 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFF7F0';
    for (const sx of [-0.068, 0.068]) {
      ctx.beginPath();
      ctx.moveTo(sx * c - c * 0.022, my + mh * 0.72);
      ctx.lineTo(sx * c + c * 0.022, my + mh * 0.72);
      ctx.lineTo(sx * c, my - c * 0.030);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 5. Сам панцирь-каска поверх верхнего края глаз.
  ctx.save();
  ctx.translate(0, hoodLift);
  traceShellContourB(ctx, c);
  ctx.fillStyle = shellCol;
  ctx.fill();
  ctx.clip();

  ctx.fillStyle = shellDark;
  ctx.beginPath();
  ctx.ellipse(0, -c * 0.02, c * 0.34, c * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = shellHi;
  ctx.beginPath();
  ctx.ellipse(-c * 0.075, -c * 0.18, c * 0.145, c * 0.052, -0.22, 0, Math.PI * 2);
  ctx.fill();

  if (glowCrack > 0.02) {
    ctx.strokeStyle = '#FFC978';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.4, c * 0.036);
    ctx.beginPath();
    ctx.moveTo(0, -c * 0.34);
    ctx.lineTo(-c * 0.03, -c * 0.18);
    ctx.lineTo(c * 0.04, -c * 0.06);
    ctx.moveTo(-c * 0.24, -c * 0.27);
    ctx.lineTo(-c * 0.11, -c * 0.14);
    ctx.moveTo(c * 0.24, -c * 0.27);
    ctx.lineTo(c * 0.11, -c * 0.14);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(0, hoodLift);
  ctx.strokeStyle = outline;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-c * 0.305, c * 0.04);
  ctx.quadraticCurveTo(-c * 0.16, -c * 0.095, 0, -c * 0.045);
  ctx.quadraticCurveTo(c * 0.16, -c * 0.095, c * 0.305, c * 0.04);
  ctx.stroke();
  ctx.restore();
}

/** Две аккуратные лапки-коготки, держащиеся за передний край норы. */
function drawClawsOnRimB(p: GrumbleParams, st: BurrowState): void {
  if (p.age < 220 || st.holeEase < 0.45 || st.popScale < 0.72) return;
  const { ctx, c } = p;
  const lw = Math.max(1.2, c * 0.044);
  const alpha = clamp01((p.age - 220) / 140);
  const fidget = st.w > 0.3 ? Math.sin(p.now / 45 + p.seed) * c * 0.015 * st.w : 0;

  ctx.save();
  ctx.globalAlpha = alpha;
  for (const side of [-1, 1] as const) {
    const cx = st.pitX + side * c * 0.225 + st.jx * 0.35;
    const cy = st.pitY + c * 0.018 + (side > 0 ? fidget : -fidget);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(side * -0.18);
    ctx.fillStyle = '#180712';
    for (const dx of [-c * 0.036, 0, c * 0.036]) {
      ctx.beginPath();
      ctx.ellipse(dx, 0, c * 0.025 + lw * 0.68, c * 0.040 + lw * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#E55A50';
    for (const dx of [-c * 0.036, 0, c * 0.036]) {
      ctx.beginPath();
      ctx.ellipse(dx, 0, c * 0.024, c * 0.038, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#FF9C8E';
    ctx.beginPath();
    ctx.arc(0, -c * 0.012, c * 0.012, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function drawGrumbleB(p: GrumbleParams): void {
  const { ctx, c } = p;
  if (p.age <= 0) return;
  const st = computeBurrowState(p);

  drawTileCracks(p, st);
  drawBurrowBack(ctx, c, st, p.wallColor);

  if (st.popScale > 0.02) {
    beginBurrowClip(ctx, p, st);
    const startY = p.y + c * 0.52;
    const endY = p.y - c * 0.01;
    const mobY = lerp(startY, endY, st.riseEase + st.bounce * 0.35);

    ctx.translate(p.x + st.jx, mobY + st.jy);
    ctx.rotate(st.rot * 0.85);
    const puffX = 1 + 0.05 * st.talk * (1 - st.w);
    const puffY = 1 - 0.04 * st.talk * (1 - st.w);
    ctx.scale(st.popScale * puffX, st.popScale * puffY);

    const slowLook = Math.max(-1, Math.min(1, Math.sin(p.now / 740 + p.seed) * 1.4));
    const lookX = lerp(slowLook, Math.sin(p.now / 145 + p.seed), st.easeW);
    const lookY = Math.cos(p.now / 185 + p.seed) * st.easeW * 0.55;
    drawShellBugBodyB(ctx, c, st.easeW, st.talk, lookX, lookY, 0);
    ctx.restore();
  }

  drawBurrowFront(ctx, c, st, p.wallColor);
  drawClawsOnRimB(p, st);
  drawBurrowClods(p, st);
  drawMoodEmotes(p, st);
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
    ctx.scale(1 + 0.30 * ease, 1 - 0.28 * ease);
    drawShellBugBodyB(ctx, c, 1, 0, 0, 0, 0);
    ctx.restore();

    ctx.strokeStyle = `rgba(255,201,120,${0.48 + 0.45 * ease})`;
    ctx.lineWidth = Math.max(1.4, c * 0.048);
    ctx.lineCap = 'round';
    const r = c * (0.48 - 0.07 * ease);
    ctx.beginPath();
    ctx.arc(0, 0, r, -0.7, 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI - 0.7, Math.PI + 0.7);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (t < 0.36) {
    const s = (t - 0.14) / 0.22;
    const scale = 0.96 + 0.54 * Math.pow(s, 0.72);
    const jx = p.reduce ? 0 : Math.sin(s * 40 + p.seed) * c * 0.036 * s;
    const jy = p.reduce ? 0 : Math.cos(s * 34 + p.seed) * c * 0.032 * s;
    ctx.translate(jx, jy);
    ctx.scale(scale, scale);
    drawShellBugBodyB(ctx, c, 1, 0, 0, 0, s);
    ctx.restore();
    return;
  }

  const u = (t - 0.36) / 0.64;
  const out = 1 - Math.pow(1 - u, 2.7);
  drawVictoryBurstFrame(p, u, out, (uu, oo) => {
    // Разлетаются пластины панциря и тёмные капли тушки.
    const plateN = p.reduce ? 4 : 7;
    ctx.save();
    ctx.globalAlpha = 1 - Math.pow(uu, 1.45);
    for (let k = 0; k < plateN; k++) {
      const a = -Math.PI * 0.95 + (k / (plateN - 1 || 1)) * Math.PI * 1.9;
      const d = c * oo * (0.36 + (k % 2) * 0.26);
      const sx = Math.cos(a) * d;
      const sy = Math.sin(a) * d + c * 0.38 * uu * uu;
      const sz = c * (0.10 + (k % 2) * 0.03) * (1 - uu * 0.35);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(a + uu * (k % 2 ? 3.5 : -3.5));
      ctx.fillStyle = '#180712';
      ctx.beginPath();
      ctx.moveTo(sz * 1.15, 0);
      ctx.quadraticCurveTo(0, -sz * 0.75, -sz * 0.85, -sz * 0.25);
      ctx.quadraticCurveTo(-sz * 0.45, sz * 0.55, sz * 1.15, 0);
      ctx.fill();

      ctx.fillStyle = k % 2 === 0 ? '#DF4944' : '#6A2136';
      ctx.beginPath();
      ctx.moveTo(sz * 0.92, 0);
      ctx.quadraticCurveTo(0, -sz * 0.56, -sz * 0.68, -sz * 0.16);
      ctx.quadraticCurveTo(-sz * 0.34, sz * 0.42, sz * 0.92, 0);
      ctx.fill();
      ctx.restore();
    }

    // Брызги.
    const dropN = p.reduce ? 4 : 8;
    for (let k = 0; k < dropN; k++) {
      const a = (k / dropN) * Math.PI * 2 + 0.4;
      const d = c * oo * (0.30 + (k % 3) * 0.20);
      const r = c * 0.045 * (1 - uu * 0.45);
      ctx.fillStyle = k % 2 === 0 ? '#FF8D7C' : '#6A2136';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d, Math.sin(a) * d + c * 0.34 * uu * uu, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  ctx.restore();
}

// ============================================================================
// ВАРИАНТ C — «ТЕНЬ-КОЛЮЧКА» (ALTO: ИДЕАЛЬНО СИММЕТРИЧНАЯ ЗВЕЗДА, СВЕТЯЩИЙСЯ КРАЙ)
// ============================================================================

function traceStarSilhouetteC(ctx: Ctx, c: number, scale = 1): void {
  // Математически чистая симметричная 7-лучевая звезда-корона с плавными вогнутыми дугами.
  const peaks = 7;
  const rOut = c * 0.365 * scale;
  const rIn = c * 0.245 * scale;
  const step = (Math.PI * 2) / peaks;
  const startA = -Math.PI * 0.5;

  ctx.beginPath();
  for (let i = 0; i < peaks; i++) {
    const aPeak = startA + i * step;
    const aNext = startA + (i + 1) * step;
    const aMid = (aPeak + aNext) * 0.5;

    const px = Math.cos(aPeak) * rOut;
    const py = Math.sin(aPeak) * rOut;
    const mx = Math.cos(aMid) * rIn;
    const my = Math.sin(aMid) * rIn;
    const nx = Math.cos(aNext) * rOut;
    const ny = Math.sin(aNext) * rOut;

    if (i === 0) ctx.moveTo(px, py);
    // Плавные закруглённые вершины и гладкие вогнутые седловины через контрольную точку на rIn*0.92.
    ctx.quadraticCurveTo(Math.cos(aPeak + step * 0.25) * rIn * 0.98, Math.sin(aPeak + step * 0.25) * rIn * 0.98, mx, my);
    ctx.quadraticCurveTo(Math.cos(aNext - step * 0.25) * rIn * 0.98, Math.sin(aNext - step * 0.25) * rIn * 0.98, nx, ny);
  }
  ctx.closePath();
}

function drawAltoVirusC(
  ctx: Ctx,
  c: number,
  easeW: number,
  talk: number,
  lookX: number,
  lookY: number,
  rimGold = 0,
): void {
  const rimCol = rimGold > 0 ? mixCol('#FF6B5E', '#FFC978', rimGold) : '#FF6B5E';
  const lw = Math.max(1.5, c * 0.050);

  // Мягкий внешний ореол.
  const halo = ctx.createRadialGradient(0, 0, c * 0.16, 0, 0, c * 0.44);
  halo.addColorStop(0, rgba(rimCol, 0.24));
  halo.addColorStop(1, rgba(rimCol, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, c * 0.44, 0, Math.PI * 2);
  ctx.fill();

  // Силуэт-тело: чистый глубокий тёмно-сливовый градиент и ровный светящийся контур.
  traceStarSilhouetteC(ctx, c, 1);
  const core = ctx.createRadialGradient(0, -c * 0.04, c * 0.04, 0, 0, c * 0.34);
  core.addColorStop(0, rimGold > 0.3 ? '#4B1F22' : '#2C0D2C');
  core.addColorStop(1, '#110516');
  ctx.fillStyle = core;
  ctx.fill();

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = rimCol;
  ctx.lineWidth = lw;
  ctx.stroke();

  // Внутренний светлый акцентный кант по верхнему левому контуру.
  ctx.save();
  traceStarSilhouetteC(ctx, c, 0.94);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 224, 212, 0.26)';
  ctx.lineWidth = Math.max(0.9, c * 0.022);
  ctx.beginPath();
  ctx.arc(-c * 0.03, -c * 0.04, c * 0.21, -Math.PI * 0.88, -Math.PI * 0.18);
  ctx.stroke();
  ctx.restore();

  // Светящиеся глаза: при ворчании (easeW=0) — чистые нахмуренные светящиеся полумесяцы, при панике — круглые огни со зрачками.
  const eyeX = c * 0.095;
  const eyeY = -c * 0.025;
  const eyeR = c * lerp(0.062, 0.076, easeW);

  for (const side of [-1, 1] as const) {
    ctx.save();
    ctx.translate(side * eyeX, eyeY);
    if (easeW < 0.35) {
      const tilt = side * lerp(-0.34, 0.05, easeW / 0.35);
      ctx.rotate(tilt);
      ctx.fillStyle = '#FFE8DE';
      ctx.beginPath();
      ctx.arc(0, 0, eyeR, 0, Math.PI, false);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#110516';
      ctx.beginPath();
      ctx.arc(lookX * eyeR * 0.28, eyeR * 0.24, eyeR * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const pan = (easeW - 0.35) / 0.65;
      ctx.fillStyle = '#FFF5EE';
      ctx.beginPath();
      ctx.arc(0, 0, eyeR * lerp(0.92, 1.05, pan), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#110516';
      ctx.beginPath();
      ctx.arc(lookX * eyeR * 0.30, lookY * eyeR * 0.30, eyeR * lerp(0.42, 0.28, pan), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Светящийся рот: резкий сердитый оскал-дуга -> круглый огонёк паники.
  const my = c * 0.098;
  if (easeW > 0.42) {
    const pan = clamp01((easeW - 0.42) / 0.58);
    ctx.fillStyle = '#FF8C80';
    ctx.beginPath();
    ctx.ellipse(0, my, c * lerp(0.075, 0.056, pan), c * lerp(0.028, 0.056, pan), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#110516';
    ctx.beginPath();
    ctx.ellipse(0, my, c * lerp(0.052, 0.036, pan), c * lerp(0.016, 0.036, pan), 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#FF9C90';
    ctx.lineWidth = Math.max(1.3, c * 0.034);
    ctx.lineCap = 'round';
    const lift = talk * c * 0.018;
    ctx.beginPath();
    ctx.moveTo(-c * 0.088, my + c * 0.015);
    ctx.quadraticCurveTo(0, my - c * 0.034 - lift, c * 0.088, my + c * 0.015);
    ctx.stroke();
  }
}

export function drawGrumbleC(p: GrumbleParams): void {
  const { ctx, c } = p;
  if (p.age <= 0) return;
  const st = computeBurrowState(p);

  drawTileCracks(p, st);
  drawBurrowBack(ctx, c, st, p.wallColor);

  if (st.popScale > 0.02) {
    beginBurrowClip(ctx, p, st);
    const startY = p.y + c * 0.52;
    const endY = p.y - c * 0.045;
    const mobY = lerp(startY, endY, st.riseEase + st.bounce * 0.35);

    ctx.translate(p.x + st.jx, mobY + st.jy);
    ctx.rotate(st.rot * 0.75);
    const puff = 1 + 0.05 * st.talk * (1 - st.w);
    ctx.scale(st.popScale * puff, st.popScale / puff);

    const slowLook = Math.max(-1, Math.min(1, Math.sin(p.now / 700 + p.seed) * 1.3));
    const lookX = lerp(slowLook, Math.sin(p.now / 140 + p.seed), st.easeW);
    const lookY = Math.cos(p.now / 180 + p.seed) * st.easeW * 0.55;
    drawAltoVirusC(ctx, c, st.easeW, st.talk, lookX, lookY, 0);
    ctx.restore();
  }

  drawBurrowFront(ctx, c, st, p.wallColor);
  drawBurrowClods(p, st);
  drawMoodEmotes(p, st);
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
    ctx.scale(1 + 0.28 * ease, 1 - 0.26 * ease);
    drawAltoVirusC(ctx, c, 1, 0, 0, 0, ease * 0.45);
    ctx.restore();

    ctx.strokeStyle = `rgba(255,201,120,${0.48 + 0.45 * ease})`;
    ctx.lineWidth = Math.max(1.4, c * 0.048);
    ctx.lineCap = 'round';
    const r = c * (0.48 - 0.07 * ease);
    ctx.beginPath();
    ctx.arc(0, 0, r, -0.7, 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI - 0.7, Math.PI + 0.7);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (t < 0.36) {
    const s = (t - 0.14) / 0.22;
    const scale = 0.96 + 0.56 * Math.pow(s, 0.72);
    const jx = p.reduce ? 0 : Math.sin(s * 40 + p.seed) * c * 0.036 * s;
    const jy = p.reduce ? 0 : Math.cos(s * 34 + p.seed) * c * 0.032 * s;
    ctx.translate(jx, jy);
    ctx.scale(scale, scale);
    drawAltoVirusC(ctx, c, 1, 0, 0, 0, 0.45 + 0.55 * s);
    ctx.restore();
    return;
  }

  const u = (t - 0.36) / 0.64;
  const out = 1 - Math.pow(1 - u, 2.7);
  drawVictoryBurstFrame(p, u, out, (uu, oo) => {
    const shardN = p.reduce ? 5 : 9;
    ctx.save();
    ctx.globalAlpha = 1 - Math.pow(uu, 1.45);
    for (let k = 0; k < shardN; k++) {
      const a = (k / shardN) * Math.PI * 2 - Math.PI * 0.5;
      const d = c * oo * (0.38 + (k % 2) * 0.26);
      const sx = Math.cos(a) * d;
      const sy = Math.sin(a) * d + c * 0.34 * uu * uu;
      const sz = c * (0.10 + (k % 2) * 0.03) * (1 - uu * 0.35);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(a + uu * (k % 2 ? 3.2 : -3.2));
      ctx.fillStyle = '#110516';
      ctx.strokeStyle = k % 2 === 0 ? '#FF6B5E' : '#FFC978';
      ctx.lineWidth = Math.max(1.1, c * 0.028);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(sz * 1.15, 0);
      ctx.lineTo(-sz * 0.65, -sz * 0.48);
      ctx.lineTo(-sz * 0.40, sz * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  });

  ctx.restore();
}

// ============================================================================
// ПОЕДАНИЕ У АМЁБЫ (БЕЗ ЗУБОВ, ВЕСЬ ЭФФЕКТ ВНУТРИ КЛЕТКИ [-0.5c..+0.5c])
// ============================================================================

/** Мини-кусочек внутри кармана/вакуоли: аккуратный кубик стены или золотая ягода. */
function drawIngestedPiece(ctx: Ctx, x: number, y: number, r: number, kind: 'wall' | 'berry'): void {
  ctx.save();
  ctx.translate(x, y);
  if (kind === 'berry') {
    ctx.fillStyle = '#7C410D';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.16, 0, Math.PI * 2);
    ctx.fill();

    const gr = ctx.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.1, 0, 0, r);
    gr.addColorStop(0, '#FFF1B8');
    gr.addColorStop(0.55, '#FFC978');
    gr.addColorStop(1, '#E0882C');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Крошечный листик.
    ctx.fillStyle = '#73D686';
    ctx.beginPath();
    ctx.ellipse(r * 0.25, -r * 0.92, r * 0.36, r * 0.18, -0.45, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const s = r * 1.68;
    const rad = s * 0.30;
    ctx.fillStyle = '#33265A';
    ctx.beginPath();
    ctx.roundRect(-s * 0.5 - r * 0.14, -s * 0.5 - r * 0.14, s + r * 0.28, s + r * 0.28, rad);
    ctx.fill();

    ctx.fillStyle = '#B8A8E0';
    ctx.beginPath();
    ctx.roundRect(-s * 0.5, -s * 0.5, s, s, rad * 0.85);
    ctx.fill();

    ctx.fillStyle = '#DFD6F7';
    ctx.beginPath();
    ctx.roundRect(-s * 0.36, -s * 0.36, s * 0.68, s * 0.34, rad * 0.5);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Плавный фагоцитоз строго в границах клетки [-0.5c..+0.5c]:
 * 1) t 0..0.44 — передний край вгибается внутрь, две гладкие ложноножки охватывают кусок сбоку и смыкаются на краю <=0.49c;
 * 2) t 0.44..0.96 — мембрана замкнута в гладкую дугу головы, внутри цитоплазмы видна вакуоль с проглоченным кусочком;
 * 3) крошки стены или капельки сока у переднего края (внутри клетки).
 */
function drawAmoebaPhagocytosis(p: BiteParams, juicy: boolean): void {
  const { ctx, c } = p;
  const t = clamp01(p.t);
  if (t <= 0 || t >= 1) return;

  // Цвета, точно совпадающие с палитрой drawAmoeba (без швов при наложении на голову).
  const rimCol = mixCol(p.color, '#FFFFFF', 0.56);
  const bodyCol = mixCol(p.color, '#3C2E66', 0.28);
  const cavityCol = mixCol(p.color, '#170E2E', 0.72);
  const lw = Math.max(1.2, c * 0.042);

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.ang);

  // Глаза амёбы: центры (+0.12c, ±0.18c), радиус 0.115c -> передний край глаз на x=+0.235c.
  // Поэтому вся фагоцитарная зона (карман, ложноножки, вакуоль) работает при x >= +0.238c (строго в пределах клетки <= 0.50c),
  // НЕ перекрывая глаза и НЕ вылезая за границы клетки!

  if (t < 0.44) {
    const u = t / 0.44;
    const closePinch = u > 0.50 ? clamp01((u - 0.50) / 0.50) : 0;
    const easePinch = closePinch * closePinch * (3 - 2 * closePinch);

    // Зазор между кончиками ложноножек: от открытого 0.165c до сомкнутого 0.015c.
    const gapY = c * lerp(juicy ? 0.175 : 0.145, 0.015, easePinch);
    const reachX = c * (juicy ? 0.495 : 0.474);
    const pocketX = c * lerp(0.295, 0.265, u);

    // 1. Закруглённый U-карман (мягкий органический вгиб без острого угла, закрывающий внешнюю дугу головы на входе).
    ctx.save();
    ctx.fillStyle = cavityCol;
    ctx.beginPath();
    ctx.moveTo(reachX + c * 0.015, -gapY);
    ctx.bezierCurveTo(pocketX, -gapY * 0.95, pocketX, -gapY * 0.42, pocketX, 0);
    ctx.bezierCurveTo(pocketX, gapY * 0.42, pocketX, gapY * 0.95, reachX + c * 0.015, gapY);
    ctx.quadraticCurveTo(c * 0.525, 0, reachX + c * 0.015, -gapY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 2. Погружающийся внутрь кусочек стены или ягода (x: 0.415c -> 0.345c).
    const pieceX = c * lerp(0.415, 0.345, u);
    const pieceR = c * lerp(0.095, 0.078, u);
    drawIngestedPiece(ctx, pieceX, 0, pieceR, p.kind);

    // 3. Плавные ложноножки-губы: тонкий залив только вдоль самой губы (без ступеньки на эндоплазме!) + единая внешняя кайма.
    const joinAng = 0.72;
    const jx = c * 0.468 * Math.cos(joinAng);
    const jyMag = c * 0.468 * Math.sin(joinAng);
    const lobeBulge = juicy ? 0.028 : 0.010;

    for (const side of [-1, 1] as const) {
      const jy = side * jyMag;
      const tipX = reachX;
      const tipY = side * (gapY + c * 0.020);
      const outerCX = c * (0.445 + lobeBulge);
      const outerCY = side * c * (0.275 + lobeBulge);
      const tipRoundX = reachX + c * (juicy ? 0.016 : 0.008);
      const tipRoundY = side * (gapY + c * 0.002);
      const innerEntryX = reachX - c * 0.035;
      const innerEntryY = side * gapY;

      // Заливка строго в зоне новой губы (снаружи от прежней дуги головы 0.44c и вдоль стенки).
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.moveTo(jx, jy);
      ctx.quadraticCurveTo(outerCX, outerCY, tipX, tipY);
      ctx.quadraticCurveTo(tipRoundX, tipRoundY, innerEntryX, innerEntryY);
      ctx.quadraticCurveTo(c * 0.36, side * (gapY + c * 0.035), c * 0.34, side * c * 0.24);
      ctx.closePath();
      ctx.fill();

      // Единая гладкая кайма по внешнему краю -> кончику -> округлому U-карману.
      ctx.strokeStyle = rimCol;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(jx, jy);
      ctx.quadraticCurveTo(outerCX, outerCY, tipX, tipY);
      ctx.quadraticCurveTo(tipRoundX, tipRoundY, innerEntryX, innerEntryY);
      ctx.bezierCurveTo(pocketX, side * gapY * 0.90, pocketX, side * gapY * 0.40, pocketX, 0);
      ctx.stroke();

      if (juicy) {
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = Math.max(0.9, c * 0.018);
        ctx.beginPath();
        ctx.moveTo(jx + c * 0.01, jy * 0.88);
        ctx.quadraticCurveTo(outerCX - c * 0.02, outerCY * 0.84, tipX - c * 0.03, tipY * 0.94);
        ctx.stroke();
      }
    }
  } else {
    // Фаза после смыкания мембраны: передний край гладкий (круглый), кусочек виден ВНУТРИ в вакуоли!
    const u = clamp01((t - 0.44) / 0.52);
    const easeU = 1 - Math.pow(1 - u, 2);

    // Координата центра вакуоли: x = 0.345c -> 0.285c (строго между глазами и передней кромкой — 0 пересечения с глазами!).
    const vx = c * lerp(0.345, 0.285, easeU);
    const vacFade = u < 0.72 ? 1 : 1 - (u - 0.72) / 0.28;
    const vacR = c * (juicy ? 0.110 : 0.096) * lerp(1.0, 0.58, u * u);

    if (juicy && u < 0.55) {
      const ru = u / 0.55;
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, c * 0.47, -Math.PI, Math.PI);
      ctx.clip();
      ctx.globalAlpha = (1 - ru) * 0.72;
      ctx.strokeStyle = rimCol;
      ctx.lineWidth = Math.max(1.2, c * 0.036 * (1 - ru * 0.5));
      ctx.beginPath();
      ctx.arc(vx, 0, vacR + c * (0.015 + ru * 0.095), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = vacFade;

    ctx.fillStyle = rgba(cavityCol, 0.58);
    ctx.beginPath();
    ctx.arc(vx, 0, vacR, 0, Math.PI * 2);
    ctx.fill();

    drawIngestedPiece(ctx, vx, 0, vacR * 0.62, p.kind);

    ctx.strokeStyle = rimCol;
    ctx.lineWidth = Math.max(1.1, c * (juicy ? 0.034 : 0.025));
    ctx.beginPath();
    ctx.arc(vx, 0, vacR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = Math.max(0.8, c * 0.018);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(vx, 0, vacR * 0.72, -2.4, -1.3);
    ctx.stroke();
    ctx.restore();
  }

  // Аккуратные крошки стены или капельки сока у передней мембраны (строго внутри клетки <= 0.49c!).
  if (t > 0.34 && t < 0.90) {
    const pu = (t - 0.34) / 0.56;
    const out = 1 - Math.pow(1 - pu, 2);
    const n = p.reduce ? 3 : juicy ? 6 : 4;
    ctx.save();
    ctx.globalAlpha = (1 - Math.pow(pu, 1.4)) * 0.9;
    for (let k = 0; k < n; k++) {
      const a = ((k / (n - 1 || 1)) - 0.5) * 1.85;
      const dist = c * (0.03 + out * (juicy ? 0.11 : 0.07));
      const px = Math.min(c * 0.48, c * 0.41 + Math.cos(a) * dist * 0.55);
      const py = Math.sin(a) * (c * 0.15 + dist);
      const sz = c * (juicy ? 0.028 : 0.021) * (1 - pu * 0.35);

      if (p.kind === 'berry') {
        ctx.fillStyle = k % 2 === 0 ? '#FFEFA8' : '#FFC978';
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = k % 2 === 0 ? '#DFD6F7' : '#7D6BA8';
        ctx.beginPath();
        ctx.roundRect(px - sz, py - sz, sz * 2, sz * 2, sz * 0.45);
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
// ЛАБ-РЕНДЕР И 4X ЗУМЫ В DESIGN/LAB/MOB-VARIANTS.HTML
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
  { key: 'A', name: 'A: Вирус-слизняк', grumble: drawGrumbleA, burst: drawBurstA },
  { key: 'B', name: 'B: Панцирный пакостник', grumble: drawGrumbleB, burst: drawBurstB },
  { key: 'C', name: 'C: Тень-колючка (Alto)', grumble: drawGrumbleC, burst: drawBurstC },
] as const;

function renderMobsOverview(): void {
  const b = EPOCHS[0].biomes[0];
  const pal = palOf(0, b);
  const W = 328;

  // 1. A, B, C рядом на поле 3×3 при c=32 px.
  const gridS = 98;
  const c = 32;
  const gapX = (W - 3 * gridS) / 4;
  const H1 = gridS + 26;
  addCard(
    'Вирус (эпоха 0): A, B, C на поле 3×3',
    'c = 32 px · без плоской мины',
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
    `<div><b>A:</b> <span class="pro">+ цельный глянцевый мульт-силуэт в духе змеек</span> · <span class="con">− классическая круглая форма вируса</span></div>
     <div><b>B:</b> <span class="pro">+ когти на краю ямы сразу читаются как житель норы</span> · <span class="con">− сложнее силуэт при сильном уменьшении</span></div>
     <div><b>C:</b> <span class="pro">+ максимальный контраст на 30 px на любом биоме</span> · <span class="con">− графичнее округлых змеек</span></div>`,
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

  const acidB = EPOCHS[0].biomes[2];
  const acidPal = palOf(0, acidB);
  const gC = 36;
  const H2 = 128;
  addCard('Биом «Кислотное пятно» и 3 моба рядом', 'контраст и габариты при c=36 px', W, H2, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, H2);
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

function drawAmoebaFrame(
  ctx: Ctx,
  b: Biome,
  pal: EpochPal,
  headX: number,
  cy: number,
  c: number,
  t: number,
  kind: 'wall' | 'berry',
  fn: (p: BiteParams) => void,
  reduce = false,
  showGridBox = true,
): void {
  // Клетка головы: [headX - 0.5c, headX + 0.5c] x [cy - 0.5c, cy + 0.5c].
  if (showGridBox) {
    ctx.save();
    ctx.strokeStyle = 'rgba(127, 224, 224, 0.25)';
    ctx.setLineDash([2, 2]);
    ctx.lineWidth = 0.8;
    ctx.strokeRect(headX - c * 0.5, cy - c * 0.5, c, c);
    ctx.restore();
  }

  drawAmoeba({
    ctx,
    pts: [
      { x: headX, y: cy },
      { x: headX - c * 0.72, y: cy },
    ],
    headAng: 0,
    c,
    now: 1200,
    pal,
    emotion: t > 0.45 ? 'happy' : 'normal',
    look: 'base',
    reduceMotion: true,
  });

  fn({
    ctx,
    x: headX,
    y: cy,
    c,
    ang: 0,
    t,
    kind,
    color: pal.body,
    epoch: 0,
    reduce,
  });
  void b;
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
    'Амёба (эпоха 0): поедание внутри клетки, без зубов',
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
          const headX = rx + colW * 0.52;

          ctx.save();
          roundRectPath(ctx, rx + 1.5, y0 + 2, colW - 3, rowH - 4, 5);
          ctx.clip();
          ctx.fillStyle = pal.open;
          ctx.fillRect(rx, y0, colW, rowH);
          ctx.strokeStyle = rgba(pal.line, 0.34);
          ctx.strokeRect(rx + 0.5, y0 + 0.5, colW - 1, rowH - 1);

          drawAmoebaFrame(ctx, b, pal, headX, cy, c, tv, row.kind, row.fn, false, true);
          ctx.restore();
        });
      });
    },
    `<div><b>Вар.1 (Спокойнее):</b> <span class="pro">+ компактно, остаётся строго в клетке</span> · <span class="con">− скромнее всплеск при захвате</span></div>
     <div><b>Вар.2 (Сочнее):</b> <span class="pro">+ упругая волна и яркая вакуоль с комочком</span> · <span class="con">− чуть заметнее у границ клетки</span></div>`,
  );

  // Доп. проверка окраса (розовая) и reduce=true.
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
      const headX = rx + cw * 0.52;
      const cy = 33;
      ctx.save();
      roundRectPath(ctx, rx + 2, 4, cw - 4, 58, 5);
      ctx.clip();
      ctx.fillStyle = pal.open;
      ctx.fillRect(rx, 4, cw, 58);
      drawAmoebaFrame(ctx, b, rosePal, headX, cy, c, ch.t, ch.kind, drawBiteAmoebaJuicy, ch.reduce, true);
      ctx.restore();
      ctx.font = '600 8px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(ch.label, rx + cw / 2, 74);
    });
  });
}

// ============================================================================
// 4X ZOOM CROPS: КАЖДЫЙ МОБ (ПОЯВЛЕНИЕ, ВОРЧАНИЕ, ПАНИКА, ВЗРЫВ) И КАЖДЫЙ КАДР ПОЕДАНИЯ
// ============================================================================

function renderMobZoomSheet(variantIdx: 0 | 1 | 2): void {
  document.body.classList.add('zoom-mode');
  const v = VARIANTS[variantIdx];
  const b = EPOCHS[0].biomes[0];
  const pal = palOf(0, b);
  const W = 604;
  const cBase = 36;
  const zoom = 4;
  const cellDraw = cBase * zoom; // 144 px (истинный 4x зум клетки 36 px)

  // 1. Появление (4 кадра по 144x144).
  const ages = [100, 250, 350, 600];
  const gap4 = (W - 4 * cellDraw) / 5;
  const H1 = 22 + cellDraw + 10;
  addCard(`${v.name} — 4× зум: Появление`, 'c = 36 px × 4 = 144 px', W, H1, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, H1);
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ages.forEach((age, i) => {
      const x = gap4 + i * (cellDraw + gap4);
      const y = 22;
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`age=${age} мс`, x + cellDraw / 2, 14);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(zoom, zoom);
      ctx.drawImage(makeClosedTile(b, cBase * 2, 'r4', i), 0, 0, cBase, cBase);
      v.grumble({
        ctx,
        x: cBase * 0.5,
        y: cBase * 0.5,
        c: cBase,
        now: 900 + age,
        age,
        seed: variantIdx * 7 + 3,
        epoch: 0,
        reduce: false,
        mine: () => {},
        wrap: 0,
        wallColor: pal.closed,
      });
      ctx.restore();
    });
  });

  // 2. Ворчание -> Паника (3 кадра по 144x144).
  const wraps = [0, 0.5, 1];
  const gap3 = (W - 3 * cellDraw) / 4;
  addCard(`${v.name} — 4× зум: Ворчание → Паника`, 'wrap = 0 / 0.5 / 1', W, H1, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, H1);
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    wraps.forEach((wv, i) => {
      const x = gap3 + i * (cellDraw + gap3);
      const y = 22;
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`wrap=${wv}`, x + cellDraw / 2, 14);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(zoom, zoom);
      ctx.drawImage(makeClosedTile(b, cBase * 2, 'r4', i), 0, 0, cBase, cBase);
      v.grumble({
        ctx,
        x: cBase * 0.5,
        y: cBase * 0.5,
        c: cBase,
        now: 1480,
        age: 680,
        seed: variantIdx * 5 + 1,
        epoch: 0,
        reduce: false,
        mine: () => {},
        wrap: wv,
        wallColor: pal.closed,
      });
      ctx.restore();
    });
  });

  // 3. Взрыв (5 кадров при c=25 * 4 = 100 px -> размер ячейки 116x116).
  const ts = [0.1, 0.25, 0.4, 0.6, 0.85];
  const bCell = 114;
  const bGap = (W - 5 * bCell) / 6;
  const H3 = 22 + bCell + 10;
  addCard(`${v.name} — 4× зум: Взрыв`, 't = 0.1 / 0.25 / 0.4 / 0.6 / 0.85', W, H3, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, H3);
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ts.forEach((tv, i) => {
      const x = bGap + i * (bCell + bGap);
      const y = 22;
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`t=${tv}`, x + bCell / 2, 14);
      ctx.fillStyle = pal.open;
      ctx.fillRect(x, y, bCell, bCell);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, bCell, bCell);
      ctx.clip();
      ctx.translate(x + bCell * 0.5, y + bCell * 0.5);
      ctx.scale(zoom, zoom);
      v.burst({
        ctx,
        x: 0,
        y: 0,
        c: 25,
        t: tv,
        seed: variantIdx * 13 + 5,
        epoch: 0,
        color: pal.mine,
        reduce: false,
        mine: () => {},
      });
      ctx.restore();
    });
  });
}

function renderBiteZoomSheet(): void {
  document.body.classList.add('zoom-mode');
  const b = EPOCHS[0].biomes[0];
  const pal = palOf(0, b);
  const W = 604;
  const ts = [0.1, 0.3, 0.55, 0.8];
  const cBase = 34;
  const zoom = 4;
  const box = cBase * zoom; // 136 px
  const gap = (W - 4 * box) / 5;
  const H = 22 + box + 8;

  const sets: { title: string; kind: 'wall' | 'berry'; fn: (p: BiteParams) => void }[] = [
    { title: 'Вар.1 (Спокойный) — стена · 4× зум', kind: 'wall', fn: drawBiteAmoebaCalm },
    { title: 'Вар.1 (Спокойный) — ягода · 4× зум', kind: 'berry', fn: drawBiteAmoebaCalm },
    { title: 'Вар.2 (Сочный) — стена · 4× зум', kind: 'wall', fn: drawBiteAmoebaJuicy },
    { title: 'Вар.2 (Сочный) — ягода · 4× зум', kind: 'berry', fn: drawBiteAmoebaJuicy },
  ];

  for (const s of sets) {
    addCard(s.title, 'пунктир = граница клетки 1×1', W, H, (ctx) => {
      ctx.fillStyle = '#070B11';
      ctx.fillRect(0, 0, W, H);
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ts.forEach((tv, i) => {
        const x = gap + i * (box + gap);
        const y = 22;
        ctx.fillStyle = '#B4C7DB';
        ctx.fillText(`t=${tv}`, x + box / 2, 14);
        ctx.save();
        roundRectPath(ctx, x, y, box, box, 8);
        ctx.clip();
        ctx.fillStyle = pal.open;
        ctx.fillRect(x, y, box, box);
        ctx.translate(x, y);
        ctx.scale(zoom, zoom);
        drawAmoebaFrame(ctx, b, pal, cBase * 0.50, cBase * 0.50, cBase, tv, s.kind, s.fn, false, true);
        ctx.restore();
      });
    });
  }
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
  } else if (shot === 'zoom-a') {
    renderMobZoomSheet(0);
  } else if (shot === 'zoom-b') {
    renderMobZoomSheet(1);
  } else if (shot === 'zoom-c') {
    renderMobZoomSheet(2);
  } else if (shot === 'zoom-bite') {
    renderBiteZoomSheet();
  } else {
    renderMobsOverview();
    renderBurstAndBiomes();
    renderAmoebaBite();
  }
}
