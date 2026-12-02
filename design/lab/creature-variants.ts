import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { Game } from '../../src/core/game';
import { LEVELS } from '../../src/levels/campaign';
import { newTutView } from '../../src/render/oceanfx';
import { Renderer } from '../../src/render/renderer';
import { OCEAN_PALETTE, rgba } from '../../src/render/theme';

type VariantId = 'gulper' | 'dunkle' | 'lantern' | 'seadragon' | 'catfish' | 'sawpike';

interface VariantSpec {
  id: VariantId;
  num: number;
  name: string;
  label: string;
}

const VARIANTS: VariantSpec[] = [
  {
    id: 'gulper',
    num: 1,
    name: 'Abyssal Gulper',
    label: 'Sleek deep-sea eel: hinged underbite jaw, moonlit slit eyes, dorsal ribbon & forked whip-tail (dusk violet)',
  },
  {
    id: 'dunkle',
    num: 2,
    name: 'Basalt Dunkle',
    label: 'Primitive armored placoderm: faceted skull shields, hooded bone eyes, dorsal scutes & shark tail (slate-plum)',
  },
  {
    id: 'lantern',
    num: 3,
    name: 'Vesper Lantern',
    label: 'Nocturnal lanternfish: steep brow with moon-lilac lure, oblique slit eyes, flank photophores & crescent tail (indigo)',
  },
  {
    id: 'seadragon',
    num: 4,
    name: 'Tide Seadragon',
    label: 'Regal seahorse-dragon: fluted snout, swept coronet, leafy scalloped fins, ring bands & curled tail (dusty mauve)',
  },
  {
    id: 'catfish',
    num: 5,
    name: 'Silt Whisker',
    label: 'Gruff mud-catfish: wide flat shovel-head, hooded eyes, 4 S-curved barbels, marbled back & paddle tail (lavender-taupe)',
  },
  {
    id: 'sawpike',
    num: 6,
    name: 'Paleo Saw-Pike',
    label: 'Surgical needle-pike: serrated spear snout, diamond eyes, diagonal tiger bars & twin delta fins (periwinkle-slate)',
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
  waveAmpMul = 0.05,
): { sp: SpinePt[]; totalLen: number; headAng: number; neckBackAng: number } {
  const poly = smoothCurve(rawPts);
  let totalLen = 0;
  for (let k = 1; k < poly.length; k++) {
    totalLen += Math.hypot(poly[k].x - poly[k - 1].x, poly[k].y - poly[k - 1].y);
  }
  totalLen = Math.max(c * 1.4, totalLen);

  const headAng = Math.atan2(rawPts[0].y - rawPts[1].y, rawPts[0].x - rawPts[1].x);
  const step = Math.max(1.2, c * 0.05);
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
      const wave = Math.pow(u, 1.8) * Math.sin(1.2 - (s / c) * 1.1) * (c * waveAmpMul);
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
    // Allow smoother inner curve progression without pinching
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

function sampleAtU(sp: SpinePt[], u: number): SpinePt {
  const idx = Math.max(0, Math.min(sp.length - 1, Math.round(u * (sp.length - 1))));
  return sp[idx];
}

// ---------------------------------------------------------------------------
// 6 DISTINCT CREATURE RENDERERS (ITERATION 2)
// ---------------------------------------------------------------------------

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
  rawPts[0] = { x: hx + fdx * c * 0.14, y: hy + fdy * c * 0.14 };

  switch (id) {
    case 'gulper':
      drawGulper(ctx, rawPts, hx, hy, headAng, c, fieldW, fieldH);
      break;
    case 'dunkle':
      drawDunkle(ctx, rawPts, hx, hy, headAng, c, fieldW, fieldH);
      break;
    case 'lantern':
      drawLantern(ctx, rawPts, hx, hy, headAng, c, fieldW, fieldH);
      break;
    case 'seadragon':
      drawSeadragon(ctx, rawPts, hx, hy, headAng, c, fieldW, fieldH);
      break;
    case 'catfish':
      drawCatfish(ctx, rawPts, hx, hy, headAng, c, fieldW, fieldH);
      break;
    case 'sawpike':
      drawSawpike(ctx, rawPts, hx, hy, headAng, c, fieldW, fieldH);
      break;
  }
}

/**
 * 1. ABYSSAL GULPER — Sleek Deep-Sea Eel
 */
function drawGulper(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  fw: number,
  fh: number,
): void {
  const col = '#5E508E';
  const dark = '#312652';
  const hi = '#9283C9';
  const fin = '#7E6EB8';
  const eyeCol = '#EDE8FF';

  const { sp } = buildSpine(
    rawPts,
    c,
    (u) => {
      if (u < 0.18) return lerp(c * 0.25, c * 0.27, u / 0.18);
      return lerp(c * 0.27, c * 0.04, Math.pow((u - 0.18) / 0.82, 0.82));
    },
    0.072,
  );

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  traceEnvelope(ctx, sp, 0, c * 0.05, 1, 0, c);
  ctx.fill();

  // Continuous undulating dorsal ribbon fin along spine (clearer crest edge)
  ctx.fillStyle = rgba(fin, 0.78);
  ctx.beginPath();
  const ribStart = Math.floor(sp.length * 0.14);
  for (let k = ribStart; k < sp.length; k++) {
    const p = sp[k];
    const u = (k - ribStart) / Math.max(1, sp.length - 1 - ribStart);
    const ribW = c * 0.17 * Math.sin(u * Math.PI * 0.94) * (1 - u * 0.28);
    const rx = p.x - p.nx * (p.r * 0.65 + ribW);
    const ry = p.y - p.ny * (p.r * 0.65 + ribW);
    if (k === ribStart) ctx.moveTo(rx, ry);
    else ctx.lineTo(rx, ry);
  }
  for (let k = sp.length - 1; k >= ribStart; k--) {
    const p = sp[k];
    ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fill();

  // Forked swallowtail whip fin
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 4)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(-c * 0.06, 0);
  ctx.quadraticCurveTo(c * 0.24, -c * 0.18, c * 0.46, -c * 0.24);
  ctx.lineTo(c * 0.18, 0);
  ctx.lineTo(c * 0.46, c * 0.24);
  ctx.quadraticCurveTo(c * 0.24, c * 0.18, -c * 0.06, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Two-tone eel body
  ctx.save();
  traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
  ctx.clip();
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, fw, fh);
  ctx.fillStyle = col;
  traceEnvelope(ctx, sp, 0, 0, 1, c * 0.14, c);
  ctx.fill();

  // Subtle dark chevron rib bars
  ctx.strokeStyle = rgba(dark, 0.58);
  ctx.lineWidth = Math.max(1.4, c * 0.045);
  ctx.lineCap = 'round';
  for (const u of [0.24, 0.36, 0.48, 0.60, 0.72]) {
    const p = sampleAtU(sp, u);
    const tx = -p.ny;
    const ty = p.nx;
    ctx.beginPath();
    ctx.moveTo(p.x + p.nx * p.r * 0.85, p.y + p.ny * p.r * 0.85);
    ctx.lineTo(p.x - tx * p.r * 0.65, p.y - ty * p.r * 0.65);
    ctx.lineTo(p.x - p.nx * p.r * 0.85, p.y - p.ny * p.r * 0.85);
    ctx.stroke();
  }
  ctx.restore();

  // Head — Elongated lancet eel skull with flared cheek & clear pectoral fins
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Swept-back pectoral fins behind gill slits (larger & readable at 40px)
  ctx.fillStyle = fin;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(-c * 0.16, side * c * 0.22);
    ctx.quadraticCurveTo(-c * 0.30, side * c * 0.44, -c * 0.50, side * c * 0.30);
    ctx.lineTo(-c * 0.26, side * c * 0.16);
    ctx.closePath();
    ctx.fill();
  }

  // Hinged lower jaw silhouette
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(c * 0.57, 0);
  ctx.quadraticCurveTo(c * 0.46, c * 0.26, c * 0.02, c * 0.31);
  ctx.lineTo(-c * 0.19, c * 0.25);
  ctx.lineTo(-c * 0.19, -c * 0.25);
  ctx.lineTo(c * 0.02, -c * 0.31);
  ctx.quadraticCurveTo(c * 0.46, -c * 0.26, c * 0.57, 0);
  ctx.closePath();
  ctx.fill();

  // Main upper skull
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(c * 0.52, 0);
  ctx.quadraticCurveTo(c * 0.38, c * 0.22, 0, c * 0.28);
  ctx.lineTo(-c * 0.20, c * 0.23);
  ctx.lineTo(-c * 0.20, -c * 0.23);
  ctx.lineTo(0, -c * 0.28);
  ctx.quadraticCurveTo(c * 0.38, -c * 0.22, c * 0.52, 0);
  ctx.closePath();
  ctx.fill();

  // Dorsal crown ridge
  ctx.fillStyle = hi;
  ctx.beginPath();
  ctx.moveTo(c * 0.45, 0);
  ctx.quadraticCurveTo(c * 0.24, c * 0.09, -c * 0.15, c * 0.10);
  ctx.lineTo(-c * 0.15, -c * 0.10);
  ctx.quadraticCurveTo(c * 0.24, -c * 0.09, c * 0.45, 0);
  ctx.closePath();
  ctx.fill();

  // Deep gulper jaw slit + tiny pale fangs
  ctx.strokeStyle = '#18112B';
  ctx.lineWidth = Math.max(1.4, c * 0.036);
  ctx.beginPath();
  ctx.moveTo(c * 0.52, -c * 0.06);
  ctx.quadraticCurveTo(c * 0.32, c * 0.19, c * 0.04, c * 0.24);
  ctx.stroke();

  ctx.fillStyle = eyeCol;
  for (const fx of [0.43, 0.34]) {
    ctx.beginPath();
    ctx.moveTo(c * fx, c * 0.09);
    ctx.lineTo(c * (fx - 0.025), c * 0.15);
    ctx.lineTo(c * (fx - 0.05), c * 0.08);
    ctx.closePath();
    ctx.fill();
  }

  // 3 crisp gill slashes
  ctx.strokeStyle = '#18112B';
  ctx.lineWidth = Math.max(1.4, c * 0.034);
  for (const gx of [-0.07, -0.14, -0.21]) {
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(c * gx, side * c * 0.16);
      ctx.lineTo(c * (gx - 0.04), side * c * 0.25);
      ctx.stroke();
    }
  }

  // Narrow glowing slit eyes
  ctx.fillStyle = eyeCol;
  for (const side of [-1, 1] as const) {
    ctx.save();
    ctx.translate(c * 0.27, side * c * 0.115);
    ctx.rotate(side * -0.22);
    ctx.beginPath();
    ctx.moveTo(-c * 0.09, 0);
    ctx.quadraticCurveTo(0, -c * 0.032, c * 0.09, 0);
    ctx.quadraticCurveTo(0, c * 0.032, -c * 0.09, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * 2. BASALT DUNKLE — Primitive Armored Placoderm Fish
 */
function drawDunkle(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  fw: number,
  fh: number,
): void {
  const col = '#655B7A';
  const dark = '#362F47';
  const hi = '#9D92B8';
  const plate = '#7C7196';
  const eyeCol = '#EAE1C8';

  const { sp } = buildSpine(
    rawPts,
    c,
    (u) => {
      if (u < 0.25) return lerp(c * 0.34, c * 0.30, u / 0.25);
      return lerp(c * 0.30, c * 0.085, Math.pow((u - 0.25) / 0.75, 0.88));
    },
    0.028,
  );

  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  traceEnvelope(ctx, sp, 0, c * 0.055, 1, 0, c);
  ctx.fill();

  // Swept asymmetrical heterocercal shark/placoderm tail
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 4)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.fillStyle = plate;
  ctx.beginPath();
  ctx.moveTo(-c * 0.08, -c * 0.06);
  ctx.quadraticCurveTo(c * 0.22, -c * 0.24, c * 0.56, -c * 0.30);
  ctx.lineTo(c * 0.26, -c * 0.03);
  ctx.lineTo(c * 0.24, c * 0.16);
  ctx.lineTo(-c * 0.06, c * 0.07);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-c * 0.04, 0);
  ctx.lineTo(c * 0.48, -c * 0.25);
  ctx.lineTo(c * 0.20, -c * 0.04);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Body silhouette + clipped articulated armored carapace bands
  ctx.save();
  traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
  ctx.clip();
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, fw, fh);
  ctx.fillStyle = col;
  traceEnvelope(ctx, sp, 0, 0, 1, c * 0.16, c);
  ctx.fill();

  // Articulated overlapping armor bands (clipped cleanly inside the body)
  for (const u of [0.22, 0.34, 0.46, 0.58, 0.70, 0.82]) {
    const p = sampleAtU(sp, u);
    const ang = Math.atan2(p.ny, p.nx) - Math.PI / 2;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ang);
    const pw = p.r * 1.15;
    const pl = c * 0.13;
    ctx.fillStyle = plate;
    ctx.beginPath();
    ctx.moveTo(pl, 0);
    ctx.lineTo(0, pw);
    ctx.lineTo(-pl * 0.7, pw);
    ctx.lineTo(-pl * 0.25, 0);
    ctx.lineTo(-pl * 0.7, -pw);
    ctx.lineTo(0, -pw);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.moveTo(pl * 0.75, 0);
    ctx.lineTo(0, pw * 0.44);
    ctx.lineTo(-pl * 0.22, 0);
    ctx.lineTo(0, -pw * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Head — Broad faceted hexagonal placoderm armor skull
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Swept rigid bony pectoral fins behind the collar
  ctx.fillStyle = plate;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(-c * 0.14, side * c * 0.26);
    ctx.lineTo(-c * 0.26, side * c * 0.54);
    ctx.lineTo(-c * 0.48, side * c * 0.36);
    ctx.lineTo(-c * 0.28, side * c * 0.18);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.moveTo(-c * 0.18, side * c * 0.28);
    ctx.lineTo(-c * 0.26, side * c * 0.49);
    ctx.lineTo(-c * 0.34, side * c * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = plate;
  }

  // Dark underbite jaw armor
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(c * 0.46, -c * 0.18);
  ctx.lineTo(c * 0.50, 0);
  ctx.lineTo(c * 0.46, c * 0.18);
  ctx.lineTo(c * 0.20, c * 0.40);
  ctx.lineTo(-c * 0.22, c * 0.38);
  ctx.lineTo(-c * 0.28, 0);
  ctx.lineTo(-c * 0.22, -c * 0.38);
  ctx.lineTo(c * 0.20, -c * 0.40);
  ctx.closePath();
  ctx.fill();

  // Main faceted skull plate
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(c * 0.42, -c * 0.16);
  ctx.lineTo(c * 0.45, 0);
  ctx.lineTo(c * 0.42, c * 0.16);
  ctx.lineTo(c * 0.16, c * 0.37);
  ctx.lineTo(-c * 0.18, c * 0.35);
  ctx.lineTo(-c * 0.24, 0);
  ctx.lineTo(-c * 0.18, -c * 0.35);
  ctx.lineTo(c * 0.16, -c * 0.37);
  ctx.closePath();
  ctx.fill();

  // Crown beveled shield
  ctx.fillStyle = hi;
  ctx.beginPath();
  ctx.moveTo(c * 0.36, 0);
  ctx.lineTo(c * 0.14, c * 0.19);
  ctx.lineTo(-c * 0.16, c * 0.22);
  ctx.lineTo(-c * 0.22, 0);
  ctx.lineTo(-c * 0.16, -c * 0.22);
  ctx.lineTo(c * 0.14, -c * 0.19);
  ctx.closePath();
  ctx.fill();

  // Crisp armored gill plate seam
  ctx.strokeStyle = '#1D1829';
  ctx.lineWidth = Math.max(1.5, c * 0.038);
  ctx.beginPath();
  ctx.moveTo(-c * 0.08, -c * 0.34);
  ctx.lineTo(-c * 0.20, 0);
  ctx.lineTo(-c * 0.08, c * 0.34);
  ctx.stroke();

  // Stern bony jaw crease across front snout (not a button dot)
  ctx.strokeStyle = '#1D1829';
  ctx.lineWidth = Math.max(1.5, c * 0.036);
  ctx.beginPath();
  ctx.moveTo(c * 0.40, -c * 0.16);
  ctx.lineTo(c * 0.46, 0);
  ctx.lineTo(c * 0.40, c * 0.16);
  ctx.stroke();

  // Heavy-lidded angular bone-cream eyes
  for (const side of [-1, 1] as const) {
    const ex = c * 0.16;
    const ey = side * c * 0.24;
    ctx.fillStyle = '#1D1829';
    ctx.beginPath();
    ctx.ellipse(ex, ey, c * 0.095, c * 0.068, side * -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = eyeCol;
    ctx.beginPath();
    ctx.ellipse(ex, ey, c * 0.075, c * 0.048, side * -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1D1829';
    ctx.beginPath();
    ctx.ellipse(ex + c * 0.015, ey, c * 0.022, c * 0.042, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(ex - c * 0.11, ey - side * c * 0.01);
    ctx.lineTo(ex + c * 0.10, ey - side * c * 0.04);
    ctx.lineTo(ex + c * 0.07, ey - side * c * 0.11);
    ctx.lineTo(ex - c * 0.09, ey - side * c * 0.10);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 3. VESPER LANTERN — Nocturnal Lanternfish / Angler-Tadpole
 */
function drawLantern(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  fw: number,
  fh: number,
): void {
  const col = '#4A4E8C';
  const dark = '#252752';
  const hi = '#7F84CA';
  const lureCol = '#ECE7FF';
  const eyeCol = '#DCE6FF';

  const { sp } = buildSpine(
    rawPts,
    c,
    (u) => {
      if (u < 0.22) return lerp(c * 0.34, c * 0.35, Math.sin((u / 0.22) * Math.PI * 0.5));
      return lerp(c * 0.35, c * 0.06, Math.pow((u - 0.22) / 0.78, 0.85));
    },
    0.052,
  );

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  traceEnvelope(ctx, sp, 0, c * 0.05, 1, 0, c);
  ctx.fill();

  // Crescent moon-tail fin with pale luminous tips
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 4)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.fillStyle = rgba(hi, 0.88);
  ctx.beginPath();
  ctx.moveTo(-c * 0.06, 0);
  ctx.quadraticCurveTo(c * 0.10, -c * 0.26, c * 0.42, -c * 0.30);
  ctx.quadraticCurveTo(c * 0.18, 0, c * 0.42, c * 0.30);
  ctx.quadraticCurveTo(c * 0.10, c * 0.26, -c * 0.06, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = rgba(lureCol, 0.80);
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.arc(c * 0.38, side * c * 0.27, c * 0.036, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Body
  ctx.save();
  traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
  ctx.clip();
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, fw, fh);
  ctx.fillStyle = col;
  traceEnvelope(ctx, sp, 0, 0, 1, c * 0.17, c);
  ctx.fill();
  ctx.restore();

  // Row of glowing photophore dots along the flank
  for (const u of [0.24, 0.34, 0.44, 0.54, 0.64, 0.74, 0.84]) {
    const p = sampleAtU(sp, u);
    for (const side of [-1, 1] as const) {
      const px = p.x + p.nx * p.r * 0.56 * side;
      const py = p.y + p.ny * p.r * 0.56 * side;
      ctx.fillStyle = rgba(lureCol, 0.28);
      ctx.beginPath();
      ctx.arc(px, py, c * 0.052, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lureCol;
      ctx.beginPath();
      ctx.arc(px, py, c * 0.025, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Head — Steeply domed blunt lanternfish head + taut forward lure
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Scalloped wing-like pectoral fins with crisp leading edge
  ctx.fillStyle = rgba(hi, 0.78);
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(-c * 0.14, side * c * 0.26);
    ctx.quadraticCurveTo(-c * 0.22, side * c * 0.54, -c * 0.45, side * c * 0.42);
    ctx.lineTo(-c * 0.35, side * c * 0.32);
    ctx.lineTo(-c * 0.42, side * c * 0.25);
    ctx.lineTo(-c * 0.24, side * c * 0.19);
    ctx.closePath();
    ctx.fill();
  }

  // Lower jaw shadow
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(c * 0.06, 0, c * 0.41, c * 0.37, 0, 0, Math.PI * 2);
  ctx.fill();

  // Domed main cranium
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(c * 0.42, 0);
  ctx.quadraticCurveTo(c * 0.38, c * 0.34, c * 0.04, c * 0.36);
  ctx.quadraticCurveTo(-c * 0.24, c * 0.32, -c * 0.24, 0);
  ctx.quadraticCurveTo(-c * 0.24, -c * 0.32, c * 0.04, -c * 0.36);
  ctx.quadraticCurveTo(c * 0.38, -c * 0.34, c * 0.42, 0);
  ctx.closePath();
  ctx.fill();

  // Top forehead cap
  ctx.fillStyle = hi;
  ctx.beginPath();
  ctx.ellipse(c * 0.04, 0, c * 0.22, c * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crescent mouth + tiny lower fangs
  ctx.strokeStyle = '#141530';
  ctx.lineWidth = Math.max(1.5, c * 0.036);
  ctx.beginPath();
  ctx.arc(c * 0.23, 0, c * 0.19, -0.78, 0.78);
  ctx.stroke();

  ctx.fillStyle = lureCol;
  for (const ty of [-0.085, 0, 0.085]) {
    ctx.beginPath();
    ctx.moveTo(c * 0.41, c * ty - c * 0.016);
    ctx.lineTo(c * 0.37, c * ty);
    ctx.lineTo(c * 0.41, c * ty + c * 0.016);
    ctx.closePath();
    ctx.fill();
  }

  // Sleek oblique deep-sea eyes (NOT round/cute!)
  for (const side of [-1, 1] as const) {
    const ex = c * 0.16;
    const ey = side * c * 0.22;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(side * -0.34);

    // Dark socket
    ctx.fillStyle = '#141530';
    ctx.beginPath();
    ctx.ellipse(0, 0, c * 0.115, c * 0.072, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pale ice-lavender lens
    ctx.fillStyle = eyeCol;
    ctx.beginPath();
    ctx.ellipse(0, 0, c * 0.095, c * 0.052, 0, 0, Math.PI * 2);
    ctx.fill();

    // Vertical needle pupil
    ctx.fillStyle = '#141530';
    ctx.beginPath();
    ctx.ellipse(c * 0.015, 0, c * 0.022, c * 0.044, 0, 0, Math.PI * 2);
    ctx.fill();

    // Heavy flat inner brow shadow
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(-c * 0.11, -side * c * 0.01);
    ctx.lineTo(c * 0.11, -side * c * 0.02);
    ctx.lineTo(c * 0.09, -side * c * 0.09);
    ctx.lineTo(-c * 0.09, -side * c * 0.09);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Forward arched illicium lure stalk + glowing pale moon-lilac orb (compact so it stays inside cell)
  ctx.strokeStyle = hi;
  ctx.lineWidth = Math.max(1.5, c * 0.030);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c * 0.04, 0);
  ctx.quadraticCurveTo(c * 0.28, -c * 0.13, c * 0.52, -c * 0.01);
  ctx.stroke();

  ctx.fillStyle = rgba(lureCol, 0.24);
  ctx.beginPath();
  ctx.arc(c * 0.53, -c * 0.01, c * 0.115, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = lureCol;
  ctx.beginPath();
  ctx.arc(c * 0.53, -c * 0.01, c * 0.052, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * 4. TIDE SEADRAGON — Regal Leafy Seahorse-Dragon (no googly eyes!)
 */
function drawSeadragon(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  fw: number,
  fh: number,
): void {
  const col = '#7A5B87';
  const dark = '#452E52';
  const hi = '#B38FC2';
  const frill = '#9D77B0';
  const eyeCol = '#ECE3DC';

  const { sp } = buildSpine(
    rawPts,
    c,
    (u) => {
      if (u < 0.18) return lerp(c * 0.19, c * 0.29, u / 0.18);
      if (u < 0.42) return lerp(c * 0.29, c * 0.30, (u - 0.18) / 0.24);
      return lerp(c * 0.30, c * 0.055, Math.pow((u - 0.42) / 0.58, 0.85));
    },
    0.045,
  );

  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  traceEnvelope(ctx, sp, 0, c * 0.05, 1, 0, c);
  ctx.fill();

  // Flowing swept-back leafy sea-dragon fins along the body
  for (const [u, side, size] of [
    [0.24, -1, 0.34],
    [0.24, 1, 0.34],
    [0.54, -1, 0.28],
    [0.54, 1, 0.28],
  ] as const) {
    const p = sampleAtU(sp, u);
    const ang = Math.atan2(p.ny, p.nx) - Math.PI / 2;
    ctx.save();
    ctx.translate(p.x + side * p.nx * p.r * 0.62, p.y + side * p.ny * p.r * 0.62);
    ctx.rotate(ang);
    ctx.fillStyle = rgba(frill, 0.90);
    ctx.beginPath();
    ctx.moveTo(c * 0.04, 0);
    ctx.quadraticCurveTo(-c * 0.08, side * c * size, -c * 0.34, side * c * size * 0.92);
    ctx.quadraticCurveTo(-c * 0.24, side * c * size * 0.56, -c * 0.38, side * c * size * 0.48);
    ctx.quadraticCurveTo(-c * 0.22, side * c * size * 0.24, -c * 0.30, side * c * size * 0.14);
    ctx.lineTo(-c * 0.16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Prehensile curled spiral seahorse tail
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 4)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.strokeStyle = col;
  ctx.lineWidth = Math.max(2, c * 0.082);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-c * 0.04, 0);
  ctx.bezierCurveTo(c * 0.22, 0, c * 0.32, -c * 0.24, c * 0.12, -c * 0.26);
  ctx.bezierCurveTo(0, -c * 0.26, -c * 0.02, -c * 0.13, c * 0.09, -c * 0.14);
  ctx.stroke();
  ctx.restore();

  // Body
  ctx.save();
  traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
  ctx.clip();
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, fw, fh);
  ctx.fillStyle = col;
  traceEnvelope(ctx, sp, 0, 0, 1, c * 0.14, c);
  ctx.fill();

  // Seahorse armored ring bands
  ctx.strokeStyle = rgba(hi, 0.44);
  ctx.lineWidth = Math.max(1.4, c * 0.038);
  for (const u of [0.22, 0.32, 0.42, 0.52, 0.62, 0.72, 0.82]) {
    const p = sampleAtU(sp, u);
    ctx.beginPath();
    ctx.moveTo(p.x + p.nx * p.r * 1.1, p.y + p.ny * p.r * 1.1);
    ctx.lineTo(p.x - p.nx * p.r * 1.1, p.y - p.ny * p.r * 1.1);
    ctx.stroke();
  }
  ctx.restore();

  // Head — Fluted seahorse snout + swept regal coronet + calm almond eyes
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Swept-back regal fluted crest behind skull (sleek horn-spines, not a jester hat)
  ctx.fillStyle = frill;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(-c * 0.02, side * c * 0.19);
    ctx.quadraticCurveTo(-c * 0.20, side * c * 0.38, -c * 0.38, side * c * 0.28);
    ctx.lineTo(-c * 0.22, side * c * 0.14);
    ctx.closePath();
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(-c * 0.08, -c * 0.08);
  ctx.lineTo(-c * 0.40, 0);
  ctx.lineTo(-c * 0.08, c * 0.08);
  ctx.closePath();
  ctx.fill();

  // Main head + slender fluted snout
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(c * 0.62, -c * 0.075);
  ctx.lineTo(c * 0.64, c * 0.075);
  ctx.lineTo(c * 0.24, c * 0.13);
  ctx.quadraticCurveTo(c * 0.12, c * 0.32, -c * 0.15, c * 0.27);
  ctx.lineTo(-c * 0.22, 0);
  ctx.lineTo(-c * 0.15, -c * 0.27);
  ctx.quadraticCurveTo(c * 0.12, -c * 0.32, c * 0.24, -c * 0.13);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(c * 0.60, -c * 0.058);
  ctx.lineTo(c * 0.62, c * 0.058);
  ctx.lineTo(c * 0.22, c * 0.11);
  ctx.quadraticCurveTo(c * 0.10, c * 0.28, -c * 0.15, c * 0.24);
  ctx.lineTo(-c * 0.20, 0);
  ctx.lineTo(-c * 0.15, -c * 0.24);
  ctx.quadraticCurveTo(c * 0.10, -c * 0.28, c * 0.22, -c * 0.11);
  ctx.closePath();
  ctx.fill();

  // Snout ridge highlight
  ctx.fillStyle = hi;
  ctx.beginPath();
  ctx.moveTo(c * 0.56, 0);
  ctx.lineTo(c * 0.16, c * 0.065);
  ctx.lineTo(-c * 0.12, c * 0.11);
  ctx.lineTo(-c * 0.12, -c * 0.11);
  ctx.lineTo(c * 0.16, -c * 0.065);
  ctx.closePath();
  ctx.fill();

  // Flared tubular mouth tip
  ctx.fillStyle = '#241430';
  ctx.beginPath();
  ctx.ellipse(c * 0.62, 0, c * 0.028, c * 0.072, 0, 0, Math.PI * 2);
  ctx.fill();

  // Calm regal half-hooded almond eyes (zero googly effect!)
  for (const side of [-1, 1] as const) {
    const ex = c * 0.07;
    const ey = side * c * 0.19;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(side * -0.18);

    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(0, 0, c * 0.095, c * 0.062, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = eyeCol;
    ctx.beginPath();
    ctx.ellipse(0, 0, c * 0.074, c * 0.042, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1E1329';
    ctx.beginPath();
    ctx.ellipse(c * 0.015, 0, c * 0.032, c * 0.032, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bony upper brow lid
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(-c * 0.095, -side * c * 0.01);
    ctx.lineTo(c * 0.095, -side * c * 0.01);
    ctx.lineTo(c * 0.08, -side * c * 0.07);
    ctx.lineTo(-c * 0.08, -side * c * 0.07);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * 5. SILT WHISKER — Gruff Mud-Catfish with Barbels
 */
function drawCatfish(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  fw: number,
  fh: number,
): void {
  const col = '#6D618C';
  const dark = '#3C3454';
  const hi = '#A194C2';
  const mottle = '#4D4369';
  const fin = '#897CB0';
  const eyeCol = '#E5DEC7';

  const { sp, neckBackAng } = buildSpine(
    rawPts,
    c,
    (u) => {
      if (u < 0.25) return lerp(c * 0.34, c * 0.37, u / 0.25);
      return lerp(c * 0.37, c * 0.10, Math.pow((u - 0.25) / 0.75, 0.85));
    },
    0.048,
  );

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  traceEnvelope(ctx, sp, 0, c * 0.05, 1, 0, c);
  ctx.fill();

  // Broad rounded paddle tail fin
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 4)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.fillStyle = rgba(fin, 0.88);
  ctx.beginPath();
  ctx.moveTo(-c * 0.08, -c * 0.08);
  ctx.quadraticCurveTo(c * 0.14, -c * 0.26, c * 0.44, -c * 0.21);
  ctx.quadraticCurveTo(c * 0.56, 0, c * 0.44, c * 0.21);
  ctx.quadraticCurveTo(c * 0.14, c * 0.26, -c * 0.08, c * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Body
  ctx.save();
  traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
  ctx.clip();
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, fw, fh);
  ctx.fillStyle = col;
  traceEnvelope(ctx, sp, 0, 0, 1, c * 0.15, c);
  ctx.fill();

  // Organic varied marbled mud-blotches + subtle lateral line
  ctx.fillStyle = mottle;
  for (const [u, side, rx, ry] of [
    [0.25, -0.42, 0.14, 0.08],
    [0.37, 0.48, 0.18, 0.10],
    [0.49, -0.30, 0.11, 0.07],
    [0.60, 0.38, 0.15, 0.08],
    [0.73, -0.35, 0.12, 0.06],
    [0.82, 0.25, 0.09, 0.05],
  ] as const) {
    const p = sampleAtU(sp, u);
    ctx.beginPath();
    ctx.ellipse(
      p.x + p.nx * p.r * side,
      p.y + p.ny * p.r * side,
      c * rx,
      c * ry,
      Math.atan2(p.ny, p.nx) + side * 0.2,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  ctx.strokeStyle = rgba(hi, 0.40);
  ctx.lineWidth = Math.max(1.2, c * 0.026);
  ctx.beginPath();
  sp.forEach((p, k) => {
    if (k === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  ctx.restore();

  // Pelvic stabilizer fins mid-body
  const pelv = sampleAtU(sp, 0.44);
  const pang = Math.atan2(pelv.ny, pelv.nx) - Math.PI / 2;
  ctx.save();
  ctx.translate(pelv.x, pelv.y);
  ctx.rotate(pang);
  ctx.fillStyle = rgba(fin, 0.80);
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(-c * 0.04, side * (pelv.r + c * 0.08), c * 0.13, c * 0.065, side * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  let relBack = neckBackAng - (headAng + Math.PI);
  while (relBack > Math.PI) relBack -= Math.PI * 2;
  while (relBack < -Math.PI) relBack += Math.PI * 2;

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Sweeping catfish barbels (curving outward from cheeks, then trailing back)
  const drawBarbel = (rx: number, ry: number, side: -1 | 1, len: number, outSpread: number, sweepBack: number, w0: number) => {
    ctx.fillStyle = fin;
    const steps = 14;
    const left: { x: number; y: number }[] = [];
    const right: { x: number; y: number }[] = [];
    let cx = rx;
    let cy = ry;
    const sl = (len * c) / steps;
    let tipX = cx;
    let tipY = cy;
    for (let k = 0; k <= steps; k++) {
      const u = k / steps;
      const startAng = side * outSpread;
      const endAng = Math.PI - side * sweepBack + relBack * 0.45;
      let diff = endAng - startAng;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const ang = startAng + diff * Math.pow(u, 0.72);
      const tx = Math.cos(ang);
      const ty = Math.sin(ang);
      const nx = -ty;
      const ny = tx;
      if (k > 0) {
        cx += tx * sl;
        cy += ty * sl;
      }
      const w = Math.max(0.6, w0 * c * Math.pow(1 - u, 0.82));
      left.push({ x: cx + nx * w, y: cy + ny * w });
      right.push({ x: cx - nx * w, y: cy - ny * w });
      if (k === steps) {
        tipX = cx;
        tipY = cy;
      }
    }
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let k = 1; k < left.length; k++) ctx.lineTo(left[k].x, left[k].y);
    ctx.lineTo(tipX, tipY);
    for (let k = right.length - 1; k >= 0; k--) ctx.lineTo(right[k].x, right[k].y);
    ctx.closePath();
    ctx.fill();
  };

  for (const side of [-1, 1] as const) {
    drawBarbel(c * 0.25, side * c * 0.33, side, 0.78, 1.38, 0.22, 0.036);
    drawBarbel(c * 0.39, side * c * 0.20, side, 0.44, 0.82, 0.65, 0.025);
  }

  // Broad fleshy paddle pectoral fins
  ctx.fillStyle = rgba(fin, 0.86);
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(-c * 0.18, side * c * 0.37, c * 0.22, c * 0.11, side * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  // Broad shovel catfish head
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(c * 0.44, -c * 0.22);
  ctx.quadraticCurveTo(c * 0.50, 0, c * 0.44, c * 0.22);
  ctx.quadraticCurveTo(c * 0.18, c * 0.44, -c * 0.18, c * 0.39);
  ctx.lineTo(-c * 0.24, 0);
  ctx.lineTo(-c * 0.18, -c * 0.39);
  ctx.quadraticCurveTo(c * 0.18, -c * 0.44, c * 0.44, -c * 0.22);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(c * 0.39, -c * 0.20);
  ctx.quadraticCurveTo(c * 0.44, 0, c * 0.39, c * 0.20);
  ctx.quadraticCurveTo(c * 0.16, c * 0.40, -c * 0.18, c * 0.36);
  ctx.lineTo(-c * 0.23, 0);
  ctx.lineTo(-c * 0.18, -c * 0.36);
  ctx.quadraticCurveTo(c * 0.16, -c * 0.40, c * 0.39, -c * 0.20);
  ctx.closePath();
  ctx.fill();

  // Wide flat forehead plate
  ctx.fillStyle = hi;
  ctx.beginPath();
  ctx.ellipse(c * 0.06, 0, c * 0.22, c * 0.19, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gruff flat mouth crease (subtle underbite line, not a dark D-hole)
  ctx.strokeStyle = '#191429';
  ctx.lineWidth = Math.max(1.5, c * 0.036);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c * 0.42, -c * 0.20);
  ctx.quadraticCurveTo(c * 0.47, 0, c * 0.42, c * 0.20);
  ctx.stroke();

  // Wide-set grumpy half-lidded eyes
  for (const side of [-1, 1] as const) {
    const ex = c * 0.16;
    const ey = side * c * 0.27;
    ctx.fillStyle = '#191429';
    ctx.beginPath();
    ctx.arc(ex, ey, c * 0.080, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = eyeCol;
    ctx.beginPath();
    ctx.arc(ex, ey, c * 0.062, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#191429';
    ctx.beginPath();
    ctx.arc(ex + c * 0.014, ey, c * 0.030, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(ex - c * 0.09, ey - side * c * 0.01);
    ctx.lineTo(ex + c * 0.09, ey - side * c * 0.02);
    ctx.lineTo(ex + c * 0.09, ey - side * c * 0.10);
    ctx.lineTo(ex - c * 0.09, ey - side * c * 0.10);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 6. PALEO SAW-PIKE — Streamlined Needle-Pike / Gar Predator
 */
function drawSawpike(
  ctx: CanvasRenderingContext2D,
  rawPts: { x: number; y: number }[],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  fw: number,
  fh: number,
): void {
  const col = '#566494';
  const dark = '#2E385C';
  const hi = '#8E9DD4';
  const stripe = '#3A4670';
  const eyeCol = '#ECE6D8';

  const { sp } = buildSpine(
    rawPts,
    c,
    (u) => {
      if (u < 0.28) return lerp(c * 0.25, c * 0.28, u / 0.28);
      return lerp(c * 0.28, c * 0.06, Math.pow((u - 0.28) / 0.72, 0.92));
    },
    0.04,
  );

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  traceEnvelope(ctx, sp, 0, c * 0.05, 1, 0, c);
  ctx.fill();

  // Rear-set twin delta stabilizing fins (swept back cleanly)
  for (const [u, size] of [
    [0.39, 0.31],
    [0.76, 0.24],
  ] as const) {
    const p = sampleAtU(sp, u);
    const ang = Math.atan2(p.ny, p.nx) - Math.PI / 2;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ang);
    ctx.fillStyle = hi;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(c * 0.04, side * p.r * 0.62);
      ctx.lineTo(-c * 0.28, side * (p.r * 0.62 + c * size));
      ctx.lineTo(-c * 0.18, side * p.r * 0.52);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Deeply forked V-swallowtail fin
  const tail = sp[sp.length - 1];
  const prev = sp[Math.max(0, sp.length - 4)];
  const tang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tang);
  ctx.fillStyle = hi;
  ctx.beginPath();
  ctx.moveTo(-c * 0.06, 0);
  ctx.lineTo(c * 0.44, -c * 0.26);
  ctx.lineTo(c * 0.20, 0);
  ctx.lineTo(c * 0.44, c * 0.26);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Body
  ctx.save();
  traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
  ctx.clip();
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, fw, fh);
  ctx.fillStyle = col;
  traceEnvelope(ctx, sp, 0, 0, 1, c * 0.14, c);
  ctx.fill();

  // Bold diagonal tiger-bar stripes angled backward
  ctx.strokeStyle = stripe;
  ctx.lineWidth = Math.max(2, c * 0.065);
  ctx.lineCap = 'round';
  for (const u of [0.22, 0.34, 0.46, 0.58, 0.70, 0.82]) {
    const p = sampleAtU(sp, u);
    const tx = -p.ny;
    const ty = p.nx;
    ctx.beginPath();
    ctx.moveTo(p.x + p.nx * p.r * 0.95 + tx * c * 0.06, p.y + p.ny * p.r * 0.95 + ty * c * 0.06);
    ctx.lineTo(p.x - tx * p.r * 0.85, p.y - ty * p.r * 0.85);
    ctx.lineTo(p.x - p.nx * p.r * 0.95 + tx * c * 0.06, p.y - p.ny * p.r * 0.95 + ty * c * 0.06);
    ctx.stroke();
  }
  ctx.restore();

  // Head — Long spear needle-snout + pectoral fins + diamond predator eyes
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);

  // Small sharp pectoral fins just behind gill cover
  ctx.fillStyle = hi;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(-c * 0.12, side * c * 0.22);
    ctx.lineTo(-c * 0.34, side * c * 0.40);
    ctx.lineTo(-c * 0.26, side * c * 0.18);
    ctx.closePath();
    ctx.fill();
  }

  // Lower jaw edge
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(c * 0.70, 0);
  ctx.lineTo(c * 0.22, c * 0.16);
  ctx.lineTo(-c * 0.06, c * 0.29);
  ctx.lineTo(-c * 0.22, c * 0.24);
  ctx.lineTo(-c * 0.22, -c * 0.24);
  ctx.lineTo(-c * 0.06, -c * 0.29);
  ctx.lineTo(c * 0.22, -c * 0.16);
  ctx.closePath();
  ctx.fill();

  // Main upper spear skull
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(c * 0.66, 0);
  ctx.lineTo(c * 0.20, c * 0.13);
  ctx.lineTo(-c * 0.06, c * 0.26);
  ctx.lineTo(-c * 0.22, c * 0.21);
  ctx.lineTo(-c * 0.22, -c * 0.21);
  ctx.lineTo(-c * 0.06, -c * 0.26);
  ctx.lineTo(c * 0.20, -c * 0.13);
  ctx.closePath();
  ctx.fill();

  // Razor ridge highlight down the spear snout
  ctx.fillStyle = hi;
  ctx.beginPath();
  ctx.moveTo(c * 0.62, 0);
  ctx.lineTo(c * 0.10, c * 0.065);
  ctx.lineTo(-c * 0.18, c * 0.105);
  ctx.lineTo(-c * 0.18, -c * 0.105);
  ctx.lineTo(c * 0.10, -c * 0.065);
  ctx.closePath();
  ctx.fill();

  // Subtle integrated saw-tooth serrations tucked along jaw seam
  ctx.fillStyle = eyeCol;
  for (const sx of [0.52, 0.42, 0.32]) {
    for (const side of [-1, 1] as const) {
      const sy = side * lerp(0.032, 0.105, (0.66 - sx) / 0.46);
      ctx.beginPath();
      ctx.moveTo(c * sx, c * (sy - side * 0.01));
      ctx.lineTo(c * (sx - 0.022), c * (sy + side * 0.026));
      ctx.lineTo(c * (sx - 0.044), c * (sy - side * 0.01));
      ctx.closePath();
      ctx.fill();
    }
  }

  // Swept gill operculum line
  ctx.strokeStyle = '#181E33';
  ctx.lineWidth = Math.max(1.5, c * 0.036);
  ctx.beginPath();
  ctx.moveTo(-c * 0.10, -c * 0.24);
  ctx.lineTo(-c * 0.20, 0);
  ctx.lineTo(-c * 0.10, c * 0.24);
  ctx.stroke();

  // Sharp angled diamond predator eyes
  for (const side of [-1, 1] as const) {
    const ex = c * 0.06;
    const ey = side * c * 0.15;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(side * -0.18);
    ctx.fillStyle = '#181E33';
    ctx.beginPath();
    ctx.moveTo(c * 0.095, 0);
    ctx.lineTo(0, c * 0.058);
    ctx.lineTo(-c * 0.085, 0);
    ctx.lineTo(0, -c * 0.058);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = eyeCol;
    ctx.beginPath();
    ctx.moveTo(c * 0.078, 0);
    ctx.lineTo(0, c * 0.044);
    ctx.lineTo(-c * 0.070, 0);
    ctx.lineTo(0, -c * 0.044);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#181E33';
    ctx.beginPath();
    ctx.ellipse(c * 0.01, 0, c * 0.045, c * 0.016, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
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

  // Align cleanly to grid boundaries so numbers aren't clipped awkwardly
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
