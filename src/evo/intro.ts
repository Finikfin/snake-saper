// Вступительный мультик «Эволюции» (показывается один раз, при первом запуске режима).
// Контракт: playIntro(host) рисует ролик поверх host и резолвит промис, когда ролик закончился
// или игрок нажал «Пропустить». Никаких внешних файлов: только Canvas 2D + CSS из кода.
import { EPOCHS } from './epochs';

const SEEN = 'snake-sweeper:evoIntroSeen';
const TOTAL_SEC = 12.0;

export function introSeen(): boolean {
  try {
    return localStorage.getItem(SEEN) === '1';
  } catch {
    return true;
  }
}

export function markIntroSeen(): void {
  try {
    localStorage.setItem(SEEN, '1');
  } catch {
    /* приватный режим */
  }
}

// ---------- математика и цвет ----------

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOutCubic = (t: number) => {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};

function hexToRgb(h: string): [number, number, number] {
  const v = parseInt(h.replace('#', ''), 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function rgba(h: string, a: number): string {
  const [r, g, b] = hexToRgb(h);
  return `rgba(${r},${g},${b},${a})`;
}

function mixHex(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const u = clamp01(t);
  const ch = (i: number) => Math.round(A[i] + (B[i] - A[i]) * u).toString(16).padStart(2, '0');
  return `#${ch(0)}${ch(1)}${ch(2)}`;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Плавный силуэт гряды в стиле Alto's Odyssey по массиву контрольных точек [x, y]. */
function fillSmoothRidge(ctx: CanvasRenderingContext2D, pts: [number, number][], bottomY: number, col: string): void {
  if (pts.length < 2) return;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], bottomY);
  ctx.lineTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    ctx.quadraticCurveTo(x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
  ctx.lineTo(last[0], bottomY);
  ctx.closePath();
  ctx.fill();
}

// ---------- общие примитивы амёбы (в тон src/evo/view.ts) ----------

interface SpinePt {
  x: number;
  y: number;
  s: number;
  r: number;
  nx: number;
  ny: number;
}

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

function buildSpine(
  raw: { x: number; y: number }[],
  c: number,
  radiusAt: (u: number, s: number) => number,
  waveAt: (u: number, s: number) => number,
): SpinePt[] {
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
        r: radiusAt(u, s),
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
  return sp;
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

/** Рисует амёбу эпохи 0 в стиле src/evo/view.ts с управляемыми глазами и формой. */
function drawHeroAmoeba(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
  headAng: number,
  c: number,
  nowMs: number,
  alpha: number,
  eyeOpen: number,
  glanceX: number,
  glanceY: number,
  squint: number,
): void {
  if (alpha <= 0.01 || pts.length < 2) return;
  const pal = EPOCHS[0].pal;
  const dx = Math.cos(headAng);
  const dy = Math.sin(headAng);
  const sp = buildSpine(
    pts,
    c,
    (u, s) => {
      const base = lerp(c * 0.47, c * 0.27, Math.pow(u, 0.8));
      const lobe = Math.sin(nowMs / 320 - (s / c) * 2.8) * c * 0.045 + Math.cos(nowMs / 510 + u * 5.2) * c * 0.028;
      return base + lobe;
    },
    (u, s) => Math.pow(u, 0.7) * Math.sin(nowMs / 380 - (s / c) * 1.4) * c * 0.06,
  );
  if (sp.length < 2) return;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Мягкое биолюминесцентное свечение вокруг рождающейся клетки.
  const h = sp[0];
  const halo = ctx.createRadialGradient(h.x, h.y, c * 0.2, h.x, h.y, c * 2.15);
  halo.addColorStop(0, rgba(pal.head, 0.28));
  halo.addColorStop(0.55, rgba(pal.body, 0.11));
  halo.addColorStop(1, rgba(pal.body, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(h.x, h.y, c * 2.15, 0, Math.PI * 2);
  ctx.fill();

  // Тень под студенистым телом.
  ctx.fillStyle = 'rgba(10,6,24,0.24)';
  traceTube(ctx, sp, 1.02, 0, c * 0.05);
  ctx.fill();

  // Наружная полупрозрачная цитоплазма + мембрана.
  ctx.fillStyle = rgba(pal.body, 0.60);
  traceTube(ctx, sp, 1.0);
  ctx.fill();
  ctx.strokeStyle = rgba(pal.head, 0.90);
  ctx.lineWidth = Math.max(1.5, c * 0.055);
  ctx.stroke();

  // Внутренний светлый эндоплазматический слой.
  ctx.fillStyle = rgba(pal.head, 0.28);
  traceTube(ctx, sp, 0.68);
  ctx.fill();

  // Крошечные вакуоли внутри тела.
  ctx.fillStyle = rgba(pal.head, 0.48);
  for (const frac of [0.38, 0.60, 0.80]) {
    const idx = Math.min(sp.length - 1, Math.floor(sp.length * frac));
    const p = sp[idx];
    const wob = Math.sin(nowMs / 450 + frac * 12) * p.r * 0.22;
    ctx.beginPath();
    ctx.arc(p.x + p.nx * wob, p.y + p.ny * wob, Math.max(1.5, p.r * 0.20), 0, Math.PI * 2);
    ctx.fill();
  }

  // Ядро клетки в передней части тела.
  const nx = h.x - dx * c * 0.24 + Math.sin(nowMs / 420) * c * 0.025;
  const ny = h.y - dy * c * 0.24 + Math.cos(nowMs / 490) * c * 0.025;
  ctx.save();
  ctx.translate(nx, ny);
  ctx.rotate(headAng + Math.sin(nowMs / 700) * 0.15);
  ctx.fillStyle = rgba(mixHex(pal.body, '#0E382C', 0.62), 0.72);
  ctx.beginPath();
  ctx.ellipse(0, 0, c * 0.21, c * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgba('#0B2A22', 0.72);
  ctx.beginPath();
  ctx.arc(c * 0.04, 0, c * 0.075, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Характерные мультяшные глаза героя эпохи 0.
  if (eyeOpen >= 0) {
    ctx.save();
    ctx.translate(h.x - dx * c * 0.04, h.y - dy * c * 0.04);
    ctx.rotate(headAng);
    const pupilCol = '#132B24';
    for (const s of [-1, 1] as const) {
      const ex = c * 0.16;
      const ey = s * c * 0.18;
      const r = c * 0.115;
      if (eyeOpen < 0.18) {
        ctx.strokeStyle = pupilCol;
        ctx.lineWidth = Math.max(1.5, c * 0.045);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ex, ey - r * 0.72);
        ctx.lineTo(ex, ey + r * 0.72);
        ctx.stroke();
        continue;
      }
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ex, ey, r * eyeOpen, r, 0, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = '#F4F7FC';
      ctx.beginPath();
      ctx.arc(ex, ey, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = pupilCol;
      ctx.beginPath();
      ctx.arc(ex + r * (0.24 + glanceX * 0.16), ey + r * glanceY * 0.18, r * 0.56, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex + r * (0.12 + glanceX * 0.1), ey - r * 0.22 + r * glanceY * 0.1, Math.max(0.9, r * 0.22), 0, Math.PI * 2);
      ctx.fill();

      if (squint > 0.02) {
        ctx.fillStyle = mixHex(pal.body, pal.head, 0.45);
        ctx.fillRect(ex + r * (1 - squint * 0.72), ey - r * 1.1, r * 1.2, r * 2.2);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  ctx.restore();
}

// ---------- предгенерированные частицы ----------

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  hue: string;
}

interface Ember {
  u: number;
  off: number;
  size: number;
  speed: number;
  col: string;
}

interface Spark {
  ang: number;
  v: number;
  size: number;
  col: string;
}

interface Molecule {
  ang: number;
  dist: number;
  spin: number;
  r: number;
  col: string;
  pair: boolean;
}

interface Bubble {
  x: number;
  y: number;
  r: number;
  v: number;
  wob: number;
}

interface CaptionCue {
  from: number;
  to: number;
  text: string;
}

const CAPTIONS: CaptionCue[] = [
  { from: 0.25, to: 2.55, text: '4 миллиарда лет назад…' },
  { from: 2.75, to: 5.05, text: 'Метеорит упал в океан' },
  { from: 5.30, to: 7.70, text: 'В тёплом бульоне вспыхнула химия' },
  { from: 7.95, to: 10.65, text: 'И появилась первая амёба' },
];

const RIFT_PATHS: [number, number][][] = [
  [[-0.64, 0.14], [-0.46, 0.23], [-0.30, 0.20], [-0.14, 0.30], [0.04, 0.22], [0.22, 0.31], [0.42, 0.20], [0.58, 0.25]],
  [[-0.22, -0.52], [-0.12, -0.34], [-0.16, -0.18], [-0.04, -0.02], [0.06, 0.12], [0.04, 0.22]],
  [[0.14, -0.28], [0.26, -0.14], [0.21, 0.04], [0.34, 0.14], [0.22, 0.31]],
  [[-0.44, 0.48], [-0.28, 0.42], [-0.14, 0.50], [0.05, 0.44], [0.22, 0.56]],
  [[-0.58, -0.24], [-0.42, -0.16], [-0.28, -0.24], [-0.16, -0.18]],
];

export function playIntro(host: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const reduceMotion =
      document.body.classList.contains('reduce-motion') ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const params = new URLSearchParams(location.search);
    const debugAtRaw = params.has('debug') ? params.get('introAt') : null;
    const debugAt = debugAtRaw !== null && Number.isFinite(+debugAtRaw) ? Math.max(0, Math.min(TOTAL_SEC - 0.05, +debugAtRaw)) : null;

    const el = document.createElement('div');
    el.className = 'evo-intro';
    el.innerHTML = `<canvas class="evo-intro-canvas"></canvas><div class="evo-intro-cap" aria-live="polite"></div><button class="evo-intro-skip" type="button">Пропустить</button>`;
    host.appendChild(el);

    const canvas = el.querySelector<HTMLCanvasElement>('.evo-intro-canvas')!;
    const ctx = canvas.getContext('2d')!;
    const capEl = el.querySelector<HTMLElement>('.evo-intro-cap')!;
    const skipBtn = el.querySelector<HTMLButtonElement>('.evo-intro-skip')!;

    let W = 360;
    let H = 640;
    let dpr = 1;
    const resize = () => {
      const r = el.getBoundingClientRect();
      W = Math.max(240, r.width || window.innerWidth || 360);
      H = Math.max(320, r.height || window.innerHeight || 640);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    };
    resize();
    window.addEventListener('resize', resize);

    const rng = makeRng(20260401);
    const stars: Star[] = Array.from({ length: 82 }, (_, i) => ({
      x: rng(),
      y: rng(),
      r: 0.65 + rng() * 1.45,
      phase: rng() * Math.PI * 2,
      speed: 1.2 + rng() * 2.4,
      hue: i % 7 === 0 ? '#FFE2AE' : i % 5 === 0 ? '#B7D8FF' : '#EAF2FC',
    }));
    const embers: Ember[] = Array.from({ length: 34 }, (_, i) => ({
      u: rng(),
      off: (rng() - 0.5) * 2,
      size: 1.5 + rng() * 3.2,
      speed: 0.6 + rng() * 0.9,
      col: i % 3 === 0 ? '#FFC978' : i % 2 === 0 ? '#FF6B5E' : '#FFE8B8',
    }));
    const sparks: Spark[] = Array.from({ length: 36 }, (_, i) => ({
      ang: -Math.PI * (0.14 + rng() * 0.72),
      v: 0.24 + rng() * 0.76,
      size: 1.4 + rng() * 2.6,
      col: i % 5 === 0 ? '#7FE0E0' : i % 2 === 0 ? '#FFC978' : '#FF7E66',
    }));
    const molecules: Molecule[] = Array.from({ length: 34 }, (_, i) => ({
      ang: (i / 34) * Math.PI * 2 + (rng() - 0.5) * 0.35,
      dist: 0.30 + rng() * 0.68,
      spin: (rng() > 0.5 ? 1 : -1) * (0.6 + rng() * 0.9),
      r: 2.2 + rng() * 3.8,
      col: i % 4 === 0 ? '#FFC978' : i % 3 === 0 ? '#C59BFF' : i % 2 === 0 ? '#7AE0BE' : '#BDF7E2',
      pair: i % 3 === 0,
    }));
    const bubbles: Bubble[] = Array.from({ length: 34 }, () => ({
      x: rng(),
      y: rng(),
      r: 1.4 + rng() * 3.8,
      v: 0.08 + rng() * 0.16,
      wob: rng() * Math.PI * 2,
    }));

    // ---------- отрисовка сцен ----------

    const drawSpaceEarth = (t: number, alpha: number) => {
      if (alpha <= 0.01) return;
      const U = Math.min(W, H);
      ctx.save();
      ctx.globalAlpha = alpha;

      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#03060E');
      sky.addColorStop(0.55, '#071022');
      sky.addColorStop(1, '#101528');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      const neb = ctx.createRadialGradient(W * 0.24, H * 0.24, U * 0.05, W * 0.36, H * 0.34, U * 0.85);
      neb.addColorStop(0, 'rgba(96, 68, 162, 0.20)');
      neb.addColorStop(0.5, 'rgba(34, 82, 120, 0.10)');
      neb.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, W, H);

      for (const st of stars) {
        const tw = reduceMotion ? 0.75 : 0.45 + 0.55 * Math.sin(t * st.speed + st.phase);
        ctx.fillStyle = rgba(st.hue, 0.3 + 0.65 * tw);
        ctx.beginPath();
        ctx.arc(st.x * W, st.y * H, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      const camZoom = lerp(0.96, 1.12, easeInOutCubic(t / 2.8));
      const ex = W * 0.50;
      const ey = H * 0.45;
      const R = U * 0.32 * camZoom;

      const atmo = ctx.createRadialGradient(ex - R * 0.22, ey - R * 0.24, R * 0.84, ex, ey, R * 1.24);
      atmo.addColorStop(0, 'rgba(127, 224, 224, 0.26)');
      atmo.addColorStop(0.45, 'rgba(255, 118, 82, 0.14)');
      atmo.addColorStop(1, 'rgba(6, 12, 24, 0)');
      ctx.fillStyle = atmo;
      ctx.beginPath();
      ctx.arc(ex, ey, R * 1.24, 0, Math.PI * 2);
      ctx.fill();

      for (const [ang, hMul, plumeDir] of [[-2.05, 0.085, -1], [-1.18, 0.068, 1], [0.18, 0.072, 1]] as const) {
        const vx = ex + Math.cos(ang) * R * 0.97;
        const vy = ey + Math.sin(ang) * R * 0.97;
        ctx.save();
        ctx.translate(vx, vy);
        ctx.rotate(ang + Math.PI / 2);
        const pl = ctx.createRadialGradient(plumeDir * R * 0.03, -R * (hMul + 0.06), 1, plumeDir * R * 0.05, -R * (hMul + 0.09), R * 0.14);
        pl.addColorStop(0, 'rgba(255, 134, 86, 0.30)');
        pl.addColorStop(0.5, 'rgba(84, 58, 82, 0.22)');
        pl.addColorStop(1, 'rgba(20, 14, 28, 0)');
        ctx.fillStyle = pl;
        ctx.beginPath();
        ctx.arc(plumeDir * R * 0.04, -R * (hMul + 0.07), R * 0.13, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#140E20';
        ctx.beginPath();
        ctx.moveTo(-R * 0.14, R * 0.06);
        ctx.quadraticCurveTo(-R * 0.04, -R * hMul * 0.5, -R * 0.018, -R * hMul);
        ctx.lineTo(R * 0.018, -R * hMul);
        ctx.quadraticCurveTo(R * 0.05, -R * hMul * 0.45, R * 0.15, R * 0.06);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(ex, ey, R, 0, Math.PI * 2);
      ctx.clip();

      const crust = ctx.createRadialGradient(ex - R * 0.38, ey - R * 0.38, R * 0.06, ex + R * 0.18, ey + R * 0.18, R * 1.18);
      crust.addColorStop(0, '#2B3E63');
      crust.addColorStop(0.48, '#1C1630');
      crust.addColorStop(1, '#090612');
      ctx.fillStyle = crust;
      ctx.fillRect(ex - R, ey - R, R * 2, R * 2);

      // Первичные океанические бассейны с мягким отблеском атмосферы.
      ctx.fillStyle = 'rgba(32, 102, 142, 0.62)';
      ctx.beginPath();
      ctx.ellipse(ex - R * 0.22, ey - R * 0.20, R * 0.48, R * 0.28, -0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(ex + R * 0.22, ey + R * 0.20, R * 0.36, R * 0.22, 0.38, 0, Math.PI * 2);
      ctx.fill();

      const pulse = 0.80 + 0.20 * Math.sin(t * 3.4);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const path of RIFT_PATHS) {
        ctx.beginPath();
        path.forEach(([px, py], idx) => {
          const x = ex + px * R;
          const y = ey + py * R;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = rgba('#FF6B5E', 0.46 * pulse);
        ctx.lineWidth = Math.max(3, R * 0.048);
        ctx.stroke();
        ctx.strokeStyle = rgba('#FF9F58', 0.78 * pulse);
        ctx.lineWidth = Math.max(1.6, R * 0.022);
        ctx.stroke();
        ctx.strokeStyle = rgba('#FFE4AC', 0.92 * pulse);
        ctx.lineWidth = Math.max(0.9, R * 0.009);
        ctx.stroke();
      }

      for (const [cx, cy, cr] of [
        [-0.30, 0.20, 0.048],
        [0.04, 0.22, 0.065],
        [0.22, 0.31, 0.058],
        [-0.16, -0.18, 0.045],
        [-0.14, 0.50, 0.042],
      ] as const) {
        const g = ctx.createRadialGradient(ex + cx * R, ey + cy * R, 0, ex + cx * R, ey + cy * R, cr * R * 2.6);
        g.addColorStop(0, rgba('#FFEAB8', 0.92 * pulse));
        g.addColorStop(0.35, rgba('#FF6B5E', 0.55 * pulse));
        g.addColorStop(1, 'rgba(255,107,94,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ex + cx * R, ey + cy * R, cr * R * 2.6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = 'rgba(148, 186, 224, 0.16)';
      ctx.lineWidth = R * 0.07;
      ctx.beginPath();
      ctx.ellipse(ex - R * 0.15, ey - R * 0.34, R * 0.65, R * 0.14, -0.25, 0.2, Math.PI - 0.3);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(196, 148, 180, 0.12)';
      ctx.lineWidth = R * 0.055;
      ctx.beginPath();
      ctx.ellipse(ex + R * 0.10, ey + R * 0.05, R * 0.72, R * 0.15, -0.22, 0.1, Math.PI - 0.1);
      ctx.stroke();

      const shade = ctx.createRadialGradient(ex - R * 0.50, ey - R * 0.50, R * 0.30, ex + R * 0.24, ey + R * 0.24, R * 1.24);
      shade.addColorStop(0, 'rgba(170, 226, 255, 0.20)');
      shade.addColorStop(0.58, 'rgba(0, 0, 0, 0)');
      shade.addColorStop(1, 'rgba(3, 5, 14, 0.76)');
      ctx.fillStyle = shade;
      ctx.fillRect(ex - R, ey - R, R * 2, R * 2);
      ctx.restore();

      const mProg = smooth(1.05, 2.75, t);
      if (mProg > 0) {
        const sx = W * 0.92;
        const sy = H * 0.12;
        const tx = ex + R * 0.16;
        const ty = ey - R * 0.18;
        const mx = lerp(sx, tx, mProg);
        const my = lerp(sy, ty, mProg);
        const tailLen = U * (0.14 + 0.22 * mProg);
        const ang = Math.atan2(ty - sy, tx - sx);
        const bx = mx - Math.cos(ang) * tailLen;
        const by = my - Math.sin(ang) * tailLen;

        const grad = ctx.createLinearGradient(bx, by, mx, my);
        grad.addColorStop(0, 'rgba(255, 107, 94, 0)');
        grad.addColorStop(0.5, 'rgba(255, 152, 82, 0.78)');
        grad.addColorStop(1, '#FFF4D2');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3 + mProg * 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(mx, my);
        ctx.stroke();

        // Небольшие искры за хвостом метеора в космосе.
        for (let i = 0; i < 6; i++) {
          const em = embers[i];
          const eu = (em.u + t * em.speed * 0.7) % 1;
          const px = lerp(mx, bx, eu) + Math.sin(ang + Math.PI / 2) * em.off * 5;
          const py = lerp(my, by, eu) + Math.cos(ang + Math.PI / 2) * em.off * 5;
          ctx.fillStyle = rgba(em.col, (1 - eu) * 0.85);
          ctx.beginPath();
          ctx.arc(px, py, 1.2 + (1 - eu) * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }

        const glow = ctx.createRadialGradient(mx, my, 0, mx, my, 12 + mProg * 16);
        glow.addColorStop(0, '#FFF8DF');
        glow.addColorStop(0.4, 'rgba(255, 201, 120, 0.85)');
        glow.addColorStop(1, 'rgba(255, 107, 94, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(mx, my, 12 + mProg * 16, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const drawMeteorImpact = (t: number, alpha: number) => {
      if (alpha <= 0.01) return;
      const U = Math.min(W, H);
      const impactT = 3.65;
      const waterY = H * 0.62;
      const impactX = W * 0.49;

      let shakeX = 0;
      let shakeY = 0;
      if (!reduceMotion && t > impactT && t < impactT + 0.75) {
        const amp = (1 - (t - impactT) / 0.75) * U * 0.020;
        shakeX = Math.sin(t * 58) * amp;
        shakeY = Math.cos(t * 49) * amp * 0.7;
      }

      const dive = easeInOutCubic(smooth(4.75, 5.45, t));
      const panY = -dive * H * 0.46;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(shakeX, shakeY + panY);

      // Небо Alto: глубокий космос сверху -> пепельно-лиловый -> багровый горизонт.
      const sky = ctx.createLinearGradient(0, 0, 0, waterY);
      sky.addColorStop(0, '#070B18');
      sky.addColorStop(0.42, '#1A132C');
      sky.addColorStop(0.80, '#462134');
      sky.addColorStop(1, '#7C3B3E');
      ctx.fillStyle = sky;
      ctx.fillRect(-20, -20, W + 40, waterY + 30);

      for (const st of stars) {
        if (st.y > 0.44) continue;
        ctx.fillStyle = rgba(st.hue, 0.45 * (1 - st.y / 0.44));
        ctx.beginPath();
        ctx.arc(st.x * W, st.y * H, st.r * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }

      // Слой 1: дальние сглаженные вулканические хребты в дымке.
      fillSmoothRidge(
        ctx,
        [
          [-20, waterY - H * 0.10],
          [W * 0.14, waterY - H * 0.22],
          [W * 0.28, waterY - H * 0.14],
          [W * 0.46, waterY - H * 0.06],
          [W * 0.66, waterY - H * 0.10],
          [W * 0.84, waterY - H * 0.21],
          [W + 20, waterY - H * 0.11],
        ],
        waterY,
        '#2C1B36',
      );

      // Полоса атмосферной дымки.
      const haze = ctx.createLinearGradient(0, waterY - H * 0.16, 0, waterY);
      haze.addColorStop(0, 'rgba(130, 68, 86, 0)');
      haze.addColorStop(1, 'rgba(136, 72, 92, 0.30)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, waterY - H * 0.16, W, H * 0.16);

      // Слой 2: средние тёмные базальтовые силуэты вдоль горизонта.
      fillSmoothRidge(
        ctx,
        [
          [-20, waterY - H * 0.07],
          [W * 0.10, waterY - H * 0.12],
          [W * 0.24, waterY - H * 0.03],
          [W * 0.50, waterY - H * 0.01],
          [W * 0.74, waterY - H * 0.02],
          [W * 0.90, waterY - H * 0.11],
          [W + 20, waterY - H * 0.06],
        ],
        waterY,
        '#171024',
      );

      // Открытый первичный океан на всю ширину кадра.
      const sea = ctx.createLinearGradient(0, waterY, 0, H + H * 0.5);
      sea.addColorStop(0, '#102A3E');
      sea.addColorStop(0.24, '#0B1D2E');
      sea.addColorStop(0.62, '#071222');
      sea.addColorStop(1, '#050A16');
      ctx.fillStyle = sea;
      ctx.fillRect(-20, waterY, W + 40, H * 0.9);

      const flyP = clamp01((t - 2.6) / (impactT - 2.6));
      const mx = lerp(W * 0.92, impactX, flyP);
      const my = lerp(H * 0.06, waterY, flyP * flyP * 0.25 + flyP * 0.75);
      const glowX = t < impactT ? mx : impactX;
      const glowInt = t < impactT ? 0.25 + 0.55 * flyP : Math.max(0.22, 1 - (t - impactT) * 0.48);

      // Мягкое отражение вспышки на воде без жёсткой границы.
      const wGlow = ctx.createRadialGradient(glowX, waterY + 6, 4, glowX, waterY + H * 0.08, U * 0.74);
      wGlow.addColorStop(0, rgba('#FFC978', 0.48 * glowInt));
      wGlow.addColorStop(0.42, rgba('#FF6B5E', 0.22 * glowInt));
      wGlow.addColorStop(1, 'rgba(255, 107, 94, 0)');
      ctx.fillStyle = wGlow;
      ctx.fillRect(-20, waterY, W + 40, H * 0.45);

      // Тонкая бликовая дорожка по волнам к переднему плану.
      ctx.fillStyle = rgba('#FFC978', 0.20 * glowInt);
      for (let i = 0; i < 6; i++) {
        const wy = waterY + U * (0.04 + i * 0.055);
        const ww = U * (0.28 - i * 0.03);
        const wx = glowX + Math.sin(t * 3 + i * 1.7) * U * 0.03;
        ctx.beginPath();
        ctx.ellipse(wx, wy, ww, 1.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Низкие прибрежные мысы только у самого горизонта, не перекрывая воду внизу.
      fillSmoothRidge(
        ctx,
        [
          [-20, waterY - H * 0.02],
          [W * 0.08, waterY + H * 0.01],
          [W * 0.22, waterY + H * 0.025],
          [-20, waterY + H * 0.03],
        ],
        waterY + H * 0.035,
        '#0A0814',
      );
      fillSmoothRidge(
        ctx,
        [
          [W * 0.78, waterY + H * 0.025],
          [W * 0.92, waterY + H * 0.01],
          [W + 20, waterY - H * 0.02],
        ],
        waterY + H * 0.035,
        '#0A0814',
      );

      // Летящий метеорит до удара (2.6s..3.65s).
      if (t <= impactT + 0.06) {
        const sx = W * 0.92;
        const sy = H * 0.06;
        const ang = Math.atan2(my - sy, mx - sx);
        const tailLen = U * (0.35 + 0.35 * flyP);
        const bx = mx - Math.cos(ang) * tailLen;
        const by = my - Math.sin(ang) * tailLen;

        const tGrad = ctx.createLinearGradient(bx, by, mx, my);
        tGrad.addColorStop(0, 'rgba(255, 107, 94, 0)');
        tGrad.addColorStop(0.55, 'rgba(255, 128, 72, 0.55)');
        tGrad.addColorStop(1, 'rgba(255, 220, 140, 0.95)');
        ctx.strokeStyle = tGrad;
        ctx.lineWidth = U * 0.075;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(mx, my);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 248, 224, 0.85)';
        ctx.lineWidth = U * 0.025;
        ctx.beginPath();
        ctx.moveTo(lerp(bx, mx, 0.45), lerp(by, my, 0.45));
        ctx.lineTo(mx, my);
        ctx.stroke();

        for (const em of embers) {
          const eu = (em.u + t * em.speed) % 1;
          const px = lerp(mx, bx, eu) + Math.sin(ang + Math.PI / 2) * em.off * U * 0.05 * (0.4 + eu);
          const py = lerp(my, by, eu) + Math.cos(ang + Math.PI / 2) * em.off * U * 0.05 * (0.4 + eu);
          ctx.fillStyle = rgba(em.col, (1 - eu) * 0.85);
          ctx.beginPath();
          ctx.arc(px, py, em.size * (1 - eu * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }

        const mr = U * 0.048;
        const halo = ctx.createRadialGradient(mx, my, mr * 0.3, mx, my, mr * 3.2);
        halo.addColorStop(0, '#FFF6D8');
        halo.addColorStop(0.35, 'rgba(255, 201, 120, 0.85)');
        halo.addColorStop(1, 'rgba(255, 107, 94, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(mx, my, mr * 3.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#331618';
        ctx.strokeStyle = '#FFC978';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Удар, ударная волна, пар и искры (3.65s..5.45s).
      if (t >= impactT) {
        const dt = t - impactT;
        const p = easeOutCubic(clamp01(dt / 1.4));

        // Ударные кольца на перспективной плоскости воды.
        for (const [delay, col, wMul] of [[0, '#FFC978', 1], [0.14, '#7FE0E0', 0.72]] as const) {
          const rp = easeOutCubic(clamp01((dt - delay) / 1.25));
          if (rp > 0 && rp < 1) {
            const rx = U * (0.06 + rp * 0.56 * wMul);
            const ry = rx * 0.20;
            ctx.strokeStyle = rgba(col, (1 - rp) * 0.85);
            ctx.lineWidth = Math.max(1.5, (1 - rp) * 4.5);
            ctx.beginPath();
            ctx.ellipse(impactX, waterY + 4, rx, ry, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        // Столб пара и воды: скульптурный силуэт Alto + внутренняя подсветка.
        const plumeH = U * (0.14 + p * 0.46);
        const plumeW = U * (0.11 + p * 0.26);
        const plumeFade = 1 - smooth(1.1, 1.85, dt);
        if (plumeFade > 0.01) {
          ctx.save();
          ctx.globalAlpha *= plumeFade;

          // Задний дымно-фиолетовый купол пара.
          ctx.fillStyle = '#34223D';
          ctx.beginPath();
          ctx.moveTo(impactX - plumeW * 0.92, waterY + 2);
          ctx.quadraticCurveTo(impactX - plumeW * 1.15, waterY - plumeH * 0.36, impactX - plumeW * 0.56, waterY - plumeH * 0.58);
          ctx.quadraticCurveTo(impactX - plumeW * 0.42, waterY - plumeH * 1.05, impactX, waterY - plumeH);
          ctx.quadraticCurveTo(impactX + plumeW * 0.44, waterY - plumeH * 1.04, impactX + plumeW * 0.58, waterY - plumeH * 0.56);
          ctx.quadraticCurveTo(impactX + plumeW * 1.15, waterY - plumeH * 0.34, impactX + plumeW * 0.92, waterY + 2);
          ctx.closePath();
          ctx.fill();

          // Подсвеченный округлый внутренний пар.
          const midPlume = ctx.createLinearGradient(0, waterY - plumeH * 0.78, 0, waterY);
          midPlume.addColorStop(0, 'rgba(138, 86, 108, 0.48)');
          midPlume.addColorStop(0.62, 'rgba(222, 146, 118, 0.62)');
          midPlume.addColorStop(1, 'rgba(255, 210, 150, 0.78)');
          ctx.fillStyle = midPlume;
          ctx.beginPath();
          ctx.moveTo(impactX - plumeW * 0.64, waterY + 2);
          ctx.bezierCurveTo(
            impactX - plumeW * 0.78, waterY - plumeH * 0.45,
            impactX - plumeW * 0.36, waterY - plumeH * 0.78,
            impactX, waterY - plumeH * 0.76,
          );
          ctx.bezierCurveTo(
            impactX + plumeW * 0.36, waterY - plumeH * 0.78,
            impactX + plumeW * 0.78, waterY - plumeH * 0.45,
            impactX + plumeW * 0.64, waterY + 2,
          );
          ctx.closePath();
          ctx.fill();

          // Всплеск короны воды у основания и мягкая пена по линии воды.
          ctx.fillStyle = '#1E4C63';
          ctx.beginPath();
          ctx.moveTo(impactX - plumeW * 0.98, waterY + 3);
          ctx.lineTo(impactX - plumeW * 0.85, waterY - plumeH * 0.16);
          ctx.lineTo(impactX - plumeW * 0.48, waterY - plumeH * 0.06);
          ctx.lineTo(impactX - plumeW * 0.25, waterY - plumeH * 0.22);
          ctx.lineTo(impactX, waterY - plumeH * 0.08);
          ctx.lineTo(impactX + plumeW * 0.26, waterY - plumeH * 0.20);
          ctx.lineTo(impactX + plumeW * 0.50, waterY - plumeH * 0.06);
          ctx.lineTo(impactX + plumeW * 0.85, waterY - plumeH * 0.15);
          ctx.lineTo(impactX + plumeW * 0.98, waterY + 3);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(127, 224, 224, 0.36)';
          ctx.beginPath();
          ctx.ellipse(impactX, waterY + 3, plumeW * 1.02, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();

          const core = ctx.createRadialGradient(impactX, waterY - plumeH * 0.12, 2, impactX, waterY - plumeH * 0.18, plumeW * 0.78);
          core.addColorStop(0, 'rgba(255, 246, 214, 0.90)');
          core.addColorStop(0.5, 'rgba(255, 178, 112, 0.45)');
          core.addColorStop(1, 'rgba(255, 107, 94, 0)');
          ctx.fillStyle = core;
          ctx.beginPath();
          ctx.arc(impactX, waterY - plumeH * 0.16, plumeW * 0.78, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Разлетающиеся искры-шлейфы.
        ctx.lineCap = 'round';
        for (const sp of sparks) {
          const dist = sp.v * U * 0.56 * p;
          const prevDist = Math.max(0, dist - U * 0.045 * (1 - p * 0.7));
          const x1 = impactX + Math.cos(sp.ang) * dist;
          const y1 = waterY + Math.sin(sp.ang) * dist + dt * dt * U * 0.24;
          const x0 = impactX + Math.cos(sp.ang) * prevDist;
          const y0 = waterY + Math.sin(sp.ang) * prevDist + Math.max(0, dt - 0.04) ** 2 * U * 0.24;
          const sa = clamp01(1 - dt / 1.3);
          if (sa > 0.02) {
            ctx.strokeStyle = rgba(sp.col, sa * 0.92);
            ctx.lineWidth = sp.size * (0.55 + 0.45 * sa);
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
          }
        }

        // Вспышка удара.
        const flashA = Math.max(0, 1 - dt / 0.42) * (reduceMotion ? 0.35 : 0.88);
        if (flashA > 0.01) {
          const fl = ctx.createRadialGradient(impactX, waterY, 0, impactX, waterY, U * 0.85);
          fl.addColorStop(0, rgba('#FFF9EA', flashA));
          fl.addColorStop(0.35, rgba('#FFC978', flashA * 0.65));
          fl.addColorStop(1, 'rgba(255, 107, 94, 0)');
          ctx.fillStyle = fl;
          ctx.fillRect(-20, -20, W + 40, H + 40);
        }
      }

      ctx.restore();
    };

    const drawUnderwaterSoup = (t: number, alpha: number, camScale: number, camTargetX: number, camTargetY: number) => {
      if (alpha <= 0.01) return;
      const U = Math.min(W, H);
      const toEp0 = smooth(5.4, 9.2, t);
      const topCol = mixHex('#143548', '#3D2F6B', toEp0);
      const midCol = mixHex('#18213D', '#221844', toEp0);
      const botCol = mixHex('#0C1022', '#120B26', toEp0);

      ctx.save();
      ctx.globalAlpha = alpha;

      if (camScale > 1.001) {
        ctx.translate(camTargetX, camTargetY);
        ctx.scale(camScale, camScale);
        ctx.translate(-camTargetX, -camTargetY);
      }

      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, topCol);
      bg.addColorStop(0.5, midCol);
      bg.addColorStop(1, botCol);
      ctx.fillStyle = bg;
      ctx.fillRect(-W, -H, W * 3, H * 3);

      const surfCol = mixHex('#FFC978', '#BA98F5', toEp0);
      const surfGlow = ctx.createRadialGradient(W * 0.5, -H * 0.04, U * 0.05, W * 0.5, 0, U * 0.78);
      surfGlow.addColorStop(0, rgba(surfCol, 0.36));
      surfGlow.addColorStop(0.55, rgba('#7FE0E0', 0.14 * (1 - toEp0 * 0.5)));
      surfGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = surfGlow;
      ctx.fillRect(0, 0, W, H * 0.55);

      // Мягкие объёмные лучи света (без жёстких границ).
      const rayCol = mixHex('#FFE0A6', '#D0B8FF', toEp0);
      for (const [rx, rw, ang, phase] of [
        [0.18, 0.22, 0.20, 0],
        [0.42, 0.24, 0.07, 1.7],
        [0.64, 0.20, -0.08, 3.1],
        [0.84, 0.20, -0.18, 4.5],
      ] as const) {
        const sway = reduceMotion ? 0 : Math.sin(t * 0.8 + phase) * 0.03;
        ctx.save();
        ctx.translate(W * rx, -H * 0.05);
        ctx.rotate(ang + sway);
        const wRay = W * rw;
        const hRay = H * 0.90;
        const hg = ctx.createLinearGradient(-wRay, 0, wRay, 0);
        hg.addColorStop(0, rgba(rayCol, 0));
        hg.addColorStop(0.5, rgba(rayCol, 0.13));
        hg.addColorStop(1, rgba(rayCol, 0));
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.moveTo(-wRay * 0.35, 0);
        ctx.lineTo(wRay * 0.35, 0);
        ctx.lineTo(wRay, hRay);
        ctx.lineTo(-wRay, hRay);
        ctx.closePath();
        ctx.fill();

        const vg = ctx.createLinearGradient(0, hRay * 0.45, 0, hRay);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, rgba(midCol, 0.65));
        ctx.fillStyle = vg;
        ctx.fillRect(-wRay, hRay * 0.45, wRay * 2, hRay * 0.55);
        ctx.restore();
      }

      // Плавные слоистые силуэты подводного мира с полосами дымки (как в molecularSceneHtml).
      const drawSmoothLayer = (yFrac: number, col: string, amp: number, seedOff: number) => {
        const pts: [number, number][] = [];
        const steps = 7;
        for (let i = 0; i <= steps; i++) {
          const px = (i / steps) * W;
          const py = H * yFrac + Math.sin(i * 1.45 + seedOff) * H * amp + Math.cos(i * 2.1 + seedOff) * H * amp * 0.4;
          pts.push([px, py]);
        }
        fillSmoothRidge(ctx, pts, H + 10, col);
      };

      drawSmoothLayer(0.68, mixHex('#203452', '#4B3B80', toEp0), 0.038, 0.4);
      const hazeFar = ctx.createLinearGradient(0, H * 0.66, 0, H * 0.78);
      hazeFar.addColorStop(0, 'rgba(158, 134, 228, 0)');
      hazeFar.addColorStop(0.5, rgba(mixHex('#7FE0E0', '#9E86E4', toEp0), 0.14));
      hazeFar.addColorStop(1, 'rgba(158, 134, 228, 0)');
      ctx.fillStyle = hazeFar;
      ctx.fillRect(0, H * 0.66, W, H * 0.12);

      drawSmoothLayer(0.76, mixHex('#182542', '#382B66', toEp0), 0.035, 2.2);
      drawSmoothLayer(0.84, mixHex('#121A34', '#291F4E', toEp0), 0.030, 4.0);
      drawSmoothLayer(0.92, mixHex('#0A0D1E', '#120B26', toEp0), 0.025, 5.5);

      // Тонущие угловатые обломки метеорита со шлейфами пузырей и тепла (5.2s..8.6s).
      const sinkVis = 1 - smooth(7.4, 8.9, t);
      if (sinkVis > 0.01) {
        const dt = Math.max(0, t - 5.1);
        for (const [fx, fy0, spd, r, rot0] of [
          [0.32, 0.16, 0.075, 0.020, 0.3],
          [0.54, 0.10, 0.105, 0.026, -0.5],
          [0.70, 0.22, 0.068, 0.017, 1.1],
        ] as const) {
          const sx2 = W * fx + Math.sin(t * 1.6 + fx * 10) * U * 0.02;
          const sy2 = H * (fy0 + dt * spd);
          if (sy2 > H * 0.95) continue;

          // Тёплый кипящий след позади осколка.
          const trail = ctx.createLinearGradient(sx2, sy2 - U * 0.16, sx2, sy2);
          trail.addColorStop(0, 'rgba(255, 201, 120, 0)');
          trail.addColorStop(0.6, rgba('#7FE0E0', 0.16 * sinkVis));
          trail.addColorStop(1, rgba('#FFC978', 0.34 * sinkVis));
          ctx.strokeStyle = trail;
          ctx.lineWidth = U * r * 1.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx2 - Math.sin(t * 2 + fx) * 3, sy2 - U * 0.15);
          ctx.lineTo(sx2, sy2);
          ctx.stroke();

          // Ореол жара.
          const fg = ctx.createRadialGradient(sx2, sy2, 1, sx2, sy2, U * r * 2.6);
          fg.addColorStop(0, rgba('#FFE6AF', 0.72 * sinkVis));
          fg.addColorStop(0.42, rgba('#FF6B5E', 0.38 * sinkVis));
          fg.addColorStop(1, 'rgba(255, 107, 94, 0)');
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(sx2, sy2, U * r * 2.6, 0, Math.PI * 2);
          ctx.fill();

          // Разнообразные неровные силуэты обломков.
          const rr = U * r * 0.75;
          ctx.save();
          ctx.translate(sx2, sy2);
          ctx.rotate(rot0 + t * 0.35);
          ctx.fillStyle = rgba('#25131B', sinkVis);
          ctx.strokeStyle = rgba('#FFC978', 0.65 * sinkVis);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(-rr * 0.95, -rr * 0.25);
          ctx.lineTo(-rr * 0.20, -rr * 0.98);
          ctx.lineTo(rr * 0.82, -rr * 0.45);
          ctx.lineTo(rr * 0.55, rr * 0.45);
          ctx.lineTo(-rr * 0.15, rr * 0.92);
          ctx.lineTo(-rr * 0.80, rr * 0.38);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Пузырьки, поднимающиеся к поверхности.
      for (const b of bubbles) {
        const by = (((b.y - t * b.v) % 1) + 1) % 1;
        const bx = b.x * W + Math.sin(t * 2.2 + b.wob) * U * 0.018;
        ctx.strokeStyle = rgba('#BDF7E2', 0.30);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(bx, by * H, b.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Молекулы и искры химии: вихрятся, затем сплетаются в амёбу (7.45s..8.75s).
      const cx = camTargetX;
      const cy = camTargetY;
      const cluster = easeInOutCubic(smooth(7.45, 8.75, t));
      const molFade = 1 - smooth(8.55, 9.05, t);
      if (molFade > 0.01) {
        for (let idx = 0; idx < molecules.length; idx++) {
          const m = molecules[idx];
          const swirlAng = m.ang + t * m.spin * 0.8 + cluster * m.spin * 1.9;
          const rad = lerp(m.dist * U * 0.48, U * 0.02, cluster);
          const mx = cx + Math.cos(swirlAng) * rad;
          const my = cy + Math.sin(swirlAng) * rad;
          const a = molFade * (0.48 + 0.50 * Math.sin(t * 3 + m.ang));

          ctx.fillStyle = rgba(m.col, a);
          ctx.beginPath();
          ctx.arc(mx, my, m.r * (1 - cluster * 0.35), 0, Math.PI * 2);
          ctx.fill();

          // Химическая 4-лучевая искра у части золотых/бирюзовых молекул.
          if (idx % 5 === 0) {
            const sr = m.r * 2.2 * a;
            ctx.strokeStyle = rgba('#FFE8B0', a * 0.85);
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(mx - sr, my);
            ctx.lineTo(mx + sr, my);
            ctx.moveTo(mx, my - sr);
            ctx.lineTo(mx, my + sr);
            ctx.stroke();
          }

          if (m.pair) {
            const mx2 = mx + Math.cos(swirlAng + 1.1) * m.r * 2.1;
            const my2 = my + Math.sin(swirlAng + 1.1) * m.r * 2.1;
            ctx.strokeStyle = rgba(m.col, a * 0.5);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(mx, my);
            ctx.lineTo(mx2, my2);
            ctx.stroke();
            ctx.fillStyle = rgba('#7FE0E0', a);
            ctx.beginPath();
            ctx.arc(mx2, my2, m.r * 0.65, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Нежные искорки-планктон вокруг рождающейся амёбы (8.6s..12s).
      const bioGlow = smooth(8.6, 9.4, t);
      if (bioGlow > 0.01) {
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2 + t * 0.25;
          const rOrb = U * (0.20 + 0.14 * Math.sin(i * 2.1 + t * 0.7));
          const px = cx + Math.cos(ang) * rOrb;
          const py = cy + Math.sin(ang) * rOrb * 0.75;
          ctx.fillStyle = rgba(i % 3 === 0 ? '#FFC978' : '#BDF7E2', bioGlow * (0.35 + 0.25 * Math.sin(t * 2.5 + i)));
          ctx.beginPath();
          ctx.arc(px, py, 1.5 + (i % 3) * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const birth = smooth(8.55, 9.4, t);
      if (birth > 0 && birth < 1) {
        const br = U * (0.04 + easeOutCubic(birth) * 0.24);
        ctx.strokeStyle = rgba('#7AE0BE', (1 - birth) * 0.65);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, br, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (t >= 8.35) {
        const form = easeOutCubic(smooth(8.35, 9.0, t));
        const wiggle = smooth(9.1, 12.0, t);
        const c = U * 0.165;

        const swimPhase = (t - 9.0) * 2.6;
        const headAng = -0.25 + Math.sin(swimPhase) * 0.24 * wiggle;
        const hx = cx + Math.cos(headAng) * c * 0.24 * wiggle;
        const hy = cy + Math.sin(swimPhase * 0.8) * c * 0.14 * wiggle;
        const dirX = Math.cos(headAng);
        const dirY = Math.sin(headAng);
        const perpX = -dirY;
        const perpY = dirX;
        const bodyLen = lerp(c * 0.35, c * 1.45, form);

        const pts = [
          { x: hx, y: hy },
          {
            x: hx - dirX * bodyLen * 0.52 + perpX * Math.sin(swimPhase - 0.9) * c * 0.22 * wiggle,
            y: hy - dirY * bodyLen * 0.52 + perpY * Math.sin(swimPhase - 0.9) * c * 0.22 * wiggle,
          },
          {
            x: hx - dirX * bodyLen + perpX * Math.sin(swimPhase - 2.1) * c * 0.32 * wiggle,
            y: hy - dirY * bodyLen + perpY * Math.sin(swimPhase - 2.1) * c * 0.32 * wiggle,
          },
        ];

        let eyeOpen = smooth(8.85, 9.12, t);
        if (t > 9.38 && t < 9.54) {
          eyeOpen = Math.abs(t - 9.46) / 0.08;
        } else if (t > 10.65 && t < 10.80) {
          eyeOpen = Math.abs(t - 10.725) / 0.075;
        }
        const glanceX = Math.sin((t - 9.2) * 2.3) * 0.45 * wiggle;
        const glanceY = Math.cos((t - 9.2) * 1.6) * 0.3 * wiggle;
        const squint = 0.22 * smooth(9.55, 9.9, t);

        drawHeroAmoeba(ctx, pts, headAng, c, t * 1000, form, t < 8.82 ? -1 : eyeOpen, glanceX, glanceY, squint);
      }

      ctx.restore();
    };

    const renderAt = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const aSpace = 1 - smooth(2.45, 2.85, t);
      const aImpact = smooth(2.45, 2.85, t) * (1 - smooth(5.05, 5.45, t));
      const aSoup = smooth(5.00, 5.45, t);

      drawSpaceEarth(t, aSpace);
      drawMeteorImpact(t, aImpact);

      const zoomIn = easeInOutCubic(smooth(10.65, 11.95, t));
      const camScale = 1 + zoomIn * 2.1;
      drawUnderwaterSoup(t, aSoup, camScale, W * 0.5, H * 0.47);

      if (t > 5.02 && t < 5.65) {
        const div = Math.sin(clamp01((t - 5.02) / 0.63) * Math.PI);
        ctx.fillStyle = rgba('#7FE0E0', div * (reduceMotion ? 0.14 : 0.28));
        ctx.fillRect(0, 0, W, H);
      }

      if (t > 11.35) {
        const out = easeInOutCubic(smooth(11.35, 11.98, t));
        // Уходим в сплошной цвет, а не в прозрачность: иначе сквозь ролик просвечивает экран под ним.
        ctx.fillStyle = rgba('#140D2B', out);
        ctx.fillRect(0, 0, W, H);
        skipBtn.style.visibility = 'hidden';
      }

      const cue = CAPTIONS.find((c) => t >= c.from && t <= c.to);
      const nextText = cue ? cue.text : '';
      if (nextText !== lastCap) {
        lastCap = nextText;
        if (nextText) {
          capEl.textContent = nextText;
          capEl.classList.add('show');
        } else {
          capEl.classList.remove('show');
        }
      }
    };

    // ---------- главный цикл ----------

    let rafId = 0;
    let done = false;
    let lastCap = '';
    const startMs = performance.now();

    const finish = () => {
      if (done) return;
      done = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      el.remove();
      resolve();
    };

    skipBtn.addEventListener('click', finish);

    if (debugAt !== null) {
      renderAt(debugAt);
      return;
    }

    const frame = (now: number) => {
      if (done) return;
      const t = (now - startMs) / 1000;
      if (t >= TOTAL_SEC) {
        finish();
        return;
      }
      renderAt(t);
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
  });
}
