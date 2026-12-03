// Лаборатория раздела 10: красные стены как пятно заразы (эпоха 0).
// Чистая отрисовка Canvas 2D без состояния: слой риска на всё поле одной функцией.
// Три заметно разных варианта:
//   A — «Акварельная капля» (плавная диффузия краски в воде)
//   B — «Слоистая дымка» (плавные векторные изолинии в духе Alto)
//   C — «Споровая взвесь» (тёмно-вишнёвая дымка + дрейфующее облако светящихся спор-капель)
// + единый прорыв r4 (надорванная ткань и шевеление внутри) и чистая ткань safe.

import type { RiskTier } from '../../src/alt/art';

export type RiskVariant = 'A' | 'B' | 'C';

type Ctx = CanvasRenderingContext2D;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Постоянный псевдослучайный хэш в [0, 1). */
function hash2(x: number, y: number, k = 0): number {
  const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Плотность заразы для каждой ступени. safe и null (открыто) дают 0. */
function tierDensity(tier: RiskTier | null): number {
  switch (tier) {
    case 'd0':
      return 0.25;
    case 'r1':
      return 0.40;
    case 'd1':
      return 0.54;
    case 'r2':
      return 0.68;
    case 'd2':
      return 0.80;
    case 'r3':
      return 0.94;
    case 'r4':
      return 0.98;
    default:
      return 0;
  }
}

interface FieldData {
  w: number;
  h: number;
  tiers: (RiskTier | null)[];
  /** Сглаженная и слегка сдвинутая с сетки непрерывная плотность заразы [0..1]. */
  sample: (gx: number, gy: number, phase: number, reduce: boolean) => number;
  /** Маска защиты чистых/открытых зон [0..1]: 0 — чисто (open/safe), 1 — можно рисовать заразу. */
  wallMask: (gx: number, gy: number, phase: number, reduce: boolean) => number;
}

/**
 * Строит непрерывное скалярное поле заразы по сетке tierAt(x, y).
 * Клетки safe и open (null) не обводятся квадратами: они отталкивают поле плавным органическим мениском,
 * чтобы цифры на открытом полу и здоровая ткань safe всегда оставались чистыми.
 */
function buildField(w: number, h: number, tierAt: (x: number, y: number) => RiskTier | null): FieldData {
  const n = w * h;
  const tiers: (RiskTier | null)[] = new Array(n);
  const raw = new Float32Array(n);
  const solid = new Float32Array(n);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = tierAt(x, y);
      const idx = y * w + x;
      tiers[idx] = t;
      if (t === null) {
        raw[idx] = -0.34;
        solid[idx] = 0;
      } else if (t === 'safe') {
        raw[idx] = -0.26;
        solid[idx] = 0;
      } else {
        raw[idx] = tierDensity(t);
        solid[idx] = 1;
      }
    }
  }

  // За границей поля продлеваем граничные клетки (тор), чтобы пятно не сжималось от краёв.
  const atGrid = (arr: Float32Array, x: number, y: number): number => {
    const cx = Math.max(0, Math.min(w - 1, x));
    const cy = Math.max(0, Math.min(h - 1, y));
    return arr[cy * w + cx];
  };

  const bilerp = (arr: Float32Array, gx: number, gy: number): number => {
    const px = gx - 0.5;
    const py = gy - 0.5;
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const fx = smoothstep(0, 1, px - x0);
    const fy = smoothstep(0, 1, py - y0);
    const a = atGrid(arr, x0, y0);
    const b = atGrid(arr, x0 + 1, y0);
    const c = atGrid(arr, x0, y0 + 1);
    const d = atGrid(arr, x0 + 1, y0 + 1);
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
  };

  const blurred = new Float32Array(n);
  const blurredMask = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let mSum = 0;
      let wSum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const wt = dx === 0 && dy === 0 ? 4.2 : dx === 0 || dy === 0 ? 1.55 : 0.7;
          const v = atGrid(raw, x + dx, y + dy);
          const m = atGrid(solid, x + dx, y + dy);
          sum += v * wt;
          mSum += m * wt;
          wSum += wt;
        }
      }
      const self = raw[y * w + x];
      const avg = sum / wSum;
      blurred[y * w + x] = self < 0 ? Math.min(self * 0.55, avg) : lerp(avg, self, 0.44);
      blurredMask[y * w + x] = solid[y * w + x] === 0 ? Math.min(0.16, mSum / wSum) : lerp(mSum / wSum, 1, 0.58);
    }
  }

  const warp = (gx: number, gy: number, phase: number, reduce: boolean): [number, number] => {
    const p = reduce ? 0 : phase;
    const wx = Math.sin(gy * 1.45 + p) * 0.16 + Math.cos((gx + gy) * 1.9 - p * 0.7) * 0.08;
    const wy = Math.cos(gx * 1.38 - p) * 0.16 + Math.sin((gx - gy) * 1.85 + p * 0.8) * 0.08;
    return [gx + wx, gy + wy];
  };

  const wallMask = (gx: number, gy: number, phase: number, reduce: boolean): number => {
    const [wx, wy] = warp(gx, gy, phase, reduce);
    const m = bilerp(blurredMask, wx, wy);
    const cx = Math.floor(gx);
    const cy = Math.floor(gy);
    let localClear = 1;
    if (cx >= 0 && cy >= 0 && cx < w && cy < h) {
      const t = tiers[cy * w + cx];
      if (t === null || t === 'safe') {
        const dx = gx - (cx + 0.5);
        const dy = gy - (cy + 0.5);
        const r = Math.hypot(dx, dy);
        const edge = t === null ? 0.46 : 0.44;
        localClear = smoothstep(edge - 0.14, edge + 0.12, r);
      }
    }
    return clamp01(smoothstep(0.28, 0.66, m) * localClear);
  };

  const sample = (gx: number, gy: number, phase: number, reduce: boolean): number => {
    const [wx, wy] = warp(gx, gy, phase, reduce);
    const base = bilerp(blurred, wx, wy);
    if (base <= 0) return 0;
    const breath = reduce ? 1 : 1 + 0.09 * Math.sin(phase + gx * 0.65 + gy * 0.48) + 0.05 * Math.cos(phase * 2 - gx * 0.9);
    const mask = wallMask(gx, gy, phase, reduce);
    return clamp01(base * breath * mask);
  };

  return { w, h, tiers, sample, wallMask };
}

