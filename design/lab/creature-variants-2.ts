import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { Game } from '../../src/core/game';
import { LEVELS } from '../../src/levels/campaign';
import { newTutView } from '../../src/render/oceanfx';
import { Renderer } from '../../src/render/renderer';
import { OCEAN_PALETTE, rgba } from '../../src/render/theme';

type VariantId = 'slick' | 'boss' | 'noodle' | 'bramble' | 'axolotl' | 'rascal';

interface VariantSpec {
  id: VariantId;
  num: number;
  name: string;
  label: string;
}

const VARIANTS: VariantSpec[] = [
  {
    id: 'slick',
    num: 1,
    name: 'Slick Whisker',
    label: 'Cool catfish-snake: oval chunky head, half-lid eyes, S-whiskers, smooth bead body & saddle spots (dusk violet)',
  },
  {
    id: 'boss',
    num: 2,
    name: 'Puddle Boss',
    label: 'Smug mud-catfish: wide bulb head, slanted boss lids, handlebar whiskers, spotted tube & twin tail (plum-mauve)',
  },
  {
    id: 'noodle',
    num: 3,
    name: 'Indigo Noodle',
    label: 'Zippy loach-catfish: compact round head, bold bandit-brow eyes, 4 perky whiskers & banded beads (indigo-blue)',
  },
  {
    id: 'bramble',
    num: 4,
    name: 'Bramble Tad',
    label: 'Sly frog-catfish: pear head with eye bumps, heavy half-lids, stubby whiskers & striped beads (olive-moss)',
  },
  {
    id: 'axolotl',
    num: 5,
    name: 'Cinder Axolotl',
    label: 'Playful wildcard: soft pill head, sly brow eyes, swept capsule gill-tufts & banded tube (rose-plum)',
  },
  {
    id: 'rascal',
    num: 6,
    name: 'Dusk Rascal',
    label: 'Mischievous puffer-eel: big ball head, winking big eyes, curled mustache whiskers & striped beads (steel-periwinkle)',
  },
];

