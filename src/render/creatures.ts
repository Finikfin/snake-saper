import { mix, rgba } from './theme';

export type CreatureVariant = 'catboss' | 'slick' | 'noodle' | 'bramble' | 'axolotl' | 'neon' | 'xray' | 'xray2';
export type CreatureEmotion = 'normal' | 'happy' | 'scared' | 'hurt';

export interface CreatureChunk {
  pts: { x: number; y: number }[];
}

export interface DrawCreatureParams {
  ctx: CanvasRenderingContext2D;
  variant: CreatureVariant;
  /** Connected spine chunks in pixel coordinates; chunk[0][0] is the head center. */
  chunks: { x: number; y: number }[][];
  /** Head center (possibly with scared recoil/shudder). */
  hx: number;
  hy: number;
  /** Heading angle in radians (0 = right, PI/2 = down, PI = left, -PI/2 = up). */
  headAng: number;
  /** Cell size in CSS px. */
  c: number;
  emotion: CreatureEmotion;
  now: number;
  reduceMotion: boolean;
  /** Mercy-tick white flash. */
  blink: boolean;
  /** Locked silhouette preview in profile collection. */
  silhouette?: boolean;
  /** Перекраска тела («ягоды до бонуса: оттенок»), только основной сом. */
  tint?: string;
  lenScale?: number;
  widScale?: number;
  /** Optional static wave phase override for previews. */
  staticWave?: boolean;
}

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
        const wave = Math.pow(u, 1.6) * Math.sin(wavePhase - (s / c) * 1.15) * (c * waveAmpMul);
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