// ============================================================================
// ОБЩИЕ ЭЛЕМЕНТЫ: ЧИСТАЯ ТКАНЬ SAFE, СПОРЫ И ПРОРЫВ R4
// ============================================================================

/** Деликатный здоровый блеск на safe-клетках: без колец и дымки. */
function drawSafeHealthySheen(ctx: Ctx, field: FieldData, cell: number): void {
  const { w, h, tiers } = field;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (tiers[y * w + x] !== 'safe') continue;
      const cx = (x + 0.5) * cell;
      const cy = (y + 0.5) * cell;
      const g = ctx.createRadialGradient(cx - cell * 0.08, cy - cell * 0.1, cell * 0.04, cx, cy, cell * 0.46);
      g.addColorStop(0, 'rgba(155, 245, 238, 0.16)');
      g.addColorStop(0.55, 'rgba(127, 224, 224, 0.07)');
      g.addColorStop(1, 'rgba(127, 224, 224, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
}

/** Редкие мягко дрейфующие споры заразы по всей зоне риска. */
function drawSpores(
  ctx: Ctx,
  field: FieldData,
  cell: number,
  phase: number,
  reduce: boolean,
  countPerCell: number,
  sizeScale = 1,
): void {
  const { w, h } = field;
  const count = Math.round(w * h * countPerCell);

  ctx.save();
  for (let i = 0; i < count; i++) {
    const sx0 = hash2(i, 1, 11) * w;
    const sy0 = hash2(i, 2, 17) * h;
    const speed = 0.20 + hash2(i, 3, 23) * 0.24;
    const ang = hash2(i, 4, 31) * Math.PI * 2;
    const drift = reduce ? 0 : Math.sin(phase + i * 1.7) * 0.24 * speed + 0.12 * Math.cos(phase + i * 0.9);
    const gx = (sx0 + Math.cos(ang + phase * 0.25) * drift + w) % w;
    const gy = (sy0 + Math.sin(ang + phase * 0.25) * drift + h) % h;

    const d = field.sample(gx, gy, phase, reduce);
    if (d < 0.18) continue;

    const px = gx * cell;
    const py = gy * cell;
    const life = reduce ? 0.88 : 0.50 + 0.50 * (0.5 + 0.5 * Math.sin(phase + i * 2.3));
    const alpha = clamp01((d - 0.14) * 1.2) * life;
    const r = cell * lerp(0.028, 0.056, hash2(i, 5, 41)) * sizeScale;

    const glowR = r * 2.8;
    const g = ctx.createRadialGradient(px, py, 0, px, py, glowR);
    g.addColorStop(0, `rgba(255, 160, 142, ${0.56 * alpha})`);
    g.addColorStop(0.45, `rgba(255, 94, 88, ${0.26 * alpha})`);
    g.addColorStop(1, 'rgba(255, 94, 88, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, glowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(255, 222, 208, ${0.92 * alpha})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Клетка r4 (мина точно есть): ткань надорвана (разошедшиеся края разрыва + подпалина),
 * в глубокой щели шевелятся живые доли вируса. Чётко отличается от «дымки вокруг».
 */
function drawR4Breach(ctx: Ctx, cx: number, cy: number, cell: number, phase: number, reduce: boolean, seed: number): void {
  const p = reduce ? 0.4 : phase + seed * 1.3;
  const breath = reduce ? 0 : Math.sin(p);
  const squirm = reduce ? 0 : Math.sin(p) * 0.10;
  const squirmY = reduce ? 0 : Math.cos(p * 2) * 0.022;
  const tilt = -0.52;

  ctx.save();
  ctx.translate(cx, cy);

  // Воспалённый тёмно-вишнёвый ореол вокруг надрыва: отделяет прорыв даже от зелёного биома.
  const aura = ctx.createRadialGradient(0, 0, cell * 0.08, 0, 0, cell * 0.54);
  aura.addColorStop(0, 'rgba(38, 4, 16, 0.72)');
  aura.addColorStop(0.48, 'rgba(135, 16, 42, 0.44)');
  aura.addColorStop(0.8, 'rgba(255, 92, 82, 0.22)');
  aura.addColorStop(1, 'rgba(255, 107, 94, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, cell * 0.54, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(tilt);

  const halfL = cell * 0.37;
  const openW = cell * (0.14 + breath * 0.024);

  // Органический изогнутый S-надрыв с двумя слегка отогнутыми губами ткани.
  const traceTear = (scaleW: number, skew = 0) => {
    const w = openW * scaleW;
    ctx.beginPath();
    ctx.moveTo(-halfL, cell * 0.018);
    ctx.bezierCurveTo(
      -halfL * 0.46,
      -w * 1.25 + skew,
      halfL * 0.30,
      -w * 0.92 - skew,
      halfL,
      -cell * 0.018,
    );
    ctx.bezierCurveTo(
      halfL * 0.42,
      w * 1.22 - skew,
      -halfL * 0.32,
      w * 0.95 + skew,
      -halfL,
      cell * 0.018,
    );
    ctx.closePath();
  };

  // Приподнятые рваные створки ткани (верхняя и нижняя «губа» разрыва).
  ctx.fillStyle = 'rgba(255, 134, 122, 0.38)';
  traceTear(1.36);
  ctx.fill();

  // Светлый надорванный край мембраны (ровный контур без неряшливой дрожи).
  ctx.strokeStyle = '#FFA092';
  ctx.lineWidth = Math.max(1.3, cell * 0.044);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  traceTear(1.16);
  ctx.stroke();

  // Тёмный срез стенки.
  ctx.strokeStyle = '#330414';
  ctx.lineWidth = Math.max(1.1, cell * 0.036);
  traceTear(1.04);
  ctx.stroke();

  // Глубокая чёрно-бордовая полость разрыва.
  traceTear(1.0);
  ctx.fillStyle = '#15020A';
  ctx.fill();

  // Шевеление внутри полости.
  ctx.save();
  traceTear(0.95);
  ctx.clip();

  const innerGlow = ctx.createRadialGradient(squirm * cell, squirmY * cell, 0, 0, 0, halfL * 0.85);
  innerGlow.addColorStop(0, 'rgba(255, 102, 88, 0.65)');
  innerGlow.addColorStop(0.6, 'rgba(182, 22, 46, 0.42)');
  innerGlow.addColorStop(1, 'rgba(21, 2, 10, 0)');
  ctx.fillStyle = innerGlow;
  ctx.fillRect(-halfL, -openW * 1.5, halfL * 2, openW * 3);

  // Живые перекатывающиеся отростки/сегменты вируса в трещине.
  const lx1 = (-0.12 + squirm * 0.85) * cell;
  const lx2 = (0.12 + squirm * 0.70) * cell;
  const lobeR = cell * (0.095 + breath * 0.010);

  ctx.fillStyle = '#B82038';
  ctx.beginPath();
  ctx.arc(lx1, cell * 0.025 + squirmY * cell, lobeR * 0.95, 0, Math.PI * 2);
  ctx.arc(lx2, -cell * 0.022 - squirmY * cell, lobeR * 0.88, 0, Math.PI * 2);
  ctx.fill();

  // Главное яркое коралловое тело: три перекатывающиеся живые доли внутри трещины (без «глаза-наклейки»).
  const coreX = squirm * cell * 1.15;
  const coreY = squirmY * cell * 1.1;
  ctx.fillStyle = '#FF6254';
  ctx.beginPath();
  ctx.ellipse(coreX, coreY, cell * 0.115, cell * 0.080, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FF8C7A';
  ctx.beginPath();
  ctx.arc(coreX - cell * 0.065, coreY + cell * 0.014, cell * 0.052, 0, Math.PI * 2);
  ctx.arc(coreX + cell * 0.068, coreY - cell * 0.012, cell * 0.048, 0, Math.PI * 2);
  ctx.fill();

  // Чистый мягкий блик на центральной доле.
  ctx.fillStyle = '#FFE0D4';
  ctx.beginPath();
  ctx.ellipse(coreX - cell * 0.018, coreY - cell * 0.024, cell * 0.044, cell * 0.020, -0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

function drawAllR4(ctx: Ctx, field: FieldData, cell: number, phase: number, reduce: boolean): void {
  const { w, h, tiers } = field;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (tiers[y * w + x] === 'r4') {
        drawR4Breach(ctx, (x + 0.5) * cell, (y + 0.5) * cell, cell, phase, reduce, x * 7 + y * 13);
      }
    }
  }
}

// ============================================================================
// ВСПОМОГАТЕЛЬНЫЙ БУФЕР ДЛЯ МЯГКИХ ПЯТЕН (НЕЙТРАЛИЗУЕТ ЗЕЛЁНЫЙ БЕЗ ГРЯЗИ)
// ============================================================================

let sharedBuf: HTMLCanvasElement | null = null;
function getBuffer(bw: number, bh: number): HTMLCanvasElement {
  if (!sharedBuf) sharedBuf = document.createElement('canvas');
  if (sharedBuf.width !== bw || sharedBuf.height !== bh) {
    sharedBuf.width = bw;
    sharedBuf.height = bh;
  }
  return sharedBuf;
}

/**
 * Палитра-переводчик плотности заразы: сначала слегка гасит зелёный/лиловый фон тёмной малиной,
 * затем раскрывает чистый коралл #FF6B5E — без грязного буро-оранжевого смешения.
 */
function coralContagionRGBA(u: number, maxAlpha: number, rimBoost = 0): [number, number, number, number] {
  const darkMix = smoothstep(0.05, 0.55, u);
  const brightMix = smoothstep(0.32, 0.96, u);
  // От глубокого малиново-сливового (#4A0A26) к чистому живому кораллу (#FF645C) и тёплому пику (#FF8678).
  const r = lerp(112, 255, smoothstep(0.06, 0.65, u));
  const g = lerp(16, 48, darkMix) + brightMix * 68;
  const b = lerp(52, 82, darkMix) + brightMix * 10;
  const a = clamp01(u * maxAlpha + rimBoost);
  return [Math.round(r), Math.round(g), Math.round(b), a];
}

function renderDensityWash(
  ctx: Ctx,
  field: FieldData,
  cell: number,
  phase: number,
  reduce: boolean,
  colorAt: (d: number, gx: number, gy: number) => [number, number, number, number],
  composite: GlobalCompositeOperation = 'source-over',
): void {
  const sub = 14;
  const bw = Math.max(16, Math.round(field.w * sub));
  const bh = Math.max(16, Math.round(field.h * sub));
  const buf = getBuffer(bw, bh);
  const bctx = buf.getContext('2d')!;
  const img = bctx.createImageData(bw, bh);
  const data = img.data;

  for (let py = 0; py < bh; py++) {
    const gy = (py + 0.5) / sub;
    for (let px = 0; px < bw; px++) {
      const gx = (px + 0.5) / sub;
      const d = field.sample(gx, gy, phase, reduce);
      const idx = (py * bw + px) * 4;
      if (d <= 0.015) {
        data[idx + 3] = 0;
        continue;
      }
      const [r, g, b, a] = colorAt(d, gx, gy);
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = Math.round(clamp01(a) * 255);
    }
  }
  bctx.putImageData(img, 0, 0);

  ctx.save();
  ctx.globalCompositeOperation = composite;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(buf, 0, 0, field.w * cell, field.h * cell);
  ctx.restore();
}

/** Гасит зелёный/жёлтый подтон ткани через multiply-розово-малиновую тень, чтобы коралл не бурел на кислотном биоме. */
function renderAntiMudBase(ctx: Ctx, field: FieldData, cell: number, phase: number, reduce: boolean, strength: number): void {
  renderDensityWash(
    ctx,
    field,
    cell,
    phase,
    reduce,
    (d) => {
      const u = smoothstep(0.06, 0.9, d);
      return [245, Math.round(lerp(255, 68, u * strength)), Math.round(lerp(255, 136, u * strength)), clamp01(u * strength)];
    },
    'multiply',
  );
}

// ============================================================================
// ВАРИАНТ A — «Акварельная капля» (мягкая диффузия краски в воде)
// ============================================================================

export function paintRiskFieldA(
  ctx: Ctx,
  w: number,
  h: number,
  cell: number,
  tierAt: (x: number, y: number) => RiskTier | null,
  t: number,
  _epoch: number,
  reduce: boolean,
): void {
  const phase = t * Math.PI * 2;
  const field = buildField(w, h, tierAt);

  renderAntiMudBase(ctx, field, cell, phase, reduce, 0.72);
  renderDensityWash(ctx, field, cell, phase, reduce, (d) => {
    const u = smoothstep(0.04, 0.94, d);
    const rim = Math.exp(-Math.pow((u - 0.34) / 0.14, 2)) * 0.055;
    return coralContagionRGBA(u, 0.68, rim);
  });

  drawSafeHealthySheen(ctx, field, cell);
  drawSpores(ctx, field, cell, phase, reduce, 0.24, 1.0);
  drawAllR4(ctx, field, cell, phase, reduce);
}

// ============================================================================
// ВАРИАНТ B — «Слоистая дымка» (плавные векторные изолинии в духе Alto)
// ============================================================================

type Pt = [number, number];

function extractContours(
  sampleGrid: (ix: number, iy: number) => number,
  cols: number,
  rows: number,
  threshold: number,
): Pt[][] {
  const segs: [Pt, Pt][] = [];
  const interp = (v1: number, v2: number): number => {
    const denom = v2 - v1;
    if (Math.abs(denom) < 1e-6) return 0.5;
    return clamp01((threshold - v1) / denom);
  };
  const keyOf = (p: Pt) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
  const pushSeg = (a: Pt, b: Pt) => {
    if (keyOf(a) !== keyOf(b)) segs.push([a, b]);
  };

  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      const tl = sampleGrid(x, y);
      const tr = sampleGrid(x + 1, y);
      const br = sampleGrid(x + 1, y + 1);
      const bl = sampleGrid(x, y + 1);
      const code =
        (tl >= threshold ? 8 : 0) |
        (tr >= threshold ? 4 : 0) |
        (br >= threshold ? 2 : 0) |
        (bl >= threshold ? 1 : 0);
      if (code === 0 || code === 15) continue;

      const top: Pt = [x + interp(tl, tr), y];
      const right: Pt = [x + 1, y + interp(tr, br)];
      const bottom: Pt = [x + interp(bl, br), y + 1];
      const left: Pt = [x, y + interp(tl, bl)];

      switch (code) {
        case 1:
        case 14:
          pushSeg(left, bottom);
          break;
        case 2:
        case 13:
          pushSeg(bottom, right);
          break;
        case 3:
        case 12:
          pushSeg(left, right);
          break;
        case 4:
        case 11:
          pushSeg(top, right);
          break;
        case 5:
          pushSeg(left, top);
          pushSeg(bottom, right);
          break;
        case 6:
        case 9:
          pushSeg(top, bottom);
          break;
        case 7:
        case 8:
          pushSeg(left, top);
          break;
        case 10:
          pushSeg(left, bottom);
          pushSeg(top, right);
          break;
      }
    }
  }

  const adj = new Map<string, number[]>();
  segs.forEach(([a, b], idx) => {
    const ka = keyOf(a);
    const kb = keyOf(b);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka)!.push(idx);
    adj.get(kb)!.push(idx);
  });

  const used = new Uint8Array(segs.length);
  const loops: Pt[][] = [];

  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const chain: Pt[] = [segs[i][0], segs[i][1]];

    while (true) {
      const tail = chain[chain.length - 1];
      const list = adj.get(keyOf(tail));
      if (!list) break;
      let nextIdx = -1;
      for (const cand of list) {
        if (!used[cand]) {
          nextIdx = cand;
          break;
        }
      }
      if (nextIdx === -1) break;
      used[nextIdx] = 1;
      const [a, b] = segs[nextIdx];
      chain.push(keyOf(a) === keyOf(tail) ? b : a);
    }

    while (true) {
      const head = chain[0];
      const list = adj.get(keyOf(head));
      if (!list) break;
      let prevIdx = -1;
      for (const cand of list) {
        if (!used[cand]) {
          prevIdx = cand;
          break;
        }
      }
      if (prevIdx === -1) break;
      used[prevIdx] = 1;
      const [a, b] = segs[prevIdx];
      chain.unshift(keyOf(a) === keyOf(head) ? b : a);
    }

    if (chain.length >= 3) loops.push(chain);
  }

  return loops;
}

function traceSmoothLoop(ctx: Ctx, pts: Pt[], scaleX: number, scaleY: number): void {
  const n = pts.length;
  const closed = Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]) < 0.02;
  const m = closed ? n - 1 : n;
  if (m < 3) return;

  if (closed) {
    const startX = ((pts[m - 1][0] + pts[0][0]) * 0.5) * scaleX;
    const startY = ((pts[m - 1][1] + pts[0][1]) * 0.5) * scaleY;
    ctx.moveTo(startX, startY);
    for (let i = 0; i < m; i++) {
      const curr = pts[i];
      const next = pts[(i + 1) % m];
      const mx = ((curr[0] + next[0]) * 0.5) * scaleX;
      const my = ((curr[1] + next[1]) * 0.5) * scaleY;
      ctx.quadraticCurveTo(curr[0] * scaleX, curr[1] * scaleY, mx, my);
    }
    ctx.closePath();
  } else {
    ctx.moveTo(pts[0][0] * scaleX, pts[0][1] * scaleY);
    for (let i = 1; i < m - 1; i++) {
      const mx = ((pts[i][0] + pts[i + 1][0]) * 0.5) * scaleX;
      const my = ((pts[i][1] + pts[i + 1][1]) * 0.5) * scaleY;
      ctx.quadraticCurveTo(pts[i][0] * scaleX, pts[i][1] * scaleY, mx, my);
    }
    ctx.lineTo(pts[m - 1][0] * scaleX, pts[m - 1][1] * scaleY);
  }
}