interface SpinePt {
  x: number;
  y: number;
  s: number;
  r: number;
  nx: number;
  ny: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const u = clamp01(t);
  const r = Math.round(lerp(ar, br, u));
  const g = Math.round(lerp(ag, bg, u));
  const bl = Math.round(lerp(ab, bb, u));
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

function smoothCurve(raw: { x: number; y: number }[]): { x: number; y: number }[] {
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
    const rPrev = k === 1 ? 0.30 : 0.44;
    const rNext = 0.44;
    const ax = cur.x + (prv.x - cur.x) * rPrev;
    const ay = cur.y + (prv.y - cur.y) * rPrev;
    const bx = cur.x + (nxt.x - cur.x) * rNext;
    const by = cur.y + (nxt.y - cur.y) * rNext;
    for (const f of [0, 0.14, 0.28, 0.42, 0.56, 0.70, 0.85, 1]) {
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
  rawPts: { x: number; y: number }[],
  c: number,
  radiusProfile: (u: number, s: number, totalLen: number) => number,
  waveAmpMul = 0.04,
): { sp: SpinePt[]; totalLen: number; headAng: number; neckBackAng: number } {
  const poly = smoothCurve(rawPts);
  let totalLen = 0;
  for (let k = 1; k < poly.length; k++) {
    totalLen += Math.hypot(poly[k].x - poly[k - 1].x, poly[k].y - poly[k - 1].y);
  }
  totalLen = Math.max(c * 1.4, totalLen);

  const headAng = Math.atan2(rawPts[0].y - rawPts[1].y, rawPts[0].x - rawPts[1].x);
  const step = Math.max(1.1, c * 0.045);
  const sp: SpinePt[] = [];
  let sAcc = 0;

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
      const s = sAcc + L * f;
      const u = clamp01(s / totalLen);
      const wave = Math.pow(u, 1.6) * Math.sin(1.2 - (s / c) * 1.15) * (c * waveAmpMul);
      sp.push({
        x: a.x + (b.x - a.x) * f - dy * wave,
        y: a.y + (b.y - a.y) * f + dx * wave,
        s,
        r: radiusProfile(u, s, totalLen),
        nx: -dy,
        ny: dx,
      });
    }
    sAcc += L;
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

  const neckSample = sp.find((p) => p.s >= c * 1.0) ?? sp[sp.length - 1];
  const neckBackAng = Math.atan2(neckSample.y - rawPts[0].y, neckSample.x - rawPts[0].x);
  return { sp, totalLen, headAng, neckBackAng };
}

function sampleAtS(sp: SpinePt[], sTarget: number): SpinePt {
  for (let k = 1; k < sp.length; k++) {
    if (sp[k].s >= sTarget) {
      const a = sp[k - 1];
      const b = sp[k];
      const t = (sTarget - a.s) / Math.max(0.001, b.s - a.s);
      return {
        x: lerp(a.x, b.x, t),
        y: lerp(a.y, b.y, t),
        s: sTarget,
        r: lerp(a.r, b.r, t),
        nx: lerp(a.nx, b.nx, t),
        ny: lerp(a.ny, b.ny, t),
      };
    }
  }
  return sp[sp.length - 1];
}

function sampleBeads(sp: SpinePt[], totalLen: number, spacing: number, startS: number): { pt: SpinePt; idx: number; u: number }[] {
  const out: { pt: SpinePt; idx: number; u: number }[] = [];
  let idx = 0;
  for (let s = startS; s <= totalLen - spacing * 0.1; s += spacing) {
    out.push({ pt: sampleAtS(sp, s), idx: idx++, u: clamp01(s / totalLen) });
  }
  return out;
}

function traceEnvelope(
  ctx: CanvasRenderingContext2D,
  sp: SpinePt[],
  dx: number,
  dy: number,
  rMul: number,
  normalShift = 0,
  c = 40,
): void {
  const left: { x: number; y: number }[] = [];
  const right: { x: number; y: number }[] = [];
  for (let k = 0; k < sp.length; k++) {
    const p = sp[k];
    const rr = Math.max(0.8, p.r * rMul);
    const fade = clamp01(p.r / (c * 0.12));
    let cx = p.x + dx * fade;
    let cy = p.y + dy * fade;
    if (normalShift !== 0) {
      const proj = -0.68 * p.nx - 0.73 * p.ny;
      const ns = proj * Math.min(p.r * 0.45, normalShift) * fade;
      cx += p.nx * ns;
      cy += p.ny * ns;
    }
    const tx = p.ny;
    const ty = -p.nx;
    const lx = cx + p.nx * rr;
    const ly = cy + p.ny * rr;
    const rx = cx - p.nx * rr;
    const ry = cy - p.ny * rr;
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
  ctx.arc(first.x + dx, first.y + dy, fR, Math.atan2(-first.ny, -first.nx), Math.atan2(first.ny, first.nx));
  for (let k = 0; k < left.length; k++) ctx.lineTo(left[k].x, left[k].y);
  ctx.arc(last.x + dx, last.y + dy, lR, Math.atan2(last.ny, last.nx), Math.atan2(-last.ny, -last.nx));
  for (let k = right.length - 1; k >= 0; k--) ctx.lineTo(right[k].x, right[k].y);
  ctx.closePath();
}

/**
 * Smooth slither.io-style bead chain:
 * Pass 1: drop shadow under beads.
 * Pass 2: dark silhouette shell around all beads (clean outer contour, no dark worm-ribs inside!).
 * Pass 3: overlapping colored round discs drawn tail-to-head with optional soft dorsal highlight.
 */
function drawSlitherBeads(
  ctx: CanvasRenderingContext2D,
  beads: { pt: SpinePt; idx: number; u: number }[],
  c: number,
  darkShell: string,
  colorAt: (idx: number, u: number) => string,
  topSheenAt?: (idx: number, u: number) => string | null,
): void {
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  for (let k = beads.length - 1; k >= 0; k--) {
    const b = beads[k].pt;
    ctx.beginPath();
    ctx.arc(b.x, b.y + c * 0.055, b.r * 1.02, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = darkShell;
  for (let k = beads.length - 1; k >= 0; k--) {
    const b = beads[k].pt;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let k = beads.length - 1; k >= 0; k--) {
    const { pt, idx, u } = beads[k];
    const col = colorAt(idx, u);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(pt.x - pt.r * 0.04, pt.y - pt.r * 0.08, pt.r * 0.89, 0, Math.PI * 2);
    ctx.fill();

    const sheen = topSheenAt?.(idx, u);
    if (sheen) {
      ctx.fillStyle = sheen;
      ctx.beginPath();
      ctx.arc(pt.x - pt.r * 0.08, pt.y - pt.r * 0.16, pt.r * 0.56, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawCartoonEye(
  ctx: CanvasRenderingContext2D,
  ex: number,
  ey: number,
  side: -1 | 1,
  r: number,
  pupilX: number,
  pupilY: number,
  pupilR: number,
  lidColor: string,
  lidCover: number,
  browSlant: number,
  socketColor = '#17122B',
  highlight = false,
): void {
  ctx.fillStyle = socketColor;
  ctx.beginPath();
  ctx.arc(ex, ey, r * 1.13, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F3F5FC';
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = '#141024';
  ctx.beginPath();
  ctx.arc(ex + pupilX, ey + pupilY, pupilR, 0, Math.PI * 2);
  ctx.fill();

  if (highlight) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + pupilX - pupilR * 0.34, ey + pupilY - pupilR * 0.34, Math.max(1.0, pupilR * 0.28), 0, Math.PI * 2);
    ctx.fill();
  }

  // Bilaterally mirrored upper eyelid on the crown/brow (-X) side of the eye
  // In scaled space: -Y = inner nose bridge, +Y = outer cheek, +X = forward, -X = crown.
  // Positive browSlant dips the inner (-Y) corner forward toward the nose (+X) for a confident/fierce V-brow.
  if (lidCover > 0) {
    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(1, side);
    ctx.rotate(browSlant);
    const cutX = -r + r * 2 * lidCover;
    ctx.fillStyle = lidColor;
    ctx.fillRect(-r * 1.6, -r * 1.6, cutX + r * 1.6, r * 3.2);
    ctx.fillStyle = socketColor;
    ctx.fillRect(cutX - r * 0.11, -r * 1.6, r * 0.15, r * 3.2);
    ctx.restore();
  }
  ctx.restore();
}

function evalPoly(pts: [number, number][], t: number): [number, number] {
  if (pts.length === 3) {
    const u = 1 - t;
    return [
      u * u * pts[0][0] + 2 * u * t * pts[1][0] + t * t * pts[2][0],
      u * u * pts[0][1] + 2 * u * t * pts[1][1] + t * t * pts[2][1],
    ];
  }
  const u = 1 - t;
  return [
    u * u * u * pts[0][0] + 3 * u * u * t * pts[1][0] + 3 * u * t * t * pts[2][0] + t * t * t * pts[3][0],
    u * u * u * pts[0][1] + 3 * u * u * t * pts[1][1] + 3 * u * t * t * pts[2][1] + t * t * t * pts[3][1],
  ];
}

function drawRoundedBarbel(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  baseW: number,
  tipW: number,
  color: string,
  shadowColor?: string,
  c = 40,
): void {
  const drawStroke = (col: string, dy: number) => {
    ctx.strokeStyle = col;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const steps = 12;
    for (let k = 0; k < steps; k++) {
      const t0 = k / steps;
      const t1 = (k + 1) / steps;
      const p0 = evalPoly(pts, t0);
      const p1 = evalPoly(pts, t1);
      ctx.lineWidth = lerp(baseW, tipW, (t0 + t1) * 0.5);
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1] + dy);
      ctx.lineTo(p1[0], p1[1] + dy);
      ctx.stroke();
    }
  };
  if (shadowColor) drawStroke(shadowColor, c * 0.025);
  drawStroke(color, 0);
}

function drawVariant(
  ctx: CanvasRenderingContext2D,
  id: VariantId,
  centers: { x: number; y: number }[],
  c: number,
  fieldW: number,
  fieldH: number,
): void {
  const hx = centers[0].x;
  const hy = centers[0].y;
  const headAng = Math.atan2(centers[0].y - centers[1].y, centers[0].x - centers[1].x);
  const fdx = Math.cos(headAng);
  const fdy = Math.sin(headAng);

  const rawPts = centers.map((p) => ({ x: p.x, y: p.y }));
  rawPts[0] = { x: hx + fdx * c * 0.08, y: hy + fdy * c * 0.08 };

  switch (id) {
    case 'slick':
      drawSlickWhisker(ctx, rawPts, hx, hy, headAng, c);
      break;
    case 'boss':
      drawPuddleBoss(ctx, rawPts, hx, hy, headAng, c, fieldW, fieldH);
      break;
    case 'noodle':
      drawIndigoNoodle(ctx, rawPts, hx, hy, headAng, c);
      break;
    case 'bramble':
      drawBrambleTad(ctx, rawPts, hx, hy, headAng, c);
      break;
    case 'axolotl':
      drawCinderAxolotl(ctx, rawPts, hx, hy, headAng, c, fieldW, fieldH);
      break;
    case 'rascal':
      drawDuskRascal(ctx, rawPts, hx, hy, headAng, c);
      break;
  }
}

/**
 * 1. SLICK WHISKER — Cool Catfish-Snake (Core Reinterpretation)
 * Smooth slither-bead body without dark worm-ribs, bold saddle-spots,
 * clean oval chunky head, cool half-lid eyes, 2 sweeping S-whiskers per side, rounded paddle tail.
 */
function drawSlickWhisker(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
): void {
  const col = '#7162A6';
  const dark = '#453870';
  const hi = '#A496DE';
  const barbelCol = '#9687CF';

  const { sp, totalLen, neckBackAng } = buildSpine(
    rawPts,
    c,
    (u) => lerp(c * 0.35, c * 0.14, Math.pow(u, 0.85)),
    0.04,
  );

  const beads = sampleBeads(sp, totalLen, c * 0.16, c * 0.18);

  // Simple bold rounded paddle tail fin
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 5)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(c * 0.24, 0, c * 0.30, c * 0.19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = barbelCol;
  ctx.beginPath();
  ctx.ellipse(c * 0.22, -c * 0.015, c * 0.26, c * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawSlitherBeads(
    ctx,
    beads,
    c,
    dark,
    () => col,
    (_idx, u) => (u < 0.85 ? mixHex(col, hi, 0.35) : null),
  );

  // Clean bold dorsal saddle-spots spaced cleanly (not per rib!)
  for (const u of [0.28, 0.48, 0.68, 0.85]) {
    const p = sampleAtS(sp, u * totalLen);
    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - p.r * 0.14, p.r * 0.56, p.r * 0.42, Math.atan2(p.ny, p.nx), 0, Math.PI * 2);
    ctx.fill();
  }

  let relBack = neckBackAng - (headAng + Math.PI);
  while (relBack > Math.PI) relBack -= Math.PI * 2;
  while (relBack < -Math.PI) relBack += Math.PI * 2;

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Two harmonious sweeping whiskers per side (cheek S-barbel + smaller lower whisker)
  for (const side of [-1, 1] as const) {
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.24, side * c * 0.34],
        [c * 0.14, side * c * 0.68],
        [-c * 0.20, side * c * 0.62 + relBack * c * 0.10],
        [-c * 0.48, side * c * 0.44 + relBack * c * 0.16],
      ],
      c * 0.088,
      c * 0.038,
      barbelCol,
      'rgba(0,0,0,0.22)',
      c,
    );
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.32, side * c * 0.22],
        [c * 0.22, side * c * 0.45],
        [-c * 0.04, side * c * 0.46],
      ],
      c * 0.056,
      c * 0.028,
      hi,
      undefined,
      c,
    );
  }

  // Smooth rounded-oval chunky head (no forehead oval sticker!)
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.beginPath();
  ctx.ellipse(c * 0.05, c * 0.05, c * 0.43, c * 0.41, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(c * 0.05, 0, c * 0.43, c * 0.41, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.ellipse(c * 0.03, -c * 0.03, c * 0.40, c * 0.37, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle top-snout soft sheen (no sticker shape)
  ctx.fillStyle = rgba(hi, 0.45);
  ctx.beginPath();
  ctx.ellipse(c * 0.06, -c * 0.05, c * 0.26, c * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle confident lower-cheek smirk (offset slightly so it reads as attitude, not smiley face)
  ctx.strokeStyle = '#21183D';
  ctx.lineWidth = Math.max(1.8, c * 0.042);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(c * 0.24, c * 0.04, c * 0.17, -0.25, 0.72);
  ctx.stroke();

  // Big cartoon eyes with cool half-lids (mirrored cleanly across centerline)
  for (const side of [-1, 1] as const) {
    drawCartoonEye(
      ctx,
      c * 0.15,
      side * c * 0.23,
      side,
      c * 0.145,
      c * 0.044,
      0,
      c * 0.072,
      dark,
      0.38,
      0.10,
      '#1C1433',
      false,
    );
  }
  ctx.restore();
}

/**
 * 2. PUDDLE BOSS — Chunky Wide-Head Mud-Catfish
 * Extra-wide bulb head, heavy slanted boss lids, bold drooping handlebar whiskers,
 * smooth spotted tube, stubby rounded twin-lobe tail.
 */
function drawPuddleBoss(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  fw: number,
  fh: number,
): void {
  const col = '#7A5687';
  const dark = '#4A2F54';
  const hi = '#AE86BD';
  const spot = '#4E3159';
  const barbelCol = '#A379B3';

  const { sp, neckBackAng } = buildSpine(
    rawPts,
    c,
    (u) => {
      if (u < 0.25) return lerp(c * 0.34, c * 0.36, u / 0.25);
      return lerp(c * 0.36, c * 0.13, Math.pow((u - 0.25) / 0.75, 0.85));
    },
    0.036,
  );

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  traceEnvelope(ctx, sp, 0, c * 0.055, 1, 0, c);
  ctx.fill();

  // Simple twin-lobe rounded cartoon tail fin
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 5)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.fillStyle = barbelCol;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(c * 0.22, side * c * 0.12, c * 0.26, c * 0.13, side * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Smooth plump tube body + bold cartoon polka spots
  ctx.save();
  traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
  ctx.clip();
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, fw, fh);
  ctx.fillStyle = col;
  traceEnvelope(ctx, sp, 0, -c * 0.04, 1, c * 0.16, c);
  ctx.fill();

  const spots: [number, number, number][] = [
    [0.24, -0.35, 0.12],
    [0.34, 0.38, 0.14],
    [0.45, -0.20, 0.10],
    [0.54, 0.30, 0.12],
    [0.65, -0.35, 0.10],
    [0.75, 0.22, 0.09],
    [0.85, -0.15, 0.07],
  ];
  for (const [u, sideOffset, rad] of spots) {
    const p = sampleAtS(sp, u * sp[sp.length - 1].s);
    ctx.fillStyle = spot;
    ctx.beginPath();
    ctx.arc(p.x + p.nx * p.r * sideOffset, p.y + p.ny * p.r * sideOffset, c * rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  let relBack = neckBackAng - (headAng + Math.PI);
  while (relBack > Math.PI) relBack -= Math.PI * 2;
  while (relBack < -Math.PI) relBack += Math.PI * 2;

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Stubby rounded cartoon side fins
  ctx.fillStyle = barbelCol;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(-c * 0.22, side * c * 0.38, c * 0.15, c * 0.09, side * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sweeping handlebar whiskers
  for (const side of [-1, 1] as const) {
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.19, side * c * 0.42],
        [c * 0.08, side * c * 0.68],
        [-c * 0.24, side * c * 0.62 + relBack * c * 0.10],
        [-c * 0.54, side * c * 0.42 + relBack * c * 0.18],
      ],
      c * 0.098,
      c * 0.046,
      barbelCol,
      'rgba(0,0,0,0.22)',
      c,
    );
  }

  // Wide squat bulb head
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(c * 0.04, c * 0.055, c * 0.40, c * 0.49, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(c * 0.04, 0, c * 0.40, c * 0.49, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.ellipse(c * 0.02, -c * 0.03, c * 0.37, c * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle top glow instead of hard oval sticker
  ctx.fillStyle = rgba(hi, 0.38);
  ctx.beginPath();
  ctx.ellipse(0, -c * 0.05, c * 0.25, c * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cheeky asymmetric boss smirk + tiny cartoon snaggletooth triangle
  ctx.strokeStyle = '#25142C';
  ctx.lineWidth = Math.max(1.9, c * 0.046);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c * 0.32, -c * 0.17);
  ctx.quadraticCurveTo(c * 0.42, c * 0.07, c * 0.27, c * 0.28);
  ctx.stroke();

  ctx.fillStyle = '#F3F5FC';
  ctx.beginPath();
  ctx.moveTo(c * 0.36, c * 0.10);
  ctx.lineTo(c * 0.28, c * 0.14);
  ctx.lineTo(c * 0.34, c * 0.19);
  ctx.closePath();
  ctx.fill();

  // Slanted boss eyes (strong fierce V-brow)
  for (const side of [-1, 1] as const) {
    drawCartoonEye(
      ctx,
      c * 0.16,
      side * c * 0.26,
      side,
      c * 0.128,
      c * 0.036,
      0,
      c * 0.064,
      dark,
      0.44,
      0.32,
      '#201126',
      false,
    );
  }
  ctx.restore();
}

/**
 * 3. INDIGO NOODLE — Zippy Loach-Catfish
 * Compact round bullet head, huge expressive eyes with curved bandit-brow lids,
 * 4 bouncy perky whiskers, smooth slither-bead chain with wide gradient bands, rounded crescent tail.
 */
function drawIndigoNoodle(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
): void {
  const colA = '#5061A6';
  const colB = '#7B8ED4';
  const colC = '#3A4885';
  const dark = '#242D57';
  const whiskerCol = '#8EA0E3';

  const { sp, totalLen } = buildSpine(
    rawPts,
    c,
    (u) => lerp(c * 0.31, c * 0.12, Math.pow(u, 0.90)),
    0.052,
  );

  const beads = sampleBeads(sp, totalLen, c * 0.15, c * 0.16);

  // Rounded crescent cartoon tail fin
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 5)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.fillStyle = colB;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-c * 0.04, 0);
  ctx.quadraticCurveTo(c * 0.10, -c * 0.26, c * 0.34, -c * 0.22);
  ctx.quadraticCurveTo(c * 0.40, -c * 0.18, c * 0.30, -c * 0.08);
  ctx.quadraticCurveTo(c * 0.18, 0, c * 0.30, c * 0.08);
  ctx.quadraticCurveTo(c * 0.40, c * 0.18, c * 0.34, c * 0.22);
  ctx.quadraticCurveTo(c * 0.10, c * 0.26, -c * 0.04, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Wide smooth gradient bands across closely overlapping slither beads
  drawSlitherBeads(
    ctx,
    beads,
    c,
    dark,
    (_idx, u) => {
      const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 5.0);
      if (wave > 0.62) return mixHex(colA, colB, (wave - 0.62) / 0.38);
      if (wave < 0.28) return mixHex(colC, colA, wave / 0.28);
      return colA;
    },
    (_idx, u) => {
      const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 5.0);
      return wave > 0.72 ? rgba('#B8C5F5', 0.35) : null;
    },
  );

  // Compact round bullet head
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // 4 perky curled cartoon whiskers
  for (const side of [-1, 1] as const) {
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.25, side * c * 0.26],
        [c * 0.35, side * c * 0.53],
        [c * 0.14, side * c * 0.62],
      ],
      c * 0.074,
      c * 0.036,
      whiskerCol,
      'rgba(0,0,0,0.22)',
      c,
    );
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.15, side * c * 0.31],
        [c * 0.04, side * c * 0.52],
        [-c * 0.18, side * c * 0.50],
      ],
      c * 0.056,
      c * 0.028,
      colB,
      undefined,
      c,
    );
  }

  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.beginPath();
  ctx.arc(c * 0.05, c * 0.05, c * 0.36, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(c * 0.05, 0, c * 0.36, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = colA;
  ctx.beginPath();
  ctx.arc(c * 0.03, -c * 0.03, c * 0.33, 0, Math.PI * 2);
  ctx.fill();

  // Huge bold front-set cartoon eyes (slither.io style, mischievous bandit V-brow)
  for (const side of [-1, 1] as const) {
    drawCartoonEye(
      ctx,
      c * 0.16,
      side * c * 0.195,
      side,
      c * 0.145,
      c * 0.044,
      0,
      c * 0.074,
      dark,
      0.32,
      0.34,
      '#151A38',
      true,
    );
  }
  ctx.restore();
}

/**
 * 4. BRAMBLE TAD — Sly Frog-Catfish (Alt Colour #1: Muted Olive-Moss)
 * Pear head with integrated eye bumps, sly heavy-lidded eyes, thick stubby whiskers,
 * smooth bead chain with continuous dorsal racing stripe + side dots, leaf-paddle tail.
 */
function drawBrambleTad(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
): void {
  const col = '#5D7856';
  const dark = '#364A32';
  const stripe = '#8BA87F';
  const barbelCol = '#7E9C73';

  const { sp, totalLen } = buildSpine(
    rawPts,
    c,
    (u) => lerp(c * 0.34, c * 0.13, Math.pow(u, 0.85)),
    0.045,
  );

  const beads = sampleBeads(sp, totalLen, c * 0.16, c * 0.18);

  // Simple rounded leaf-spade paddle tail
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 5)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-c * 0.05, 0);
  ctx.quadraticCurveTo(c * 0.20, -c * 0.26, c * 0.46, 0);
  ctx.quadraticCurveTo(c * 0.20, c * 0.26, -c * 0.05, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = barbelCol;
  ctx.beginPath();
  ctx.moveTo(-c * 0.04, 0);
  ctx.quadraticCurveTo(c * 0.18, -c * 0.21, c * 0.42, 0);
  ctx.quadraticCurveTo(c * 0.18, c * 0.21, -c * 0.04, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Smooth bead body without worm-ribs + continuous dorsal racing stripe + side spots
  drawSlitherBeads(ctx, beads, c, dark, () => col);

  ctx.strokeStyle = stripe;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let k = 1; k < sp.length; k++) {
    const a = sp[k - 1];
    const b = sp[k];
    if (a.s < c * 0.15) continue;
    ctx.lineWidth = Math.max(2, b.r * 0.65);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y - a.r * 0.06);
    ctx.lineTo(b.x, b.y - b.r * 0.06);
    ctx.stroke();
  }

  for (const [u, side] of [
    [0.26, -1],
    [0.40, 1],
    [0.54, -1],
    [0.68, 1],
    [0.82, -1],
  ] as const) {
    const p = sampleAtS(sp, u * totalLen);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(p.x + p.nx * p.r * 0.56 * side, p.y + p.ny * p.r * 0.56 * side, p.r * 0.20, 0, Math.PI * 2);
    ctx.fill();
  }

  // Head
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Two thick short stub-barbels curving cleanly backward
  for (const side of [-1, 1] as const) {
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.24, side * c * 0.34],
        [c * 0.14, side * c * 0.58],
        [-c * 0.14, side * c * 0.54],
      ],
      c * 0.108,
      c * 0.056,
      barbelCol,
      'rgba(0,0,0,0.22)',
      c,
    );
  }

  const tracePear = (ox: number, oy: number, s: number) => {
    ctx.beginPath();
    ctx.moveTo(ox + c * 0.44 * s, oy);
    ctx.quadraticCurveTo(ox + c * 0.40 * s, oy + c * 0.32 * s, ox - c * 0.02 * s, oy + c * 0.42 * s);
    ctx.quadraticCurveTo(ox - c * 0.32 * s, oy + c * 0.40 * s, ox - c * 0.34 * s, oy);
    ctx.quadraticCurveTo(ox - c * 0.32 * s, oy - c * 0.40 * s, ox - c * 0.02 * s, oy - c * 0.42 * s);
    ctx.quadraticCurveTo(ox + c * 0.40 * s, oy - c * 0.32 * s, ox + c * 0.44 * s, oy);
    ctx.closePath();
  };

  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  tracePear(c * 0.04, c * 0.05, 1.0);
  ctx.fill();

  ctx.fillStyle = dark;
  tracePear(c * 0.04, 0, 1.0);
  ctx.fill();

  ctx.fillStyle = col;
  tracePear(c * 0.02, -c * 0.02, 0.93);
  ctx.fill();

  // Eye-bumps integrated into head silhouette
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(c * 0.08, side * c * 0.28, c * 0.19, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(c * 0.07, side * c * 0.27, c * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Smooth racing stripe tapering into a soft point on crown
  ctx.fillStyle = stripe;
  ctx.beginPath();
  ctx.moveTo(-c * 0.28, -c * 0.11);
  ctx.quadraticCurveTo(-c * 0.04, -c * 0.09, c * 0.12, -c * 0.02);
  ctx.quadraticCurveTo(-c * 0.04, c * 0.05, -c * 0.28, c * 0.07);
  ctx.closePath();
  ctx.fill();

  // Big sly eyes sitting on the frog-catfish bumps (heavy horizontal half-lids)
  for (const side of [-1, 1] as const) {
    drawCartoonEye(
      ctx,
      c * 0.09,
      side * c * 0.27,
      side,
      c * 0.135,
      c * 0.042,
      -side * c * 0.010,
      c * 0.068,
      dark,
      0.44,
      0.04,
      '#1D291A',
      false,
    );
  }
  ctx.restore();
}

/**
 * 5. CINDER AXOLOTL — Wildcard #1 (Alt Colour #2: Dusty Rose-Plum)
 * Soft pill head, sly brow eyes, 3 swept-back chunky capsule whisker-tufts per side,
 * smooth plump cartoon tube with bold gradient bands, soft rounded paddle tail.
 */
function drawCinderAxolotl(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  fw: number,
  fh: number,
): void {
  const col = '#8E5877';
  const dark = '#572E46';
  const hi = '#C48DAB';
  const tuft = '#B57B9C';

  const { sp } = buildSpine(
    rawPts,
    c,
    (u) => {
      if (u < 0.22) return lerp(c * 0.31, c * 0.34, u / 0.22);
      return lerp(c * 0.34, c * 0.12, Math.pow((u - 0.22) / 0.78, 0.85));
    },
    0.045,
  );

  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  traceEnvelope(ctx, sp, 0, c * 0.05, 1, 0, c);
  ctx.fill();

  // Broad rounded heart-paddle tail
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 5)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(c * 0.22, 0, c * 0.30, c * 0.21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = tuft;
  ctx.beginPath();
  ctx.ellipse(c * 0.20, -c * 0.015, c * 0.26, c * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Smooth plump tube body with bold soft gradient rings
  ctx.save();
  traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
  ctx.clip();
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, fw, fh);
  ctx.fillStyle = col;
  traceEnvelope(ctx, sp, 0, -c * 0.04, 1, c * 0.16, c);
  ctx.fill();

  const totalS = sp[sp.length - 1].s;
  for (const [u, bandCol, rad] of [
    [0.28, hi, 0.18],
    [0.48, dark, 0.16],
    [0.68, hi, 0.14],
    [0.86, dark, 0.11],
  ] as const) {
    const p = sampleAtS(sp, u * totalS);
    ctx.fillStyle = rgba(bandCol, 0.72);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, c * rad, p.r * 1.18, Math.atan2(p.ny, p.nx) - Math.PI / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // 3 swept-back chunky capsule whisker-tufts per side (flowing dynamically backward!)
  for (const side of [-1, 1] as const) {
    for (const [startAng, sweepAng, len, w] of [
      [1.72, 2.25, 0.38, 0.088],
      [1.98, 2.52, 0.42, 0.092],
      [2.24, 2.75, 0.34, 0.082],
    ] as const) {
      const a0 = side * startAng;
      const a1 = side * sweepAng;
      const rx = -c * 0.02 + Math.cos(a0) * c * 0.26;
      const ry = Math.sin(a0) * c * 0.28;
      const mx = rx + Math.cos((a0 + a1) * 0.5) * c * len * 0.52;
      const my = ry + Math.sin((a0 + a1) * 0.5) * c * len * 0.52;
      const tx = rx + Math.cos(a1) * c * len;
      const ty = ry + Math.sin(a1) * c * len;
      drawRoundedBarbel(ctx, [[rx, ry], [mx, my], [tx, ty]], c * w, c * w * 0.88, tuft, 'rgba(0,0,0,0.20)', c);
    }
  }

  // Soft rounded pill-oval head
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.beginPath();
  ctx.roundRect(-c * 0.32, -c * 0.37, c * 0.74, c * 0.84, c * 0.36);
  ctx.fill();

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.roundRect(-c * 0.32, -c * 0.42, c * 0.74, c * 0.84, c * 0.36);
  ctx.fill();

  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.roundRect(-c * 0.30, -c * 0.40, c * 0.68, c * 0.76, c * 0.33);
  ctx.fill();

  // Confident one-sided smirk (no blush!)
  ctx.strokeStyle = '#2B1321';
  ctx.lineWidth = Math.max(1.8, c * 0.042);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(c * 0.20, c * 0.05, c * 0.18, -0.20, 0.78);
  ctx.stroke();

  // Big sly cartoon eyes
  for (const side of [-1, 1] as const) {
    drawCartoonEye(
      ctx,
      c * 0.15,
      side * c * 0.22,
      side,
      c * 0.134,
      c * 0.040,
      0,
      c * 0.068,
      dark,
      0.34,
      0.24,
      '#2B1321',
      true,
    );
  }
  ctx.restore();
}

/**
 * 6. DUSK RASCAL — Wildcard #2 (Mischievous Puffer-Eel, Steel-Periwinkle)
 * Big circular ball head, charismatic winking big eyes, upward-curled mustache whiskers,
 * smooth striped overlapping bead chain, blunt cartoon V-tail.
 */
function drawDuskRascal(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
): void {
  const col = '#636FA3';
  const stripe = '#3B4470';
  const dark = '#283054';
  const hi = '#95A2DB';

  const { sp, totalLen } = buildSpine(
    rawPts,
    c,
    (u) => lerp(c * 0.32, c * 0.13, Math.pow(u, 0.88)),
    0.048,
  );

  const beads = sampleBeads(sp, totalLen, c * 0.15, c * 0.18);

  // Blunt rounded cartoon V-tail fin
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 5)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-c * 0.04, 0);
  ctx.quadraticCurveTo(c * 0.20, -c * 0.28, c * 0.41, -c * 0.21);
  ctx.quadraticCurveTo(c * 0.45, -c * 0.10, c * 0.18, 0);
  ctx.quadraticCurveTo(c * 0.45, c * 0.10, c * 0.41, c * 0.21);
  ctx.quadraticCurveTo(c * 0.20, c * 0.28, -c * 0.04, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = hi;
  ctx.beginPath();
  ctx.moveTo(-c * 0.04, 0);
  ctx.quadraticCurveTo(c * 0.18, -c * 0.24, c * 0.37, -c * 0.18);
  ctx.quadraticCurveTo(c * 0.41, -c * 0.08, c * 0.15, 0);
  ctx.quadraticCurveTo(c * 0.41, c * 0.08, c * 0.37, c * 0.18);
  ctx.quadraticCurveTo(c * 0.18, c * 0.24, -c * 0.04, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Chunky alternating ring bands across smooth slither-beads
  drawSlitherBeads(
    ctx,
    beads,
    c,
    dark,
    (idx) => (Math.floor(idx / 3) % 2 === 1 ? stripe : col),
    (idx) => (Math.floor(idx / 3) % 2 === 0 ? rgba(hi, 0.35) : null),
  );

  // Head
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Small stubby rounded side flippers
  ctx.fillStyle = hi;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(-c * 0.20, side * c * 0.39, c * 0.14, c * 0.09, side * 0.50, 0, Math.PI * 2);
    ctx.fill();
  }

  // Twin upward-curled "rascal mustache" whiskers at front snout
  for (const side of [-1, 1] as const) {
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.31, side * c * 0.15],
        [c * 0.56, side * c * 0.30],
        [c * 0.42, side * c * 0.56],
        [c * 0.24, side * c * 0.48],
      ],
      c * 0.086,
      c * 0.042,
      hi,
      'rgba(0,0,0,0.22)',
      c,
    );
  }

  // Big circular cartoon ball-head
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.beginPath();
  ctx.arc(c * 0.04, c * 0.05, c * 0.44, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(c * 0.04, 0, c * 0.44, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(c * 0.02, -c * 0.03, c * 0.41, 0, Math.PI * 2);
  ctx.fill();

  // Confident rascal grin
  ctx.strokeStyle = '#181E38';
  ctx.lineWidth = Math.max(1.8, c * 0.044);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(c * 0.24, c * 0.04, c * 0.18, -0.25, 0.72);
  ctx.stroke();

  // Asymmetric charismatic cartoon eyes (one squinted winking lid, one big wide eye)
  drawCartoonEye(
    ctx,
    c * 0.14,
    -c * 0.22,
    -1,
    c * 0.148,
    c * 0.042,
    0,
    c * 0.072,
    dark,
    0.50,
    0.22,
    '#181E38',
    false,
  );
  drawCartoonEye(
    ctx,
    c * 0.14,
    c * 0.22,
    1,
    c * 0.162,
    c * 0.042,
    0,
    c * 0.076,
    dark,
    0.16,
    -0.14,
    '#181E38',
    true,
  );
  ctx.restore();
}

// ---------------------------------------------------------------------------
// REAL FIELD BUILDER & CANVAS RENDERING
// ---------------------------------------------------------------------------

function buildFieldGame(pose: 'straight' | 'turning'): Game {
  const def = LEVELS.find((l) => l.id === 'e1-1')!;
  const game = new Game({ mode: 'campaign', seed: def.seed, level: def });

  if (pose === 'straight') {
    game.snake.segs = [
      { x: 5, y: 4 },
      { x: 4, y: 4 },
      { x: 3, y: 4 },
      { x: 2, y: 4 },
    ];
    game.snake.dir = 'right';
  } else {
    game.snake.segs = [
      { x: 5, y: 5 },
      { x: 4, y: 5 },
      { x: 4, y: 4 },
      { x: 3, y: 4 },
      { x: 2, y: 4 },
    ];
    game.snake.dir = 'right';
  }
  game.prevSegs = game.snake.segs.map((s) => ({ ...s }));
  for (const s of game.snake.segs) {
    const idx = s.y * game.board.size + s.x;
    game.board.cells[idx].open = true;
    game.board.cells[idx].mine = false;
  }
  for (let y = 3; y <= 6; y++) {
    for (let x = 2; x <= 6; x++) {
      if ((x === 6 && y === 3) || (x === 2 && y === 6)) continue;
      const idx = y * game.board.size + x;
      if (!game.board.cells[idx].mine) game.board.cells[idx].open = true;
    }
  }
  return game;
}

function renderBigSlot(id: VariantId): HTMLElement {
  const colWrap = document.createElement('div');
  colWrap.className = 'slot-col';
  const cap = document.createElement('div');
  cap.className = 'slot-caption';
  cap.textContent = 'Big · head + 4-cell body (~120 px)';

  const wrap = document.createElement('div');
  wrap.className = 'slot';

  const W = 380;
  const H = 120;
  const dpr = 2;
  const cv = document.createElement('canvas');
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  cv.width = W * dpr;
  cv.height = H * dpr;

  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const c = 64;
  ctx.fillStyle = OCEAN_PALETTE.open;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = rgba(OCEAN_PALETTE.light, 0.08);
  ctx.lineWidth = 1;
  for (let gx = 32; gx < W; gx += c) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, H / 2 - c / 2);
  ctx.lineTo(W, H / 2 - c / 2);
  ctx.moveTo(0, H / 2 + c / 2);
  ctx.lineTo(W, H / 2 + c / 2);
  ctx.stroke();

  const centers = [
    { x: 300, y: 62 },
    { x: 236, y: 62 },
    { x: 172, y: 62 },
    { x: 108, y: 62 },
    { x: 44, y: 62 },
  ];
  drawVariant(ctx, id, centers, c, W, H);

  wrap.append(cv);
  colWrap.append(cap, wrap);
  return colWrap;
}

