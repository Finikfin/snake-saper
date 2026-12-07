// Арт режима «Альтернативный»: раскраска стен по угрозе, ягода, ворчащая мина, укус, взрыв, пыль.
// Только чистые функции рисования Canvas 2D без своего состояния: время задаёт вызывающий код (t от 0 до 1).
// Сигнатуры менять нельзя — от них зависит src/alt/alt-view.ts.

/**
 * Вид закрытой клетки («стены»):
 * safe — рядом ноль, мины точно нет; r1…r4 — граница поляны, от низкой угрозы до «точно мина»;
 * d0…d2 — глубина: очень приблизительно, сколько мин в этом участке (мало, средне, много).
 */
export type RiskTier = 'safe' | 'r1' | 'r2' | 'r3' | 'r4' | 'd0' | 'd1' | 'd2';
export const RISK_TIERS: RiskTier[] = ['safe', 'r1', 'r2', 'r3', 'r4', 'd0', 'd1', 'd2'];

type Ctx = CanvasRenderingContext2D;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Постоянная «случайность» в [0, 1) по номеру. */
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
  const r = Math.round(ar + (br - ar) * u);
  const g = Math.round(ag + (bg - ag) * u);
  const bl = Math.round(ab + (bb - ab) * u);
  return `rgb(${r},${g},${bl})`;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const q = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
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