export function paintRiskFieldB(
  ctx: Ctx,
  w: number,
  h: number,
  cell: number,
  tierAt: (x: number, y: number) => RiskTier | null,
  t: number,
  _epoch: number,
  reduce: boolean,
): void {
  const phase = t * Math.PI * 2;
  const field = buildField(w, h, tierAt);

  renderAntiMudBase(ctx, field, cell, phase, reduce, 0.65);

  // Выходим за края на 1.5 клетки (продолжая граничную плотность), а кольцо падинга 0 закрывает контур за кадром.
  const sub = 4;
  const pad = 3;
  const cols = w * sub + 1 + pad * 2;
  const rows = h * sub + 1 + pad * 2;
  const grid = new Float32Array(cols * rows);
  for (let iy = 0; iy < rows; iy++) {
    const gy = (iy - pad) / sub;
    for (let ix = 0; ix < cols; ix++) {
      const gx = (ix - pad) / sub;
      if (ix === 0 || iy === 0 || ix === cols - 1 || iy === rows - 1) {
        grid[iy * cols + ix] = 0;
      } else {
        const cx = Math.max(0.01, Math.min(w - 0.01, gx));
        const cy = Math.max(0.01, Math.min(h - 0.01, gy));
        grid[iy * cols + ix] = field.sample(cx, cy, phase, reduce);
      }
    }
  }
  const sampleGrid = (ix: number, iy: number) => grid[iy * cols + ix];

  const layers: { thresh: number; fill: string; softEdge: string; edgeW: number }[] = [
    { thresh: 0.14, fill: 'rgba(218, 62, 92, 0.25)', softEdge: 'rgba(255, 118, 126, 0.14)', edgeW: cell * 0.10 },
    { thresh: 0.37, fill: 'rgba(250, 78, 82, 0.29)', softEdge: 'rgba(255, 128, 116, 0.18)', edgeW: cell * 0.075 },
    { thresh: 0.63, fill: 'rgba(255, 96, 84, 0.35)', softEdge: 'rgba(255, 174, 152, 0.24)', edgeW: cell * 0.05 },
  ];

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w * cell, h * cell);
  ctx.clip();

  const sx = cell / sub;
  const sy = cell / sub;
  for (const layer of layers) {
    const loops = extractContours(sampleGrid, cols, rows, layer.thresh);
    if (!loops.length) continue;
    ctx.save();
    ctx.translate(-pad * sx, -pad * sy);
    ctx.beginPath();
    for (const loop of loops) traceSmoothLoop(ctx, loop, sx, sy);
    ctx.fillStyle = layer.fill;
    ctx.fill('evenodd');
    ctx.strokeStyle = layer.softEdge;
    ctx.lineWidth = layer.edgeW;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  drawSafeHealthySheen(ctx, field, cell);
  drawSpores(ctx, field, cell, phase, reduce, 0.22, 1.0);
  drawAllR4(ctx, field, cell, phase, reduce);
}