function renderFieldSlot(id: VariantId, pose: 'straight' | 'turning'): HTMLElement {
  const colWrap = document.createElement('div');
  colWrap.className = 'slot-col';
  const cap = document.createElement('div');
  cap.className = 'slot-caption';
  cap.textContent = pose === 'straight' ? 'Real field 40 px · straight' : 'Real field 40 px · turning';

  const wrap = document.createElement('div');
  wrap.className = 'slot';

  const W = 206;
  const H = 120;
  const dpr = 2;
  const cellPx = 40;
  const cv = document.createElement('canvas');
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  cv.width = W * dpr;
  cv.height = H * dpr;

  const game = buildFieldGame(pose);
  const boardPx = cellPx * game.board.size;
  const full = document.createElement('canvas');
  const fr = new Renderer(full);
  fr.setTheme(OCEAN_PALETTE, {
    id: 'tadpole',
    name: 'Ocean',
    body: '#6A5A9E',
    head: '#9A8AD4',
    pattern: 'none',
    world: 0,
    shape: 'tadpole',
  });
  const tv = newTutView();
  tv.hideSnake = true;
  fr.ocean.tut = tv;
  fr.resize(boardPx, game.board.size);
  fr.reset(game.board.size, 0, game, false);
  fr.draw(game, 1500, { showGrid: true, reduceMotion: true });

  const fctx = full.getContext('2d')!;
  const fScale = full.width / boardPx;
  fctx.save();
  fctx.setTransform(fScale, 0, 0, fScale, 0, 0);
  const centers = game.snake.segs.map((s) => ({
    x: (s.x + 0.5) * cellPx,
    y: (s.y + 0.5) * cellPx,
  }));
  drawVariant(fctx, id, centers, cellPx, boardPx, boardPx);
  fctx.restore();

  const sx = 68;
  const sy = pose === 'straight' ? 120 : 140;

  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.drawImage(full, sx * fScale, sy * fScale, W * fScale, H * fScale, 0, 0, W, H);

  wrap.append(cv);
  colWrap.append(cap, wrap);
  return colWrap;
}

const lab = document.getElementById('lab')!;
for (const v of VARIANTS) {
  const card = document.createElement('div');
  card.className = 'variant-card';

  const label = document.createElement('div');
  label.className = 'variant-label';
  label.innerHTML = `<strong>${v.num} · ${v.name}</strong><em>— ${v.label}</em>`;

  const row = document.createElement('div');
  row.className = 'variant-row';
  row.append(
    renderBigSlot(v.id),
    renderFieldSlot(v.id, 'straight'),
    renderFieldSlot(v.id, 'turning'),
  );

  card.append(label, row);
  lab.append(card);
}