function drawJaggedCrack(
  ctx: Ctx,
  pts: readonly [number, number][],
  s: number,
  width: number,
  darkCol: string,
  rimCol: string,
): void {
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  ctx.strokeStyle = rimCol;
  ctx.lineWidth = width * 1.35;
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const px = pts[i][0] * s + s * 0.012;
    const py = pts[i][1] * s + s * 0.015;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  ctx.strokeStyle = darkCol;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const px = pts[i][0] * s;
    const py = pts[i][1] * s;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

function drawEdgeThorn(ctx: Ctx, s: number, side: 0 | 1 | 2 | 3, pos: number, depth: number, halfW: number, col: string): void {
  ctx.fillStyle = col;
  ctx.beginPath();
  if (side === 0) {
    ctx.moveTo((pos - halfW) * s, 0);
    ctx.lineTo(pos * s, depth * s);
    ctx.lineTo((pos + halfW) * s, 0);
  } else if (side === 1) {
    ctx.moveTo(s, (pos - halfW) * s);
    ctx.lineTo((1 - depth) * s, pos * s);
    ctx.lineTo(s, (pos + halfW) * s);
  } else if (side === 2) {
    ctx.moveTo((pos - halfW) * s, s);
    ctx.lineTo(pos * s, (1 - depth) * s);
    ctx.lineTo((pos + halfW) * s, s);
  } else {
    ctx.moveTo(0, (pos - halfW) * s);
    ctx.lineTo(depth * s, pos * s);
    ctx.lineTo(0, (pos + halfW) * s);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Слой угрозы поверх готового спрайта закрытой клетки s×s (спрайт уже нарисован, кадр кешируется).
 * Рисовать только внутри плитки: вызывающий код включает composite 'source-atop'.
 */
export function paintRisk(ctx: Ctx, s: number, tier: RiskTier, _epoch: number): void {
  if (tier === 'safe') {
    // Мягкий светлый бирюзовый слой + плавные округлые S-волны (без колец и кругов).
    ctx.fillStyle = 'rgba(127,224,224,0.18)';
    ctx.fillRect(0, 0, s, s);

    const glow = ctx.createRadialGradient(s * 0.34, s * 0.28, s * 0.04, s * 0.48, s * 0.46, s * 0.72);
    glow.addColorStop(0, 'rgba(224,255,250,0.26)');
    glow.addColorStop(0.55, 'rgba(127,224,224,0.14)');
    glow.addColorStop(1, 'rgba(127,224,224,0.02)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, s, s);

    // Деликатная мягкая кайма без ощущения рамки-наклейки.
    ctx.strokeStyle = 'rgba(165,245,240,0.16)';
    ctx.lineWidth = Math.max(1.0, s * 0.036);
    roundRect(ctx, s * 0.08, s * 0.08, s * 0.84, s * 0.84, s * 0.22);
    ctx.stroke();

    // Плавные округлые волны: читаются по форме и светлоте и на светлых, и на тёмных биомах.
    ctx.lineCap = 'round';
    const drawWave = (yBase: number, x0: number, x1: number, amp: number, w: number, hiA: number) => {
      const mx = (x0 + x1) * 0.5;
      ctx.strokeStyle = 'rgba(16,66,72,0.20)';
      ctx.lineWidth = w * 1.15;
      ctx.beginPath();
      ctx.moveTo(x0 * s, (yBase + 0.022) * s);
      ctx.bezierCurveTo(
        (x0 + (mx - x0) * 0.55) * s,
        (yBase - amp + 0.022) * s,
        (mx + (x1 - mx) * 0.45) * s,
        (yBase + amp + 0.022) * s,
        x1 * s,
        (yBase + 0.022) * s,
      );
      ctx.stroke();

      ctx.strokeStyle = `rgba(232,255,252,${hiA})`;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x0 * s, yBase * s);
      ctx.bezierCurveTo(
        (x0 + (mx - x0) * 0.55) * s,
        (yBase - amp) * s,
        (mx + (x1 - mx) * 0.45) * s,
        (yBase + amp) * s,
        x1 * s,
        yBase * s,
      );
      ctx.stroke();
    };
    drawWave(0.41, 0.21, 0.79, 0.085, Math.max(1.4, s * 0.062), 0.72);
    drawWave(0.64, 0.28, 0.72, 0.072, Math.max(1.2, s * 0.052), 0.56);
    return;
  }

  const deep = tier[0] === 'd';
  const n = Number(tier[1]);

  if (deep) {
    // Глубина d0..d2: те же идеи вдвое слабее и без кричащего кораллового блеска; d0 нельзя спутать с safe.
    const darkAlphas = [0.14, 0.21, 0.30];
    const tintAlphas = [0.0, 0.06, 0.12];
    ctx.fillStyle = `rgba(14,8,24,${darkAlphas[n]})`;
    ctx.fillRect(0, 0, s, s);
    if (tintAlphas[n] > 0) {
      ctx.fillStyle = `rgba(165,54,68,${tintAlphas[n]})`;
      ctx.fillRect(0, 0, s, s);
    }

    if (n === 0) {
      // Две тонкие прямые засечки глубины: спокойно, плоско-угловато, явно не округлый светлый safe.
      ctx.strokeStyle = 'rgba(14,8,24,0.22)';
      ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(s * 0.30, s * 0.48);
      ctx.lineTo(s * 0.42, s * 0.36);
      ctx.moveTo(s * 0.58, s * 0.64);
      ctx.lineTo(s * 0.70, s * 0.52);
      ctx.stroke();
      return;
    }

    const w = Math.max(1.0, s * 0.030);
    const darkCrack = `rgba(14,6,20,${0.30 + n * 0.12})`;
    const rimCrack = `rgba(215,125,120,${0.16 + n * 0.12})`;
    drawJaggedCrack(
      ctx,
      [
        [0.26, 0.32],
        [0.42, 0.44],
        [0.36, 0.58],
      ],
      s,
      w,
      darkCrack,
      rimCrack,
    );
    if (n >= 2) {
      drawJaggedCrack(
        ctx,
        [
          [0.72, 0.34],
          [0.58, 0.48],
          [0.66, 0.64],
        ],
        s,
        w,
        darkCrack,
        rimCrack,
      );
    }
    return;
  }

  // Граница поляны r1..r4: чистое, не кричащее нарастание тьмы, кораллового тона и остроты формы.
  const darkA = [0, 0.14, 0.25, 0.38, 0.54][n];
  const coralA = [0, 0.07, 0.13, 0.20, 0.28][n];
  ctx.fillStyle = `rgba(20,5,13,${darkA})`;
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = `rgba(255,107,94,${coralA})`;
  ctx.fillRect(0, 0, s, s);

  if (n >= 2) {
    const vig = ctx.createRadialGradient(s * 0.5, s * 0.5, s * (0.36 - n * 0.045), s * 0.5, s * 0.5, s * 0.72);
    vig.addColorStop(0, 'rgba(255,107,94,0)');
    vig.addColorStop(1, `rgba(18,3,10,${0.13 * n})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, s, s);
  }

  const cw = Math.max(1.1, s * (0.030 + n * 0.006));
  const darkCrack = `rgba(18,3,10,${0.44 + n * 0.10})`;
  const rimCrack = `rgba(255,107,94,${0.32 + n * 0.13})`;

  // Чистые острые разломы без симметричного «крестика-отмены»:
  if (n === 1) {
    drawJaggedCrack(ctx, [[0.26, 0.28], [0.44, 0.42], [0.36, 0.58], [0.54, 0.70]], s, cw, darkCrack, rimCrack);
  } else if (n === 2) {
    drawJaggedCrack(ctx, [[0.22, 0.26], [0.42, 0.40], [0.34, 0.56], [0.50, 0.70]], s, cw, darkCrack, rimCrack);
    drawJaggedCrack(ctx, [[0.76, 0.28], [0.60, 0.44], [0.68, 0.62]], s, cw, darkCrack, rimCrack);
  } else if (n === 3) {
    drawJaggedCrack(ctx, [[0.20, 0.24], [0.44, 0.44], [0.32, 0.72]], s, cw, darkCrack, rimCrack);
    drawJaggedCrack(ctx, [[0.44, 0.44], [0.64, 0.36], [0.80, 0.24]], s, cw, darkCrack, rimCrack);
    drawJaggedCrack(ctx, [[0.44, 0.44], [0.58, 0.60], [0.76, 0.74]], s, cw, darkCrack, rimCrack);
  } else {
    drawJaggedCrack(ctx, [[0.18, 0.28], [0.42, 0.42], [0.34, 0.62], [0.22, 0.80]], s, cw * 1.05, darkCrack, rimCrack);
    drawJaggedCrack(ctx, [[0.42, 0.42], [0.62, 0.30], [0.80, 0.20]], s, cw * 1.05, darkCrack, rimCrack);
    drawJaggedCrack(ctx, [[0.42, 0.42], [0.62, 0.56], [0.82, 0.76]], s, cw * 1.05, darkCrack, rimCrack);
    drawJaggedCrack(ctx, [[0.56, 0.50], [0.48, 0.70], [0.58, 0.84]], s, cw * 0.9, darkCrack, rimCrack);
  }

  // Острые внутренние шипы по краям (нарастают от 1 маленького на r1 до 4 клыков на r4, без рамки).
  const thornCol = `rgba(255,107,94,${0.36 + n * 0.14})`;
  const depth = 0.08 + n * 0.026;
  const hw = 0.068 + n * 0.014;
  if (n >= 1) drawEdgeThorn(ctx, s, 1, 0.26, depth, hw, thornCol);
  if (n >= 2) drawEdgeThorn(ctx, s, 3, 0.74, depth, hw, thornCol);
  if (n >= 3) drawEdgeThorn(ctx, s, 0, 0.68, depth * 1.05, hw, thornCol);
  if (n >= 4) {
    drawEdgeThorn(ctx, s, 2, 0.32, depth * 1.12, hw * 1.06, thornCol);
  }
}

export interface BerryParams {
  ctx: Ctx;
  /** Центр ягоды и размер клетки. */
  x: number;
  y: number;
  c: number;
  now: number;
  /** Появление: 0 — ещё нет, 1 — выросла. */
  born: number;
  /** Поедание: 0 — лежит, 1 — съедена. */
  eaten: number;
  seed: number;
  epoch: number;
  reduce: boolean;
  /** Захват ложноножками (src/alt/eat.ts): 0 — лежит, 1 — схвачена: без ореола, тени, искр, листиков и покачивания. */
  grab?: number;
  /** Только сама ягода: без ореола, тени на земле и искр (ягода уже под мембраной). */
  bare?: boolean;
}

/** Ягода на траве: золотой (награда) круглый шарик с листиками. */
export function drawBerry(p: BerryParams): void {
  const { ctx, c } = p;
  const born = clamp01(p.born);
  const eaten = clamp01(p.eaten);
  if (born <= 0.01 || eaten >= 0.99) return;

  const bScale = born < 1 ? 1 - Math.pow(1 - born, 3) * Math.cos(born * Math.PI * 2.5) : 1;
  const squashWave = born < 1 ? Math.sin(born * Math.PI * 3) * (1 - born) * 0.22 : 0;

  const suckScale = 1 - Math.pow(eaten, 1.35);
  const scaleX = Math.max(0.01, bScale * (1 + squashWave) * suckScale * (1 - eaten * 0.45));
  const scaleY = Math.max(0.01, bScale * (1 - squashWave) * suckScale * (1 + Math.sin(eaten * Math.PI) * 0.38));
  const suckY = -c * 0.24 * Math.pow(eaten, 1.35);

  const grab = clamp01(p.grab ?? 0);
  const still = 1 - grab;
  const ground = p.bare ? 0 : still;
  const bob = p.reduce || eaten > 0.05 ? 0 : Math.sin(p.now / 420 + p.seed * 1.7) * c * 0.036 * still;
  const sway = p.reduce || eaten > 0.05 ? 0 : Math.sin(p.now / 650 + p.seed * 2.3) * 0.07 * still;

  // Колечко «чпока» при рождении.
  if (born > 0.12 && born < 0.85 && eaten < 0.1) {
    const u = (born - 0.12) / 0.73;
    ctx.save();
    ctx.globalAlpha = (1 - u) * 0.65;
    ctx.strokeStyle = '#FFE89E';
    ctx.lineWidth = Math.max(1.2, c * 0.04 * (1 - u));
    ctx.beginPath();
    ctx.arc(p.x, p.y, c * (0.14 + u * 0.26), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Тёплый золотой ореол на земле — читается и на тёмной, и на светлой траве.
  const vis = Math.min(1, bScale) * (1 - eaten) * ground;
  if (vis > 0.05) {
    ctx.save();
    const halo = ctx.createRadialGradient(p.x, p.y + bob, c * 0.05, p.x, p.y + bob, c * 0.44);
    halo.addColorStop(0, `rgba(255,201,120,${0.28 * vis})`);
    halo.addColorStop(1, 'rgba(255,201,120,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(p.x, p.y + bob, c * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // След втягивания в пасть при eaten.
  if (eaten > 0.06 && eaten < 0.96) {
    ctx.save();
    ctx.globalAlpha = (1 - eaten) * 0.85;
    ctx.strokeStyle = '#FFE89E';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.2, c * 0.05 * (1 - eaten * 0.6));
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + c * 0.05);
    ctx.lineTo(p.x, p.y + suckY - c * 0.16 * eaten);
    ctx.stroke();
    for (let k = 0; k < 4; k++) {
      const a = -Math.PI * 0.5 + (k - 1.5) * 0.45 + Math.sin(p.seed + k) * 0.2;
      const dist = c * (0.14 + eaten * 0.28);
      ctx.fillStyle = k % 2 ? '#FFF3C4' : '#FFC978';
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * dist * 0.48, p.y + suckY * 0.55 - dist * 0.42, c * 0.036 * (1 - eaten * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(p.x, p.y + bob + suckY);
  ctx.rotate(sway);
  ctx.scale(scaleX, scaleY);

  if (eaten < 0.6 && ground > 0.02) {
    ctx.fillStyle = `rgba(6,8,12,${0.36 * (1 - eaten / 0.6) * ground})`;
    ctx.beginPath();
    ctx.ellipse(0, c * 0.24, c * 0.20, c * 0.06, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const rx = c * 0.225;
  const ry = c * 0.21;
  ctx.fillStyle = '#4B2306';
  ctx.beginPath();
  ctx.ellipse(0, c * 0.015, rx + c * 0.036, ry + c * 0.036, 0, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createRadialGradient(-rx * 0.32, -ry * 0.32, c * 0.02, 0, c * 0.02, rx * 1.15);
  grad.addColorStop(0, '#FFF2BA');
  grad.addColorStop(0.45, '#FFC978');
  grad.addColorStop(1, '#CE7720');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, c * 0.01, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,232,165,0.45)';
  ctx.lineWidth = Math.max(1, c * 0.024);
  ctx.beginPath();
  ctx.arc(0, c * 0.01, rx * 0.78, 0.4, Math.PI - 0.4);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.beginPath();
  ctx.ellipse(-rx * 0.34, -ry * 0.32, c * 0.062, c * 0.036, -0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-rx * 0.12, -ry * 0.56, c * 0.022, 0, Math.PI * 2);
  ctx.fill();

  // Схваченная ягода теряет хвостик и листики: они плавно сжимаются к макушке.
  const leafK = 1 - grab;
  if (leafK < 0.02) {
    ctx.restore();
    return;
  }
  ctx.translate(0, -ry * 0.8);
  ctx.scale(leafK, leafK);
  ctx.translate(0, ry * 0.8);
  ctx.strokeStyle = '#5C310C';
  ctx.lineWidth = Math.max(1.4, c * 0.044);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -ry * 0.78);
  ctx.quadraticCurveTo(-c * 0.02, -ry * 1.24, -c * 0.06, -ry * 1.32);
  ctx.stroke();

  const drawLeaf = (lx: number, ly: number, ang: number, lr: number, col: string) => {
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang);
    ctx.fillStyle = '#245232';
    ctx.beginPath();
    ctx.ellipse(0, 0, lr * 1.2, lr * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(0, 0, lr * 0.94, lr * 0.40, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  drawLeaf(c * 0.09, -ry * 0.98, -0.42, c * 0.095, '#73D686');
  drawLeaf(-c * 0.07, -ry * 0.94, 0.55, c * 0.072, '#57B86A');

  ctx.restore();

  if (!p.reduce && born > 0.9 && eaten < 0.25 && ground > 0.02) {
    const twinkle = 0.5 + 0.5 * Math.sin(p.now / 260 + p.seed * 3.1);
    ctx.save();
    ctx.fillStyle = '#FFF0B2';
    ctx.globalAlpha = (1 - eaten * 4) * (0.35 + 0.55 * twinkle) * ground;
    drawFourPointStar(ctx, p.x + c * 0.26, p.y + bob - c * 0.14, c * 0.055 * (0.7 + 0.4 * twinkle));
    ctx.globalAlpha = (1 - eaten * 4) * (0.35 + 0.55 * (1 - twinkle)) * ground;
    drawFourPointStar(ctx, p.x - c * 0.24, p.y + bob + c * 0.12, c * 0.042 * (0.7 + 0.4 * (1 - twinkle)));
    ctx.restore();
  }
}

export interface GrumbleParams {
  ctx: Ctx;
  x: number;
  y: number;
  c: number;
  now: number;
  /** Сколько мс назад мина показалась. */
  age: number;
  seed: number;
  epoch: number;
  reduce: boolean;
  /** Нарисовать мину эпохи с центром в точке (сам арт мины уже есть). */
  mine: (x: number, y: number, angry: boolean) => void;
  /** Насколько моба обвили: 0 — свободен и ворчит, 1 — осталась одна сторона, паникует. Меняется плавно. */
  wrap: number;
  /** Цвет стены: комья и ободок норы, из которой моб выкопался. */
  wallColor: string;
}

/** Рисует колючую мордочку/отличительную деталь эпохи и глаза-брови-рот, плавно переходящие от ворчания (w=0) к панике (w=1). */
function drawMobFeatures(
  ctx: Ctx,
  c: number,
  epoch: number,
  now: number,
  seed: number,
  w: number,
  talk: number,
  angry: boolean,
): void {
  const easeW = w * w * (3 - 2 * w);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Эпоха 2: треснувшая скорлупа яйца-ловушки и выглядывающий вредный зубастый житель внутри.
  if (epoch === 2) {
    const rx = c * 0.24;
    const ry = c * 0.27;
    // Тёмная полость внутри расколотой скорлупы (перекрывает овал внутри drawMine(2)).
    ctx.fillStyle = '#14050A';
    ctx.beginPath();
    ctx.ellipse(0, -c * 0.01, rx * 0.82, ry * 0.70, 0, 0, Math.PI * 2);
    ctx.fill();

    // Голова вредного жителя внутри скорлупы.
    ctx.fillStyle = mixCol('#FF6B5E', '#58201B', 0.36);
    ctx.beginPath();
    ctx.ellipse(0, -c * 0.04, rx * 0.72, ry * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    // Передняя зубчатая кромка нижней скорлупы (чтобы житель явно сидел ВНУТРИ яйца).
    ctx.fillStyle = '#2B191B';
    ctx.strokeStyle = '#FF6B5E';
    ctx.lineWidth = Math.max(1.1, c * 0.028);
    ctx.beginPath();
    ctx.moveTo(-rx * 0.88, c * 0.08);
    ctx.lineTo(-rx * 0.50, c * 0.03);
    ctx.lineTo(-rx * 0.20, c * 0.11);
    ctx.lineTo(0, c * 0.02);
    ctx.lineTo(rx * 0.22, c * 0.11);
    ctx.lineTo(rx * 0.52, c * 0.03);
    ctx.lineTo(rx * 0.88, c * 0.08);
    ctx.quadraticCurveTo(0, c * 0.28, -rx * 0.88, c * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Острые белые зубы вдоль кромки.
    ctx.fillStyle = '#FFF2EB';
    for (const tx of [-0.11, -0.035, 0.04, 0.115]) {
      ctx.beginPath();
      ctx.moveTo((tx - 0.026) * c, c * 0.09);
      ctx.lineTo(tx * c, c * 0.035);
      ctx.lineTo((tx + 0.026) * c, c * 0.09);
      ctx.closePath();
      ctx.fill();
    }
  } else if (epoch === 3) {
    // Капкан: мощные стальные зубчатые дуги с боков.
    ctx.fillStyle = '#97A6B5';
    ctx.strokeStyle = '#1B1F26';
    ctx.lineWidth = Math.max(1.1, c * 0.030);
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(s * c * 0.22, -c * 0.16);
      ctx.lineTo(s * c * 0.39, -c * 0.06);
      ctx.lineTo(s * c * 0.30, c * 0.02);
      ctx.lineTo(s * c * 0.39, c * 0.10);
      ctx.lineTo(s * c * 0.22, c * 0.19);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (epoch === 4) {
    // Руна: рогатые каменные выступы + светящийся угловатый знак на лбу.
    ctx.fillStyle = '#536475';
    ctx.strokeStyle = '#1A2430';
    ctx.lineWidth = Math.max(1.0, c * 0.026);
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(s * c * 0.12, -c * 0.18);
      ctx.quadraticCurveTo(s * c * 0.28, -c * 0.26, s * c * 0.26, -c * 0.36);
      ctx.quadraticCurveTo(s * c * 0.18, -c * 0.28, s * c * 0.04, -c * 0.21);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.strokeStyle = '#9CEBFF';
    ctx.lineWidth = Math.max(1.3, c * 0.034);
    ctx.beginPath();
    ctx.moveTo(0, -c * 0.23);
    ctx.lineTo(0, -c * 0.11);
    ctx.moveTo(-c * 0.065, -c * 0.20);
    ctx.lineTo(0, -c * 0.155);
    ctx.lineTo(c * 0.065, -c * 0.20);
    ctx.stroke();
  } else if (epoch === 5) {
    // Ядро: клёпаная втулка и запальный шнур с искрой сверху.
    ctx.fillStyle = '#3B2822';
    ctx.strokeStyle = '#FF9F43';
    ctx.lineWidth = Math.max(1.0, c * 0.024);
    ctx.beginPath();
    ctx.ellipse(0, -c * 0.22, c * 0.10, c * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#2A1812';
    ctx.lineWidth = Math.max(2.2, c * 0.065);
    ctx.beginPath();
    ctx.moveTo(0, -c * 0.24);
    ctx.quadraticCurveTo(c * 0.06, -c * 0.37, c * 0.16, -c * 0.34);
    ctx.stroke();
    ctx.strokeStyle = '#E6C296';
    ctx.lineWidth = Math.max(1.2, c * 0.032);
    ctx.stroke();
    const spR = c * (0.072 + 0.024 * Math.sin(now / 60));
    ctx.fillStyle = '#FFC978';
    drawFourPointStar(ctx, c * 0.17, -c * 0.34, spR, now / 140);
  } else if (epoch === 6) {
    // Баг: цифровые усики-антенны сверху + угловатая кибер-рамка вокруг глаз.
    ctx.strokeStyle = '#3BF5C9';
    ctx.lineWidth = Math.max(1.3, c * 0.034);
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(s * c * 0.08, -c * 0.22);
      ctx.lineTo(s * c * 0.17, -c * 0.34);
      ctx.lineTo(s * c * 0.24, -c * 0.31);
      ctx.stroke();
      ctx.fillStyle = '#FF3D7F';
      ctx.fillRect(s * c * 0.22 - c * 0.028, -c * 0.335, c * 0.056, c * 0.056);
    }
    ctx.strokeStyle = 'rgba(59,245,201,0.55)';
    ctx.lineWidth = Math.max(1.0, c * 0.022);
    ctx.strokeRect(-c * 0.20, -c * 0.12, c * 0.40, c * 0.16);
  } else if (epoch === 7) {
    // Астероид: угловатые выступы камня, кратер-вмятина и осколок на орбите.
    ctx.fillStyle = '#6E4C28';
    ctx.strokeStyle = '#FFB347';
    ctx.lineWidth = Math.max(1.0, c * 0.024);
    ctx.beginPath();
    ctx.moveTo(-c * 0.22, -c * 0.14);
    ctx.lineTo(-c * 0.14, -c * 0.28);
    ctx.lineTo(-c * 0.02, -c * 0.23);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(20, 12, 8, 0.50)';
    ctx.beginPath();
    ctx.ellipse(c * 0.10, -c * 0.16, c * 0.068, c * 0.044, 0.3, 0, Math.PI * 2);
    ctx.fill();
    const oa = now / 520 + seed;
    ctx.fillStyle = '#FFB347';
    ctx.beginPath();
    ctx.arc(Math.cos(oa) * c * 0.37, -c * 0.18 + Math.sin(oa) * c * 0.08, c * 0.045, 0, Math.PI * 2);
    ctx.fill();
  } else if (epoch >= 8) {
    // Спора: два светящихся усика-споры + третий маленький глаз-пятно на лбу.
    ctx.strokeStyle = '#7CFF9E';
    ctx.lineWidth = Math.max(1.2, c * 0.032);
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(s * c * 0.07, -c * 0.21);
      ctx.quadraticCurveTo(s * c * 0.16, -c * 0.32, s * c * 0.18, -c * 0.36);
      ctx.stroke();
      ctx.fillStyle = '#E93DFF';
      ctx.beginPath();
      ctx.arc(s * c * 0.18, -c * 0.36, c * 0.044, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#7CFF9E';
    ctx.beginPath();
    ctx.arc(0, -c * 0.17, c * 0.034, 0, Math.PI * 2);
    ctx.fill();
  }

  // Геометрия глаз и рта по эпохе.
  const eyeX = epoch === 1 ? c * 0.125 : epoch === 2 ? c * 0.088 : c * 0.105;
  const eyeY = epoch === 1 ? -c * 0.03 : epoch === 2 ? -c * 0.085 : -c * 0.035;
  const mouthY = epoch === 1 ? c * 0.115 : epoch === 2 ? c * 0.015 : c * 0.095;

  // Взгляд: при ворчании косится по сторонам, при панике озирается быстрее.
  const slowGlance = Math.sin(now / 700 + seed * 2.1);
  const clampedSlow = Math.max(-1, Math.min(1, slowGlance * 1.45));
  const fastGlanceX = Math.sin(now / 145 + seed * 3.7);
  const fastGlanceY = Math.cos(now / 185 + seed * 1.9);
  const lookX = clampedSlow * (1 - easeW) + fastGlanceX * easeW;
  const lookY = fastGlanceY * easeW * 0.65;

  // Глаза: от сердито прищуренных (w=0) к круглым выпученным (w=1).
  const ew = c * (0.068 + easeW * 0.014);
  const eh = c * (0.034 + easeW * 0.044);
  const pupilR = c * (0.026 - easeW * 0.008);

  for (const s of [-1, 1] as const) {
    const ex = s * eyeX;
    ctx.save();
    ctx.translate(ex, eyeY);

    // Подложка века/обводки, чтобы перекрыть базовые глаза спрайта мины (особенно у фуги и вируса).
    ctx.fillStyle = '#19050C';
    ctx.beginPath();
    ctx.ellipse(0, 0, ew * 1.24, eh * 1.28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Белок глаза.
    ctx.fillStyle = easeW > 0.35 ? '#FFFDF8' : '#FFEBE6';
    ctx.beginPath();
    ctx.ellipse(0, 0, ew, eh, 0, 0, Math.PI * 2);
    ctx.fill();

    // Зрачок, смещённый по взгляду.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, ew, eh, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#14040A';
    ctx.beginPath();
    ctx.arc(lookX * ew * 0.42, lookY * eh * 0.40, pupilR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(lookX * ew * 0.42 - pupilR * 0.35, lookY * eh * 0.40 - pupilR * 0.35, Math.max(0.8, pupilR * 0.36), 0, Math.PI * 2);
    ctx.fill();

    // При ворчании — нависшее сверху сердитое веко, уходящее при панике.
    if (easeW < 0.85) {
      ctx.fillStyle = epoch === 1 ? '#6A161A' : '#300A14';
      const lidDrop = (1 - easeW) * eh * 0.55;
      ctx.beginPath();
      ctx.moveTo(-ew * 1.2, -eh * 1.3);
      ctx.lineTo(ew * 1.2, -eh * 1.3);
      ctx.lineTo(ew * 1.2, -eh + lidDrop + s * eh * 0.42 * (1 - easeW));
      ctx.lineTo(-ew * 1.2, -eh + lidDrop - s * eh * 0.42 * (1 - easeW));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Брови: при w=0 сердито сведены (\ /), при w=1 — домиком (/ \).
    const outerY = -eh * (0.95 + 0.15 * easeW) + easeW * c * 0.036;
    const innerY = -eh * (0.42 + 0.72 * easeW) + (1 - easeW) * talk * c * 0.015;
    const bx0 = s * ew * 1.18;
    const bx1 = s * ew * 0.12;
    ctx.strokeStyle = '#18040B';
    ctx.lineWidth = Math.max(2.0, c * 0.062);
    ctx.beginPath();
    ctx.moveTo(bx0, outerY);
    ctx.lineTo(bx1, innerY);
    ctx.stroke();

    ctx.strokeStyle = easeW > 0.5 ? '#FFC7BA' : '#FF7B6E';
    ctx.lineWidth = Math.max(1.0, c * 0.028);
    ctx.beginPath();
    ctx.moveTo(bx0, outerY - c * 0.005);
    ctx.lineTo(bx1, innerY - c * 0.005);
    ctx.stroke();

    ctx.restore();
  }

  // Рот: при ворчании — вредный зубастый оскал/бормотание, при wrap=0.5 — сжатый нервный зигзаг, при панике — дрожащий «О»-рот.
  const mouthW = c * (0.115 - easeW * 0.02);
  if (easeW > 0.38) {
    const pan = clamp01((easeW - 0.38) / 0.62);
    const wobble = Math.sin(now / 42 + seed) * c * 0.012 * pan;
    const openH = c * (0.026 + 0.050 * pan + Math.abs(Math.sin(now / 65)) * 0.014 * pan);
    ctx.fillStyle = '#1A040C';
    ctx.strokeStyle = '#FF9C90';
    ctx.lineWidth = Math.max(1.0, c * 0.022);
    ctx.beginPath();
    ctx.ellipse(wobble, mouthY, mouthW * (0.95 - 0.16 * pan), openH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Мелкие зубки сверху.
    ctx.fillStyle = '#FFF2EE';
    ctx.fillRect(-mouthW * 0.36 + wobble, mouthY - openH * 0.85, mouthW * 0.24, openH * 0.42);
    ctx.fillRect(mouthW * 0.12 + wobble, mouthY - openH * 0.85, mouthW * 0.24, openH * 0.42);
  } else if (talk > 0.14 || angry) {
    const chomp = Math.max(talk, 0.25) * (1 - easeW * 0.6);
    const openH = c * (0.036 + 0.036 * chomp * Math.abs(Math.sin(now / 54)));
    ctx.fillStyle = '#18040A';
    ctx.strokeStyle = '#FF7B6E';
    ctx.lineWidth = Math.max(1.0, c * 0.024);
    ctx.beginPath();
    ctx.moveTo(-mouthW, mouthY);
    ctx.quadraticCurveTo(0, mouthY - openH * 0.9, mouthW, mouthY);
    ctx.quadraticCurveTo(0, mouthY + openH * 1.15, -mouthW, mouthY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFF2EE';
    for (const sx of [-0.52, 0.52]) {
      ctx.beginPath();
      ctx.moveTo(mouthW * sx - c * 0.02, mouthY - openH * 0.32);
      ctx.lineTo(mouthW * sx + c * 0.02, mouthY - openH * 0.32);
      ctx.lineTo(mouthW * sx, mouthY + openH * 0.30);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Вредная кривая ухмылка с торчащим клыком.
    ctx.strokeStyle = '#18040A';
    ctx.lineWidth = Math.max(1.8, c * 0.048);
    ctx.beginPath();
    ctx.moveTo(-mouthW * 0.9, mouthY + c * 0.02);
    ctx.quadraticCurveTo(-c * 0.01, mouthY - c * 0.03, mouthW * 0.85, mouthY + c * 0.015);
    ctx.stroke();

    ctx.strokeStyle = '#FF8F84';
    ctx.lineWidth = Math.max(0.9, c * 0.02);
    ctx.stroke();

    ctx.fillStyle = '#FFF2EE';
    ctx.beginPath();
    ctx.moveTo(-mouthW * 0.45, mouthY - c * 0.005);
    ctx.lineTo(-mouthW * 0.18, mouthY - c * 0.005);
    ctx.lineTo(-mouthW * 0.31, mouthY - c * 0.042);
    ctx.closePath();
    ctx.fill();
  }
}

/** Вычисленная мина выкопалась из плитки, сидит в норе и ворчит (wrap=0) или паникует (wrap→1). */
export function drawGrumble(p: GrumbleParams): void {
  const { ctx, c } = p;
  if (p.age <= 0) return;

  const w = clamp01(p.wrap);
  const emerge = clamp01(p.age / 600);
  const holeOpen = clamp01((p.age - 55) / 245);
  const holeEase = 1 - Math.pow(1 - holeOpen, 2.2);

  // К 350 мс popU ≈ 0.56 -> моб уже вылез и легко узнаётся; при 100 мс виден намёк макушки.
  const popU = clamp01((p.age - 80) / 480);
  const riseEase = 1 - Math.pow(1 - popU, 2.6);
  const bounce = popU > 0.15 ? Math.sin(popU * Math.PI * 1.65) * (1 - popU) * 0.20 : 0;
  const popScale = popU <= 0 ? 0 : Math.min(1.12, 0.45 + 0.55 * riseEase + bounce * 0.45);

  const cycle = 2100;
  const phase = (p.age + p.seed * 190) % cycle;
  const talkRaw = phase < 950 ? Math.sin((phase / 950) * Math.PI) : 0;
  const talk = talkRaw * (1 - w * 0.65);
  const angry = talk > 0.05;

  // Дрожь при появлении (плитка трескается), при топании (wrap=0) и нервная дрожь при панике (wrap→1).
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

  const wallDark = mixCol(p.wallColor, '#0A0610', 0.52);
  const wallLight = mixCol(p.wallColor, '#FFFFFF', 0.14);
  const pitDeep = mixCol(p.wallColor, '#050308', 0.86);

  // 1. Асимметричный разлом плитки при выкапывании (первые ~480 мс).
  if (p.age < 500) {
    const crA = Math.min(1, p.age / 70) * (1 - Math.max(0, p.age - 260) / 240);
    const crSpread = clamp01(p.age / 190);
    if (crA > 0.02) {
      ctx.save();
      ctx.globalAlpha = crA;
      ctx.translate(pitX, p.y + c * 0.10);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'miter';
      const crackAngles = [-2.55, -1.72, -0.75, 0.25, 1.35];
      for (let k = 0; k < crackAngles.length; k++) {
        const a = crackAngles[k] + (rnd(p.seed, k + 3) - 0.5) * 0.35;
        const len = c * (0.20 + rnd(p.seed, k + 11) * 0.22) * crSpread;
        const k1 = a + (k % 2 === 0 ? 0.28 : -0.28);
        const k2 = a + (k % 2 === 0 ? -0.18 : 0.18);
        const p1x = Math.cos(k1) * len * 0.42;
        const p1y = Math.sin(k1) * len * 0.42;
        const p2x = Math.cos(k2) * len * 0.76;
        const p2y = Math.sin(k2) * len * 0.76;
        const ex = Math.cos(a) * len;
        const ey = Math.sin(a) * len;

        ctx.strokeStyle = wallLight;
        ctx.lineWidth = Math.max(1.2, c * 0.048);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(p1x, p1y);
        ctx.lineTo(p2x, p2y);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        ctx.strokeStyle = '#120816';
        ctx.lineWidth = Math.max(1.0, c * 0.032);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 2. Нора (задняя часть и тёмная яма).
  if (holeEase > 0.03) {
    ctx.save();
    // Задний рваный ободок норы из wallColor.
    const backN = 6;
    for (let k = 0; k < backN; k++) {
      const frac = k / (backN - 1);
      const a = Math.PI + frac * Math.PI;
      const cx = pitX + Math.cos(a) * pitRx * 0.92;
      const cy = pitY + Math.sin(a) * pitRy * 0.92;
      const rw = c * (0.065 + rnd(p.seed, k + 30) * 0.045) * holeEase;
      const rh = c * (0.042 + rnd(p.seed, k + 38) * 0.03) * holeEase;
      ctx.fillStyle = k % 2 === 0 ? wallDark : p.wallColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, (frac - 0.5) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Глубокая тёмная яма.
    const pitGrad = ctx.createRadialGradient(pitX, pitY - pitRy * 0.1, pitRx * 0.1, pitX, pitY, pitRx * 1.05);
    pitGrad.addColorStop(0, '#050208');
    pitGrad.addColorStop(0.75, pitDeep);
    pitGrad.addColorStop(1, wallDark);
    ctx.fillStyle = pitGrad;
    ctx.beginPath();
    ctx.ellipse(pitX, pitY, pitRx, pitRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Моб внутри норы (нижняя часть обрезается по переднему краю ямы).
  if (popScale > 0.02) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(pitX, pitY, Math.max(1, pitRx * 0.96), Math.max(1, pitRy * 0.92), 0, 0, Math.PI, false);
    ctx.lineTo(pitX - c * 1.35, pitY);
    ctx.lineTo(pitX - c * 1.35, p.y - c * 1.45);
    ctx.lineTo(pitX + c * 1.35, p.y - c * 1.45);
    ctx.lineTo(pitX + c * 1.35, pitY);
    ctx.closePath();
    ctx.clip();

    const startY = p.y + c * 0.54;
    const endY = p.y - c * 0.05;
    const mobY = startY + (endY - startY) * (riseEase + bounce * 0.35);

    ctx.translate(p.x + jx, mobY + jy);
    ctx.rotate(rot);
    const puffX = 1 + 0.075 * talk * (1 - w) - w * 0.03 * Math.sin(p.now / 60);
    const puffY = 1 - 0.065 * talk * (1 - w) + w * 0.03 * Math.sin(p.now / 60);
    ctx.scale(popScale * 0.94 * puffX, popScale * 0.94 * puffY);

    // Эпоха 1: фуга всегда надутая, пока не паникует (да и при панике не сдувается в спокойную рыбу).
    const mineAngry = p.epoch === 1 ? true : angry || w > 0.35;
    p.mine(0, 0, mineAngry);

    drawMobFeatures(ctx, c, p.epoch, p.now, p.seed, w, talk, angry);
    ctx.restore();
  }

  // 4. Передний рваный ободок норы из wallColor поверх нижней части тела моба.
  if (holeEase > 0.03) {
    ctx.save();
    const frontN = 7;
    for (let k = 0; k < frontN; k++) {
      const frac = k / (frontN - 1);
      const a = frac * Math.PI;
      const cx = pitX + Math.cos(a) * pitRx * 0.95;
      const cy = pitY + Math.sin(a) * pitRy * 0.98 + c * 0.015;
      const rw = c * (0.072 + rnd(p.seed, k + 50) * 0.048) * holeEase;
      const rh = c * (0.044 + rnd(p.seed, k + 60) * 0.028) * holeEase;
      const tilt = (0.5 - frac) * 0.7;

      ctx.fillStyle = wallDark;
      ctx.beginPath();
      ctx.ellipse(cx, cy + c * 0.016, rw * 1.06, rh * 1.06, tilt, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = k % 2 === 0 ? p.wallColor : wallLight;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, tilt, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. Комья wallColor, летящие вверх при выкапывании (50..560 мс).
  if (p.age >= 45 && p.age <= 580) {
    const u = clamp01((p.age - 45) / 535);
    const clodN = p.reduce ? 4 : 8;
    ctx.save();
    ctx.globalAlpha = 1 - Math.pow(u, 1.8);
    for (let k = 0; k < clodN; k++) {
      const side = (k / (clodN - 1 || 1) - 0.5) * 2;
      const vx = side * c * (0.28 + rnd(p.seed, k + 80) * 0.34);
      const vy = -c * (0.55 + rnd(p.seed, k + 90) * 0.42);
      const cx = pitX + vx * u;
      const cy = pitY - c * 0.06 + vy * u + c * 0.92 * u * u;
      const sz = c * (0.045 + rnd(p.seed, k + 100) * 0.038) * (1 - u * 0.25);
      const cr = u * (k % 2 ? 4.2 : -4.2);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(cr);
      ctx.fillStyle = k % 3 === 0 ? wallLight : k % 2 === 0 ? p.wallColor : wallDark;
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

  // 6. Эмоции вокруг головы (после появления > 260 мс).
  if (p.age > 260) {
    const vis = clamp01((p.age - 260) / 160);

    // Ворчит (w < 0.85): комиксная жилка злости, пар, острые закорючки без букв.
    if (w < 0.88) {
      const angerAlpha = vis * (1 - w);
      const vx = p.x - c * 0.36;
      const vy = p.y - c * 0.34;
      const vs = c * (0.08 + 0.022 * talk);
      ctx.save();
      ctx.translate(vx, vy);
      ctx.globalAlpha = angerAlpha * (0.55 + 0.45 * talk);
      ctx.lineCap = 'round';
      for (let q = 0; q < 2; q++) {
        ctx.strokeStyle = q === 0 ? '#24060E' : '#FF6B5E';
        ctx.lineWidth = q === 0 ? Math.max(2.1, c * 0.06) : Math.max(1.1, c * 0.032);
        for (const [sx, sy] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ] as const) {
          ctx.beginPath();
          ctx.moveTo(sx * vs * 0.28, sy * vs);
          ctx.quadraticCurveTo(sx * vs * 0.35, sy * vs * 0.35, sx * vs, sy * vs * 0.28);
          ctx.stroke();
        }
      }
      ctx.restore();

      if (talk > 0.06) {
        const steamCount = p.reduce ? 1 : 3;
        for (let k = 0; k < steamCount; k++) {
          const life = ((phase / 950) * 1.55 + k * 0.33) % 1;
          const sx = p.x - c * (0.10 + k * 0.09 + life * 0.06);
          const sy = p.y - c * (0.34 + life * 0.28);
          const sr = c * (0.034 + life * 0.038);
          ctx.save();
          ctx.globalAlpha = angerAlpha * Math.sin(life * Math.PI) * talk * 0.60;
          ctx.fillStyle = k % 2 === 0 ? '#FFE8E4' : '#FFB7AE';
          ctx.beginPath();
          ctx.moveTo(sx + sr, sy);
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.moveTo(sx + sr * 0.55 + sr * 0.6, sy + sr * 0.14);
          ctx.arc(sx + sr * 0.55, sy + sr * 0.14, sr * 0.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Закорючки ворчания (петля и молния, без букв).
        ctx.save();
        ctx.globalAlpha = angerAlpha * talk;
        ctx.translate(p.x + c * 0.28, p.y - c * 0.38 - talk * c * 0.03);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const wob = p.reduce ? 0 : Math.sin(p.now / 52) * 0.20;
        for (let pass = 0; pass < 2; pass++) {
          ctx.strokeStyle = pass === 0 ? '#24060E' : '#FF6B5E';
          ctx.lineWidth = pass === 0 ? Math.max(2.0, c * 0.058) : Math.max(1.1, c * 0.030);
          ctx.beginPath();
          ctx.moveTo(-c * 0.10, c * 0.04);
          ctx.bezierCurveTo(-c * 0.14, -c * 0.06, -c * 0.03, -c * 0.08, -c * 0.05, c * 0.03);
          ctx.bezierCurveTo(-c * 0.06, c * 0.09, c * 0.04, c * 0.07, c * 0.03, -c * 0.04);
          ctx.bezierCurveTo(c * 0.02, -c * 0.09, c * 0.10, -c * 0.05, c * 0.08 + wob * c * 0.025, c * 0.04);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(c * 0.11, -c * 0.02);
          ctx.lineTo(c * 0.16, -c * 0.10);
          ctx.lineTo(c * 0.15, -c * 0.01);
          ctx.lineTo(c * 0.20, -c * 0.07);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Паника (w > 0.12): капли пота и нервные линии испуга.
    if (w > 0.12) {
      const panicAlpha = vis * clamp01((w - 0.12) / 0.45);
      const dropCount = p.reduce ? 2 : 3;
      for (let k = 0; k < dropCount; k++) {
        const dl = ((p.now / 540) + k * 0.37 + p.seed * 0.13) % 1;
        const side = k % 2 === 0 ? 1 : -1;
        const dx = p.x + side * c * (0.31 + dl * 0.18);
        const dy = p.y - c * (0.24 - k * 0.05) - Math.sin(dl * Math.PI) * c * 0.14 + dl * dl * c * 0.18;
        const dr = c * (0.052 + 0.018 * (1 - dl)) * (1 - dl * 0.45);
        const ang = side * (0.4 + dl * 0.65);

        ctx.save();
        ctx.globalAlpha = panicAlpha * Math.sin(dl * Math.PI);
        ctx.translate(dx, dy);
        ctx.rotate(ang);
        ctx.fillStyle = '#0D263B';
        ctx.beginPath();
        ctx.moveTo(0, -dr * 1.45);
        ctx.quadraticCurveTo(dr * 1.15, dr * 0.35, 0, dr * 1.05);
        ctx.quadraticCurveTo(-dr * 1.15, dr * 0.35, 0, -dr * 1.45);
        ctx.fill();

        ctx.fillStyle = '#92EAFF';
        ctx.beginPath();
        ctx.moveTo(0, -dr * 1.15);
        ctx.quadraticCurveTo(dr * 0.85, dr * 0.3, 0, dr * 0.82);
        ctx.quadraticCurveTo(-dr * 0.85, dr * 0.3, 0, -dr * 1.15);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(-dr * 0.24, dr * 0.1, dr * 0.24, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (!p.reduce && w > 0.5) {
        ctx.save();
        ctx.globalAlpha = panicAlpha * ((w - 0.5) / 0.5) * 0.78;
        ctx.strokeStyle = '#FFF0CC';
        ctx.lineWidth = Math.max(1.2, c * 0.030);
        ctx.lineCap = 'round';
        for (const s of [-1, 1] as const) {
          ctx.beginPath();
          ctx.moveTo(p.x + s * c * 0.28, p.y - c * 0.36);
          ctx.lineTo(p.x + s * c * 0.38, p.y - c * 0.44);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }
}

export interface BiteParams {
  ctx: Ctx;
  /** Центр головы на экране. */
  x: number;
  y: number;
  c: number;
  /** Куда смотрит голова, рад. */
  ang: number;
  t: number;
  kind: 'wall' | 'berry';
  /** Цвет тела змейки. */
  color: string;
  epoch: number;
  reduce: boolean;
}

/** Укус: пасть у мордочки распахивается и захлопывается с крошками (стена) или соком (ягода). */
export function drawBite(p: BiteParams): void {
  const { ctx, c } = p;
  const t = clamp01(p.t);
  if (t <= 0 || t >= 1) return;

  let open = 0;
  if (t < 0.42) open = Math.sin((t / 0.42) * Math.PI * 0.5);
  else if (t < 0.60) open = 1 - (t - 0.42) / 0.18;

  const lipDark = mixCol(p.color, '#090910', 0.58);
  const lipLight = mixCol(p.color, '#FFFFFF', 0.24);

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.ang);

  // Сдвигаем пасть к переднему краю мордочки (+0.24c), раскрытие широкое, чтобы читалось и на широком соме.
  const jx = c * 0.24;
  const jawLen = c * 0.39;

  if (open > 0.02) {
    const a = 1.04 * open;

    // Контурная подложка пасти, чтобы укус выделялся на любом окрасе.
    ctx.fillStyle = lipDark;
    ctx.beginPath();
    ctx.moveTo(jx - c * 0.06, 0);
    ctx.arc(jx, 0, jawLen * 1.08, -a - 0.1, a + 0.1);
    ctx.closePath();
    ctx.fill();

    // Глубокая полость пасти.
    ctx.fillStyle = '#2A0714';
    ctx.beginPath();
    ctx.moveTo(jx - c * 0.02, 0);
    ctx.arc(jx, 0, jawLen * 0.96, -a, a);
    ctx.closePath();
    ctx.fill();

    // Изогнутые мультяшные челюсти-губы в цвет змейки с широким основанием.
    for (const side of [-1, 1] as const) {
      const ang = a * side;
      const ex = jx + Math.cos(ang) * jawLen;
      const ey = Math.sin(ang) * jawLen;
      const mx = jx + Math.cos(ang * 0.62) * jawLen * 0.58;
      const my = Math.sin(ang * 0.62) * jawLen * 0.58 + side * c * 0.05;
      ctx.lineCap = 'round';
      ctx.strokeStyle = lipDark;
      ctx.lineWidth = Math.max(2.3, c * 0.115);
      ctx.beginPath();
      ctx.moveTo(jx - c * 0.04, side * c * 0.11 * open);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();

      ctx.strokeStyle = side < 0 ? lipLight : p.color;
      ctx.lineWidth = Math.max(1.5, c * 0.072);
      ctx.beginPath();
      ctx.moveTo(jx - c * 0.03, side * c * 0.11 * open);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();
    }

    // Крупные мультяшные клыки.
    ctx.fillStyle = '#FFF7EA';
    for (const side of [-1, 1] as const) {
      for (const [frac, len, w] of [
        [0.48, 0.085, 0.044],
        [0.82, 0.125, 0.052],
      ] as const) {
        const tx = jx + Math.cos(a * side) * jawLen * frac;
        const ty = Math.sin(a * side) * jawLen * frac;
        const nx = -Math.sin(a * side) * side;
        const ny = Math.cos(a * side) * side;
        ctx.beginPath();
        ctx.moveTo(tx - Math.cos(a * side) * c * w, ty - Math.sin(a * side) * c * w);
        ctx.lineTo(tx + Math.cos(a * side) * c * w, ty + Math.sin(a * side) * c * w);
        ctx.lineTo(tx - nx * c * len, ty - ny * c * len);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // Волна захлопывания (t 0.48..0.85).
  if (t >= 0.48 && t <= 0.85) {
    const cu = (t - 0.48) / 0.37;
    const chompCol = p.kind === 'berry' ? '#FFE89E' : '#FFF4E4';
    ctx.save();
    ctx.globalAlpha = (1 - cu) * 0.92;
    ctx.strokeStyle = chompCol;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.6, c * 0.06 * (1 - cu * 0.55));
    ctx.beginPath();
    ctx.arc(jx + c * 0.18, 0, c * (0.18 + cu * 0.14), -0.95, 0.95);
    ctx.stroke();
    if (!p.reduce) {
      ctx.lineWidth = Math.max(1.2, c * 0.04);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(jx + c * (0.28 + cu * 0.08), s * c * (0.14 + cu * 0.10));
        ctx.lineTo(jx + c * (0.40 + cu * 0.16), s * c * (0.25 + cu * 0.16));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Крошки стены или сок ягоды при захвате и после (t 0.36..1.0).
  if (t > 0.36) {
    const pu = (t - 0.36) / 0.64;
    const out = 1 - Math.pow(1 - pu, 2.2);
    const n = p.reduce ? 4 : p.kind === 'berry' ? 8 : 7;
    const wallLight = p.epoch === 0 ? '#D4C8F2' : p.epoch === 1 ? '#E6D2AC' : '#A6B688';
    const wallDark = p.epoch === 0 ? '#5D4D8C' : p.epoch === 1 ? '#705A3B' : '#434F32';
    const ox = jx + c * 0.28;

    ctx.save();
    ctx.globalAlpha = 1 - Math.pow(pu, 1.5);
    for (let k = 0; k < n; k++) {
      const spread = ((k / (n - 1 || 1)) - 0.5) * 2.25 + (k % 2 ? 0.12 : -0.12);
      const dist = c * (0.06 + out * (0.34 + (k % 3) * 0.11));
      const px = ox + Math.cos(spread) * dist;
      const py = Math.sin(spread) * dist + c * 0.15 * pu * pu;
      const sz = c * (0.052 + (k % 3) * 0.016) * (1 - pu * 0.32);

      if (p.kind === 'berry') {
        ctx.fillStyle = k === 0 ? '#6FD49A' : k % 2 ? '#FFF0B2' : '#FFC978';
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.fill();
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

export interface BurstParams {
  ctx: Ctx;
  x: number;
  y: number;
  c: number;
  t: number;
  seed: number;
  epoch: number;
  /** Цвет мины эпохи. */
  color: string;
  reduce: boolean;
  /** Нарисовать мину эпохи с центром в точке: моб раздувается в начале взрыва. */
  mine: (x: number, y: number, angry: boolean) => void;
}

/** Рисует выпученные в шоке глаза моба (фаза сжатия/раздувания перед взрывом). */
function drawPoppedEyes(ctx: Ctx, c: number, epoch: number, bulge: number, seed: number): void {
  const eyeX = epoch === 1 ? c * 0.13 : epoch === 2 ? c * 0.095 : c * 0.11;
  const eyeY = epoch === 1 ? -c * 0.04 : epoch === 2 ? -c * 0.07 : -c * 0.04;
  const r = c * (0.088 + 0.036 * bulge);
  for (const s of [-1, 1] as const) {
    const ex = s * eyeX * (1 + bulge * 0.12);
    const ey = eyeY;
    ctx.fillStyle = '#18040A';
    ctx.beginPath();
    ctx.arc(ex, ey, r * 1.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFDF6';
    ctx.beginPath();
    ctx.arc(ex, ey, r, 0, Math.PI * 2);
    ctx.fill();

    const px = ex + Math.sin(seed + s) * r * 0.16;
    const py = ey + Math.cos(seed + s) * r * 0.12;
    ctx.fillStyle = '#120308';
    ctx.beginPath();
    ctx.arc(px, py, r * 0.30, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(px - r * 0.14, py - r * 0.14, Math.max(0.8, r * 0.18), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Обезвреженная мина: змейка сжала → моб раздулся и трещит золотом → БАХ → брызги, осколки, кусочки моба, двойное кольцо, дуги искр. */
export function drawBurst(p: BurstParams): void {
  const { ctx, c } = p;
  const t = clamp01(p.t);
  if (t <= 0 || t >= 1) return;

  ctx.save();
  ctx.translate(p.x, p.y);

  // Фаза 1 (t 0..0.14): змейка сжала — моб сплющился, глаза выпучены.
  if (t < 0.14) {
    const s = t / 0.14;
    const ease = 1 - Math.pow(1 - s, 2.2);
    const sqX = 1 + 0.32 * ease;
    const sqY = 1 - 0.32 * ease;

    ctx.save();
    ctx.scale(sqX, sqY);
    p.mine(0, 0, p.epoch === 1);
    drawPoppedEyes(ctx, c, p.epoch, ease * 0.7, p.seed);
    ctx.restore();

    // Сжимающие золотые дуги по бокам.
    ctx.strokeStyle = `rgba(255,201,120,${0.45 + 0.45 * ease})`;
    ctx.lineWidth = Math.max(1.4, c * 0.048);
    ctx.lineCap = 'round';
    const r = c * (0.50 - 0.08 * ease);
    ctx.beginPath();
    ctx.arc(0, 0, r, -0.75, 0.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI - 0.75, Math.PI + 0.75);
    ctx.stroke();

    ctx.restore();
    return;
  }

  // Фаза 2 (t 0.14..0.36): моб раздулся как шар, дрожит, трещит золотом.
  if (t < 0.36) {
    const s = (t - 0.14) / 0.22;
    const ease = Math.pow(s, 0.72);
    const scale = 0.94 + 0.64 * ease;
    const jx = p.reduce ? 0 : Math.sin(s * 42 + p.seed) * c * 0.045 * s;
    const jy = p.reduce ? 0 : Math.cos(s * 35 + p.seed) * c * 0.040 * s;

    ctx.translate(jx, jy);
    ctx.save();
    ctx.scale(scale * (1 + 0.05 * Math.sin(s * Math.PI)), scale * (1 - 0.04 * Math.sin(s * Math.PI)));
    p.mine(0, 0, true);

    // Золотой внутренний жар и трещины давления под выпученными глазами.
    const rad = c * 0.32;
    const glow = ctx.createRadialGradient(0, 0, rad * 0.05, 0, 0, rad * 1.15);
    glow.addColorStop(0, `rgba(255,248,215,${0.18 + 0.45 * s})`);
    glow.addColorStop(0.65, `rgba(255,201,120,${0.14 + 0.30 * s})`);
    glow.addColorStop(1, 'rgba(255,201,120,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, rad * 1.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'miter';
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + p.seed * 0.6;
      const len = rad * (0.48 + 0.62 * s);
      const p1x = Math.cos(a + 0.22) * len * 0.38;
      const p1y = Math.sin(a + 0.22) * len * 0.38;
      const p2x = Math.cos(a - 0.14) * len * 0.72;
      const p2y = Math.sin(a - 0.14) * len * 0.72;
      const ex = Math.cos(a) * len;
      const ey = Math.sin(a) * len;

      ctx.strokeStyle = '#FFC978';
      ctx.lineWidth = Math.max(1.6, c * (0.032 + 0.030 * s));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.strokeStyle = '#FFF9DF';
      ctx.lineWidth = Math.max(0.8, c * 0.016);
      ctx.stroke();
    }

    drawPoppedEyes(ctx, c, p.epoch, 0.7 + 0.3 * s, p.seed);
    ctx.restore();
    ctx.restore();
    return;
  }

  // Фаза 3 и 4 (t 0.36..1.0): вспышка БАХ → брызги, осколки шипов, кусочки моба, двойное кольцо, дуги золотых искр.
  const u = (t - 0.36) / 0.64;
  const out = 1 - Math.pow(1 - u, 2.75);

  // Короткая вспышка БАХ (при reduce — без резкой вспышки, только мягкий ореол).
  if (u < 0.24) {
    const fu = u / 0.24;
    const alpha = (p.reduce ? 0.28 : 0.92) * (1 - fu);
    const flashR = c * (0.68 + fu * 0.48);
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
      ctx.globalAlpha = (1 - fu) * 0.95;
      ctx.fillStyle = '#FFFDF0';
      const rays = 10;
      ctx.beginPath();
      for (let i = 0; i < rays * 2; i++) {
        const a = (i * Math.PI) / rays + p.seed * 0.3;
        const r = (i % 2 === 0 ? c * 0.78 : c * 0.28) * (1 - fu * 0.25);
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

  // Двойное победное золотое кольцо.
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.25);
  ctx.strokeStyle = '#FFC978';
  ctx.lineWidth = Math.max(1.6, c * 0.14 * (1 - u * 0.82));
  ctx.beginPath();
  ctx.arc(0, 0, c * (0.30 + out * 0.98), 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,248,220,0.90)';
  ctx.lineWidth = Math.max(1.1, c * 0.062 * (1 - u));
  ctx.beginPath();
  ctx.arc(0, 0, c * (0.16 + out * 0.66), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const bodyDark = mixCol(p.color, '#16060C', 0.48);
  const splashLight = mixCol(p.color, '#FFF0DC', 0.48);

  // Брызги цвета мины (капли вытянуты по полёту).
  const splashN = p.reduce ? 6 : 16;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.45);
  for (let k = 0; k < splashN; k++) {
    const a = (k / splashN) * Math.PI * 2 + rnd(p.seed, k) * 0.42;
    const d = c * out * (0.32 + rnd(p.seed, k + 20) * 0.74);
    const r = c * (0.052 + rnd(p.seed, k + 40) * 0.062) * (1 - u * 0.55);
    const sx = Math.cos(a) * d;
    const sy = Math.sin(a) * d + c * 0.40 * u * u;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a);
    ctx.fillStyle = k % 3 === 0 ? splashLight : p.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.35, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Кусочки моба (осколки панциря/тела и улетающий выпученный глаз).
  const chunkN = p.reduce ? 3 : 6;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.55);
  for (let k = 0; k < chunkN; k++) {
    const a = -Math.PI * 0.9 + (k / (chunkN - 1 || 1)) * Math.PI * 1.8 + rnd(p.seed, k + 55) * 0.3;
    const d = c * out * (0.28 + rnd(p.seed, k + 65) * 0.62);
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d * 0.82 - c * 0.20 * Math.sin(u * Math.PI) + c * 0.48 * u * u;
    const rot = a + u * (k % 2 ? 4.8 : -4.8);
    const sz = c * (0.095 + rnd(p.seed, k + 75) * 0.04) * (1 - u * 0.35);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    if (k === 0 && !p.reduce && u < 0.78) {
      // Улетающий комиксный глаз моба!
      ctx.fillStyle = '#18040A';
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.88, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFDF6';
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.68, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#14040A';
      ctx.beginPath();
      ctx.arc(sz * 0.14, 0, sz * 0.24, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = bodyDark;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(1.1, c * 0.026);
      ctx.beginPath();
      ctx.moveTo(-sz, -sz * 0.35);
      ctx.lineTo(sz * 0.25, -sz * 0.92);
      ctx.lineTo(sz * 0.95, sz * 0.15);
      ctx.lineTo(-sz * 0.30, sz * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();

  // Осколки шипов.
  const shardN = p.reduce ? 4 : 9;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.35);
  for (let k = 0; k < shardN; k++) {
    const a = (k / shardN) * Math.PI * 2 + rnd(p.seed, k + 70) * 0.35;
    const d = c * out * (0.44 + rnd(p.seed, k + 90) * 0.60);
    const sx = Math.cos(a) * d;
    const sy = Math.sin(a) * d + c * 0.36 * u * u;
    const rot = a + u * (k % 2 ? 3.8 : -3.8);
    const sz = c * (0.105 + rnd(p.seed, k + 110) * 0.048) * (1 - u * 0.38);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.fillStyle = k % 2 === 0 ? p.color : bodyDark;
    ctx.strokeStyle = '#FFC2B6';
    ctx.lineWidth = Math.max(0.9, c * 0.022);
    ctx.beginPath();
    ctx.moveTo(sz * 1.18, 0);
    ctx.lineTo(-sz * 0.7, -sz * 0.50);
    ctx.lineTo(-sz * 0.45, sz * 0.50);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Золотые искры, которые выстреливают вверх и осыпаются дугой.
  const sparkN = p.reduce ? 5 : 14;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.45);
  for (let k = 0; k < sparkN; k++) {
    const frac = k / (sparkN - 1 || 1);
    const a = -Math.PI * 0.94 + frac * Math.PI * 0.88 + (rnd(p.seed, k + 140) - 0.5) * 0.22;
    const vx = Math.cos(a) * c * (0.45 + rnd(p.seed, k + 150) * 0.72);
    const vy = Math.sin(a) * c * (0.72 + rnd(p.seed, k + 160) * 0.52);
    const g = c * 1.48;
    const sx = vx * u;
    const sy = vy * u + 0.5 * g * u * u;
    const r = c * (0.072 + rnd(p.seed, k + 180) * 0.050) * (1 - u * 0.45);

    // Дуговой золотой след за падающей искрой.
    if (!p.reduce && u > 0.06) {
      const prevU = Math.max(0, u - 0.14);
      const px = vx * prevU;
      const py = vy * prevU + 0.5 * g * prevU * prevU;
      ctx.strokeStyle = 'rgba(255,216,136,0.58)';
      ctx.lineWidth = Math.max(1.0, r * 0.52);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(sx, sy);
      ctx.stroke();
    }

    ctx.fillStyle = k % 2 === 0 ? '#FFC978' : '#FFF6CC';
    drawFourPointStar(ctx, sx, sy, r, a + u * 2.2);
  }
  ctx.restore();

  ctx.restore();
}

export interface DustParams {
  ctx: Ctx;
  x: number;
  y: number;
  c: number;
  t: number;
  seed: number;
  epoch: number;
  /** Цвет стены. */
  color: string;
  /** Клетку прокусила голова (крупнее крошки) или открыл каскад. */
  big: boolean;
  reduce: boolean;
}

/** Открылась стена: крошки разлетаются и осыпаются, остаётся единое облачко пыли в цвет стены. */
export function drawDust(p: DustParams): void {
  const { ctx, c } = p;
  const t = clamp01(p.t);
  if (t <= 0 || t >= 1) return;

  const out = 1 - Math.pow(1 - t, 2.2);
  const puffCol = mixCol(p.color, '#FFFFFF', 0.18);
  const darkCrumb = mixCol(p.color, '#0C0A12', 0.40);
  const hiCrumb = mixCol(p.color, '#FFFFFF', 0.25);

  ctx.save();
  ctx.translate(p.x, p.y);

  if (p.big && t < 0.45 && !p.reduce) {
    const ru = t / 0.45;
    ctx.globalAlpha = (1 - ru) * 0.36;
    ctx.strokeStyle = puffCol;
    ctx.lineWidth = Math.max(1, c * 0.045 * (1 - ru));
    ctx.beginPath();
    ctx.arc(0, 0, c * (0.20 + ru * 0.34), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Единое плоское мультяшное облачко (один beginPath + fill — без швов и лишних вызовов для 25 клеток!).
  ctx.fillStyle = puffCol;
  ctx.globalAlpha = (p.big ? 0.36 : 0.24) * (1 - t);
  const puffOffsets: readonly [number, number, number][] = p.big
    ? [
        [-0.18, -0.04, 0.18],
        [0.18, -0.03, 0.17],
        [0, -0.14, 0.20],
        [0.04, 0.08, 0.15],
      ]
    : [
        [-0.11, -0.03, 0.14],
        [0.11, -0.05, 0.14],
      ];
  ctx.beginPath();
  for (let k = 0; k < puffOffsets.length; k++) {
    const [ox, oy, br] = puffOffsets[k];
    const px = ox * c * (1 + out * 0.42);
    const py = (oy - 0.10 * out) * c;
    const rr = c * (br + 0.16 * out);
    ctx.moveTo(px + rr, py);
    ctx.arc(px, py, rr, 0, Math.PI * 2);
  }
  ctx.fill();

  // Крошки разлетаются и осыпаются под гравитацией.
  const n = p.reduce ? (p.big ? 4 : 2) : p.big ? 9 : 4;
  ctx.globalAlpha = 1 - Math.pow(t, 1.35);
  for (let k = 0; k < n; k++) {
    const a = -Math.PI * 0.9 + rnd(p.seed, k) * Math.PI * 1.8;
    const dist = c * out * (0.18 + rnd(p.seed, k + 25) * (p.big ? 0.62 : 0.38));
    const px = Math.cos(a) * dist;
    const py = Math.sin(a) * dist * 0.72 + c * (p.big ? 0.50 : 0.36) * t * t;
    const r = c * ((p.big ? 0.048 : 0.032) + rnd(p.seed, k + 50) * (p.big ? 0.045 : 0.026)) * (1 - t * 0.32);
    const rot = a + t * (k % 2 ? 2.4 : -2.4);
    const cs = Math.cos(rot) * r;
    const sn = Math.sin(rot) * r;

    ctx.fillStyle = k % 3 === 0 ? hiCrumb : k % 2 === 0 ? p.color : darkCrumb;
    ctx.beginPath();
    ctx.moveTo(px + cs, py + sn);
    ctx.lineTo(px - sn * 0.85, py + cs * 0.85);
    ctx.lineTo(px - cs * 0.9, py - sn * 0.9);
    ctx.lineTo(px + sn * 0.7, py - cs * 0.7);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export interface TailPopParams {
  ctx: Ctx;
  /** Центр клетки, где был кусок хвоста. */
  x: number;
  y: number;
  c: number;
  t: number;
  seed: number;
  epoch: number;
  /** Цвет тела змейки. */
  color: string;
  reduce: boolean;
}

/** Змейка укоротилась: кусок хвоста упруго раздувается и весело лопается каплями цвета тела (без красного). */
export function drawTailPop(p: TailPopParams): void {
  const { ctx, c } = p;
  const t = clamp01(p.t);
  if (t <= 0 || t >= 1) return;

  const rimCol = mixCol(p.color, '#0B1218', 0.58);
  const hiCol = mixCol(p.color, '#FFFFFF', 0.46);
  const popCol = mixCol(p.color, '#FFF4CC', 0.55);

  ctx.save();
  ctx.translate(p.x, p.y);

  // Фаза 1 (t 0..0.34): упругое раздувание куска хвоста.
  if (t < 0.34) {
    const s = t / 0.34;
    const swell = Math.sin(s * Math.PI * 0.5);
    const rad = c * (0.24 + 0.19 * swell);
    const stretch = p.reduce ? 0 : Math.sin(s * Math.PI * 2.5) * 0.09 * (1 - s * 0.4);
    const sx = 1 + stretch;
    const sy = 1 - stretch * 0.85;

    ctx.scale(sx, sy);

    // Мягкий светлый ореол напряжения.
    const halo = ctx.createRadialGradient(0, 0, rad * 0.2, 0, 0, rad * 1.45);
    halo.addColorStop(0, 'rgba(255,248,210,0)');
    halo.addColorStop(0.65, `rgba(255,248,210,${0.25 * s})`);
    halo.addColorStop(1, 'rgba(255,248,210,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, rad * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Обводка + упругий пузырь в цвет тела.
    ctx.fillStyle = rimCol;
    ctx.beginPath();
    ctx.arc(0, 0, rad + c * 0.032, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createRadialGradient(-rad * 0.3, -rad * 0.3, rad * 0.06, 0, 0, rad * 1.1);
    grad.addColorStop(0, mixCol(p.color, '#FFFFFF', 0.35 + 0.32 * s));
    grad.addColorStop(0.55, p.color);
    grad.addColorStop(1, mixCol(p.color, '#0E1820', 0.22));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fill();

    // Блик натяжения сверху слева.
    ctx.fillStyle = `rgba(255,255,255,${0.55 + 0.30 * s})`;
    ctx.beginPath();
    ctx.ellipse(-rad * 0.32, -rad * 0.32, rad * 0.28, rad * 0.14, -0.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    return;
  }

  // Фаза 2 (t 0.34..1.0): весёлый «чпок» каплями цвета тела и лёгкими искорками.
  const u = (t - 0.34) / 0.66;
  const out = 1 - Math.pow(1 - u, 2.4);

  // Светлое кольцо «чпока» убегает чуть дальше капель.
  if (u < 0.55) {
    const ru = u / 0.55;
    ctx.save();
    ctx.globalAlpha = (1 - ru) * 0.72;
    ctx.strokeStyle = popCol;
    ctx.lineWidth = Math.max(1.2, c * 0.062 * (1 - ru * 0.85));
    ctx.beginPath();
    ctx.arc(0, 0, c * (0.28 + ru * 0.54), 0, Math.PI * 2);
    ctx.stroke();

    if (!p.reduce && ru < 0.7) {
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(1.0, c * 0.032 * (1 - ru));
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + p.seed * 0.4 + rnd(p.seed, k + 2) * 0.35;
        const r0 = c * (0.30 + ru * 0.32);
        const r1 = c * (0.40 + ru * 0.44);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Упругие капли цвета тела (разные скорости и размеры, чтобы брызги выглядели живо, а не ровным венком).
  const dropN = p.reduce ? 5 : 11;
  ctx.save();
  ctx.globalAlpha = 1 - Math.pow(u, 1.45);
  for (let k = 0; k < dropN; k++) {
    const a = (k / dropN) * Math.PI * 2 + p.seed * 0.6 + (rnd(p.seed, k) - 0.5) * 0.46;
    const dist = c * (0.08 + out * (0.24 + rnd(p.seed, k + 20) * 0.56));
    const dx = Math.cos(a) * dist;
    const dy = Math.sin(a) * dist + c * 0.24 * u * u;
    const sz = c * (0.044 + rnd(p.seed, k + 40) * 0.050) * (1 - u * 0.45);

    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(a);

    ctx.fillStyle = rimCol;
    ctx.beginPath();
    ctx.ellipse(0, 0, sz * 1.42, sz * 0.94, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = k % 3 === 0 ? hiCol : p.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, sz * 1.22, sz * 0.76, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.beginPath();
    ctx.arc(sz * 0.32, -sz * 0.20, Math.max(0.7, sz * 0.25), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Несколько маленьких золотисто-светлых звёздочек («цена победы», не наказание).
  const starN = p.reduce ? 2 : 5;
  for (let k = 0; k < starN; k++) {
    const a = (k / starN) * Math.PI * 2 + 0.35 + rnd(p.seed, k + 80) * 0.4;
    const dist = c * (0.18 + out * (0.50 + rnd(p.seed, k + 95) * 0.20));
    const sx = Math.cos(a) * dist;
    const sy = Math.sin(a) * dist - c * 0.08 * u;
    const sr = c * (0.048 + rnd(p.seed, k + 105) * 0.022) * (1 - u * 0.55);
    ctx.fillStyle = k % 2 === 0 ? '#FFF4CC' : popCol;
    drawFourPointStar(ctx, sx, sy, sr, a);
  }

  ctx.restore();
  ctx.restore();
}