function drawSlitherBeads(
  ctx: CanvasRenderingContext2D,
  beads: { pt: SpinePt; idx: number; u: number }[],
  c: number,
  darkShell: string,
  colorAt: (idx: number, u: number) => string,
  topSheenAt?: (idx: number, u: number) => string | null,
  flat = false,
): void {
  if (!flat) {
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    for (let k = beads.length - 1; k >= 0; k--) {
      const b = beads[k].pt;
      ctx.beginPath();
      ctx.arc(b.x, b.y + c * 0.055, b.r * 1.02, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = darkShell;
  for (let k = beads.length - 1; k >= 0; k--) {
    const b = beads[k].pt;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }

  if (flat) return;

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

interface EyeOpts {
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
  emotion: CreatureEmotion;
  blinkNow: boolean;
  flat?: boolean;
}

function drawCartoonEye(ctx: CanvasRenderingContext2D, o: EyeOpts): void {
  const { ex, ey, side, r: baseR, pupilX, pupilY, pupilR: basePupilR, lidColor, socketColor, highlight, emotion, blinkNow, flat } = o;
  if (flat) return;

  const scared = emotion === 'scared';
  const happy = emotion === 'happy';
  const hurt = emotion === 'hurt';

  const r = scared ? baseR * 1.14 : baseR;
  const lidCover = scared ? 0 : happy ? Math.min(o.lidCover, 0.14) : o.lidCover;
  const browSlant = happy ? Math.min(o.browSlant, -0.04) : o.browSlant;

  ctx.fillStyle = socketColor;
  ctx.beginPath();
  ctx.arc(ex, ey, r * 1.14, 0, Math.PI * 2);
  ctx.fill();

  if (blinkNow && !hurt && !scared) {
    ctx.fillStyle = lidColor;
    ctx.beginPath();
    ctx.arc(ex, ey, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = socketColor;
    ctx.lineWidth = Math.max(1.4, r * 0.24);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex, ey - r * 0.65);
    ctx.lineTo(ex, ey + r * 0.65);
    ctx.stroke();
    return;
  }

  ctx.fillStyle = hurt ? '#E4E7F2' : (o.scleraColor ?? '#F3F5FC');
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.fill();

  if (hurt) {
    ctx.strokeStyle = o.pupilColor ?? '#141024';
    ctx.lineWidth = Math.max(1.6, r * 0.30);
    ctx.lineCap = 'round';
    const xr = r * 0.54;
    ctx.beginPath();
    ctx.moveTo(ex - xr, ey - xr);
    ctx.lineTo(ex + xr, ey + xr);
    ctx.moveTo(ex + xr, ey - xr);
    ctx.lineTo(ex - xr, ey + xr);
    ctx.stroke();
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.clip();

  const pr = scared ? Math.max(1.2, r * 0.26) : basePupilR;
  const px = scared ? pupilX * 0.35 : pupilX;
  const py = scared ? pupilY * 0.35 : pupilY;

  ctx.fillStyle = o.pupilColor ?? '#141024';
  ctx.beginPath();
  ctx.arc(ex + px, ey + py, pr, 0, Math.PI * 2);
  ctx.fill();

  if (highlight || happy) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + px - pr * 0.34, ey + py - pr * 0.34, Math.max(1.0, pr * (happy ? 0.34 : 0.28)), 0, Math.PI * 2);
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

function drawStandardMouth(
  ctx: CanvasRenderingContext2D,
  c: number,
  emotion: CreatureEmotion,
  strokeCol: string,
  xFront: number,
  yOffset = 0,
  arcRadius = 0.17,
  flat = false,
): void {
  if (flat) return;
  if (emotion === 'scared') {
    ctx.fillStyle = strokeCol;
    ctx.beginPath();
    ctx.ellipse(xFront, yOffset, c * 0.068, c * 0.115, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = Math.max(1.6, c * 0.042);
  ctx.lineCap = 'round';
  if (emotion === 'happy') {
    ctx.fillStyle = strokeCol;
    ctx.beginPath();
    ctx.moveTo(xFront - c * 0.03, yOffset - c * 0.15);
    ctx.quadraticCurveTo(xFront + c * 0.14, yOffset, xFront - c * 0.03, yOffset + c * 0.15);
    ctx.quadraticCurveTo(xFront + c * 0.04, yOffset, xFront - c * 0.03, yOffset - c * 0.15);
    ctx.closePath();
    ctx.fill();
  } else if (emotion === 'hurt') {
    ctx.beginPath();
    ctx.moveTo(xFront - c * 0.02, yOffset - c * 0.13);
    ctx.quadraticCurveTo(xFront - c * 0.08, yOffset - c * 0.04, xFront - c * 0.01, yOffset);
    ctx.quadraticCurveTo(xFront - c * 0.08, yOffset + c * 0.05, xFront - c * 0.02, yOffset + c * 0.13);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(xFront - c * 0.08, yOffset, c * arcRadius, -0.25, 0.72);
    ctx.stroke();
  }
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

/**
 * Draw one of the 6 Epoch-1 cartoon creature skins.
 */
export function drawCreature(p: DrawCreatureParams): void {
  const { ctx, variant, chunks, hx, hy, headAng, c, emotion, now, reduceMotion, blink, silhouette } = p;
  if (!chunks.length || !chunks[0].length) return;

  const flat = blink || !!silhouette;
  const flatCol = blink ? '#FFFFFF' : '#4E5B6E';
  const flatDark = blink ? '#FFFFFF' : '#333C4B';
  const blinkNow = !reduceMotion && emotion === 'normal' && now % 3800 < 110;
  const lenScale = p.lenScale ?? 1;
  const widScale = p.widScale ?? 1;
  const wavePhase = p.staticWave || reduceMotion ? 1.2 : now / 170;
  const barbelSway = p.staticWave || reduceMotion ? 0 : Math.sin(now / 210) * c * 0.022;

  switch (variant) {
    case 'catboss':
      drawCatBoss(ctx, chunks, hx, hy, headAng, c, emotion, blinkNow, flat, flatCol, flatDark, lenScale, widScale, wavePhase, barbelSway, p.tint);
      break;
    case 'slick':
      drawSlickWhisker(ctx, chunks, hx, hy, headAng, c, emotion, blinkNow, flat, flatCol, flatDark, lenScale, widScale, wavePhase, barbelSway);
      break;
    case 'noodle':
      drawIndigoNoodle(ctx, chunks, hx, hy, headAng, c, emotion, blinkNow, flat, flatCol, flatDark, lenScale, widScale, wavePhase, barbelSway);
      break;
    case 'bramble':
      drawBrambleTad(ctx, chunks, hx, hy, headAng, c, emotion, blinkNow, flat, flatCol, flatDark, lenScale, widScale, wavePhase, barbelSway);
      break;
    case 'axolotl':
      drawCinderAxolotl(ctx, chunks, hx, hy, headAng, c, emotion, blinkNow, flat, flatCol, flatDark, lenScale, widScale, wavePhase, barbelSway);
      break;
    case 'neon':
      drawAbyssalBiolume(ctx, chunks, hx, hy, headAng, c, emotion, blinkNow, flat, flatCol, flatDark, lenScale, widScale, wavePhase, p.staticWave ? (now || 600) : reduceMotion ? 600 : now);
      break;
    case 'xray':
      drawXrayCatfish(ctx, chunks, hx, hy, headAng, c, emotion, blinkNow, flat, flatCol, flatDark, lenScale, widScale, wavePhase, barbelSway, reduceMotion || !!p.staticWave ? 0.46 : ((now / 2600) % 1.30) - 0.15, XRAY_GREEN_THEME);
      break;
    case 'xray2':
      drawXrayCatfish(ctx, chunks, hx, hy, headAng, c, emotion, blinkNow, flat, flatCol, flatDark, lenScale, widScale, wavePhase, barbelSway, reduceMotion || !!p.staticWave ? 0.46 : ((now / 2600) % 1.30) - 0.15, XRAY_GHOST_THEME);
      break;
  }
}

/**
 * MAIN SKIN: 'catboss' («Сом-тупица») — Dumb Caveman Catfish.
 * Bigger chunky brute head, heavy flat-droopy caveman brow/lids over unfocused eyes,
 * crooked grumpy mouth with ONE big buck tooth (+ uneven side nub), plum-mauve spots,
 * handlebar whiskers, stubby side fins, and twin-lobe tail.
 */
function drawCatBoss(
  ctx: CanvasRenderingContext2D,
  chunks: { x: number; y: number }[][],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  emotion: CreatureEmotion,
  blinkNow: boolean,
  flat: boolean,
  flatCol: string,
  flatDark: string,
  lenScale: number,
  widScale: number,
  wavePhase: number,
  barbelSway: number,
  tint?: string,
): void {
  const col = flat ? flatCol : (tint ?? '#7A5687');
  const dark = flat ? flatDark : tint ? mix(tint, '#000000', 0.4) : '#4A2F54';
  const hi = flat ? flatCol : tint ? mix(tint, '#FFFFFF', 0.3) : '#AE86BD';
  const spot = flat ? flatDark : tint ? mix(tint, '#000000', 0.35) : '#4E3159';
  const barbelCol = flat ? flatCol : tint ? mix(tint, '#FFFFFF', 0.22) : '#A379B3';
  const browCol = flat ? flatDark : '#2B1733';

  const { spines, totalLen, neckBackAng } = buildSpines(
    chunks,
    c,
    (u) => {
      if (u < 0.25) return lerp(c * 0.36, c * 0.38, u / 0.25);
      return lerp(c * 0.38, c * 0.14, Math.pow((u - 0.25) / 0.75, 0.85));
    },
    0.036,
    wavePhase,
  );

  for (let si = 0; si < spines.length; si++) {
    const sp = spines[si];
    if (sp.length < 2) continue;

    if (!flat) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      traceEnvelope(ctx, sp, 0, c * 0.055, 1, 0, c);
      ctx.fill();
    }

    if (si === spines.length - 1) {
      const { tail, tang } = tailTangent(sp);
      ctx.save();
      ctx.translate(tail.x, tail.y);
      ctx.rotate(tang);
      ctx.fillStyle = dark;
      for (const side of [-1, 1] as const) {
        ctx.beginPath();
        ctx.ellipse(c * 0.22, side * c * 0.12, c * 0.28, c * 0.145, side * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = barbelCol;
      for (const side of [-1, 1] as const) {
        ctx.beginPath();
        ctx.ellipse(c * 0.21, side * c * 0.115, c * 0.24, c * 0.12, side * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.fillStyle = dark;
    traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
    ctx.fill();
    if (!flat) {
      ctx.save();
      ctx.clip();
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
        const p = sampleAcrossSpines(spines, u * totalLen);
        if (!p) continue;
        ctx.fillStyle = spot;
        ctx.beginPath();
        ctx.arc(p.x + p.nx * p.r * sideOffset, p.y + p.ny * p.r * sideOffset, c * rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  let relBack = neckBackAng - (headAng + Math.PI);
  while (relBack > Math.PI) relBack -= Math.PI * 2;
  while (relBack < -Math.PI) relBack += Math.PI * 2;

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);
  ctx.scale(lenScale, widScale);

  // Stubby rounded side fins
  ctx.fillStyle = barbelCol;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(-c * 0.24, side * c * 0.44, c * 0.16, c * 0.095, side * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bold sweeping handlebar whiskers (clean single pair for crisp 40px readability)
  for (const side of [-1, 1] as const) {
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.22, side * c * 0.48],
        [c * 0.08, side * c * 0.76 + side * barbelSway * 0.5],
        [-c * 0.26, side * c * 0.70 + relBack * c * 0.10 + side * barbelSway],
        [-c * 0.58, side * c * 0.48 + relBack * c * 0.16 + side * barbelSway],
      ],
      c * 0.105,
      c * 0.050,
      barbelCol,
      flat ? undefined : 'rgba(0,0,0,0.22)',
      c,
    );
  }

  // BIGGER, chunkier heavy-jawed brute head
  const traceBruteHead = (ox: number, oy: number, sx: number, sy: number) => {
    ctx.beginPath();
    ctx.moveTo(ox + c * 0.48 * sx, oy);
    ctx.bezierCurveTo(
      ox + c * 0.48 * sx,
      oy + c * 0.42 * sy,
      ox + c * 0.12 * sx,
      oy + c * 0.57 * sy,
      ox - c * 0.12 * sx,
      oy + c * 0.54 * sy,
    );
    ctx.bezierCurveTo(
      ox - c * 0.38 * sx,
      oy + c * 0.50 * sy,
      ox - c * 0.43 * sx,
      oy + c * 0.22 * sy,
      ox - c * 0.43 * sx,
      oy,
    );
    ctx.bezierCurveTo(
      ox - c * 0.43 * sx,
      oy - c * 0.22 * sy,
      ox - c * 0.38 * sx,
      oy - c * 0.50 * sy,
      ox - c * 0.12 * sx,
      oy - c * 0.54 * sy,
    );
    ctx.bezierCurveTo(
      ox + c * 0.12 * sx,
      oy - c * 0.57 * sy,
      ox + c * 0.48 * sx,
      oy - c * 0.42 * sy,
      ox + c * 0.48 * sx,
      oy,
    );
    ctx.closePath();
  };

  if (!flat) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    traceBruteHead(c * 0.04, c * 0.06, 1.0, 1.0);
    ctx.fill();
  }

  ctx.fillStyle = dark;
  traceBruteHead(c * 0.04, 0, 1.0, 1.0);
  ctx.fill();

  ctx.fillStyle = col;
  traceBruteHead(c * 0.02, -c * 0.03, 0.93, 0.92);
  ctx.fill();

  if (!flat) {
    // Heavy snout/crown volume sheen
    ctx.fillStyle = rgba(hi, 0.34);
    ctx.beginPath();
    ctx.ellipse(-c * 0.02, -c * 0.05, c * 0.26, c * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dumb caveman eyes: heavy droopy half-lids over slightly unfocused pupils
  for (const side of [-1, 1] as const) {
    drawCartoonEye(ctx, {
      ex: c * 0.145,
      ey: side * c * 0.235,
      side,
      r: c * 0.162,
      pupilX: side === -1 ? c * 0.024 : c * 0.058,
      pupilY: side === -1 ? c * 0.044 : -c * 0.024,
      pupilR: c * 0.058,
      lidColor: dark,
      lidCover: 0.42,
      browSlant: -0.05,
      socketColor: '#24122B',
      highlight: false,
      emotion,
      blinkNow,
      flat,
    });
  }

  if (!flat) {
    // Thick chunky caveman unibrow sitting right across the top edge of the eyes
    const browShift = emotion === 'scared' ? -c * 0.05 : emotion === 'happy' ? -c * 0.025 : 0;
    ctx.fillStyle = browCol;
    ctx.beginPath();
    ctx.moveTo(c * 0.06 + browShift, -c * 0.43);
    ctx.lineTo(-c * 0.04 + browShift, -c * 0.39);
    ctx.lineTo(-c * 0.03 + browShift, c * 0.39);
    ctx.lineTo(c * 0.06 + browShift, c * 0.43);
    ctx.lineTo(c * 0.08 + browShift, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Dumb grumpy mouth + ONE big buck tooth sticking out over the lip
  if (!flat) {
    const lipCol = '#25142C';
    const plumpLip = '#5B3968';

    if (emotion === 'scared') {
      ctx.fillStyle = lipCol;
      ctx.beginPath();
      ctx.ellipse(c * 0.36, 0, c * 0.09, c * 0.19, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F3F5FC';
      ctx.strokeStyle = lipCol;
      ctx.lineWidth = Math.max(1.2, c * 0.026);
      ctx.beginPath();
      ctx.roundRect(c * 0.32, c * 0.04, c * 0.08, c * 0.095, c * 0.022);
      ctx.fill();
      ctx.stroke();
    } else if (emotion === 'happy') {
      ctx.fillStyle = lipCol;
      ctx.beginPath();
      ctx.moveTo(c * 0.32, -c * 0.23);
      ctx.quadraticCurveTo(c * 0.47, c * 0.01, c * 0.31, c * 0.24);
      ctx.quadraticCurveTo(c * 0.36, c * 0.01, c * 0.32, -c * 0.23);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#F3F5FC';
      ctx.strokeStyle = lipCol;
      ctx.lineWidth = Math.max(1.2, c * 0.028);
      ctx.beginPath();
      ctx.roundRect(c * 0.36, c * 0.02, c * 0.105, c * 0.118, c * 0.026);
      ctx.fill();
      ctx.stroke();
    } else if (emotion === 'hurt') {
      ctx.strokeStyle = lipCol;
      ctx.lineWidth = Math.max(2.0, c * 0.052);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(c * 0.35, -c * 0.19);
      ctx.quadraticCurveTo(c * 0.27, -c * 0.05, c * 0.35, c * 0.02);
      ctx.quadraticCurveTo(c * 0.27, c * 0.10, c * 0.34, c * 0.20);
      ctx.stroke();

      ctx.fillStyle = '#F3F5FC';
      ctx.strokeStyle = lipCol;
      ctx.lineWidth = Math.max(1.2, c * 0.026);
      ctx.beginPath();
      ctx.roundRect(c * 0.34, c * 0.03, c * 0.098, c * 0.112, c * 0.024);
      ctx.fill();
      ctx.stroke();
    } else {
      // Normal: thick crooked grumpy frown-lip + ONE big goofy buck tooth sticking out over the lip
      ctx.strokeStyle = plumpLip;
      ctx.lineWidth = Math.max(2.8, c * 0.095);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(c * 0.36, -c * 0.21);
      ctx.quadraticCurveTo(c * 0.28, 0, c * 0.37, c * 0.20);
      ctx.stroke();

      ctx.strokeStyle = lipCol;
      ctx.lineWidth = Math.max(2.1, c * 0.054);
      ctx.beginPath();
      ctx.moveTo(c * 0.37, -c * 0.21);
      ctx.quadraticCurveTo(c * 0.29, 0, c * 0.38, c * 0.20);
      ctx.stroke();

      ctx.fillStyle = '#F3F5FC';
      ctx.strokeStyle = lipCol;
      ctx.lineWidth = Math.max(1.3, c * 0.028);
      ctx.beginPath();
      ctx.roundRect(c * 0.34, c * 0.015, c * 0.115, c * 0.125, c * 0.026);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * 1. 'slick' («Сом-хитрец» / Slick Whisker) — Dusk Violet
 * Simplified to 1 bold sweeping S-whisker per side for clean 40px play.
 */
function drawSlickWhisker(
  ctx: CanvasRenderingContext2D,
  chunks: { x: number; y: number }[][],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  emotion: CreatureEmotion,
  blinkNow: boolean,
  flat: boolean,
  flatCol: string,
  flatDark: string,
  lenScale: number,
  widScale: number,
  wavePhase: number,
  barbelSway: number,
): void {
  const col = flat ? flatCol : '#7162A6';
  const dark = flat ? flatDark : '#453870';
  const hi = flat ? flatCol : '#A496DE';
  const barbelCol = flat ? flatCol : '#9687CF';

  const { spines, totalLen, neckBackAng } = buildSpines(
    chunks,
    c,
    (u) => lerp(c * 0.35, c * 0.14, Math.pow(u, 0.85)),
    0.04,
    wavePhase,
  );

  const beads = sampleBeadsAcross(spines, totalLen, c * 0.16, c * 0.18);

  const lastSp = spines[spines.length - 1];
  if (lastSp && lastSp.length >= 2) {
    const { tail, tang } = tailTangent(lastSp);
    ctx.save();
    ctx.translate(tail.x, tail.y);
    ctx.rotate(tang);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(c * 0.24, 0, c * 0.30, c * 0.19, 0, 0, Math.PI * 2);
    ctx.fill();
    if (!flat) {
      ctx.fillStyle = barbelCol;
      ctx.beginPath();
      ctx.ellipse(c * 0.22, -c * 0.015, c * 0.26, c * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawSlitherBeads(
    ctx,
    beads,
    c,
    dark,
    () => col,
    (_idx, u) => (u < 0.85 ? mixHex(col, hi, 0.35) : null),
    flat,
  );

  if (!flat) {
    for (const u of [0.28, 0.48, 0.68, 0.85]) {
      const p = sampleAcrossSpines(spines, u * totalLen);
      if (!p) continue;
      ctx.fillStyle = hi;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - p.r * 0.14, p.r * 0.56, p.r * 0.42, Math.atan2(p.ny, p.nx), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  let relBack = neckBackAng - (headAng + Math.PI);
  while (relBack > Math.PI) relBack -= Math.PI * 2;
  while (relBack < -Math.PI) relBack += Math.PI * 2;

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);
  ctx.scale(lenScale, widScale);

  // Simplified 1 bold sweeping S-whisker per side (clean at 40px)
  for (const side of [-1, 1] as const) {
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.25, side * c * 0.34],
        [c * 0.14, side * c * 0.68 + side * barbelSway * 0.5],
        [-c * 0.20, side * c * 0.62 + relBack * c * 0.10 + side * barbelSway],
        [-c * 0.48, side * c * 0.44 + relBack * c * 0.16 + side * barbelSway],
      ],
      c * 0.096,
      c * 0.044,
      barbelCol,
      flat ? undefined : 'rgba(0,0,0,0.20)',
      c,
    );
  }

  if (!flat) {
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    ctx.ellipse(c * 0.05, c * 0.05, c * 0.43, c * 0.41, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(c * 0.05, 0, c * 0.43, c * 0.41, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!flat) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(c * 0.03, -c * 0.03, c * 0.40, c * 0.37, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgba(hi, 0.45);
    ctx.beginPath();
    ctx.ellipse(c * 0.06, -c * 0.05, c * 0.26, c * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawStandardMouth(ctx, c, emotion, '#21183D', c * 0.31, c * 0.03, 0.17, flat);

  for (const side of [-1, 1] as const) {
    drawCartoonEye(ctx, {
      ex: c * 0.15,
      ey: side * c * 0.23,
      side,
      r: c * 0.145,
      pupilX: c * 0.044,
      pupilY: 0,
      pupilR: c * 0.072,
      lidColor: dark,
      lidCover: 0.38,
      browSlant: 0.10,
      socketColor: '#1C1433',
      highlight: false,
      emotion,
      blinkNow,
      flat,
    });
  }
  ctx.restore();
}

/**
 * 3. 'noodle' («Индиго-лапша» / Indigo Noodle) — Indigo-Blue
 * Simplified to 2 bold perky whiskers (1 per side) for clean 40px play + full emotions.
 */
function drawIndigoNoodle(
  ctx: CanvasRenderingContext2D,
  chunks: { x: number; y: number }[][],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  emotion: CreatureEmotion,
  blinkNow: boolean,
  flat: boolean,
  flatCol: string,
  flatDark: string,
  lenScale: number,
  widScale: number,
  wavePhase: number,
  barbelSway: number,
): void {
  const colA = flat ? flatCol : '#5061A6';
  const colB = flat ? flatCol : '#7B8ED4';
  const colC = flat ? flatDark : '#3A4885';
  const dark = flat ? flatDark : '#242D57';
  const whiskerCol = flat ? flatCol : '#8EA0E3';

  const { spines, totalLen } = buildSpines(
    chunks,
    c,
    (u) => lerp(c * 0.31, c * 0.12, Math.pow(u, 0.90)),
    0.052,
    wavePhase,
  );

  const beads = sampleBeadsAcross(spines, totalLen, c * 0.15, c * 0.16);

  const lastSp = spines[spines.length - 1];
  if (lastSp && lastSp.length >= 2) {
    const { tail, tang } = tailTangent(lastSp);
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
  }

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
    flat,
  );

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);
  ctx.scale(lenScale, widScale);

  // Simplified to 1 clean bold curled whisker per side (no clutter at 40px)
  for (const side of [-1, 1] as const) {
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.22, side * c * 0.28],
        [c * 0.28, side * c * 0.58 + side * barbelSway * 0.4],
        [-c * 0.02, side * c * 0.62 + side * barbelSway],
      ],
      c * 0.082,
      c * 0.040,
      whiskerCol,
      flat ? undefined : 'rgba(0,0,0,0.20)',
      c,
    );
  }

  if (!flat) {
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    ctx.arc(c * 0.05, c * 0.05, c * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(c * 0.05, 0, c * 0.36, 0, Math.PI * 2);
  ctx.fill();

  if (!flat) {
    ctx.fillStyle = colA;
    ctx.beginPath();
    ctx.arc(c * 0.03, -c * 0.03, c * 0.33, 0, Math.PI * 2);
    ctx.fill();
  }

  drawStandardMouth(ctx, c, emotion, '#151A38', c * 0.27, 0, 0.13, flat);

  for (const side of [-1, 1] as const) {
    drawCartoonEye(ctx, {
      ex: c * 0.16,
      ey: side * c * 0.195,
      side,
      r: c * 0.145,
      pupilX: c * 0.044,
      pupilY: 0,
      pupilR: c * 0.074,
      lidColor: dark,
      lidCover: 0.32,
      browSlant: 0.34,
      socketColor: '#151A38',
      highlight: true,
      emotion,
      blinkNow,
      flat,
    });
  }
  ctx.restore();
}

/**
 * 4. 'bramble' («Лягушка-сом» / Bramble Tad) — Olive-Moss
 */
function drawBrambleTad(
  ctx: CanvasRenderingContext2D,
  chunks: { x: number; y: number }[][],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  emotion: CreatureEmotion,
  blinkNow: boolean,
  flat: boolean,
  flatCol: string,
  flatDark: string,
  lenScale: number,
  widScale: number,
  wavePhase: number,
  barbelSway: number,
): void {
  const col = flat ? flatCol : '#5D7856';
  const dark = flat ? flatDark : '#364A32';
  const stripe = flat ? flatCol : '#8BA87F';
  const barbelCol = flat ? flatCol : '#7E9C73';

  const { spines, totalLen } = buildSpines(
    chunks,
    c,
    (u) => lerp(c * 0.34, c * 0.13, Math.pow(u, 0.85)),
    0.045,
    wavePhase,
  );

  const beads = sampleBeadsAcross(spines, totalLen, c * 0.16, c * 0.18);

  const lastSp = spines[spines.length - 1];
  if (lastSp && lastSp.length >= 2) {
    const { tail, tang } = tailTangent(lastSp);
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
    if (!flat) {
      ctx.fillStyle = barbelCol;
      ctx.beginPath();
      ctx.moveTo(-c * 0.04, 0);
      ctx.quadraticCurveTo(c * 0.18, -c * 0.21, c * 0.42, 0);
      ctx.quadraticCurveTo(c * 0.18, c * 0.21, -c * 0.04, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawSlitherBeads(ctx, beads, c, dark, () => col, undefined, flat);

  if (!flat) {
    ctx.strokeStyle = stripe;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const sp of spines) {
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
    }

    for (const [u, side] of [
      [0.26, -1],
      [0.40, 1],
      [0.54, -1],
      [0.68, 1],
      [0.82, -1],
    ] as const) {
      const p = sampleAcrossSpines(spines, u * totalLen);
      if (!p) continue;
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.arc(p.x + p.nx * p.r * 0.56 * side, p.y + p.ny * p.r * 0.56 * side, p.r * 0.20, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);
  ctx.scale(lenScale, widScale);

  // Clean stub-barbels (1 per side)
  for (const side of [-1, 1] as const) {
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.24, side * c * 0.34],
        [c * 0.14, side * c * 0.58 + side * barbelSway * 0.4],
        [-c * 0.12, side * c * 0.54 + side * barbelSway * 0.8],
      ],
      c * 0.108,
      c * 0.056,
      barbelCol,
      flat ? undefined : 'rgba(0,0,0,0.18)',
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

  if (!flat) {
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    tracePear(c * 0.04, c * 0.05, 1.0);
    ctx.fill();
  }

  ctx.fillStyle = dark;
  tracePear(c * 0.04, 0, 1.0);
  ctx.fill();

  if (!flat) {
    ctx.fillStyle = col;
    tracePear(c * 0.02, -c * 0.02, 0.93);
    ctx.fill();
  }

  // Eye-bumps integrated into head silhouette
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(c * 0.08, side * c * 0.28, c * 0.19, 0, Math.PI * 2);
    ctx.fill();
    if (!flat) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(c * 0.07, side * c * 0.27, c * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (!flat) {
    ctx.fillStyle = stripe;
    ctx.beginPath();
    ctx.moveTo(-c * 0.28, -c * 0.11);
    ctx.quadraticCurveTo(-c * 0.04, -c * 0.09, c * 0.12, -c * 0.02);
    ctx.quadraticCurveTo(-c * 0.04, c * 0.05, -c * 0.28, c * 0.07);
    ctx.closePath();
    ctx.fill();
  }

  drawStandardMouth(ctx, c, emotion, '#152113', c * 0.30, 0, 0.16, flat);

  for (const side of [-1, 1] as const) {
    drawCartoonEye(ctx, {
      ex: c * 0.09,
      ey: side * c * 0.27,
      side,
      r: c * 0.135,
      pupilX: c * 0.042,
      pupilY: -side * c * 0.010,
      pupilR: c * 0.068,
      lidColor: dark,
      lidCover: 0.44,
      browSlant: 0.04,
      socketColor: '#1D291A',
      highlight: false,
      emotion,
      blinkNow,
      flat,
    });
  }
  ctx.restore();
}

/**
 * 5. 'axolotl' («Аксолотль» / Cinder Axolotl) — Dusty Rose-Plum
 * Polished gill-tufts (wider fanned angles, no muddy per-tuft shadow) so they stay crisp at 40px.
 */
function drawCinderAxolotl(
  ctx: CanvasRenderingContext2D,
  chunks: { x: number; y: number }[][],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  emotion: CreatureEmotion,
  blinkNow: boolean,
  flat: boolean,
  flatCol: string,
  flatDark: string,
  lenScale: number,
  widScale: number,
  wavePhase: number,
  barbelSway: number,
): void {
  const col = flat ? flatCol : '#8E5877';
  const dark = flat ? flatDark : '#572E46';
  const hi = flat ? flatCol : '#C48DAB';
  const tuft = flat ? flatCol : '#B57B9C';

  const { spines, totalLen } = buildSpines(
    chunks,
    c,
    (u) => {
      if (u < 0.22) return lerp(c * 0.31, c * 0.34, u / 0.22);
      return lerp(c * 0.34, c * 0.12, Math.pow((u - 0.22) / 0.78, 0.85));
    },
    0.045,
    wavePhase,
  );

  for (let si = 0; si < spines.length; si++) {
    const sp = spines[si];
    if (sp.length < 2) continue;

    if (!flat) {
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      traceEnvelope(ctx, sp, 0, c * 0.05, 1, 0, c);
      ctx.fill();
    }

    if (si === spines.length - 1) {
      const { tail, tang } = tailTangent(sp);
      ctx.save();
      ctx.translate(tail.x, tail.y);
      ctx.rotate(tang);
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.ellipse(c * 0.22, 0, c * 0.30, c * 0.21, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!flat) {
        ctx.fillStyle = tuft;
        ctx.beginPath();
        ctx.ellipse(c * 0.20, -c * 0.015, c * 0.26, c * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.fillStyle = dark;
    traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
    ctx.fill();
    if (!flat) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = col;
      traceEnvelope(ctx, sp, 0, -c * 0.04, 1, c * 0.16, c);
      ctx.fill();

      for (const [u, bandCol, rad] of [
        [0.28, hi, 0.18],
        [0.48, dark, 0.16],
        [0.68, hi, 0.14],
        [0.86, dark, 0.11],
      ] as const) {
        const p = sampleAcrossSpines(spines, u * totalLen);
        if (!p) continue;
        ctx.fillStyle = rgba(bandCol, 0.72);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, c * rad, p.r * 1.18, Math.atan2(p.ny, p.nx) - Math.PI / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);
  ctx.scale(lenScale, widScale);

  // 3 cleanly fanned chunky gill-tufts per side (well separated so they read crisp at 40px)
  for (const side of [-1, 1] as const) {
    for (const [startAng, sweepAng, len, w] of [
      [1.48, 1.98, 0.36, 0.092],
      [1.92, 2.38, 0.42, 0.096],
      [2.36, 2.78, 0.33, 0.086],
    ] as const) {
      const a0 = side * startAng;
      const a1 = side * sweepAng;
      const rx = -c * 0.02 + Math.cos(a0) * c * 0.25;
      const ry = Math.sin(a0) * c * 0.27;
      const mx = rx + Math.cos((a0 + a1) * 0.5) * c * len * 0.52;
      const my = ry + Math.sin((a0 + a1) * 0.5) * c * len * 0.52 + side * barbelSway * 0.3;
      const tx = rx + Math.cos(a1) * c * len;
      const ty = ry + Math.sin(a1) * c * len + side * barbelSway * 0.6;
      drawRoundedBarbel(ctx, [[rx, ry], [mx, my], [tx, ty]], c * w, c * w * 0.88, tuft, undefined, c);
    }
  }

  if (!flat) {
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    ctx.roundRect(-c * 0.32, -c * 0.37, c * 0.74, c * 0.84, c * 0.36);
    ctx.fill();
  }

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.roundRect(-c * 0.32, -c * 0.42, c * 0.74, c * 0.84, c * 0.36);
  ctx.fill();

  if (!flat) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(-c * 0.30, -c * 0.40, c * 0.68, c * 0.76, c * 0.33);
    ctx.fill();
  }

  drawStandardMouth(ctx, c, emotion, '#2B1321', c * 0.30, c * 0.03, 0.18, flat);

  for (const side of [-1, 1] as const) {
    drawCartoonEye(ctx, {
      ex: c * 0.15,
      ey: side * c * 0.22,
      side,
      r: c * 0.134,
      pupilX: c * 0.040,
      pupilY: 0,
      pupilR: c * 0.068,
      lidColor: dark,
      lidCover: 0.34,
      browSlant: 0.24,
      socketColor: '#2B1321',
      highlight: true,
      emotion,
      blinkNow,
      flat,
    });
  }
  ctx.restore();
}

/**
 * 6. 'neon' («Бездный неон» / Abyssal Biolume Eel)
 * Deep obsidian-navy abyss eel, glowing slit eyes, dorsal fin ribbon
 * & bioluminescent spots pulsing in a smooth travelling wave along the body.
 */
function drawAbyssalBiolume(
  ctx: CanvasRenderingContext2D,
  chunks: { x: number; y: number }[][],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  emotion: CreatureEmotion,
  blinkNow: boolean,
  flat: boolean,
  flatCol: string,
  flatDark: string,
  lenScale: number,
  widScale: number,
  wavePhase: number,
  animNow: number,
): void {
  const dark = flat ? flatDark : '#0E1524';
  const col = flat ? flatCol : '#253554';
  const mid = flat ? flatCol : '#3B5280';
  const finCol = flat ? flatCol : '#475F94';
  const glowDim = '#4F5A96';
  const glowBright = '#E8E6FF';
  const glowHalo = '#9C94FF';

  const { spines, totalLen } = buildSpines(
    chunks,
    c,
    (u) => lerp(c * 0.32, c * 0.11, Math.pow(u, 0.88)),
    0.052,
    wavePhase,
  );

  for (let si = 0; si < spines.length; si++) {
    const sp = spines[si];
    if (sp.length < 2) continue;

    if (!flat) {
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      traceEnvelope(ctx, sp, 0, c * 0.05, 1, 0, c);
      ctx.fill();
    }

    // Long flowing ribbon eel-tail fin (starts inside body end so there is no notch)
    if (si === spines.length - 1) {
      const { tail, tang } = tailTangent(sp);
      ctx.save();
      ctx.translate(tail.x, tail.y);
      ctx.rotate(tang);
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(-c * 0.14, -c * 0.12);
      ctx.quadraticCurveTo(c * 0.16, -c * 0.25, c * 0.56, 0);
      ctx.quadraticCurveTo(c * 0.16, c * 0.25, -c * 0.14, c * 0.12);
      ctx.closePath();
      ctx.fill();
      if (!flat) {
        ctx.fillStyle = finCol;
        ctx.beginPath();
        ctx.moveTo(-c * 0.12, -c * 0.09);
        ctx.quadraticCurveTo(c * 0.16, -c * 0.19, c * 0.50, 0);
        ctx.quadraticCurveTo(c * 0.16, c * 0.19, -c * 0.12, c * 0.09);
        ctx.closePath();
        ctx.fill();

        const tailPulse = Math.pow(0.5 + 0.5 * Math.sin(animNow / 170 - 6.8), 2.0);
        ctx.fillStyle = rgba(glowHalo, 0.25 + tailPulse * 0.42);
        ctx.beginPath();
        ctx.arc(c * 0.34, 0, c * (0.12 + tailPulse * 0.09), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = mixHex(glowDim, glowBright, tailPulse);
        ctx.beginPath();
        ctx.arc(c * 0.34, 0, c * 0.058, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Translucent wavy dorsal fin membrane behind body envelope (tapered at tail tip)
    if (!flat) {
      ctx.fillStyle = rgba(finCol, 0.72);
      traceEnvelope(ctx, sp, 0, -c * 0.04, 1.14, 0, c);
      ctx.fill();
    }

    // Dark obsidian shell + midnight-navy body
    ctx.fillStyle = dark;
    traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
    ctx.fill();

    if (!flat) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = col;
      traceEnvelope(ctx, sp, 0, -c * 0.035, 1, c * 0.14, c);
      ctx.fill();

      ctx.fillStyle = mid;
      traceEnvelope(ctx, sp, 0, -c * 0.07, 0.58, c * 0.12, c);
      ctx.fill();
      ctx.restore();

      // Bioluminescent spots pulsing in a smooth travelling wave along the body
      for (let k = 0; k < 8; k++) {
        const u = 0.15 + k * 0.105;
        const p = sampleAcrossSpines(spines, u * totalLen);
        if (!p) continue;
        const pulse = Math.pow(0.5 + 0.5 * Math.sin(animNow / 170 - u * 7.2), 2.2);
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
  }

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);
  ctx.scale(lenScale, widScale);

  // Swept-back pointed abyssal pectoral fins
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(-c * 0.16, side * c * 0.30);
    ctx.quadraticCurveTo(-c * 0.34, side * c * 0.56, -c * 0.54, side * c * 0.42);
    ctx.quadraticCurveTo(-c * 0.38, side * c * 0.32, -c * 0.28, side * c * 0.24);
    ctx.closePath();
    ctx.fill();

    if (!flat) {
      ctx.fillStyle = finCol;
      ctx.beginPath();
      ctx.moveTo(-c * 0.18, side * c * 0.29);
      ctx.quadraticCurveTo(-c * 0.34, side * c * 0.50, -c * 0.49, side * c * 0.40);
      ctx.quadraticCurveTo(-c * 0.36, side * c * 0.32, -c * 0.27, side * c * 0.25);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Rounded abyssal eel head silhouette
  const traceEelHead = (ox: number, oy: number, sx: number, sy: number) => {
    ctx.beginPath();
    ctx.moveTo(ox + c * 0.48 * sx, oy);
    ctx.bezierCurveTo(ox + c * 0.48 * sx, oy + c * 0.22 * sy, ox + c * 0.18 * sx, oy + c * 0.38 * sy, ox - c * 0.16 * sx, oy + c * 0.38 * sy);
    ctx.quadraticCurveTo(ox - c * 0.38 * sx, oy + c * 0.34 * sy, ox - c * 0.38 * sx, oy);
    ctx.quadraticCurveTo(ox - c * 0.38 * sx, oy - c * 0.34 * sy, ox - c * 0.16 * sx, oy - c * 0.38 * sy);
    ctx.bezierCurveTo(ox + c * 0.18 * sx, oy - c * 0.38 * sy, ox + c * 0.48 * sx, oy - c * 0.22 * sy, ox + c * 0.48 * sx, oy);
    ctx.closePath();
  };

  if (!flat) {
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    traceEelHead(c * 0.04, c * 0.055, 1, 1);
    ctx.fill();
  }

  ctx.fillStyle = dark;
  traceEelHead(c * 0.04, 0, 1, 1);
  ctx.fill();

  if (!flat) {
    ctx.fillStyle = col;
    traceEelHead(c * 0.02, -c * 0.025, 0.92, 0.91);
    ctx.fill();

    ctx.fillStyle = rgba(mid, 0.55);
    traceEelHead(0, -c * 0.04, 0.64, 0.60);
    ctx.fill();

    // Bioluminescent crown node + glowing cheek-gills
    const headPulse = Math.pow(0.5 + 0.5 * Math.sin(animNow / 170), 2.0);
    ctx.fillStyle = rgba(glowHalo, 0.25 + headPulse * 0.38);
    ctx.beginPath();
    ctx.arc(-c * 0.08, 0, c * (0.14 + headPulse * 0.05), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mixHex(glowDim, glowBright, headPulse);
    ctx.beginPath();
    ctx.ellipse(-c * 0.08, 0, c * 0.10, c * 0.058, 0, 0, Math.PI * 2);
    ctx.fill();

    for (const side of [-1, 1] as const) {
      for (let g = 0; g < 2; g++) {
        ctx.fillStyle = mixHex(glowDim, glowBright, headPulse * 0.85);
        ctx.beginPath();
        ctx.arc(-c * (0.14 + g * 0.09), side * c * (0.25 - g * 0.02), c * 0.028, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawStandardMouth(ctx, c, emotion, '#A8A0F5', c * 0.30, 0, 0.12, flat);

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
      emotion,
      blinkNow,
      flat,
    });
  }

  ctx.restore();
}

interface XrayTheme {
  auraCol: string;
  auraAlpha: number;
  rimCol: string;
  rimAlpha: number;
  bodyFill: string;
  bodyAlpha: number;
  innerGlow: string;
  innerAlpha: number;
  boneOutline: string;
  boneOutlineAlpha: number;
  boneShade: string;
  boneCol: string;
  boneBright: string;
  headDark: string;
  headDarkAlpha: number;
  headCol: string;
  headAlpha: number;
  headHi: string;
  headHiAlpha: number;
  barbelCol: string;
  barbelAlpha: number;
  barbelShadow: string;
  socketCol: string;
  mouthCol: string;
  eyeGlowCol: string;
  eyeGlowAlpha: number;
  irisCol: string;
  scleraCol: string;
  pupilCol: string;
  lidCol: string;
  ribGlowCol: string;
  scanEdge: string;
  scanMid: string;
  scanPeak: string;
  lidCover: number;
  browSlant: number;
}

const XRAY_GREEN_THEME: XrayTheme = {
  auraCol: '#59F08D',
  auraAlpha: 0.20,
  rimCol: '#B0FFC9',
  rimAlpha: 0.82,
  bodyFill: '#1C7845',
  bodyAlpha: 0.42,
  innerGlow: '#59F08D',
  innerAlpha: 0.26,
  boneOutline: '#092B18',
  boneOutlineAlpha: 0.56,
  boneShade: '#9CECB9',
  boneCol: '#EAFFF2',
  boneBright: '#FFFFFF',
  headDark: '#1A7241',
  headDarkAlpha: 0.44,
  headCol: '#38B86D',
  headAlpha: 0.54,
  headHi: '#A8FFC7',
  headHiAlpha: 0.42,
  barbelCol: '#8BF7B3',
  barbelAlpha: 0.86,
  barbelShadow: 'rgba(8, 36, 20, 0.30)',
  socketCol: '#0A2E1A',
  mouthCol: '#092616',
  eyeGlowCol: '#7DFFAA',
  eyeGlowAlpha: 0.62,
  irisCol: '#4DF28A',
  scleraCol: '#E6FFF0',
  pupilCol: '#072212',
  lidCol: '#2B8E54',
  ribGlowCol: '#A6FFC5',
  scanEdge: 'rgba(90, 240, 145, 0)',
  scanMid: 'rgba(155, 255, 192, 0.36)',
  scanPeak: 'rgba(255, 255, 255, 0.72)',
  lidCover: 0.26,
  browSlant: 0.18,
};

const XRAY_GHOST_THEME: XrayTheme = {
  auraCol: '#F0F6FF',
  auraAlpha: 0.16,
  rimCol: '#FFFFFF',
  rimAlpha: 0.84,
  bodyFill: '#E6EFFA',
  bodyAlpha: 0.25,
  innerGlow: '#FFFFFF',
  innerAlpha: 0.20,
  boneOutline: '#182436',
  boneOutlineAlpha: 0.62,
  boneShade: '#CEDAE8',
  boneCol: '#F7FAFF',
  boneBright: '#FFFFFF',
  headDark: '#D8E5F5',
  headDarkAlpha: 0.22,
  headCol: '#EEF5FF',
  headAlpha: 0.30,
  headHi: '#FFFFFF',
  headHiAlpha: 0.40,
  barbelCol: '#F2F7FF',
  barbelAlpha: 0.78,
  barbelShadow: 'rgba(12, 22, 36, 0.28)',
  socketCol: '#1A2636',
  mouthCol: '#142030',
  eyeGlowCol: '#FFFFFF',
  eyeGlowAlpha: 0.66,
  irisCol: '#D4E6FA',
  scleraCol: '#FFFFFF',
  pupilCol: '#121B28',
  lidCol: '#B8C8DA',
  ribGlowCol: '#FFFFFF',
  scanEdge: 'rgba(225, 240, 255, 0)',
  scanMid: 'rgba(242, 248, 255, 0.36)',
  scanPeak: 'rgba(255, 255, 255, 0.82)',
  lidCover: 0.30,
  browSlant: 0.24,
};

/**
 * 7 & 8. 'xray' (soft x-ray green glow) & 'xray2' (translucent white ghost film).
 * Living soft catfish-family head with glowing eyes and friendly/sly attitude;
 * internal skeleton (spine + curved ribs) visible strictly inside the translucent body,
 * with sweeping x-ray scan band and full emotions.
 */
function drawXrayCatfish(
  ctx: CanvasRenderingContext2D,
  chunks: { x: number; y: number }[][],
  hx: number,
  hy: number,
  headAng: number,
  c: number,
  emotion: CreatureEmotion,
  blinkNow: boolean,
  flat: boolean,
  _flatCol: string,
  flatDark: string,
  lenScale: number,
  widScale: number,
  wavePhase: number,
  barbelSway: number,
  scanU: number,
  t: XrayTheme,
): void {
  const { spines, totalLen } = buildSpines(
    chunks,
    c,
    (u) => lerp(c * 0.37, c * 0.14, Math.pow(u, 0.85)),
    0.042,
    wavePhase,
  );

  for (let si = 0; si < spines.length; si++) {
    const sp = spines[si];
    if (sp.length < 2) continue;

    // Soft tapered translucent paddle tail with fading tail vertebrae dots
    if (si === spines.length - 1) {
      const { tail, tang } = tailTangent(sp);
      ctx.save();
      ctx.translate(tail.x, tail.y);
      ctx.rotate(tang);
      const traceTailLeaf = (w: number, l: number) => {
        ctx.beginPath();
        ctx.moveTo(-c * 0.10, -w * 0.55);
        ctx.quadraticCurveTo(l * 0.42, -w * 1.05, l, 0);
        ctx.quadraticCurveTo(l * 0.42, w * 1.05, -c * 0.10, w * 0.55);
        ctx.closePath();
      };
      if (flat) {
        ctx.fillStyle = flatDark;
        traceTailLeaf(c * 0.18, c * 0.44);
        ctx.fill();
      } else {
        ctx.fillStyle = rgba(t.auraCol, t.auraAlpha);
        traceTailLeaf(c * 0.24, c * 0.49);
        ctx.fill();

        ctx.fillStyle = rgba(t.bodyFill, t.bodyAlpha);
        ctx.strokeStyle = rgba(t.rimCol, t.rimAlpha * 0.9);
        ctx.lineWidth = Math.max(1.1, c * 0.034);
        traceTailLeaf(c * 0.17, c * 0.43);
        ctx.fill();
        ctx.stroke();

        const tailBand = Math.exp(-Math.pow((0.97 - scanU) / 0.12, 2));
        const dotCol = mixHex(t.boneCol, t.boneBright, tailBand);
        for (const [txp, tr, ta] of [
          [c * 0.06, c * 0.046, 0.88],
          [c * 0.17, c * 0.034, 0.70],
          [c * 0.27, c * 0.023, 0.48],
        ] as const) {
          ctx.fillStyle = rgba(t.boneOutline, t.boneOutlineAlpha * ta);
          ctx.beginPath();
          ctx.arc(txp, 0, tr * 1.30, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = rgba(dotCol, Math.min(1, ta + tailBand * 0.22));
          ctx.beginPath();
          ctx.arc(txp, 0, tr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    if (flat) {
      ctx.fillStyle = flatDark;
      traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
      ctx.fill();
      continue;
    }

    // Soft outer x-ray glow aura
    ctx.fillStyle = rgba(t.auraCol, t.auraAlpha);
    traceEnvelope(ctx, sp, 0, 0, 1.18, 0, c);
    ctx.fill();

    // Translucent body film / gel
    ctx.fillStyle = rgba(t.bodyFill, t.bodyAlpha);
    traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
    ctx.fill();

    // Interior skeleton & sweeping x-ray scan band clipped strictly inside body
    ctx.save();
    traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
    ctx.clip();

    ctx.fillStyle = rgba(t.innerGlow, t.innerAlpha);
    traceEnvelope(ctx, sp, 0, -c * 0.03, 0.90, c * 0.10, c);
    ctx.fill();

    // Spine cord starting cleanly behind the head (never inside the head)
    const traceSpineLine = () => {
      ctx.beginPath();
      let started = false;
      for (let k = 0; k < sp.length; k++) {
        if (sp[k].s < c * 0.36) continue;
        if (!started) {
          ctx.moveTo(sp[k].x, sp[k].y);
          started = true;
        } else {
          ctx.lineTo(sp[k].x, sp[k].y);
        }
      }
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = rgba(t.boneOutline, t.boneOutlineAlpha * 0.85);
    ctx.lineWidth = Math.max(2.6, c * 0.115);
    traceSpineLine();
    ctx.stroke();

    ctx.strokeStyle = rgba(t.boneShade, 0.92);
    ctx.lineWidth = Math.max(1.4, c * 0.056);
    traceSpineLine();
    ctx.stroke();

    // Sculpted vertebrae beads + curved rib arcs ONLY inside the body (s >= 0.44c)
    const joints = sampleBeadsAcross([sp], totalLen, c * 0.32, c * 0.44);
    for (const { pt, u } of joints) {
      const tx = pt.ny;
      const ty = -pt.nx;
      const band = Math.exp(-Math.pow((u - scanU) / 0.12, 2));
      const bCol = mixHex(t.boneCol, t.boneBright, band * 0.95);
      const bShade = mixHex(t.boneShade, t.boneBright, band * 0.72);

      if (u <= 0.80) {
        const ribSpan = pt.r * 0.76;
        const sweep = pt.r * 0.42;
        const xL = pt.x + pt.nx * ribSpan - tx * sweep;
        const yL = pt.y + pt.ny * ribSpan - ty * sweep;
        const xR = pt.x - pt.nx * ribSpan - tx * sweep;
        const yR = pt.y - pt.ny * ribSpan - ty * sweep;
        const cxMid = pt.x + tx * pt.r * 0.22;
        const cyMid = pt.y + ty * pt.r * 0.22;

        if (band > 0.14) {
          ctx.strokeStyle = rgba(t.ribGlowCol, band * 0.42);
          ctx.lineWidth = Math.max(3.0, pt.r * 0.36);
          ctx.beginPath();
          ctx.moveTo(xL, yL);
          ctx.quadraticCurveTo(cxMid, cyMid, xR, yR);
          ctx.stroke();
        }

        // Dark x-ray contrast under-stroke so white/pale ribs pop cleanly inside translucent film
        ctx.strokeStyle = rgba(t.boneOutline, t.boneOutlineAlpha);
        ctx.lineWidth = Math.max(2.3, pt.r * 0.28);
        ctx.beginPath();
        ctx.moveTo(xL, yL);
        ctx.quadraticCurveTo(cxMid, cyMid, xR, yR);
        ctx.stroke();

        ctx.strokeStyle = rgba(bCol, 0.90 + band * 0.10);
        ctx.lineWidth = Math.max(1.5, pt.r * 0.19);
        ctx.beginPath();
        ctx.moveTo(xL, yL);
        ctx.quadraticCurveTo(cxMid, cyMid, xR, yR);
        ctx.stroke();

        ctx.fillStyle = bCol;
        const tipR = Math.max(1.0, pt.r * 0.095);
        ctx.beginPath();
        ctx.arc(xL, yL, tipR, 0, Math.PI * 2);
        ctx.arc(xR, yR, tipR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sculpted vertebra bead
      const vr = Math.max(1.9, pt.r * (0.27 + band * 0.06));
      if (band > 0.15) {
        ctx.fillStyle = rgba(t.ribGlowCol, band * 0.36);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, vr * 1.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = rgba(t.boneOutline, t.boneOutlineAlpha);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, vr * 1.18, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = bShade;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, vr, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = bCol;
      ctx.beginPath();
      ctx.arc(pt.x - pt.nx * vr * 0.12, pt.y - pt.ny * vr * 0.12, vr * 0.74, 0, Math.PI * 2);
      ctx.fill();
    }

    // Signature FX: Soft luminous x-ray scan band sweeping smoothly along the body
    if (scanU > -0.10 && scanU < 1.10) {
      const scanS = clamp01(scanU) * totalLen;
      if (scanS >= sp[0].s - c * 0.15 && scanS <= sp[sp.length - 1].s + c * 0.15) {
        const spPt = sampleAcrossSpines([sp], clamp01(scanS / totalLen) * totalLen);
        if (spPt) {
          const tx = spPt.ny;
          const ty = -spPt.nx;
          const halfW = spPt.r * 1.25;
          const grad = ctx.createLinearGradient(
            spPt.x - tx * c * 0.28,
            spPt.y - ty * c * 0.28,
            spPt.x + tx * c * 0.22,
            spPt.y + ty * c * 0.22,
          );
          grad.addColorStop(0, t.scanEdge);
          grad.addColorStop(0.45, t.scanMid);
          grad.addColorStop(0.62, t.scanPeak);
          grad.addColorStop(0.76, t.scanMid);
          grad.addColorStop(1, t.scanEdge);

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(spPt.x + spPt.nx * halfW - tx * c * 0.28, spPt.y + spPt.ny * halfW - ty * c * 0.28);
          ctx.lineTo(spPt.x + spPt.nx * halfW + tx * c * 0.22, spPt.y + spPt.ny * halfW + ty * c * 0.22);
          ctx.lineTo(spPt.x - spPt.nx * halfW + tx * c * 0.22, spPt.y - spPt.ny * halfW + ty * c * 0.22);
          ctx.lineTo(spPt.x - spPt.nx * halfW - tx * c * 0.28, spPt.y - spPt.ny * halfW - ty * c * 0.28);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    ctx.restore();

    // Translucent outer membrane rim
    ctx.strokeStyle = rgba(t.rimCol, t.rimAlpha);
    ctx.lineWidth = Math.max(1.2, c * 0.042);
    traceEnvelope(ctx, sp, 0, 0, 1, 0, c);
    ctx.stroke();
  }

  // Head: Living, soft cartoon head in the catfish family (NO skull, NO internal head bones)
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(headAng);
  ctx.scale(lenScale, widScale);

  // Stubby rounded translucent catfish pectoral fins (set cleanly behind cheeks)
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = flat ? flatDark : rgba(t.bodyFill, Math.min(0.85, t.bodyAlpha + 0.16));
    ctx.beginPath();
    ctx.ellipse(-c * 0.30, side * c * 0.40, c * 0.145, c * 0.088, side * 0.52, 0, Math.PI * 2);
    ctx.fill();
    if (!flat) {
      ctx.strokeStyle = rgba(t.rimCol, t.rimAlpha * 0.90);
      ctx.lineWidth = Math.max(1.0, c * 0.032);
      ctx.stroke();
    }
  }

  // Sweeping handlebar catfish whiskers flared outward from snout (not hugging cheeks)
  for (const side of [-1, 1] as const) {
    drawRoundedBarbel(
      ctx,
      [
        [c * 0.27, side * c * 0.30],
        [c * 0.26, side * c * 0.70 + side * barbelSway * 0.4],
        [-c * 0.08, side * c * 0.74 + side * barbelSway * 0.8],
        [-c * 0.40, side * c * 0.56 + side * barbelSway],
      ],
      c * 0.088,
      c * 0.038,
      flat ? flatDark : rgba(t.barbelCol, t.barbelAlpha),
      flat ? undefined : t.barbelShadow,
      c,
    );
  }

  // Soft chunky rounded catfish head contour (broad cheeks, soft snout, seamless neck)
  const traceCatfishHead = (ox: number, oy: number, sx: number, sy: number) => {
    ctx.beginPath();
    ctx.moveTo(ox + c * 0.45 * sx, oy);
    ctx.bezierCurveTo(
      ox + c * 0.45 * sx, oy + c * 0.36 * sy,
      ox + c * 0.14 * sx, oy + c * 0.46 * sy,
      ox - c * 0.08 * sx, oy + c * 0.44 * sy,
    );
    ctx.bezierCurveTo(
      ox - c * 0.30 * sx, oy + c * 0.42 * sy,
      ox - c * 0.38 * sx, oy + c * 0.24 * sy,
      ox - c * 0.38 * sx, oy,
    );
    ctx.bezierCurveTo(
      ox - c * 0.38 * sx, oy - c * 0.24 * sy,
      ox - c * 0.30 * sx, oy - c * 0.42 * sy,
      ox - c * 0.08 * sx, oy - c * 0.44 * sy,
    );
    ctx.bezierCurveTo(
      ox + c * 0.14 * sx, oy - c * 0.46 * sy,
      ox + c * 0.45 * sx, oy - c * 0.36 * sy,
      ox + c * 0.45 * sx, oy,
    );
    ctx.closePath();
  };

  if (!flat) {
    ctx.fillStyle = rgba(t.auraCol, t.auraAlpha * 1.25);
    traceCatfishHead(c * 0.03, 0, 1.12, 1.12);
    ctx.fill();
  }

  if (flat) {
    ctx.fillStyle = flatDark;
    traceCatfishHead(c * 0.03, 0, 1.0, 1.0);
    ctx.fill();
  } else {
    // Soft translucent head dome matching body gel / ghost film
    ctx.fillStyle = rgba(t.headDark, t.headDarkAlpha);
    traceCatfishHead(c * 0.03, 0, 1.0, 1.0);
    ctx.fill();

    ctx.fillStyle = rgba(t.headCol, t.headAlpha);
    traceCatfishHead(c * 0.02, -c * 0.015, 0.93, 0.93);
    ctx.fill();

    // Soft glowing cheek/crown sheen for living volume
    ctx.fillStyle = rgba(t.headHi, t.headHiAlpha);
    ctx.beginPath();
    ctx.ellipse(c * 0.08, -c * 0.02, c * 0.24, c * 0.27, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing front/cheek rim (open at back so head flows seamlessly into neck)
    ctx.strokeStyle = rgba(t.rimCol, t.rimAlpha);
    ctx.lineWidth = Math.max(1.2, c * 0.040);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(c * 0.04, 0, c * 0.40, c * 0.43, 0, -2.22, 2.22);
    ctx.stroke();

    // Soft glowing eye aura behind each socket
    for (const side of [-1, 1] as const) {
      const g = ctx.createRadialGradient(c * 0.13, side * c * 0.215, c * 0.04, c * 0.13, side * c * 0.215, c * 0.28);
      g.addColorStop(0, rgba(t.eyeGlowCol, t.eyeGlowAlpha));
      g.addColorStop(0.55, rgba(t.eyeGlowCol, t.eyeGlowAlpha * 0.45));
      g.addColorStop(1, rgba(t.eyeGlowCol, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c * 0.13, side * c * 0.215, c * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawStandardMouth(ctx, c, emotion, t.mouthCol, c * 0.29, c * 0.025, 0.17, flat);

  for (const side of [-1, 1] as const) {
    drawCartoonEye(ctx, {
      ex: c * 0.13,
      ey: side * c * 0.215,
      side,
      r: c * 0.148,
      pupilX: c * 0.044,
      pupilY: 0,
      pupilR: c * 0.064,
      lidColor: t.lidCol,
      lidCover: t.lidCover,
      browSlant: t.browSlant,
      socketColor: t.socketCol,
      scleraColor: t.scleraCol,
      pupilColor: t.pupilCol,
      highlight: true,
      emotion,
      blinkNow,
      flat,
    });

    // Luminous inner iris glow & soft bloom over open eyes so they genuinely glow
    if (!flat && !blinkNow && emotion !== 'hurt') {
      const ex = c * 0.13;
      const ey = side * c * 0.215;
      const irisR = emotion === 'scared' ? c * 0.088 : c * 0.095;
      const px = emotion === 'scared' ? c * 0.015 : c * 0.044;
      ctx.save();
      ctx.strokeStyle = rgba(t.irisCol, 0.85);
      ctx.lineWidth = Math.max(1.2, c * 0.028);
      ctx.beginPath();
      ctx.arc(ex + px, ey, irisR * 0.78, 0, Math.PI * 2);
      ctx.stroke();

      const bloom = ctx.createRadialGradient(ex, ey, c * 0.03, ex, ey, c * 0.22);
      bloom.addColorStop(0, rgba(t.eyeGlowCol, 0.24));
      bloom.addColorStop(1, rgba(t.eyeGlowCol, 0));
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(ex, ey, c * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}
