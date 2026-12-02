import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { Game } from '../../src/core/game';
import { LEVELS } from '../../src/levels/campaign';
import { newTutView } from '../../src/render/oceanfx';
import { Renderer } from '../../src/render/renderer';
import { OCEAN_PALETTE, rgba } from '../../src/render/theme';

type LegendaryId = 'monarch' | 'biolume' | 'fossil' | 'leviathan';

interface LegendarySpec {
  id: LegendaryId;
  num: number;
  name: string;
  ruName: string;
  desc: string;
  fxTag: string;
}

const CANDIDATES: LegendarySpec[] = [
  {
    id: 'monarch',
    num: 1,
    name: 'Catfish Monarch',
    ruName: 'Король-сом',
    desc: 'Royal slate-indigo catfish king, small gold 3-point crown, glowing angler lure & stern brow',
    fxTag: 'FX: Lure Halo + Light Trail',
  },
  {
    id: 'biolume',
    num: 2,
    name: 'Abyssal Biolume Eel',
    ruName: 'Бездный неон',
    desc: 'Deep obsidian-navy predator eel, glowing slit eyes, dorsal fin ribbon & pulsing periwinkle spots',
    fxTag: 'FX: Travelling Biolume Wave',
  },
  {
    id: 'fossil',
    num: 3,
    name: 'Fossil Leviathan',
    ruName: 'Костяной реликт',
    desc: 'Prehistoric ivory skull & curved ribcage over dark spine cavity with spectral moon-blue core',
    fxTag: 'FX: Spectral Core + Tail Sparks',
  },
  {
    id: 'leviathan',
    num: 4,
    name: 'Jade Sea Serpent',
    ruName: 'Морской левиафан',
    desc: 'Deep jade-emerald dragon-serpent with swept horns, scalloped fin frills & ornate fan tail',
    fxTag: 'FX: Shimmering Gradient + Frill Ripple',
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
    for (const f of [0, 0.16, 0.32, 0.48, 0.64, 0.82, 1]) {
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

function buildSpines(
  chunks: { x: number; y: number }[][],
  c: number,
  radiusProfile: (u: number, s: number, totalLen: number) => number,
  waveAmpMul: number,
  wavePhase: number,
): { spines: SpinePt[][]; totalLen: number; neckBackAng: number } {
  const polys = chunks.map((ch) => smoothCurve(ch));
  const lens = polys.map((poly) => {
    let l = 0;
    for (let k = 1; k < poly.length; k++) l += Math.hypot(poly[k].x - poly[k - 1].x, poly[k].y - poly[k - 1].y);
    return l;
  });
  const totalLen = Math.max(c * 1.4, lens.reduce((a, b) => a + b, 0));
  const step = Math.max(1.1, c * 0.05);
  const spines: SpinePt[][] = [];
  let sAcc = 0;

  for (let ci = 0; ci < polys.length; ci++) {
    const poly = polys[ci];
    if (poly.length < 2) {
      sAcc += lens[ci];
      continue;
    }
    const sp: SpinePt[] = [];
    let localS = 0;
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
        const s = sAcc + localS + L * f;
        const u = clamp01(s / totalLen);
        const wave = Math.pow(u, 1.55) * Math.sin(wavePhase - (s / c) * 1.15) * (c * waveAmpMul);
        sp.push({
          x: a.x + (b.x - a.x) * f - dy * wave,
          y: a.y + (b.y - a.y) * f + dx * wave,
          s,
          r: radiusProfile(u, s, totalLen),
          nx: -dy,
          ny: dx,
        });
      }
      localS += L;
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
    spines.push(sp);
    sAcc += lens[ci];
  }

  const sp0 = spines[0];
  let neckBackAng = Math.PI;
  if (sp0 && sp0.length >= 2) {
    const neckSample = sp0.find((p) => p.s >= c * 1.0) ?? sp0[sp0.length - 1];
    neckBackAng = Math.atan2(neckSample.y - sp0[0].y, neckSample.x - sp0[0].x);
  }
  return { spines, totalLen, neckBackAng };
}

function sampleAcrossSpines(spines: SpinePt[][], sTarget: number): SpinePt | null {
  for (const sp of spines) {
    if (!sp.length) continue;
    if (sTarget > sp[sp.length - 1].s) continue;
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
    return sp[0];
  }
  const lastSp = spines[spines.length - 1];
  return lastSp?.[lastSp.length - 1] ?? null;
}

function sampleBeadsAcross(
  spines: SpinePt[][],
  totalLen: number,
  spacing: number,
  startS: number,
): { pt: SpinePt; idx: number; u: number }[] {
  const out: { pt: SpinePt; idx: number; u: number }[] = [];
  let idx = 0;
  for (let s = startS; s <= totalLen - spacing * 0.1; s += spacing) {
    const pt = sampleAcrossSpines(spines, s);
    if (pt) out.push({ pt, idx: idx++, u: clamp01(s / totalLen) });
  }
  return out;
}

function traceEnvelope(
  ctx: CanvasRenderingContext2D,
  sp: SpinePt[],
  dx: number,
  dy: number,
  rMul: number,
  normalShift: number,
  c: number,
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
    const steps = 10;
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

function tailTangent(sp: SpinePt[]): { tail: SpinePt; tang: number } {
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 5)];
  return { tail, tang: Math.atan2(tail.y - prev.y, tail.x - prev.x) };
}

function drawCartoonEye(
  ctx: CanvasRenderingContext2D,
  o: {
    ex: number;
    ey: number;
    side: -1 | 1;
    r: number;
    pupilX: number;
    pupilY: number;
    pupilR: number;
    lidColor: string;
    lidCover: number;
    browSlant: number;
    socketColor: string;
    scleraColor?: string;
    pupilColor?: string;
    highlight: boolean;
  },
): void {
  const { ex, ey, side, r, pupilX, pupilY, pupilR, lidColor, lidCover, browSlant, socketColor, highlight } = o;

  ctx.fillStyle = socketColor;
  ctx.beginPath();
  ctx.arc(ex, ey, r * 1.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = o.scleraColor ?? '#F3F5FC';
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = o.pupilColor ?? '#141024';
  ctx.beginPath();
  ctx.arc(ex + pupilX, ey + pupilY, pupilR, 0, Math.PI * 2);
  ctx.fill();

  if (highlight) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + pupilX - pupilR * 0.34, ey + pupilY - pupilR * 0.34, Math.max(1.0, pupilR * 0.28), 0, Math.PI * 2);
    ctx.fill();
  }

  if (lidCover > 0) {
    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(1, side);
    ctx.rotate(browSlant);
    const cutX = -r + r * 2 * lidCover;
    ctx.fillStyle = lidColor;
    ctx.fillRect(-r * 1.6, -r * 1.6, cutX + r * 1.6, r * 3.2);
    ctx.fillStyle = socketColor;
    ctx.fillRect(cutX - r * 0.12, -r * 1.6, r * 0.16, r * 3.2);
    ctx.restore();
  }
  ctx.restore();
}

function drawSparkStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, alpha: number): void {
  if (alpha <= 0.02 || r <= 0.4) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.34, y - r * 0.34);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x + r * 0.34, y + r * 0.34);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.34, y + r * 0.34);
  ctx.lineTo(x - r, y);
  ctx.lineTo(x - r * 0.34, y - r * 0.34);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ===========================================================================
// CANDIDATE 1: CATFISH MONARCH («Король-сом»)
// Royal slate-indigo catfish king, small gold 3-point crown crest,
// glowing angler lure + soft light wake trail along spine & tail.
// ===========================================================================
function drawCatfishMonarch(
  ctx: CanvasRenderingContext2D,
  chunks: { x: number; y: number }[][],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  now: number,
): void {
  const dark = '#221A40';
  const col = '#4D427D';
  const hi = '#8174BF';
  const finCol = '#6A5DA8';
  const gold = '#FFC978';
  const goldDark = '#9E661C';
  const lureCore = '#FFF7DC';

  const wavePhase = 1.1 + now / 190;
  const barbelSway = Math.sin(now / 220) * c * 0.024;
  const lurePulse = 0.5 + 0.5 * Math.sin(now / 220);

  const { spines, totalLen, neckBackAng } = buildSpines(
    chunks,
    c,
    (u) => {
      if (u < 0.24) return lerp(c * 0.36, c * 0.39, u / 0.24);
      return lerp(c * 0.39, c * 0.14, Math.pow((u - 0.24) / 0.76, 0.86));
    },
    0.04,
    wavePhase,
  );

  // Signature FX 1A: Soft luminous wake trail drifting behind tail & along body
  const spTail = spines[spines.length - 1];
  if (spTail && spTail.length >= 2) {
    const { tail, tang } = tailTangent(spTail);
    for (let k = 0; k < 5; k++) {
      const phase = ((now / 1100) + k * 0.20) % 1;
      const dist = c * (0.26 + phase * 0.72);
      const sway = Math.sin(phase * Math.PI * 2 + k * 1.5) * c * 0.12;
      const px = tail.x + Math.cos(tang) * dist - Math.sin(tang) * sway;
      const py = tail.y + Math.sin(tang) * dist + Math.cos(tang) * sway;
      const alpha = (1 - phase) * 0.65;
      const rad = c * (0.115 * (1 - phase * 0.45));
      ctx.fillStyle = rgba('#CEC2FF', alpha * 0.38);
      ctx.beginPath();
      ctx.arc(px, py, rad * 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba('#FFE8A8', alpha * 0.85);
      ctx.beginPath();
      ctx.arc(px, py, rad * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Soft travelling light ribbon along the dorsal spine
  for (let k = 0; k < 3; k++) {
    const u = ((now / 1350 + k * 0.33) % 1) * 0.80 + 0.14;
    const p = sampleAcrossSpines(spines, u * totalLen);
    if (!p) continue;
    const a = Math.sin(clamp01((u - 0.14) / 0.80) * Math.PI) * 0.34;
    ctx.fillStyle = rgba('#D5C8FF', a);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 1.32, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let si = 0; si < spines.length; si++) {
    const sp = spines[si];
    if (sp.length < 2) continue;

    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    traceEnvelope(ctx, sp, 0, c * 0.055, 1, 0, c);
    ctx.fill();

    // Majestic twin-crescent royal caudal fin
    if (si === spines.length - 1) {
      const { tail, tang } = tailTangent(sp);
      ctx.save();
      ctx.translate(tail.x, tail.y);
      ctx.rotate(tang);
      const drawTail = (scale: number, fill: string) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(-c * 0.04, 0);
        ctx.quadraticCurveTo(c * 0.18 * scale, -c * 0.34 * scale, c * 0.48 * scale, -c * 0.28 * scale);
        ctx.quadraticCurveTo(c * 0.32 * scale, -c * 0.08 * scale, c * 0.16 * scale, 0);
        ctx.quadraticCurveTo(c * 0.32 * scale, c * 0.08 * scale, c * 0.48 * scale, c * 0.28 * scale);
        ctx.quadraticCurveTo(c * 0.18 * scale, c * 0.34 * scale, -c * 0.04, 0);
        ctx.closePath();
        ctx.fill();
      };
      drawTail(1.06, dark);
      drawTail(0.92, finCol);
      ctx.fillStyle = rgba(gold, 0.90);
      ctx.beginPath();
      ctx.arc(c * 0.10, 0, c * 0.048, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = dark;
    traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = col;
    traceEnvelope(ctx, sp, 0, -c * 0.04, 1, c * 0.16, c);
    ctx.fill();

    ctx.fillStyle = rgba(hi, 0.36);
    traceEnvelope(ctx, sp, 0, -c * 0.08, 0.56, c * 0.12, c);
    ctx.fill();

    // Regal chevron plates + pulsing pearl dorsal gems along spine
    for (let k = 0; k < 5; k++) {
      const u = 0.24 + k * 0.155;
      const p = sampleAcrossSpines(spines, u * totalLen);
      if (!p) continue;
      const tx = p.ny;
      const ty = -p.nx;
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(p.x + tx * p.r * 0.34, p.y + ty * p.r * 0.34);
      ctx.lineTo(p.x + p.nx * p.r * 0.55 - tx * p.r * 0.15, p.y + p.ny * p.r * 0.55 - ty * p.r * 0.15);
      ctx.lineTo(p.x - tx * p.r * 0.06, p.y - ty * p.r * 0.06);
      ctx.lineTo(p.x - p.nx * p.r * 0.55 - tx * p.r * 0.15, p.y - p.ny * p.r * 0.55 - ty * p.r * 0.15);
      ctx.closePath();
      ctx.fill();

      const waveGlow = 0.30 + 0.70 * (0.5 + 0.5 * Math.sin(now / 190 - k * 1.15));
      ctx.fillStyle = mixHex(hi, '#FFF0C9', waveGlow * 0.72);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.23, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  let relBack = neckBackAng - (headAng + Math.PI);
  while (relBack > Math.PI) relBack -= Math.PI * 2;
  while (relBack < -Math.PI) relBack += Math.PI * 2;

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Swept regal pectoral fins
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(-c * 0.20, side * c * 0.45, c * 0.19, c * 0.105, side * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = finCol;
    ctx.beginPath();
    ctx.ellipse(-c * 0.20, side * c * 0.44, c * 0.15, c * 0.08, side * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  // Imperial sweeping barbels tipped with tiny luminous pearls
  for (const side of [-1, 1] as const) {
    const tipX = -c * 0.56;
    const tipY = side * c * 0.46 + relBack * c * 0.16 + side * barbelSway;
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.22, side * c * 0.44],
        [c * 0.08, side * c * 0.74 + side * barbelSway * 0.5],
        [-c * 0.26, side * c * 0.68 + relBack * c * 0.10 + side * barbelSway],
        [tipX, tipY],
      ],
      c * 0.095,
      c * 0.042,
      hi,
      'rgba(0,0,0,0.24)',
      c,
    );
    ctx.fillStyle = mixHex('#C9BEFF', lureCore, lurePulse * 0.8);
    ctx.beginPath();
    ctx.arc(tipX, tipY, c * 0.052, 0, Math.PI * 2);
    ctx.fill();
  }

  // Broad armored king-catfish head silhouette
  const traceKingHead = (ox: number, oy: number, sx: number, sy: number) => {
    ctx.beginPath();
    ctx.moveTo(ox + c * 0.46 * sx, oy);
    ctx.bezierCurveTo(ox + c * 0.44 * sx, oy + c * 0.43 * sy, ox + c * 0.12 * sx, oy + c * 0.55 * sy, ox - c * 0.14 * sx, oy + c * 0.51 * sy);
    ctx.bezierCurveTo(ox - c * 0.36 * sx, oy + c * 0.46 * sy, ox - c * 0.42 * sx, oy + c * 0.20 * sy, ox - c * 0.42 * sx, oy);
    ctx.bezierCurveTo(ox - c * 0.42 * sx, oy - c * 0.20 * sy, ox - c * 0.36 * sx, oy - c * 0.46 * sy, ox - c * 0.14 * sx, oy - c * 0.51 * sy);
    ctx.bezierCurveTo(ox + c * 0.12 * sx, oy - c * 0.55 * sy, ox + c * 0.44 * sx, oy - c * 0.43 * sy, ox + c * 0.46 * sx, oy);
    ctx.closePath();
  };

  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  traceKingHead(c * 0.04, c * 0.06, 1.0, 1.0);
  ctx.fill();

  ctx.fillStyle = dark;
  traceKingHead(c * 0.04, 0, 1.0, 1.0);
  ctx.fill();

  ctx.fillStyle = col;
  traceKingHead(c * 0.02, -c * 0.03, 0.92, 0.92);
  ctx.fill();

  ctx.fillStyle = rgba(hi, 0.32);
  ctx.beginPath();
  ctx.ellipse(-c * 0.04, -c * 0.04, c * 0.24, c * 0.30, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stern royal mouth line
  ctx.strokeStyle = '#1B1333';
  ctx.lineWidth = Math.max(1.8, c * 0.044);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c * 0.33, -c * 0.15);
  ctx.quadraticCurveTo(c * 0.39, 0, c * 0.33, c * 0.15);
  ctx.stroke();

  // Stern regal eyes
  for (const side of [-1, 1] as const) {
    drawCartoonEye(ctx, {
      ex: c * 0.14,
      ey: side * c * 0.23,
      side,
      r: c * 0.136,
      pupilX: c * 0.042,
      pupilY: 0,
      pupilR: c * 0.064,
      lidColor: dark,
      lidCover: 0.40,
      browSlant: 0.22,
      socketColor: '#191230',
      highlight: true,
    });
  }

  // Sculpted 3-prong Royal Gold Crown-Crest (sharp jewel-tipped royal circlet on crown)
  ctx.fillStyle = goldDark;
  ctx.beginPath();
  ctx.moveTo(-c * 0.06, -c * 0.26);
  ctx.lineTo(-c * 0.30, -c * 0.32);
  ctx.lineTo(-c * 0.21, -c * 0.12);
  ctx.lineTo(-c * 0.39, 0);
  ctx.lineTo(-c * 0.21, c * 0.12);
  ctx.lineTo(-c * 0.30, c * 0.32);
  ctx.lineTo(-c * 0.06, c * 0.26);
  ctx.quadraticCurveTo(-c * 0.02, 0, -c * 0.06, -c * 0.26);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.moveTo(-c * 0.08, -c * 0.22);
  ctx.lineTo(-c * 0.28, -c * 0.27);
  ctx.lineTo(-c * 0.18, -c * 0.10);
  ctx.lineTo(-c * 0.35, 0);
  ctx.lineTo(-c * 0.18, c * 0.10);
  ctx.lineTo(-c * 0.28, c * 0.27);
  ctx.lineTo(-c * 0.08, c * 0.22);
  ctx.quadraticCurveTo(-c * 0.05, 0, -c * 0.08, -c * 0.22);
  ctx.closePath();
  ctx.fill();

  // Tiny jewel orbs on the 3 crown tips
  for (const [jx, jy] of [[-c * 0.28, -c * 0.27], [-c * 0.35, 0], [-c * 0.28, c * 0.27]] as const) {
    ctx.fillStyle = '#FFF5D6';
    ctx.beginPath();
    ctx.arc(jx, jy, c * 0.036, 0, Math.PI * 2);
    ctx.fill();
  }

  // Angler Lure stalk curving cleanly over snout (stays compact so it never covers next cell's number!)
  const lureBob = Math.sin(now / 240) * c * 0.024;
  const lx = c * 0.46;
  const ly = lureBob;
  drawRoundedBarbel(
    ctx,
    [
      [-c * 0.05, 0],
      [c * 0.20, -c * 0.14 + lureBob * 0.4],
      [lx, ly],
    ],
    c * 0.048,
    c * 0.024,
    dark,
    undefined,
    c,
  );
  drawRoundedBarbel(
    ctx,
    [
      [-c * 0.05, 0],
      [c * 0.20, -c * 0.14 + lureBob * 0.4],
      [lx, ly],
    ],
    c * 0.028,
    c * 0.016,
    gold,
    undefined,
    c,
  );

  // Jewel-like pulsing lure aura (compact & translucent, never muddy)
  const haloR = c * (0.14 + lurePulse * 0.08);
  ctx.fillStyle = rgba('#FFE5A3', 0.14 + lurePulse * 0.14);
  ctx.beginPath();
  ctx.arc(lx, ly, haloR * 1.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgba('#FFF2C7', 0.30 + lurePulse * 0.24);
  ctx.beginPath();
  ctx.arc(lx, ly, haloR * 0.82, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = lureCore;
  ctx.beginPath();
  ctx.arc(lx, ly, c * 0.068, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

// ===========================================================================
// CANDIDATE 2: ABYSSAL BIOLUME EEL («Бездный неон»)
// Deep obsidian-navy predator eel, glowing slit eyes, dorsal fin ribbon
// & bioluminescent spots pulsing in a smooth wave along the body.
// ===========================================================================
function drawAbyssalBiolume(
  ctx: CanvasRenderingContext2D,
  chunks: { x: number; y: number }[][],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  now: number,
): void {
  const dark = '#0E1524';
  const col = '#253554';
  const mid = '#3B5280';
  const finCol = '#475F94';
  const glowDim = '#4F5A96';
  const glowBright = '#E8E6FF';
  const glowHalo = '#9C94FF';

  const wavePhase = 1.2 + now / 160;
  const { spines, totalLen } = buildSpines(
    chunks,
    c,
    (u) => lerp(c * 0.32, c * 0.11, Math.pow(u, 0.88)),
    0.056,
    wavePhase,
  );

  for (let si = 0; si < spines.length; si++) {
    const sp = spines[si];
    if (sp.length < 2) continue;

    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    traceEnvelope(ctx, sp, 0, c * 0.05, 1, 0, c);
    ctx.fill();

    // Long flowing ribbon eel-tail fin
    if (si === spines.length - 1) {
      const { tail, tang } = tailTangent(sp);
      ctx.save();
      ctx.translate(tail.x, tail.y);
      ctx.rotate(tang);
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(-c * 0.08, 0);
      ctx.quadraticCurveTo(c * 0.16, -c * 0.25, c * 0.56, 0);
      ctx.quadraticCurveTo(c * 0.16, c * 0.25, -c * 0.08, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = finCol;
      ctx.beginPath();
      ctx.moveTo(-c * 0.06, 0);
      ctx.quadraticCurveTo(c * 0.16, -c * 0.19, c * 0.50, 0);
      ctx.quadraticCurveTo(c * 0.16, c * 0.19, -c * 0.06, 0);
      ctx.closePath();
      ctx.fill();

      const tailPulse = Math.pow(0.5 + 0.5 * Math.sin(now / 170 - 6.8), 2.0);
      ctx.fillStyle = rgba(glowHalo, 0.25 + tailPulse * 0.42);
      ctx.beginPath();
      ctx.arc(c * 0.34, 0, c * (0.12 + tailPulse * 0.09), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = mixHex(glowDim, glowBright, tailPulse);
      ctx.beginPath();
      ctx.arc(c * 0.34, 0, c * 0.058, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Translucent wavy dorsal fin membrane behind body envelope
    ctx.fillStyle = rgba(finCol, 0.72);
    traceEnvelope(ctx, sp, 0, -c * 0.05, 1.16, 0, c);
    ctx.fill();

    // Dark obsidian shell + midnight-navy body
    ctx.fillStyle = dark;
    traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = col;
    traceEnvelope(ctx, sp, 0, -c * 0.035, 1, c * 0.14, c);
    ctx.fill();

    ctx.fillStyle = mid;
    traceEnvelope(ctx, sp, 0, -c * 0.07, 0.58, c * 0.12, c);
    ctx.fill();
    ctx.restore();

    // Signature FX 2: Bioluminescent spots pulsing in a smooth travelling wave along the body
    for (let k = 0; k < 8; k++) {
      const u = 0.15 + k * 0.105;
      const p = sampleAcrossSpines(spines, u * totalLen);
      if (!p) continue;
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(now / 170 - u * 7.2), 2.2);
      const spotR = p.r * (0.35 + 0.09 * pulse);

      if (pulse > 0.15) {
        ctx.fillStyle = rgba(glowHalo, pulse * 0.28);
        ctx.beginPath();
        ctx.arc(p.x, p.y, spotR * 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba(glowHalo, pulse * 0.44);
        ctx.beginPath();
        ctx.arc(p.x, p.y, spotR * 1.55, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.arc(p.x, p.y, spotR * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = mixHex(glowDim, glowBright, pulse);
      ctx.beginPath();
      ctx.arc(p.x, p.y, spotR * 0.85, 0, Math.PI * 2);
      ctx.fill();

      if (k % 2 === 0 && p.r > c * 0.16) {
        for (const side of [-1, 1] as const) {
          const fx = p.x + p.nx * p.r * 0.62 * side;
          const fy = p.y + p.ny * p.r * 0.62 * side;
          ctx.fillStyle = mixHex(glowDim, glowBright, pulse * 0.9);
          ctx.beginPath();
          ctx.arc(fx, fy, c * 0.036, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Swept-back pointed abyssal pectoral fins (tucked behind cheeks, not round bear ears!)
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(-c * 0.16, side * c * 0.30);
    ctx.quadraticCurveTo(-c * 0.34, side * c * 0.56, -c * 0.54, side * c * 0.42);
    ctx.quadraticCurveTo(-c * 0.38, side * c * 0.32, -c * 0.28, side * c * 0.24);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = finCol;
    ctx.beginPath();
    ctx.moveTo(-c * 0.18, side * c * 0.29);
    ctx.quadraticCurveTo(-c * 0.34, side * c * 0.50, -c * 0.49, side * c * 0.40);
    ctx.quadraticCurveTo(-c * 0.36, side * c * 0.32, -c * 0.27, side * c * 0.25);
    ctx.closePath();
    ctx.fill();
  }

  // Sleek predatory moray-eel spear-head silhouette
  const traceEelHead = (ox: number, oy: number, sx: number, sy: number) => {
    ctx.beginPath();
    ctx.moveTo(ox + c * 0.50 * sx, oy);
    ctx.quadraticCurveTo(ox + c * 0.28 * sx, oy + c * 0.34 * sy, ox - c * 0.16 * sx, oy + c * 0.38 * sy);
    ctx.quadraticCurveTo(ox - c * 0.38 * sx, oy + c * 0.34 * sy, ox - c * 0.38 * sx, oy);
    ctx.quadraticCurveTo(ox - c * 0.38 * sx, oy - c * 0.34 * sy, ox - c * 0.16 * sx, oy - c * 0.38 * sy);
    ctx.quadraticCurveTo(ox + c * 0.28 * sx, oy - c * 0.34 * sy, ox + c * 0.50 * sx, oy);
    ctx.closePath();
  };

  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  traceEelHead(c * 0.04, c * 0.055, 1, 1);
  ctx.fill();

  ctx.fillStyle = dark;
  traceEelHead(c * 0.04, 0, 1, 1);
  ctx.fill();

  ctx.fillStyle = col;
  traceEelHead(c * 0.02, -c * 0.025, 0.92, 0.91);
  ctx.fill();

  ctx.fillStyle = rgba(mid, 0.55);
  traceEelHead(0, -c * 0.04, 0.64, 0.60);
  ctx.fill();

  // Bioluminescent crown node + glowing cheek-gills
  const headPulse = Math.pow(0.5 + 0.5 * Math.sin(now / 170), 2.0);
  ctx.fillStyle = rgba(glowHalo, 0.25 + headPulse * 0.38);
  ctx.beginPath();
  ctx.arc(-c * 0.08, 0, c * (0.14 + headPulse * 0.05), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = mixHex(glowDim, glowBright, headPulse);
  ctx.beginPath();
  ctx.ellipse(-c * 0.08, 0, c * 0.10, c * 0.058, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle glowing gill-pips on cheeks
  for (const side of [-1, 1] as const) {
    for (let g = 0; g < 2; g++) {
      ctx.fillStyle = mixHex(glowDim, glowBright, headPulse * 0.85);
      ctx.beginPath();
      ctx.arc(-c * (0.14 + g * 0.09), side * c * (0.25 - g * 0.02), c * 0.028, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Fierce narrow glowing predator eyes (sleek slanted almond eyes, not big round cartoon eyes)
  for (const side of [-1, 1] as const) {
    drawCartoonEye(ctx, {
      ex: c * 0.15,
      ey: side * c * 0.18,
      side,
      r: c * 0.118,
      pupilX: c * 0.036,
      pupilY: 0,
      pupilR: c * 0.052,
      lidColor: dark,
      lidCover: 0.48,
      browSlant: 0.34,
      socketColor: '#0A0E18',
      scleraColor: '#DBD8FF',
      pupilColor: '#121033',
      highlight: true,
    });
  }

  ctx.restore();
}

// ===========================================================================
// CANDIDATE 3: FOSSIL LEVIATHAN («Костяной реликт»)
// Aged ivory-limestone skull & sculpted curved ribcage over dark spine
// cavity with pulsing spectral moon-blue core + sparkling tail motes.
// ===========================================================================
function drawFossilLeviathan(
  ctx: CanvasRenderingContext2D,
  chunks: { x: number; y: number }[][],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  now: number,
): void {
  const voidDark = '#211F26';
  const bone = '#E2DAC9';
  const boneShade = '#A69D8B';
  const coreCol = '#88A6F7';
  const coreBright = '#E0EBFF';

  const wavePhase = 1.1 + now / 185;
  const corePulse = 0.5 + 0.5 * Math.sin(now / 260);

  const { spines, totalLen } = buildSpines(
    chunks,
    c,
    (u) => {
      if (u < 0.22) return lerp(c * 0.33, c * 0.35, u / 0.22);
      return lerp(c * 0.35, c * 0.13, Math.pow((u - 0.22) / 0.78, 0.85));
    },
    0.042,
    wavePhase,
  );

  // Signature FX 3B: Sparkling spectral motes drifting from the skeletal tail
  const spTail = spines[spines.length - 1];
  if (spTail && spTail.length >= 2) {
    const { tail, tang } = tailTangent(spTail);
    for (let k = 0; k < 6; k++) {
      const phase = ((now / 950) + k * 0.17) % 1;
      const dist = c * (0.24 + phase * 0.80);
      const lat = Math.sin(k * 2.3 + phase * 3.4) * c * (0.15 + phase * 0.16);
      const px = tail.x + Math.cos(tang) * dist - Math.sin(tang) * lat;
      const py = tail.y + Math.sin(tang) * dist + Math.cos(tang) * lat;
      const alpha = (1 - phase) * 0.95;
      const size = c * (0.105 * (1 - phase * 0.50));
      drawSparkStar(ctx, px, py, size, k % 2 === 0 ? coreBright : bone, alpha);
    }
  }

  for (let si = 0; si < spines.length; si++) {
    const sp = spines[si];
    if (sp.length < 2) continue;

    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    traceEnvelope(ctx, sp, 0, c * 0.05, 1, 0, c);
    ctx.fill();

    // Skeletal rayed fan tail fin
    if (si === spines.length - 1) {
      const { tail, tang } = tailTangent(sp);
      ctx.save();
      ctx.translate(tail.x, tail.y);
      ctx.rotate(tang);
      ctx.fillStyle = rgba(voidDark, 0.86);
      ctx.beginPath();
      ctx.moveTo(-c * 0.04, 0);
      ctx.quadraticCurveTo(c * 0.18, -c * 0.32, c * 0.44, -c * 0.24);
      ctx.quadraticCurveTo(c * 0.32, 0, c * 0.44, c * 0.24);
      ctx.quadraticCurveTo(c * 0.18, c * 0.32, -c * 0.04, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = bone;
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(1.5, c * 0.046);
      for (const ang of [-0.55, -0.26, 0, 0.26, 0.55]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * c * 0.40, Math.sin(ang) * c * 0.40);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Dark abyssal body cavity
    ctx.fillStyle = voidDark;
    traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
    ctx.fill();

    // Signature FX 3A: Pulsing glowing spectral spine core inside the cavity
    ctx.save();
    ctx.clip();
    ctx.fillStyle = rgba(coreCol, 0.22 + corePulse * 0.34);
    traceEnvelope(ctx, sp, 0, 0, 0.64 + corePulse * 0.10, 0, c);
    ctx.fill();
    ctx.fillStyle = mixHex(coreCol, coreBright, corePulse * 0.90);
    traceEnvelope(ctx, sp, 0, 0, 0.32, 0, c);
    ctx.fill();
    ctx.restore();

    // Cleaner, bolder sculpted ivory rib-arches (fewer & chunkier so it never looks like a zipper!)
    const ribs = sampleBeadsAcross([sp], totalLen, c * 0.35, c * 0.26);
    for (const { pt } of ribs) {
      const tx = pt.ny;
      const ty = -pt.nx;
      ctx.strokeStyle = boneShade;
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(2.4, pt.r * 0.42);
      ctx.beginPath();
      ctx.moveTo(pt.x + pt.nx * pt.r * 0.88 - tx * pt.r * 0.28, pt.y + pt.ny * pt.r * 0.88 - ty * pt.r * 0.28);
      ctx.quadraticCurveTo(pt.x + tx * pt.r * 0.34, pt.y + ty * pt.r * 0.34, pt.x - pt.nx * pt.r * 0.88 - tx * pt.r * 0.28, pt.y - pt.ny * pt.r * 0.88 - ty * pt.r * 0.28);
      ctx.stroke();

      ctx.strokeStyle = bone;
      ctx.lineWidth = Math.max(1.7, pt.r * 0.28);
      ctx.beginPath();
      ctx.moveTo(pt.x + pt.nx * pt.r * 0.86 - tx * pt.r * 0.25, pt.y + pt.ny * pt.r * 0.86 - ty * pt.r * 0.25);
      ctx.quadraticCurveTo(pt.x + tx * pt.r * 0.32, pt.y + ty * pt.r * 0.32, pt.x - pt.nx * pt.r * 0.86 - tx * pt.r * 0.25, pt.y - pt.ny * pt.r * 0.86 - ty * pt.r * 0.25);
      ctx.stroke();

      ctx.fillStyle = bone;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(2.0, pt.r * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Head: Fierce angular prehistoric fossil skull (Dunkleosteus-inspired)
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Sculpted curved bone pectoral fin-blades (not stick-like!)
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = voidDark;
    ctx.beginPath();
    ctx.moveTo(-c * 0.14, side * c * 0.26);
    ctx.quadraticCurveTo(-c * 0.28, side * c * 0.56, -c * 0.48, side * c * 0.44);
    ctx.quadraticCurveTo(-c * 0.34, side * c * 0.32, -c * 0.26, side * c * 0.22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = bone;
    ctx.beginPath();
    ctx.moveTo(-c * 0.16, side * c * 0.27);
    ctx.quadraticCurveTo(-c * 0.28, side * c * 0.50, -c * 0.44, side * c * 0.41);
    ctx.quadraticCurveTo(-c * 0.32, side * c * 0.32, -c * 0.25, side * c * 0.24);
    ctx.closePath();
    ctx.fill();
  }

  const traceSkull = (ox: number, oy: number, sx: number, sy: number) => {
    ctx.beginPath();
    ctx.moveTo(ox + c * 0.50 * sx, oy);
    ctx.lineTo(ox + c * 0.32 * sx, oy + c * 0.26 * sy);
    ctx.lineTo(ox + c * 0.04 * sx, oy + c * 0.44 * sy);
    ctx.lineTo(ox - c * 0.24 * sx, oy + c * 0.40 * sy);
    ctx.lineTo(ox - c * 0.36 * sx, oy + c * 0.20 * sy);
    ctx.lineTo(ox - c * 0.30 * sx, oy);
    ctx.lineTo(ox - c * 0.36 * sx, oy - c * 0.20 * sy);
    ctx.lineTo(ox - c * 0.24 * sx, oy - c * 0.40 * sy);
    ctx.lineTo(ox + c * 0.04 * sx, oy - c * 0.44 * sy);
    ctx.lineTo(ox + c * 0.32 * sx, oy - c * 0.26 * sy);
    ctx.closePath();
  };

  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  traceSkull(c * 0.04, c * 0.055, 1.0, 1.0);
  ctx.fill();

  ctx.fillStyle = voidDark;
  traceSkull(c * 0.04, 0, 1.0, 1.0);
  ctx.fill();

  ctx.fillStyle = boneShade;
  traceSkull(c * 0.03, 0, 0.92, 0.92);
  ctx.fill();

  ctx.fillStyle = bone;
  traceSkull(c * 0.01, -c * 0.02, 0.86, 0.85);
  ctx.fill();

  // Sharp cranial bone crest line down forehead
  ctx.strokeStyle = boneShade;
  ctx.lineWidth = Math.max(1.4, c * 0.036);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-c * 0.22, 0);
  ctx.lineTo(c * 0.22, 0);
  ctx.stroke();

  // Glowing spectral fissure behind brow
  ctx.fillStyle = voidDark;
  ctx.beginPath();
  ctx.moveTo(-c * 0.06, 0);
  ctx.lineTo(-c * 0.16, -c * 0.11);
  ctx.lineTo(-c * 0.25, 0);
  ctx.lineTo(-c * 0.16, c * 0.11);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = mixHex(coreCol, coreBright, corePulse);
  ctx.beginPath();
  ctx.moveTo(-c * 0.09, 0);
  ctx.lineTo(-c * 0.16, -c * 0.07);
  ctx.lineTo(-c * 0.22, 0);
  ctx.lineTo(-c * 0.16, c * 0.07);
  ctx.closePath();
  ctx.fill();

  // Fierce dark skull eye sockets angled inward + bright spectral pinpoint eyes
  for (const side of [-1, 1] as const) {
    const ex = c * 0.13;
    const ey = side * c * 0.20;
    ctx.fillStyle = voidDark;
    ctx.beginPath();
    ctx.ellipse(ex, ey, c * 0.135, c * 0.092, side * 0.28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgba(coreCol, 0.35 + corePulse * 0.42);
    ctx.beginPath();
    ctx.arc(ex + c * 0.02, ey, c * 0.080, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = coreBright;
    ctx.beginPath();
    ctx.arc(ex + c * 0.025, ey, c * 0.042, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// ===========================================================================
// CANDIDATE 4: JADE SEA SERPENT («Морской левиафан»)
// Deep oceanic jade-emerald dragon-serpent with sleek snout, swept horns,
// flared scalloped fin frills & shimmering iridescent gradient wave.
// ===========================================================================
function drawJadeLeviathan(
  ctx: CanvasRenderingContext2D,
  chunks: { x: number; y: number }[][],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  now: number,
): void {
  const dark = '#10332C';
  const base = '#226154';
  const mid = '#348A77';
  const shimmer = '#A6E6CA';
  const crestBright = '#E0FAEB';

  const wavePhase = 1.2 + now / 175;
  const { spines, totalLen } = buildSpines(
    chunks,
    c,
    (u) => lerp(c * 0.32, c * 0.12, Math.pow(u, 0.88)),
    0.048,
    wavePhase,
  );

  // Subtle trailing water-motes from dragon tail fan
  const spTail = spines[spines.length - 1];
  if (spTail && spTail.length >= 2) {
    const { tail, tang } = tailTangent(spTail);
    for (let k = 0; k < 4; k++) {
      const phase = ((now / 1150) + k * 0.25) % 1;
      const dist = c * (0.28 + phase * 0.58);
      const lat = Math.sin(k * 1.9 + phase * 4.0) * c * 0.13;
      const px = tail.x + Math.cos(tang) * dist - Math.sin(tang) * lat;
      const py = tail.y + Math.sin(tang) * dist + Math.cos(tang) * lat;
      drawSparkStar(ctx, px, py, c * 0.072 * (1 - phase * 0.5), crestBright, (1 - phase) * 0.78);
    }
  }

  for (let si = 0; si < spines.length; si++) {
    const sp = spines[si];
    if (sp.length < 2) continue;

    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    traceEnvelope(ctx, sp, 0, c * 0.055, 1, 0, c);
    ctx.fill();

    // Ornate dragon fan tail
    if (si === spines.length - 1) {
      const { tail, tang } = tailTangent(sp);
      ctx.save();
      ctx.translate(tail.x, tail.y);
      ctx.rotate(tang);
      const tailShimmer = 0.5 + 0.5 * Math.sin(now / 190 - 5.5);
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(-c * 0.05, 0);
      ctx.quadraticCurveTo(c * 0.18, -c * 0.34, c * 0.45, -c * 0.22);
      ctx.lineTo(c * 0.28, -c * 0.06);
      ctx.lineTo(c * 0.48, 0);
      ctx.lineTo(c * 0.28, c * 0.06);
      ctx.lineTo(c * 0.45, c * 0.22);
      ctx.quadraticCurveTo(c * 0.18, c * 0.34, -c * 0.05, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = mixHex(mid, shimmer, tailShimmer * 0.65);
      ctx.beginPath();
      ctx.moveTo(-c * 0.03, 0);
      ctx.quadraticCurveTo(c * 0.16, -c * 0.27, c * 0.39, -c * 0.17);
      ctx.lineTo(c * 0.24, -c * 0.05);
      ctx.lineTo(c * 0.42, 0);
      ctx.lineTo(c * 0.24, c * 0.05);
      ctx.lineTo(c * 0.39, c * 0.17);
      ctx.quadraticCurveTo(c * 0.16, c * 0.27, -c * 0.03, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Bold scalloped lateral fin frills along the body (larger & wing-like so they clearly read as fin frills!)
    const frills = sampleBeadsAcross([sp], totalLen, c * 0.38, c * 0.32);
    for (const { pt, idx, u } of frills) {
      const ripple = Math.sin(now / 160 - idx * 0.95) * 0.16;
      const shim = Math.pow(0.5 + 0.5 * Math.sin(now / 180 - u * 6.5), 1.8);
      const frillCol = mixHex('#4EA68B', crestBright, shim * 0.78);
      for (const side of [-1, 1] as const) {
        const ang = Math.atan2(pt.ny * side, pt.nx * side) + side * (0.48 + ripple);
        const fx = pt.x + Math.cos(ang) * pt.r * 1.08;
        const fy = pt.y + Math.sin(ang) * pt.r * 1.08;
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.ellipse(fx, fy, pt.r * 0.62, pt.r * 0.34, ang, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = frillCol;
        ctx.beginPath();
        ctx.ellipse(fx, fy, pt.r * 0.48, pt.r * 0.25, ang, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Main dragon-serpent body envelope
    ctx.fillStyle = dark;
    traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = base;
    traceEnvelope(ctx, sp, 0, -c * 0.04, 1, c * 0.15, c);
    ctx.fill();

    // Signature FX 4: Shimmering iridescent scale gradient wave gliding down the spine
    const scaleBeads = sampleBeadsAcross([sp], totalLen, c * 0.18, c * 0.16);
    for (let k = scaleBeads.length - 1; k >= 0; k--) {
      const { pt, u } = scaleBeads[k];
      const shim = Math.pow(0.5 + 0.5 * Math.sin(now / 180 - u * 6.5), 2.0);
      ctx.fillStyle = mixHex(base, shimmer, shim * 0.78);
      ctx.beginPath();
      ctx.arc(pt.x - pt.r * 0.05, pt.y - pt.r * 0.08, pt.r * 0.80, 0, Math.PI * 2);
      ctx.fill();

      if (shim > 0.30) {
        ctx.fillStyle = rgba(crestBright, (shim - 0.30) * 0.90);
        ctx.beginPath();
        ctx.arc(pt.x - pt.r * 0.08, pt.y - pt.r * 0.14, pt.r * 0.44, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Head: Sleek sea-dragon / leviathan with dramatic flared ear/collar fin-frills & swept horns
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Dramatic flared 3-blade scalloped collar fin-frills (the signature sea-dragon silhouette!)
  const headShim = Math.pow(0.5 + 0.5 * Math.sin(now / 180), 1.8);
  const collarCol = mixHex('#50A88D', crestBright, headShim * 0.72);
  for (const side of [-1, 1] as const) {
    for (const [ang, len, w] of [
      [1.36, 0.54, 0.135],
      [1.82, 0.60, 0.140],
      [2.28, 0.50, 0.125],
    ] as const) {
      const a = side * ang;
      const cx = -c * 0.06 + Math.cos(a) * c * len * 0.62;
      const cy = Math.sin(a) * c * len * 0.62;
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.ellipse(cx, cy, c * len * 0.44, c * w * 1.22, a, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = collarCol;
      ctx.beginPath();
      ctx.ellipse(cx, cy, c * len * 0.37, c * w * 0.88, a, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sleek tapered sea-serpent snout (longer, narrower cheeks — dragon-like, not frog-like!)
  const traceSerpentHead = (ox: number, oy: number, sx: number, sy: number) => {
    ctx.beginPath();
    ctx.moveTo(ox + c * 0.52 * sx, oy);
    ctx.bezierCurveTo(ox + c * 0.42 * sx, oy + c * 0.25 * sy, ox + c * 0.12 * sx, oy + c * 0.38 * sy, ox - c * 0.18 * sx, oy + c * 0.38 * sy);
    ctx.quadraticCurveTo(ox - c * 0.38 * sx, oy + c * 0.32 * sy, ox - c * 0.36 * sx, oy);
    ctx.quadraticCurveTo(ox - c * 0.38 * sx, oy - c * 0.32 * sy, ox - c * 0.18 * sx, oy - c * 0.38 * sy);
    ctx.bezierCurveTo(ox + c * 0.12 * sx, oy - c * 0.38 * sy, ox + c * 0.42 * sx, oy - c * 0.25 * sy, ox + c * 0.52 * sx, oy);
    ctx.closePath();
  };

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  traceSerpentHead(c * 0.04, c * 0.055, 1, 1);
  ctx.fill();

  ctx.fillStyle = dark;
  traceSerpentHead(c * 0.04, 0, 1, 1);
  ctx.fill();

  ctx.fillStyle = base;
  traceSerpentHead(c * 0.02, -c * 0.025, 0.92, 0.91);
  ctx.fill();

  // Shimmering forehead crest ridge
  ctx.fillStyle = mixHex(mid, crestBright, headShim * 0.72);
  ctx.beginPath();
  ctx.ellipse(c * 0.02, -c * 0.02, c * 0.24, c * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  // Fierce dragon eyes
  for (const side of [-1, 1] as const) {
    drawCartoonEye(ctx, {
      ex: c * 0.15,
      ey: side * c * 0.18,
      side,
      r: c * 0.118,
      pupilX: c * 0.038,
      pupilY: 0,
      pupilR: c * 0.055,
      lidColor: dark,
      lidCover: 0.42,
      browSlant: 0.34,
      socketColor: '#0A241E',
      scleraColor: '#F3F7EC',
      pupilColor: '#0B241D',
      highlight: true,
    });
  }

  // Swept-back twin sea-dragon horns (sharp sleek silhouette)
  for (const side of [-1, 1] as const) {
    drawRoundedBarbel(
      ctx,
      [
        [-c * 0.02, side * c * 0.18],
        [-c * 0.24, side * c * 0.30],
        [-c * 0.48, side * c * 0.22],
      ],
      c * 0.082,
      c * 0.022,
      dark,
      undefined,
      c,
    );
    drawRoundedBarbel(
      ctx,
      [
        [-c * 0.02, side * c * 0.18],
        [-c * 0.24, side * c * 0.30],
        [-c * 0.47, side * c * 0.22],
      ],
      c * 0.050,
      c * 0.014,
      crestBright,
      undefined,
      c,
    );
  }

  ctx.restore();
}

function drawCandidate(
  ctx: CanvasRenderingContext2D,
  id: LegendaryId,
  centers: { x: number; y: number }[],
  c: number,
  now: number,
): void {
  const hx = centers[0].x;
  const hy = centers[0].y;
  const headAng = Math.atan2(centers[0].y - centers[1].y, centers[0].x - centers[1].x);
  const fdx = Math.cos(headAng);
  const fdy = Math.sin(headAng);
  const rawPts = centers.map((p) => ({ x: p.x, y: p.y }));
  rawPts[0] = { x: hx + fdx * c * 0.08, y: hy + fdy * c * 0.08 };

  switch (id) {
    case 'monarch':
      drawCatfishMonarch(ctx, [rawPts], hx, hy, headAng, c, now);
      break;
    case 'biolume':
      drawAbyssalBiolume(ctx, [rawPts], hx, hy, headAng, c, now);
      break;
    case 'fossil':
      drawFossilLeviathan(ctx, [rawPts], hx, hy, headAng, c, now);
      break;
    case 'leviathan':
      drawJadeLeviathan(ctx, [rawPts], hx, hy, headAng, c, now);
      break;
  }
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

function drawBigCanvas(cv: HTMLCanvasElement, id: LegendaryId, now: number): void {
  const W = 380;
  const H = 120;
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(2, 0, 0, 2, 0, 0);

  const c = 62;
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
    { x: 304, y: 61 },
    { x: 242, y: 61 },
    { x: 180, y: 61 },
    { x: 118, y: 61 },
    { x: 56, y: 61 },
  ];
  drawCandidate(ctx, id, centers, c, now);
}

function drawMiniFrameCanvas(cv: HTMLCanvasElement, id: LegendaryId, now: number): void {
  const W = 262;
  const H = 68;
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(2, 0, 0, 2, 0, 0);

  const c = 38;
  ctx.fillStyle = OCEAN_PALETTE.open;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = rgba(OCEAN_PALETTE.light, 0.07);
  ctx.lineWidth = 1;
  for (let gx = 20; gx < W; gx += c) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }

  const centers = [
    { x: 212, y: 34 },
    { x: 174, y: 34 },
    { x: 136, y: 34 },
    { x: 98, y: 34 },
    { x: 60, y: 34 },
  ];
  drawCandidate(ctx, id, centers, c, now);
}

interface FieldCache {
  bgCanvas: HTMLCanvasElement;
  centers: { x: number; y: number }[];
  fScale: number;
  sx: number;
  sy: number;
}

const fieldCaches: Record<'straight' | 'turning', FieldCache> = {
  straight: buildFieldBg('straight'),
  turning: buildFieldBg('turning'),
};

function buildFieldBg(pose: 'straight' | 'turning'): FieldCache {
  const cellPx = 40;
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

  const fScale = full.width / boardPx;
  const centers = game.snake.segs.map((s) => ({
    x: (s.x + 0.5) * cellPx,
    y: (s.y + 0.5) * cellPx,
  }));
  return {
    bgCanvas: full,
    centers,
    fScale,
    sx: 68,
    sy: pose === 'straight' ? 120 : 140,
  };
}

function drawFieldCanvas(cv: HTMLCanvasElement, id: LegendaryId, pose: 'straight' | 'turning', now: number): void {
  const W = 206;
  const H = 120;
  const cellPx = 40;
  const cache = fieldCaches[pose];
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.drawImage(
    cache.bgCanvas,
    cache.sx * cache.fScale,
    cache.sy * cache.fScale,
    W * cache.fScale,
    H * cache.fScale,
    0,
    0,
    W,
    H,
  );
  ctx.save();
  ctx.translate(-cache.sx, -cache.sy);
  drawCandidate(ctx, id, cache.centers, cellPx, now);
  ctx.restore();
}

function makeCanvas(W: number, H: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  cv.width = W * 2;
  cv.height = H * 2;
  return cv;
}

const params = new URLSearchParams(window.location.search);
const tParam = params.get('t');
const fixedT = tParam !== null ? Number(tParam) : null;
const liveAnim = params.get('live') === '1';

const frameInfo = document.getElementById('frame-info')!;
if (fixedT !== null) {
  frameInfo.textContent = `Frame t = ${fixedT} ms · Big (~120px) + 40px field + 3 FX frames`;
}

const lab = document.getElementById('lab')!;
const animatedSlots: {
  id: LegendaryId;
  big: HTMLCanvasElement;
  straight: HTMLCanvasElement;
  turning: HTMLCanvasElement;
}[] = [];

for (const v of CANDIDATES) {
  const card = document.createElement('div');
  card.className = 'variant-card';

  const label = document.createElement('div');
  label.className = 'variant-label';
  label.innerHTML = `<span class="title-wrap"><strong>${v.num} · ${v.name} («${v.ruName}»)</strong> <em>— ${v.desc}</em></span><span class="fx-tag">${v.fxTag}</span>`;

  const row = document.createElement('div');
  row.className = 'variant-row';

  const bigCol = document.createElement('div');
  bigCol.className = 'slot-col';
  bigCol.innerHTML = '<div class="slot-caption">Big · head + 4-cell body (~120 px)</div>';
  const bigSlot = document.createElement('div');
  bigSlot.className = 'slot';
  const bigCv = makeCanvas(380, 120);
  bigSlot.append(bigCv);
  bigCol.append(bigSlot);

  const strCol = document.createElement('div');
  strCol.className = 'slot-col';
  strCol.innerHTML = '<div class="slot-caption">Real field 40 px · straight</div>';
  const strSlot = document.createElement('div');
  strSlot.className = 'slot';
  const strCv = makeCanvas(206, 120);
  strSlot.append(strCv);
  strCol.append(strSlot);

  const trnCol = document.createElement('div');
  trnCol.className = 'slot-col';
  trnCol.innerHTML = '<div class="slot-caption">Real field 40 px · turning</div>';
  const trnSlot = document.createElement('div');
  trnSlot.className = 'slot';
  const trnCv = makeCanvas(206, 120);
  trnSlot.append(trnCv);
  trnCol.append(trnSlot);

  row.append(bigCol, strCol, trnCol);

  const framesRow = document.createElement('div');
  framesRow.className = 'frames-row';
  for (const ft of [0, 450, 900]) {
    const fCol = document.createElement('div');
    fCol.className = 'slot-col';
    fCol.innerHTML = `<div class="slot-caption">Effect frame · t = ${ft} ms</div>`;
    const fSlot = document.createElement('div');
    fSlot.className = 'slot';
    const fCv = makeCanvas(262, 68);
    drawMiniFrameCanvas(fCv, v.id, ft);
    fSlot.append(fCv);
    fCol.append(fSlot);
    framesRow.append(fCol);
  }

  card.append(label, row, framesRow);
  lab.append(card);

  animatedSlots.push({ id: v.id, big: bigCv, straight: strCv, turning: trnCv });
}

function renderAllAt(now: number): void {
  for (const s of animatedSlots) {
    drawBigCanvas(s.big, s.id, now);
    drawFieldCanvas(s.straight, s.id, 'straight', now);
    drawFieldCanvas(s.turning, s.id, 'turning', now);
  }
}

renderAllAt(fixedT ?? 0);

if (liveAnim && fixedT === null) {
  const tick = (t: number) => {
    renderAllAt(t);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
