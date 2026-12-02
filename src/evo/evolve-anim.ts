// Анимация эволюции: герой эпохи from сворачивается в сияющий кокон и раскрывается героем эпохи to (~4 с).
// Контракт: playEvolve(host, from, to) рисует ролик поверх host и убирает за собой DOM/rAF.
import { drawCreature, type CreatureEmotion } from '../render/creatures';
import { EPOCHS, type EpochPal } from './epochs';
import { drawLizard } from './view';

const TOTAL_SEC = 4.0;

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
const easeOutBack = (t: number) => {
  const u = clamp01(t) - 1;
  return 1 + 2.4 * u * u * u + 1.4 * u * u;
};

function hexToRgb(h: string): [number, number, number] {
  const v = parseInt(h.replace('#', ''), 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function rgba(h: string, a: number): string {
  const [r, g, b] = hexToRgb(h);
  return `rgba(${r},${g},${b},${clamp01(a)})`;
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

// ---------- палитры и силуэты сцен в духе Alto's Odyssey ----------

interface SceneTheme {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  rayCol: string;
  surfaceGlow: string;
  ridge1: string;
  ridge2: string;
  ridge3: string;
  hazeCol: string;
  particleCol: string;
  ridgeKind: 'organic' | 'coral' | 'peaks' | 'tech' | 'cosmos';
}

function sceneThemeFor(epochIdx: number): SceneTheme {
  const pal = EPOCHS[epochIdx].pal;
  if (epochIdx === 0) {
    return {
      skyTop: '#3D2F6B',
      skyMid: '#24194A',
      skyBot: '#120B26',
      rayCol: '#D0B8FF',
      surfaceGlow: '#BA98F5',
      ridge1: '#4B3B80',
      ridge2: '#33265E',
      ridge3: '#1B1338',
      hazeCol: '#9E86E4',
      particleCol: '#BDF7E2',
      ridgeKind: 'organic',
    };
  }
  if (epochIdx === 1) {
    return {
      skyTop: '#1E5E7C',
      skyMid: '#0D334B',
      skyBot: '#051624',
      rayCol: '#88D6EC',
      surfaceGlow: '#7FE0E0',
      ridge1: '#174B66',
      ridge2: '#10364D',
      ridge3: '#071B2A',
      hazeCol: '#4BA4C4',
      particleCol: '#8FC9FF',
      ridgeKind: 'coral',
    };
  }
  if (epochIdx === 2) {
    return {
      skyTop: '#183A31',
      skyMid: '#0E201C',
      skyBot: '#071510',
      rayCol: '#B0F2CC',
      surfaceGlow: '#8EE2B4',
      ridge1: '#2F735D',
      ridge2: '#1E4D3E',
      ridge3: '#0C231B',
      hazeCol: '#80D6A8',
      particleCol: '#DCFFC2',
      ridgeKind: 'peaks',
    };
  }
  return {
    skyTop: mixHex(pal.open, pal.head, 0.16),
    skyMid: pal.bg,
    skyBot: mixHex(pal.bg, '#04050A', 0.65),
    rayCol: pal.head,
    surfaceGlow: pal.wall,
    ridge1: mixHex(pal.closed, pal.bg, 0.36),
    ridge2: mixHex(pal.closed, pal.bg, 0.64),
    ridge3: mixHex(pal.bg, '#04050A', 0.52),
    hazeCol: pal.wall,
    particleCol: pal.head,
    ridgeKind: epochIdx === 6 ? 'tech' : epochIdx === 7 ? 'cosmos' : 'peaks',
  };
}

function ridgeProfile(kind: SceneTheme['ridgeKind'], layer: 0 | 1 | 2, u: number): number {
  const phase = layer * 1.9;
  if (kind === 'organic') {
    return 0.5 + 0.32 * Math.sin(u * Math.PI * (2.6 + layer * 0.7) + phase) + 0.18 * Math.cos(u * Math.PI * 5.2 - layer);
  }
  if (kind === 'coral') {
    const base = 0.45 + 0.30 * Math.sin(u * Math.PI * (3.2 + layer) + phase);
    const spire = Math.pow(Math.abs(Math.sin(u * Math.PI * (6.5 + layer * 2.1) + phase)), 2.2) * 0.34;
    return clamp01(base + spire - 0.12);
  }
  if (kind === 'tech') {
    const step = Math.floor(u * (7 + layer * 3)) / (7 + layer * 3);
    return 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(step * 14 + phase));
  }
  if (kind === 'cosmos') {
    return 0.48 + 0.38 * Math.sin(u * Math.PI * (1.8 + layer * 0.8) + phase) * Math.cos(u * Math.PI * 2.4 + layer);
  }
  return 0.45 + 0.36 * Math.sin(u * Math.PI * (2.8 + layer * 1.1) + phase) + 0.15 * Math.sin(u * Math.PI * 6.8 + layer);
}

function fillMorphedRidge(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  baseY: number,
  amp: number,
  kindA: SceneTheme['ridgeKind'],
  kindB: SceneTheme['ridgeKind'],
  mixT: number,
  layer: 0 | 1 | 2,
  col: string,
): void {
  const steps = 16;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = lerp(-16, W + 16, u);
    const hA = ridgeProfile(kindA, layer, u);
    const hB = ridgeProfile(kindB, layer, u);
    const y = baseY - lerp(hA, hB, mixT) * amp;
    pts.push([x, y]);
  }
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(-20, H + 10);
  ctx.lineTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    ctx.quadraticCurveTo(x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
  }
  ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  ctx.lineTo(W + 20, H + 10);
  ctx.closePath();
  ctx.fill();
}

// ---------- отрисовка героев эпох (в тон view.ts и creatures.ts) ----------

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

function drawHeroEyes(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  emo: CreatureEmotion,
  nowMs: number,
  pupilCol: string,
): void {
  const blinkNow = emo === 'normal' && nowMs % 3600 < 120;
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);
  for (const s of [-1, 1] as const) {
    const ex = c * 0.16;
    const ey = s * c * 0.18;
    const r = c * 0.115;
    if (blinkNow) {
      ctx.strokeStyle = pupilCol;
      ctx.lineWidth = Math.max(1.5, c * 0.045);
      ctx.lineCap = 'round';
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
    ctx.arc(ex + r * 0.28, ey, r * (emo === 'happy' ? 0.58 : 0.54), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + r * 0.14, ey - r * 0.22, Math.max(0.9, r * 0.24), 0, Math.PI * 2);
    ctx.fill();
    // Лёгкое довольное веко снизу (характер, без милоты).
    if (emo === 'happy') {
      ctx.fillStyle = mixHex(pupilCol, '#9AD8C4', 0.55);
      ctx.beginPath();
      ctx.arc(ex, ey, r * 1.05, Math.PI * 0.62, Math.PI * 1.38);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Небольшая ухмылка спереди.
  ctx.strokeStyle = pupilCol;
  ctx.lineWidth = Math.max(1.4, c * 0.038);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(c * 0.26, c * 0.02, c * 0.13, -0.35, 0.55);
  ctx.stroke();
  ctx.restore();
}

function drawAmoebaHero(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
  headAng: number,
  c: number,
  nowMs: number,
  pal: EpochPal,
  emo: CreatureEmotion,
): void {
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

  const dx = Math.cos(headAng);
  const dy = Math.sin(headAng);
  ctx.fillStyle = 'rgba(10,6,24,0.22)';
  traceTube(ctx, sp, 1.02, 0, c * 0.05);
  ctx.fill();

  ctx.fillStyle = rgba(pal.body, 0.60);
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

  const h = sp[0];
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

  drawHeroEyes(ctx, h.x - dx * c * 0.04, h.y - dy * c * 0.04, headAng, c, emo, nowMs, '#132B24');
}

function drawGenericEpochHero(
  ctx: CanvasRenderingContext2D,
  epochIdx: number,
  pts: { x: number; y: number }[],
  headAng: number,
  c: number,
  nowMs: number,
  pal: EpochPal,
  emo: CreatureEmotion,
): void {
  const sp = buildSpine(
    pts,
    c,
    (u) => lerp(c * 0.41, c * 0.13, Math.pow(u, 0.85)),
    (u, s) => Math.pow(u, 1.35) * Math.sin(nowMs / 170 - (s / c) * 1.2) * c * 0.055,
  );
  if (sp.length < 2) return;

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  traceTube(ctx, sp, 1.02, 0, c * 0.05);
  ctx.fill();

  ctx.fillStyle = mixHex(pal.body, '#000000', 0.42);
  traceTube(ctx, sp, 1.0);
  ctx.fill();

  ctx.fillStyle = pal.body;
  traceTube(ctx, sp, 0.88);
  ctx.fill();

  ctx.fillStyle = rgba(pal.head, 0.36);
  traceTube(ctx, sp, 0.48);
  ctx.fill();

  // Лёгкий ритмичный рисунок на спине по характеру поздних эпох (пятна / звёздные узлы).
  if (epochIdx >= 6) {
    for (const frac of [0.28, 0.48, 0.68, 0.84]) {
      const p = sp[Math.min(sp.length - 1, Math.floor(sp.length * frac))];
      ctx.fillStyle = rgba(pal.head, 0.72);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.5, p.r * 0.34), 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    for (const [frac, side] of [[0.30, -0.32], [0.50, 0.30], [0.70, -0.24]] as const) {
      const p = sp[Math.min(sp.length - 1, Math.floor(sp.length * frac))];
      ctx.fillStyle = mixHex(pal.body, '#000000', 0.28);
      ctx.beginPath();
      ctx.arc(p.x + p.nx * p.r * side, p.y + p.ny * p.r * side, Math.max(1.5, p.r * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const h = sp[0];
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(headAng);
  ctx.fillStyle = mixHex(pal.head, '#000000', 0.38);
  ctx.beginPath();
  ctx.ellipse(c * 0.03, 0, c * 0.43, c * 0.41, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.head;
  ctx.beginPath();
  ctx.ellipse(c * 0.02, -c * 0.015, c * 0.38, c * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawHeroEyes(ctx, h.x, h.y, headAng, c, emo, nowMs, '#10141C');
}

function drawEpochHero(
  ctx: CanvasRenderingContext2D,
  epochIdx: number,
  pts: { x: number; y: number }[],
  headAng: number,
  c: number,
  nowMs: number,
  emo: CreatureEmotion,
  alpha: number,
  reduceMotion: boolean,
): void {
  if (alpha <= 0.01 || pts.length < 2) return;
  const pal = EPOCHS[epochIdx].pal;
  ctx.save();
  ctx.globalAlpha *= alpha;

  if (epochIdx === 0) {
    drawAmoebaHero(ctx, pts, headAng, c, nowMs, pal, emo);
  } else if (epochIdx === 1) {
    drawCreature({
      ctx,
      variant: 'catboss',
      chunks: [pts],
      hx: pts[0].x,
      hy: pts[0].y,
      headAng,
      c,
      emotion: emo,
      now: nowMs,
      reduceMotion,
      blink: false,
    });
  } else if (epochIdx === 2) {
    drawLizard({
      ctx,
      pts,
      headAng,
      c,
      now: nowMs,
      pal,
      emotion: emo,
      look: 'base',
      stepPhase: reduceMotion ? 0.65 : 0.65 + (nowMs / 1000) * 5.2,
      reduceMotion,
    });
  } else {
    drawGenericEpochHero(ctx, epochIdx, pts, headAng, c, nowMs, pal, emo);
  }

  ctx.restore();
}

/** Строит плавный хребет существа: от открытой S-позы (curl=0) до плотного кольца кокона (curl=1). */
function buildHeroPose(
  cx: number,
  cy: number,
  c: number,
  curl: number,
  swimPhase: number,
  facingAng: number,
  scale: number,
  dirBias: number,
  coilMul = 1,
): { pts: { x: number; y: number }[]; headAng: number } {
  const N = 16;
  const bodyLen = c * 2.45 * scale;
  const coilR = lerp(c * 0.85, c * 0.42 * coilMul, curl) * scale;
  const pts: { x: number; y: number }[] = [];

  const cosF = Math.cos(facingAng);
  const sinF = Math.sin(facingAng);
  const perpX = -sinF;
  const perpY = cosF;

  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    // Открытая S-кривая (голова чуть впереди и правее/выше центра).
    const along = (0.34 - u) * bodyLen;
    const wave = Math.sin(swimPhase - u * 3.8) * c * 0.24 * (0.35 + 0.65 * u) * scale;
    const openX = cx + cosF * along + perpX * wave;
    const openY = cy + sinF * along + perpY * wave;

    // Спираль внутри кокона.
    const spiralAng = facingAng + dirBias * (u * Math.PI * 2.25 + swimPhase * 0.35);
    const spiralR = coilR * lerp(0.92, 0.44, u);
    const curlX = cx + Math.cos(spiralAng) * spiralR;
    const curlY = cy + Math.sin(spiralAng) * spiralR;

    pts.push({
      x: lerp(openX, curlX, curl),
      y: lerp(openY, curlY, curl),
    });
  }

  const headAng = Math.atan2(pts[0].y - pts[1].y, pts[0].x - pts[1].x);
  return { pts, headAng };
}

// ---------- главная функция ролика ----------

interface DustMote {
  x: number;
  y: number;
  r: number;
  v: number;
  phase: number;
}

interface BurstSpark {
  ang: number;
  speed: number;
  size: number;
  gold: boolean;
}

export function playEvolve(host: HTMLElement, from: number, to: number): Promise<void> {
  return new Promise((resolve) => {
    const fromIdx = Math.max(0, Math.min(EPOCHS.length - 1, Math.floor(from)));
    const toIdx = Math.max(0, Math.min(EPOCHS.length - 1, Math.floor(to)));
    const themeA = sceneThemeFor(fromIdx);
    const themeB = sceneThemeFor(toIdx);
    const palA = EPOCHS[fromIdx].pal;
    const palB = EPOCHS[toIdx].pal;
    const targetEpoch = EPOCHS[toIdx];

    const reduceMotion =
      document.body.classList.contains('reduce-motion') ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const params = new URLSearchParams(location.search);
    const debugAtRaw = params.has('debug') ? params.get('evolveAt') : null;
    const debugAt =
      debugAtRaw !== null && Number.isFinite(+debugAtRaw)
        ? Math.max(0, Math.min(TOTAL_SEC - 0.05, +debugAtRaw))
        : null;

    const el = document.createElement('div');
    el.className = 'evo-evolve-anim';
    el.innerHTML = `
      <canvas class="evo-evolve-canvas"></canvas>
      <div class="evo-evolve-cap" aria-live="polite" style="--evo-accent:${palB.head}">
        <span class="evo-evolve-tag">Эпоха ${toIdx}</span>
        <h2 class="evo-evolve-name">${targetEpoch.name}</h2>
        <p class="evo-evolve-hero">${targetEpoch.hero}</p>
      </div>`;
    host.appendChild(el);

    const canvas = el.querySelector<HTMLCanvasElement>('.evo-evolve-canvas')!;
    const ctx = canvas.getContext('2d')!;
    const capEl = el.querySelector<HTMLElement>('.evo-evolve-cap')!;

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

    const rng = makeRng(20260402 + fromIdx * 97 + toIdx * 13);
    const motes: DustMote[] = Array.from({ length: 28 }, () => ({
      x: rng(),
      y: rng(),
      r: 1.2 + rng() * 2.4,
      v: 0.03 + rng() * 0.06,
      phase: rng() * Math.PI * 2,
    }));
    const gatherMotes = Array.from({ length: 24 }, (_, i) => ({
      ang: (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.25,
      dist: 0.42 + rng() * 0.45,
      spin: (rng() > 0.5 ? 1 : -1) * (1.2 + rng() * 1.4),
      size: 2.0 + rng() * 2.6,
      gold: i % 3 === 0,
    }));
    const burstSparks: BurstSpark[] = Array.from({ length: 28 }, (_, i) => ({
      ang: (i / 28) * Math.PI * 2 + (rng() - 0.5) * 0.18,
      speed: 0.45 + rng() * 0.75,
      size: 1.8 + rng() * 3.0,
      gold: i % 2 === 0,
    }));

    const renderAt = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const U = Math.min(W, H);
      const c = U * 0.145;
      const cx = W * 0.5;
      const cy = H * 0.43;

      // Кроссфейд палитры и слоёв сцены от эпохи from к эпохе to.
      const bgMix = easeInOutCubic(smooth(1.30, 2.75, t));
      const skyTop = mixHex(themeA.skyTop, themeB.skyTop, bgMix);
      const skyMid = mixHex(themeA.skyMid, themeB.skyMid, bgMix);
      const skyBot = mixHex(themeA.skyBot, themeB.skyBot, bgMix);
      const rayCol = mixHex(themeA.rayCol, themeB.rayCol, bgMix);
      const surfCol = mixHex(themeA.surfaceGlow, themeB.surfaceGlow, bgMix);
      const r1Col = mixHex(themeA.ridge1, themeB.ridge1, bgMix);
      const r2Col = mixHex(themeA.ridge2, themeB.ridge2, bgMix);
      const r3Col = mixHex(themeA.ridge3, themeB.ridge3, bgMix);
      const hazeCol = mixHex(themeA.hazeCol, themeB.hazeCol, bgMix);
      const partCol = mixHex(themeA.particleCol, themeB.particleCol, bgMix);

      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, skyTop);
      sky.addColorStop(0.55, skyMid);
      sky.addColorStop(1, skyBot);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      // Верхнее сияние и лучи света в духе Alto's Odyssey.
      const surf = ctx.createRadialGradient(W * 0.5, 0, U * 0.05, W * 0.5, H * 0.14, U * 0.92);
      surf.addColorStop(0, rgba(surfCol, 0.34));
      surf.addColorStop(0.55, rgba(surfCol, 0.10));
      surf.addColorStop(1, rgba(surfCol, 0));
      ctx.fillStyle = surf;
      ctx.fillRect(0, 0, W, H * 0.65);

      ctx.save();
      for (let i = 0; i < 4; i++) {
        const rx = W * (0.14 + i * 0.24);
        const rw = W * (0.11 + (i % 2) * 0.04);
        const sway = reduceMotion ? 0 : Math.sin(t * 0.9 + i * 1.4) * W * 0.03;
        const rg = ctx.createLinearGradient(rx, 0, rx + sway, H * 0.72);
        rg.addColorStop(0, rgba(rayCol, 0.13));
        rg.addColorStop(0.6, rgba(rayCol, 0.04));
        rg.addColorStop(1, rgba(rayCol, 0));
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.moveTo(rx - rw * 0.35, -10);
        ctx.lineTo(rx + rw * 0.45, -10);
        ctx.lineTo(rx + rw * 1.15 + sway, H * 0.74);
        ctx.lineTo(rx - rw * 0.85 + sway, H * 0.74);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Плоские многослойные силуэты и дымка между планами.
      fillMorphedRidge(ctx, W, H, H * 0.80, H * 0.16, themeA.ridgeKind, themeB.ridgeKind, bgMix, 0, r1Col);

      const haze = ctx.createLinearGradient(0, H * 0.64, 0, H * 0.86);
      haze.addColorStop(0, rgba(hazeCol, 0));
      haze.addColorStop(0.55, rgba(hazeCol, 0.18));
      haze.addColorStop(1, rgba(hazeCol, 0));
      ctx.fillStyle = haze;
      ctx.fillRect(0, H * 0.64, W, H * 0.22);

      fillMorphedRidge(ctx, W, H, H * 0.87, H * 0.14, themeA.ridgeKind, themeB.ridgeKind, bgMix, 1, r2Col);
      fillMorphedRidge(ctx, W, H, H * 0.94, H * 0.11, themeA.ridgeKind, themeB.ridgeKind, bgMix, 2, r3Col);

      // Фоновые частицы среды.
      for (const m of motes) {
        const py = (((m.y - (reduceMotion ? 0 : t * m.v)) % 1) + 1) % 1;
        const px = m.x * W + (reduceMotion ? 0 : Math.sin(t * 1.6 + m.phase) * U * 0.02);
        const tw = 0.22 + 0.28 * Math.sin(t * 2.4 + m.phase);
        ctx.fillStyle = rgba(partCol, tw);
        ctx.beginPath();
        ctx.arc(px, py * H, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // ---------- хореография эволюции ----------

      const burstAt = 2.05;
      const nowMs = t * 1000;

      // Собирающиеся искры энергии перед коконом (0.40s..2.05s).
      const gatherIn = smooth(0.38, 0.85, t) * (1 - smooth(1.92, 2.12, t));
      if (gatherIn > 0.01) {
        const pull = easeInOutCubic(smooth(0.45, 2.02, t));
        for (const gm of gatherMotes) {
          const ang = gm.ang + (reduceMotion ? 0 : t * gm.spin * 1.4 + pull * gm.spin * 2.2);
          const dist = lerp(U * gm.dist, U * 0.03, pull);
          const gx = cx + Math.cos(ang) * dist;
          const gy = cy + Math.sin(ang) * dist;
          const col = gm.gold ? '#FFC978' : palB.head;
          ctx.fillStyle = rgba(col, gatherIn * 0.85);
          ctx.beginPath();
          ctx.arc(gx, gy, gm.size * (1 - pull * 0.35), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Свечение в центре сцены (усиливается к пику вспышки).
      const auraBuild = smooth(0.35, 1.98, t);
      const auraDecay = 1 - smooth(2.25, 3.65, t);
      const auraAlpha = Math.max(0.18, auraBuild * auraDecay);
      const auraR = U * (0.28 + 0.16 * Math.sin(clamp01((t - 1.7) / 0.8) * Math.PI));
      const centerGlow = ctx.createRadialGradient(cx, cy, c * 0.1, cx, cy, auraR);
      const glowHue = t < burstAt ? mixHex('#FFC978', palA.head, 0.35) : mixHex('#FFC978', palB.head, 0.45);
      centerGlow.addColorStop(0, rgba(glowHue, 0.42 * auraAlpha));
      centerGlow.addColorStop(0.5, rgba(palB.body, 0.16 * auraAlpha));
      centerGlow.addColorStop(1, rgba(palB.body, 0));
      ctx.fillStyle = centerGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
      ctx.fill();

      // 1) Старый герой (from): вплывает, светится, сворачивается в спираль (0.00s..2.10s).
      if (t <= 2.12) {
        const enter = easeOutCubic(smooth(0.0, 0.55, t));
        const curlFrom = reduceMotion ? 0.35 * smooth(1.0, 1.95, t) : easeInOutCubic(smooth(1.00, 1.92, t));
        const fadeOut = 1 - smooth(1.90, 2.10, t);
        const scaleFrom = lerp(0.86, 1.0, enter) * lerp(1.0, 0.78, curlFrom);
        const shiftX = lerp(-W * 0.14, 0, enter);
        const swim = reduceMotion ? 0.8 : t * 3.4;
        const pose = buildHeroPose(cx + shiftX, cy, c, curlFrom, swim, -0.22, scaleFrom, 1);

        drawEpochHero(ctx, fromIdx, pose.pts, pose.headAng, c * scaleFrom, nowMs, 'happy', enter * fadeOut, reduceMotion);
      }

      // 2) Сияющий кокон вокруг свёрнутого героя (1.15s..2.52s).
      if (t >= 1.10 && t <= 2.58) {
        const inC = easeOutCubic(smooth(1.12, 1.80, t));
        const outC = 1 - smooth(2.04, 2.48, t);
        const cocoonA = inC * outC;
        if (cocoonA > 0.01) {
          const preBurst = smooth(1.70, burstAt, t);
          const shakeX = !reduceMotion && t < burstAt ? Math.sin(t * 62) * preBurst * c * 0.045 : 0;
          const shakeY = !reduceMotion && t < burstAt ? Math.cos(t * 71) * preBurst * c * 0.035 : 0;
          const popScale = t >= burstAt ? lerp(1.0, 1.48, easeOutCubic(smooth(burstAt, 2.48, t))) : lerp(0.68, 1.05, inC);
          const rx = c * 0.92 * popScale;
          const ry = c * 1.12 * popScale;

          ctx.save();
          ctx.translate(cx + shakeX, cy + shakeY);
          ctx.globalAlpha *= cocoonA;

          const shellCol = mixHex(palA.head, palB.head, smooth(1.45, 2.15, t));
          const shellGrad = ctx.createRadialGradient(0, -ry * 0.18, rx * 0.1, 0, 0, ry * 1.05);
          shellGrad.addColorStop(0, rgba('#FFF8E4', 0.42 + 0.28 * preBurst));
          shellGrad.addColorStop(0.55, rgba(shellCol, 0.34));
          shellGrad.addColorStop(1, rgba(palB.body, 0.12));
          ctx.fillStyle = shellGrad;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = rgba('#FFC978', 0.78);
          ctx.lineWidth = Math.max(1.8, c * 0.055);
          ctx.stroke();

          // Две переплетённые светящиеся нити-кольца.
          for (const dir of [-1, 1]) {
            ctx.save();
            ctx.rotate(dir * (0.42 + (reduceMotion ? 0 : t * 1.2)));
            ctx.strokeStyle = rgba(dir > 0 ? '#7FE0E0' : '#FFC978', 0.65);
            ctx.lineWidth = Math.max(1.4, c * 0.038);
            ctx.beginPath();
            ctx.ellipse(0, 0, rx * 1.12, ry * 0.52, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          ctx.restore();
        }
      }

      // 3) Вспышка превращения, ударные кольца и золотые искры (1.98s..2.95s).
      if (t >= 1.98 && t <= 3.05) {
        const dtB = t - burstAt;
        if (dtB >= -0.07) {
          const p = clamp01((dtB + 0.07) / 0.85);
          const ep = easeOutCubic(p);

          // Мягкая вспышка света в центре.
          const flashA = Math.sin(clamp01((dtB + 0.06) / 0.42) * Math.PI);
          if (flashA > 0.01) {
            const fg = ctx.createRadialGradient(cx, cy, 2, cx, cy, U * 0.56);
            fg.addColorStop(0, rgba('#FFF7E2', flashA * (reduceMotion ? 0.45 : 0.82)));
            fg.addColorStop(0.45, rgba('#FFC978', flashA * 0.38));
            fg.addColorStop(1, rgba(palB.head, 0));
            ctx.fillStyle = fg;
            ctx.beginPath();
            ctx.arc(cx, cy, U * 0.56, 0, Math.PI * 2);
            ctx.fill();
          }

          // Два расходящихся кольца.
          for (const [delay, col] of [[0, '#FFC978'], [0.09, palB.head]] as const) {
            const rp = easeOutCubic(clamp01((dtB - delay) / 0.72));
            if (rp > 0 && rp < 1) {
              ctx.strokeStyle = rgba(col, (1 - rp) * 0.88);
              ctx.lineWidth = Math.max(1.5, (1 - rp) * 5.0);
              ctx.beginPath();
              ctx.arc(cx, cy, U * (0.08 + rp * 0.46), 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // Разлетающиеся искры.
          if (p < 1) {
            for (const sp of burstSparks) {
              const dist = U * (0.05 + ep * sp.speed * 0.48);
              const sx2 = cx + Math.cos(sp.ang) * dist;
              const sy2 = cy + Math.sin(sp.ang) * dist;
              ctx.fillStyle = rgba(sp.gold ? '#FFC978' : palB.head, (1 - p) * 0.92);
              ctx.beginPath();
              ctx.arc(sx2, sy2, sp.size * (1 - p * 0.45), 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }

      // 4) Новый герой (to): разворачивается из света и гордо плывёт (2.10s..4.00s).
      if (t >= 2.10) {
        const reveal = smooth(2.10, 2.42, t);
        const unfold = easeOutCubic(smooth(2.10, 2.95, t));
        const curlTo = reduceMotion ? 0 : 1 - unfold;
        const scaleTo = lerp(0.62, 1.05, easeOutBack(smooth(2.10, 2.92, t)));
        const swim = reduceMotion ? 1.1 : (t - 2.0) * 3.8;
        const pose = buildHeroPose(cx, cy, c, curlTo, swim, -0.26, scaleTo, -1, 1.45);

        drawEpochHero(ctx, toIdx, pose.pts, pose.headAng, c * scaleTo, nowMs, 'happy', reveal, reduceMotion);
      }

      // Плавное затухание в конце ролика (3.72s..4.00s).
      if (t > 3.72) {
        const out = easeInOutCubic(smooth(3.72, TOTAL_SEC, t));
        ctx.fillStyle = rgba(themeB.skyBot, out * 0.72);
        ctx.fillRect(0, 0, W, H);
        if (!el.classList.contains('fading')) el.classList.add('fading');
      } else {
        el.classList.remove('fading');
      }

      const showCap = t >= 2.32 && t <= 3.82;
      capEl.classList.toggle('show', showCap);
    };

    let rafId = 0;
    let done = false;
    const startMs = performance.now();

    const finish = () => {
      if (done) return;
      done = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      el.remove();
      resolve();
    };

    if (debugAt !== null) {
      const drawFrozen = () => {
        if (done) return;
        renderAt(debugAt);
        rafId = window.requestAnimationFrame(drawFrozen);
      };
      drawFrozen();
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