// ============================================================================
// ВАРИАНТ C — «Споровая взвесь» (тёмная дымка + облако живых капель-спор)
// ============================================================================

export function paintRiskFieldC(
  ctx: Ctx,
  w: number,
  h: number,
  cell: number,
  tierAt: (x: number, y: number) => RiskTier | null,
  t: number,
  _epoch: number,
  reduce: boolean,
): void {
  const phase = t * Math.PI * 2;
  const field = buildField(w, h, tierAt);

  // Глубокая анти-грязевая малиновая подложка + лёгкое коралловое свечение, чтобы солировали капли-споры.
  renderAntiMudBase(ctx, field, cell, phase, reduce, 0.80);
  renderDensityWash(ctx, field, cell, phase, reduce, (d) => {
    const u = smoothstep(0.06, 0.94, d);
    return coralContagionRGBA(u, 0.44);
  });

  // Богатая взвесь чётких светящихся капелек-пузырьков заразы (без грязи и ломаных линий).
  const count = Math.round(w * h * 1.8);
  ctx.save();
  for (let i = 0; i < count; i++) {
    const bx = hash2(i, 3, 101) * w;
    const by = hash2(i, 7, 109) * h;
    const ang = hash2(i, 11, 127) * Math.PI * 2;
    const amp = 0.14 + hash2(i, 13, 139) * 0.16;
    const drift = reduce ? 0 : Math.sin(phase + i * 1.3) * amp;
    const gx = (bx + Math.cos(ang + phase * 0.18) * drift + w) % w;
    const gy = (by + Math.sin(ang + phase * 0.18) * drift + h) % h;

    const d = field.sample(gx, gy, phase, reduce);
    const threshold = lerp(0.14, 0.68, hash2(i, 17, 151));
    if (d < threshold) continue;

    const px = gx * cell;
    const py = gy * cell;
    const pop = smoothstep(threshold, threshold + 0.16, d);
    const pulse = reduce ? 1 : 0.80 + 0.20 * Math.sin(phase + i * 2.1);
    const sizeRng = hash2(i, 19, 163);
    const r = cell * lerp(0.036, 0.105, sizeRng * sizeRng) * (0.68 + 0.32 * d);

    // Мягкий коралловый ореол вокруг каждой капли.
    const haloR = r * 2.3;
    const g = ctx.createRadialGradient(px, py, 0, px, py, haloR);
    g.addColorStop(0, `rgba(255, 112, 102, ${0.46 * pop * pulse})`);
    g.addColorStop(0.55, `rgba(255, 76, 86, ${0.20 * pop * pulse})`);
    g.addColorStop(1, 'rgba(255, 76, 86, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Чистая круглая везикула-спора с мягким бликом внутри.
    ctx.fillStyle = sizeRng > 0.68
      ? `rgba(255, 162, 148, ${0.78 * pop * pulse})`
      : `rgba(255, 96, 92, ${0.74 * pop * pulse})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();

    if (r > cell * 0.048) {
      ctx.fillStyle = `rgba(255, 224, 212, ${0.72 * pop * pulse})`;
      ctx.beginPath();
      ctx.arc(px - r * 0.28, py - r * 0.28, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  drawSafeHealthySheen(ctx, field, cell);
  drawAllR4(ctx, field, cell, phase, reduce);
}

/**
 * Основной экспорт слоя риска по контракту раздела 10 PLAN.md.
 * t — фаза цикла (0..1) или время в секундах; reduce — режим «Уменьшить анимации».
 */
export function paintRiskField(
  ctx: Ctx,
  w: number,
  h: number,
  cell: number,
  tierAt: (x: number, y: number) => RiskTier | null,
  t: number,
  epoch: number,
  reduce: boolean,
): void {
  paintRiskFieldA(ctx, w, h, cell, tierAt, t, epoch, reduce);
}
