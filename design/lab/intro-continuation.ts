// Пропозиция продолжения интро «Эволюции» (после «И появилась первая амёба»).
// Контракт полностью совместим с src/evo/intro.ts: playIntroContinuation(host): Promise<void>.
// Рисуется только на Canvas 2D + CSS, в стиле Alto's Odyssey + slither.io (см. design/STYLE.md).
import { EPOCHS } from '../../src/evo/epochs';

const TOTAL_SEC = 6.4;

// ---------- математика и цвет (из src/evo/intro.ts) ----------

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInCubic = (t: number) => {
  const u = clamp01(t);
  return u * u * u;
};
const easeInOutCubic = (t: number) => {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};
const easeOutBack = (t: number) => {
  const u = clamp01(t) - 1;
  const c = 1.70158;
  return 1 + (c + 1) * u * u * u + c * u * u;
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

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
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

// ---------- общие примитивы амёбы (скопированы из src/evo/intro.ts) ----------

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

/** Амёба эпохи 0 в стиле src/evo/intro.ts и src/evo/view.ts с живыми глазами и лёгким прищуром. */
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
  haloFade = 1,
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
      const lobe = Math.sin(nowMs / 320 - (s / c) * 2.8) * c * 0.042 + Math.cos(nowMs / 510 + u * 5.2) * c * 0.025;
      return base + lobe;
    },
    (u, s) => Math.pow(u, 0.7) * Math.sin(nowMs / 380 - (s / c) * 1.4) * c * 0.055,
  );
  if (sp.length < 2) return;

  ctx.save();
  ctx.globalAlpha = alpha;

  const h = sp[0];
  if (haloFade > 0.02) {
    const halo = ctx.createRadialGradient(h.x, h.y, c * 0.2, h.x, h.y, c * 2.15);
    halo.addColorStop(0, rgba(pal.head, 0.28 * haloFade));
    halo.addColorStop(0.55, rgba(pal.body, 0.11 * haloFade));
    halo.addColorStop(1, rgba(pal.body, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(h.x, h.y, c * 2.15, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(10,6,24,0.24)';
  traceTube(ctx, sp, 1.02, 0, c * 0.05);
  ctx.fill();

  ctx.fillStyle = rgba(pal.body, 0.62);
  traceTube(ctx, sp, 1.0);
  ctx.fill();
  ctx.strokeStyle = rgba(pal.head, 0.90);
  ctx.lineWidth = Math.max(1.5, c * 0.055);
  ctx.stroke();

  ctx.fillStyle = rgba(pal.head, 0.28);
  traceTube(ctx, sp, 0.68);
  ctx.fill();

  ctx.fillStyle = rgba(pal.head, 0.48);
  for (const frac of [0.38, 0.60, 0.80]) {
    const idx = Math.min(sp.length - 1, Math.floor(sp.length * frac));
    const p = sp[idx];
    const wob = Math.sin(nowMs / 450 + frac * 12) * p.r * 0.22;
    ctx.beginPath();
    ctx.arc(p.x + p.nx * wob, p.y + p.ny * wob, Math.max(1.5, p.r * 0.20), 0, Math.PI * 2);
    ctx.fill();
  }

  const nx = h.x - dx * c * 0.24 + Math.sin(nowMs / 420) * c * 0.022;
  const ny = h.y - dy * c * 0.24 + Math.cos(nowMs / 490) * c * 0.022;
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
      ctx.ellipse(ex, ey, r * Math.min(1.22, eyeOpen), r * (eyeOpen > 1 ? 1.08 : 1), 0, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = '#F4F7FC';
      ctx.beginPath();
      ctx.arc(ex, ey, r * 1.15, 0, Math.PI * 2);
      ctx.fill();

      const pupilScale = eyeOpen > 1.08 ? 0.44 : 0.56;
      ctx.fillStyle = pupilCol;
      ctx.beginPath();
      ctx.arc(ex + r * (0.20 + glanceX * 0.22), ey + r * glanceY * 0.24, r * pupilScale, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex + r * (0.10 + glanceX * 0.14), ey - r * 0.22 + r * glanceY * 0.14, Math.max(0.9, r * 0.22), 0, Math.PI * 2);
      ctx.fill();

      if (squint > 0.02) {
        ctx.fillStyle = mixHex(pal.body, pal.head, 0.45);
        ctx.fillRect(ex + r * (1 - squint * 0.78), ey - r * 1.15, r * 1.3, r * 2.3);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  ctx.restore();
}

// ---------- вирус эпохи 0 (точная геометрия drawMine из src/evo/view.ts) ----------

function drawVirus(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  c: number,
  nowMs: number,
  angry: number, // 0..1
  alpha: number,
  scale = 1,
  lookAng = 0,
): void {
  if (alpha <= 0.01) return;
  const col = EPOCHS[0].pal.mine;
  const r = c * lerp(0.24, 0.275, angry) * scale;
  const rot = nowMs / 3200;
  const spikes = 8;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);

  // Опасное коралловое свечение (сильнее при атаке).
  const auraR = r * lerp(2.1, 3.0, angry);
  const aura = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, auraR);
  aura.addColorStop(0, rgba(col, lerp(0.18, 0.44, angry)));
  aura.addColorStop(0.55, rgba(col, lerp(0.06, 0.16, angry)));
  aura.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();

  // 8 острых шипов.
  ctx.fillStyle = col;
  for (let i = 0; i < spikes; i++) {
    const a = rot + (i / spikes) * Math.PI * 2;
    const len = r * lerp(1.56, 1.78, angry);
    const w = 0.18;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - w) * r * 0.78, Math.sin(a - w) * r * 0.78);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.lineTo(Math.cos(a + w) * r * 0.78, Math.sin(a + w) * r * 0.78);
    ctx.closePath();
    ctx.fill();
  }

  // Шестигранный капсид.
  ctx.fillStyle = angry > 0.5 ? '#5A162B' : '#3C1223';
  ctx.strokeStyle = col;
  ctx.lineWidth = Math.max(1.5, c * 0.055 * scale);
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

  const gx = Math.cos(lookAng) * r * 0.10;
  const gy = Math.sin(lookAng) * r * 0.08;
  ctx.fillStyle = angry > 0.4 ? '#FFF0EE' : '#FFD0CA';
  for (const s of [-1, 1] as const) {
    ctx.save();
    ctx.translate(s * r * 0.36 + gx, -r * 0.06 + gy);
    ctx.rotate(s * -0.28);
    ctx.beginPath();
    ctx.ellipse(0, 0, c * 0.05 * scale, c * lerp(0.018, 0.026, angry) * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/** Плитка клеточной ткани эпохи 0 (по образцу closedSprite в src/evo/view.ts). */
function drawEpoch0ClosedPlate(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  c: number,
  variant: number,
  alpha: number,
  scale = 1,
): void {
  if (alpha <= 0.01) return;
  const pal = EPOCHS[0].pal;
  const cols = [pal.closed, pal.closed2, mixHex(pal.closed, pal.closed2, 0.5)];
  const base = cols[variant % 3];
  const gap = Math.max(1.4, c * 0.045);
  const w = (c - gap * 2) * scale;
  const ox = px + c * 0.5 - w * 0.5;
  const oy = py + c * 0.5 - w * 0.5;
  const r = w * 0.28;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = mixHex(base, '#120824', 0.32);
  roundRectPath(ctx, ox, oy, w, w, r);
  ctx.fill();

  ctx.fillStyle = base;
  roundRectPath(ctx, ox, oy, w, w * 0.92, r);
  ctx.fill();

  ctx.fillStyle = mixHex(base, '#FFFFFF', 0.16);
  roundRectPath(ctx, ox + w * 0.1, oy + w * 0.08, w * 0.8, w * 0.44, r * 0.7);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  for (let k = 0; k < 3; k++) {
    const dx = ox + w * (0.26 + ((k * 29 + variant * 17) % 48) / 100);
    const dy = oy + w * (0.30 + ((k * 43 + variant * 23) % 46) / 100);
    ctx.beginPath();
    ctx.arc(dx, dy, Math.max(1.1, w * (k === 0 ? 0.072 : 0.042)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Открытая клетка плазмы эпохи 0 (по образцу openSprite в src/evo/view.ts). */
function drawEpoch0OpenTile(ctx: CanvasRenderingContext2D, px: number, py: number, c: number, alpha: number): void {
  if (alpha <= 0.01) return;
  const pal = EPOCHS[0].pal;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pal.open;
  ctx.fillRect(px, py, c + 0.5, c + 0.5);
  ctx.strokeStyle = rgba(pal.line, 0.30);
  ctx.lineWidth = Math.max(1, c * 0.022);
  ctx.strokeRect(px + 0.5, py + 0.5, c - 1, c - 1);
  ctx.fillStyle = 'rgba(220,235,255,0.07)';
  ctx.beginPath();
  ctx.arc(px + c * 0.28, py + c * 0.32, c * 0.055, 0, Math.PI * 2);
  ctx.arc(px + c * 0.72, py + c * 0.68, c * 0.038, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------- данные сцены ----------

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
  tone?: 'danger' | 'goal';
}

const CAPTIONS: CaptionCue[] = [
  { from: 0.22, to: 1.85, text: 'Но в бульоне — вирусы', tone: 'danger' },
  { from: 2.08, to: 3.98, text: 'Берегись их шипов!', tone: 'danger' },
  { from: 4.25, to: 6.22, text: 'Выживи среди них', tone: 'goal' },
];

// Клетки поля вокруг стартовой поляны амёбы (голова в (0, 0), хвост слева в (-1, 0)).
// Открытая поляна 4×3 вокруг амёбы: gx ∈ [-2..1], gy ∈ [-1..1].
const isOpenCell = (gx: number, gy: number): boolean =>
  gx >= -2 && gx <= 1 && Math.abs(gy) <= 1;

interface VirusActor {
  /** Угол и радиус при появлении из мглы (в единицах U). */
  spawnAng: number;
  spawnDist: number;
  /** Угол в кольце окружения. */
  orbitAng: number;
  orbitDist: number;
  /** Целевая клетка на поле, под плиту которой вирус уходит. */
  gx: number;
  gy: number;
  /** Является ли атакующим в выпаде. */
  attacker?: boolean;
  /** Начальная глубина (0 = задний план в дымке, 1 = передний). */
  depth: number;
}

const VIRUSES: VirusActor[] = [
  { spawnAng: -0.74, spawnDist: 0.64, orbitAng: -0.76, orbitDist: 0.255, gx: 2, gy: -1, attacker: true, depth: 1.0 },
  { spawnAng: -2.42, spawnDist: 0.68, orbitAng: -2.28, orbitDist: 0.275, gx: -3, gy: -1, depth: 0.85 },
  { spawnAng: 0.68, spawnDist: 0.70, orbitAng: 0.64, orbitDist: 0.265, gx: 2, gy: 1, depth: 0.95 },
  { spawnAng: 2.15, spawnDist: 0.66, orbitAng: 2.02, orbitDist: 0.285, gx: -1, gy: 2, depth: 0.80 },
  { spawnAng: -1.55, spawnDist: 0.74, orbitAng: -1.52, orbitDist: 0.305, gx: 0, gy: -2, depth: 0.65 },
  { spawnAng: 3.05, spawnDist: 0.76, orbitAng: 3.12, orbitDist: 0.345, gx: -3, gy: 1, depth: 0.60 },
];

function mineCountAt(gx: number, gy: number): number {
  let n = 0;
  for (const v of VIRUSES) {
    if (Math.abs(v.gx - gx) <= 1 && Math.abs(v.gy - gy) <= 1) n++;
  }
  return n;
}

export function playIntroContinuation(host: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const reduceMotion =
      document.body.classList.contains('reduce-motion') ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const params = new URLSearchParams(location.search);
    const rawAt = params.get('introAt') ?? params.get('at');
    const debugAt = rawAt !== null && Number.isFinite(+rawAt) ? Math.max(0, Math.min(TOTAL_SEC - 0.02, +rawAt)) : null;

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
    let lastCap = '';
    const renderAtRef = { fn: null as null | ((t: number) => void) };
    const resize = () => {
      const r = el.getBoundingClientRect();
      W = Math.max(240, r.width || window.innerWidth || 360);
      H = Math.max(320, r.height || window.innerHeight || 640);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      if (debugAt !== null && renderAtRef.fn) renderAtRef.fn(debugAt);
    };
    resize();
    window.addEventListener('resize', resize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(el);

    const rng = makeRng(20260409);
    const bubbles: Bubble[] = Array.from({ length: 30 }, () => ({
      x: rng(),
      y: rng(),
      r: 1.4 + rng() * 3.6,
      v: 0.07 + rng() * 0.14,
      wob: rng() * Math.PI * 2,
    }));

    const renderAt = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const U = Math.min(W, H);
      const pal = EPOCHS[0].pal;

      // Переход от крупного плана в бульоне к игровой сетке эпохи 0.
      const pullUp = easeInOutCubic(smooth(3.70, 5.10, t));
      const soupFade = 1 - smooth(3.85, 4.95, t);
      const gridOpenFade = smooth(3.85, 4.65, t);

      // Размер клетки: в бульоне крупнее (как финал intro.ts), на поле — реальный игровой масштаб (~44px при U=380).
      const soupCell = U * 0.148;
      const gridCell = clamp01((U - 240) / 240) * 10 + 38; // ~42-46 px
      const cell = lerp(soupCell, gridCell, pullUp);

      // Центрирование сцены / сетки.
      const cx = W * 0.5;
      const cy = lerp(H * 0.46, H * 0.47, pullUp);

      // 1. Фон: фиолетовый бульон переходит в цвет фона эпохи 0 (#2F264F).
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, mixHex('#3D2F6B', pal.bg, pullUp));
      bg.addColorStop(0.52, mixHex('#221844', pal.bg, pullUp));
      bg.addColorStop(1, mixHex('#120B26', pal.bg, pullUp));
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // 2. Объёмные лучи света и гряды Alto's Odyssey, мягко тающие при заморозке в сетку.
      if (soupFade > 0.01) {
        ctx.save();
        ctx.globalAlpha = soupFade;

        const surfGlow = ctx.createRadialGradient(W * 0.5, -H * 0.04, U * 0.05, W * 0.5, 0, U * 0.78);
        surfGlow.addColorStop(0, rgba('#BA98F5', 0.34));
        surfGlow.addColorStop(0.55, rgba('#7FE0E0', 0.08));
        surfGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = surfGlow;
        ctx.fillRect(0, 0, W, H * 0.55);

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
          const hRay = H * 0.88;
          const hg = ctx.createLinearGradient(-wRay, 0, wRay, 0);
          hg.addColorStop(0, 'rgba(208,184,255,0)');
          hg.addColorStop(0.5, 'rgba(208,184,255,0.12)');
          hg.addColorStop(1, 'rgba(208,184,255,0)');
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.moveTo(-wRay * 0.35, 0);
          ctx.lineTo(wRay * 0.35, 0);
          ctx.lineTo(wRay, hRay);
          ctx.lineTo(-wRay, hRay);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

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
        drawSmoothLayer(0.68, '#4B3B80', 0.038, 0.4);
        drawSmoothLayer(0.76, '#382B66', 0.035, 2.2);
        drawSmoothLayer(0.84, '#291F4E', 0.030, 4.0);
        drawSmoothLayer(0.92, '#120B26', 0.025, 5.5);

        // Пузырьки и планктон в толще воды.
        for (const b of bubbles) {
          const by = (((b.y - t * b.v) % 1) + 1) % 1;
          const bx = b.x * W + Math.sin(t * 2.2 + b.wob) * U * 0.018;
          ctx.strokeStyle = rgba('#BDF7E2', 0.28);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(bx, by * H, b.r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Координаты клеток сетки (поляна gx ∈ [-2..1] отцентрирована по X).
      const gridOriginX = cx;
      const gridOriginY = cy - gridCell * 0.5;
      const cellPx = (gx: number) => gridOriginX + gx * gridCell;
      const cellPy = (gy: number) => gridOriginY + gy * gridCell;
      const colsHalf = Math.ceil(W / 2 / gridCell) + 1;
      const rowsHalf = Math.ceil(H / 2 / gridCell) + 1;

      // 3. Открытые клетки стартовой поляны кристаллизуются под амёбой (3.95s..4.85s).
      const gridOpenFade2 = smooth(3.95, 4.85, t);
      if (gridOpenFade2 > 0.01) {
        for (let gy = -rowsHalf; gy <= rowsHalf; gy++) {
          for (let gx = -colsHalf; gx <= colsHalf; gx++) {
            if (!isOpenCell(gx, gy)) continue;
            drawEpoch0OpenTile(ctx, cellPx(gx), cellPy(gy), gridCell, gridOpenFade2);
          }
        }
      }

      // 4. Траектория и поза амёбы.
      // Фаза A (0..1.4s): спокойное плавание -> настораживается.
      // Фаза B (1.4..2.55s): оглядывается на кружащие вирусы; отшатывается от телеграфа.
      // Фаза C (2.55..3.35s): резкий уклон вниз-влево (перпендикулярно атаке!) с хорошим зазором.
      // Фаза D (3.35..6.4s): выравнивается на стартовой поляне, хвост в (-1,0), голова в (0,0) вправо.
      const alertT = smooth(0.45, 1.0, t);
      const circleT = smooth(1.2, 2.3, t);
      const dodgeIn = easeOutCubic(smooth(2.54, 2.86, t));
      const dodgeOut = easeInOutCubic(smooth(3.04, 3.85, t));
      const dodgeAmt = dodgeIn * (1 - dodgeOut);
      const settleGrid = easeInOutCubic(smooth(3.55, 4.65, t));

      const baseSwimX = cx + Math.sin(t * 1.4) * cell * 0.14 * (1 - settleGrid);
      const baseSwimY = cy + Math.cos(t * 1.1) * cell * 0.09 * (1 - settleGrid);

      // Атакующий летит сверху-справа к центру (cx, cy), поэтому амёба отскакивает резко вниз-влево, оставляя чистый зазор!
      const dodgeOffX = -cell * 0.65 * dodgeAmt;
      const dodgeOffY = cell * 1.38 * dodgeAmt;

      // Финальная позиция головы на сетке: центр клетки (0, 0).
      const finalHeadX = cellPx(0) + gridCell * 0.5;
      const finalHeadY = cellPy(0) + gridCell * 0.5;

      const hx = lerp(baseSwimX + dodgeOffX, finalHeadX, settleGrid);
      const hy = lerp(baseSwimY + dodgeOffY, finalHeadY, settleGrid);

      // Угол головы: спокойно -0.2 -> оглядывается на вирусов -> при уклоне разворот вниз-влево -> на поле ровно 0 (вправо).
      const idleAng = -0.22 + Math.sin(t * 2.1) * 0.14 * (1 - alertT * 0.4);
      const lookAroundAng = idleAng + Math.sin((t - 0.6) * 4.2) * 0.28 * alertT * (1 - dodgeAmt);
      const dodgeAng = lerp(lookAroundAng, 2.28, dodgeAmt * 0.78);
      const headAng = lerp(dodgeAng, 0, settleGrid);

      const dirX = Math.cos(headAng);
      const dirY = Math.sin(headAng);
      const perpX = -dirY;
      const perpY = dirX;

      const stretch = 1 + dodgeAmt * 0.30;
      const bodyLen = cell * 1.42 * stretch;
      const wiggleAmp = lerp(1.0, 0.22, settleGrid);
      const swimPhase = t * 3.1;

      const amoebaPts = [
        { x: hx, y: hy },
        {
          x: hx - dirX * bodyLen * 0.52 + perpX * Math.sin(swimPhase - 0.9) * cell * 0.16 * wiggleAmp,
          y: hy - dirY * bodyLen * 0.52 + perpY * Math.sin(swimPhase - 0.9) * cell * 0.16 * wiggleAmp,
        },
        {
          x: hx - dirX * bodyLen + perpX * Math.sin(swimPhase - 2.1) * cell * 0.24 * wiggleAmp,
          y: hy - dirY * bodyLen + perpY * Math.sin(swimPhase - 2.1) * cell * 0.24 * wiggleAmp,
        },
      ];

      // Выражение глаз амёбы.
      let eyeOpen = 1.0;
      if (t > 0.30 && t < 0.44) eyeOpen = Math.abs(t - 0.37) / 0.07;
      else if (t > 4.95 && t < 5.09) eyeOpen = Math.abs(t - 5.02) / 0.07;
      else if (dodgeAmt > 0.10) eyeOpen = 1 + dodgeAmt * 0.22;

      let glanceX = Math.sin(t * 4.4) * 0.65 * alertT * (1 - settleGrid);
      let glanceY = Math.cos(t * 3.2) * 0.45 * alertT * (1 - settleGrid);
      const telegraph = smooth(1.88, 2.52, t) * (1 - smooth(3.05, 3.45, t));
      if (telegraph > 0.05) {
        glanceX = lerp(glanceX, 0.72, telegraph);
        glanceY = lerp(glanceY, -0.58, telegraph);
      }
      glanceX = lerp(glanceX, 0.25, settleGrid);
      glanceY = lerp(glanceY, 0.0, settleGrid);

      const squint = clamp01(0.32 * circleT * (1 - dodgeAmt) * (1 - settleGrid * 0.55));

      // След пузырьков уклонения.
      if (t > 2.52 && t < 3.55) {
        const wakeA = smooth(2.52, 2.72, t) * (1 - smooth(3.05, 3.55, t));
        for (let i = 0; i < 6; i++) {
          const k = i / 5;
          const bx = lerp(cx, hx, k * 0.85) + Math.sin(i * 4.1) * cell * 0.16;
          const by = lerp(cy, hy, k * 0.85) + Math.cos(i * 3.7) * cell * 0.16;
          ctx.fillStyle = rgba(pal.head, wakeA * (0.45 - k * 0.24));
          ctx.beginPath();
          ctx.arc(bx, by, cell * (0.095 - k * 0.03), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      drawHeroAmoeba(ctx, amoebaPts, headAng, cell, t * 1000, 1, eyeOpen, glanceX, glanceY, squint, 1 - settleGrid * 0.55);

      // 5. Атакующая траектория, шлейф и ударная волна в точке промаха (2.52s..3.32s).
      const lungeP = easeInCubic(smooth(2.52, 2.84, t));
      const recoilP = easeOutCubic(smooth(2.90, 3.42, t));
      const atkAngCircle = VIRUSES[0].orbitAng + smooth(1.0, 2.52, t) * 1.05;
      const atkStartX = cx + Math.cos(atkAngCircle) * U * VIRUSES[0].orbitDist;
      const atkStartY = cy + Math.sin(atkAngCircle) * U * VIRUSES[0].orbitDist;
      const atkStrikeX = cx + cell * 0.18;
      const atkStrikeY = cy - cell * 0.10;

      if (t >= 2.50 && t <= 3.34) {
        const trailFade = smooth(2.52, 2.66, t) * (1 - smooth(2.86, 3.28, t));
        if (trailFade > 0.01) {
          const curX = lerp(atkStartX, atkStrikeX, lungeP);
          const curY = lerp(atkStartY, atkStrikeY, lungeP);
          const g = ctx.createLinearGradient(atkStartX, atkStartY, curX, curY);
          g.addColorStop(0, rgba(pal.mine, 0));
          g.addColorStop(0.65, rgba(pal.mine, 0.55 * trailFade));
          g.addColorStop(1, rgba('#FFD0CA', 0.90 * trailFade));
          ctx.strokeStyle = g;
          ctx.lineWidth = cell * 0.34;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(atkStartX, atkStartY);
          ctx.lineTo(curX, curY);
          ctx.stroke();
        }
        if (t >= 2.80 && t <= 3.32) {
          const rp = (t - 2.80) / 0.52;
          ctx.strokeStyle = rgba(pal.mine, (1 - rp) * 0.90);
          ctx.lineWidth = Math.max(1.8, (1 - rp) * 4.5);
          ctx.beginPath();
          ctx.arc(atkStrikeX, atkStrikeY, cell * (0.26 + easeOutCubic(rp) * 0.88), 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 6. Позиции вирусов и их погружение под надвигающиеся плиты.
      const plateBaseT = 4.20;
      const plateDuration = 0.64;

      const virusStates = VIRUSES.map((v, idx) => {
        const emerge = easeOutCubic(smooth(0.10 + idx * 0.11, 1.35 + idx * 0.10, t));
        const orbitSpin = smooth(1.0, 3.55, t) * 1.05;
        const ang = lerp(v.spawnAng, v.orbitAng + orbitSpin, smooth(0.4, 1.6, t));
        const rad = lerp(U * v.spawnDist, U * v.orbitDist, emerge) + Math.sin(t * 2.4 + idx * 1.7) * cell * 0.055;

        let vx = cx + Math.cos(ang) * rad;
        let vy = cy + Math.sin(ang) * rad;
        let angry = 0.25 * smooth(1.1, 1.9, t);

        if (v.attacker) {
          // Телеграф перед броском: оттягивается назад и ярко вспыхивает шипами.
          const tele = smooth(1.90, 2.50, t) * (1 - smooth(2.50, 2.58, t));
          const pullback = tele * U * 0.055;
          vx += Math.cos(ang) * pullback;
          vy += Math.sin(ang) * pullback;
          angry = Math.max(angry, smooth(1.90, 2.30, t) * (1 - smooth(3.35, 3.95, t)));

          if (t >= 2.52 && t <= 3.65) {
            const lx = lerp(vx, atkStrikeX, lungeP);
            const ly = lerp(vy, atkStrikeY, lungeP);
            vx = lerp(lx, vx, recoilP);
            vy = lerp(ly, vy, recoilP);
          }
        }

        // Переход на центр своей клетки поля (3.35s..4.20s).
        const toCell = easeInOutCubic(smooth(3.35, 4.20, t));
        const targetX = cellPx(v.gx) + gridCell * 0.5;
        const targetY = cellPy(v.gy) + gridCell * 0.5;
        vx = lerp(vx, targetX, toCell);
        vy = lerp(vy, targetY, toCell);

        // Время прилёта плиты над этой клеткой.
        const distCells = Math.hypot(v.gx + 0.5, v.gy);
        const plateStart = plateBaseT + Math.max(0, distCells - 1.5) * 0.12;
        const sinkP = smooth(plateStart + 0.20, plateStart + plateDuration * 0.95, t);

        const appearA = smooth(0.05 + idx * 0.10, 0.55 + idx * 0.10, t);
        const baseScale = lerp(0.55 + v.depth * 0.35, 1.0, emerge);
        const scale = lerp(baseScale, 0.52, sinkP) * (v.attacker ? 1 + 0.12 * smooth(1.95, 2.45, t) * (1 - smooth(3.0, 3.5, t)) : 1);
        const alpha = appearA * (1 - sinkP);
        const lookAng = Math.atan2(hy - vy, hx - vx);

        return { v, vx, vy, angry, scale, alpha, lookAng };
      });

      // Сначала рисуем плиты, а вирусы поверх — или вирусы под плитами?
      // Вирусы рисуются ДО плит (под ними), но пока плита ещё полупрозрачна/съезжается сбоку, вирус отлично виден!
      for (const st of virusStates) {
        drawVirus(ctx, st.vx, st.vy, lerp(cell, gridCell, pullUp), t * 1000, st.angry, st.alpha, st.scale, st.lookAng);
      }

      // 7. Надвижение плит клеточной ткани (4.15s..5.35s): закрывают бульон и прячут вирусов.
      if (t >= plateBaseT) {
        for (let gy = -rowsHalf; gy <= rowsHalf; gy++) {
          for (let gx = -colsHalf; gx <= colsHalf; gx++) {
            if (isOpenCell(gx, gy)) continue;
            const dist = Math.hypot(gx + 0.5, gy);
            const start = plateBaseT + Math.max(0, dist - 1.5) * 0.12;
            const rawP = smooth(start, start + plateDuration, t);
            if (rawP <= 0.01) continue;

            const p = easeOutCubic(rawP);
            const scale = lerp(0.58, 1.0, easeOutBack(rawP));
            const dirLen = dist || 1;
            const slideOut = (1 - p) * gridCell * 0.65;
            const px = cellPx(gx) + ((gx + 0.5) / dirLen) * slideOut;
            const py = cellPy(gy) + (gy / dirLen) * slideOut;
            const variant = Math.abs(gx * 7 + gy * 13) % 3;

            drawEpoch0ClosedPlate(ctx, px, py, gridCell, variant, p, scale);
          }
        }
      }

      // 8. Цифры сапёра на открытых клетках вокруг амёбы (4.78s..5.32s).
      const numFade = easeOutCubic(smooth(4.78, 5.32, t));
      if (numFade > 0.01) {
        const fs = Math.max(11, Math.round(gridCell * 0.5));
        ctx.save();
        ctx.globalAlpha = numFade;
        ctx.font = `800 ${fs}px "Unbounded", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let gy = -1; gy <= 1; gy++) {
          for (let gx = -2; gx <= 1; gx++) {
            if (gy === 0 && (gx === 0 || gx === -1)) continue;
            const n = mineCountAt(gx, gy);
            if (n <= 0) continue;
            ctx.fillStyle = pal.num[n];
            ctx.fillText(String(n), cellPx(gx) + gridCell * 0.5, cellPy(gy) + gridCell * 0.52);
          }
        }
        ctx.restore();
      }

      // Лёгкое мягкое затемнение в самом конце только при переходе в игру (6.05s..6.40s).
      if (t > 6.08 && debugAt === null) {
        const out = easeInOutCubic(smooth(6.08, TOTAL_SEC, t));
        ctx.fillStyle = rgba(pal.bg, out * 0.35);
        ctx.fillRect(0, 0, W, H);
      }

      // Подписи.
      const cue = CAPTIONS.find((c) => t >= c.from && t <= c.to);
      const nextText = cue ? cue.text : '';
      if (nextText !== lastCap) {
        lastCap = nextText;
        capEl.classList.remove('danger', 'goal');
        if (nextText) {
          capEl.textContent = nextText;
          if (cue?.tone) capEl.classList.add(cue.tone);
          capEl.classList.add('show');
        } else {
          capEl.classList.remove('show');
        }
      }
    };

    renderAtRef.fn = renderAt;

    let rafId = 0;
    let done = false;
    const startMs = performance.now();

    const finish = () => {
      if (done) return;
      done = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ro?.disconnect();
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

// ---------- обвязка lab-страницы ----------

const host = document.getElementById('phone-host')!;
const replayTop = document.getElementById('lab-replay-top')!;
const replayCenter = document.getElementById('lab-replay-center')!;

const params = new URLSearchParams(location.search);
if (params.has('introAt') || params.has('at')) {
  document.body.classList.add('shot-mode');
}

let playToken = 0;
function startPlayback(): void {
  const token = ++playToken;
  host.querySelector('.evo-intro')?.remove();
  void playIntroContinuation(host).then(() => {
    if (token !== playToken) return;
  });
}

replayTop.addEventListener('click', startPlayback);
replayCenter.addEventListener('click', startPlayback);

startPlayback();
