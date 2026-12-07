// Амёба ест (эпоха 0): ложноножки обхватывают ягоду или откусывают кусок стены, тело пружинит, голова «плюхает».
// Всё непрерывно во времени: в начале и в конце оверлей совпадает с головой drawAmoeba, поэтому нет скачков.
// Чистые функции без состояния: и игра (src/alt/alt-view.ts), и лаборатория (design/lab/eat-anim.ts, wall-eat.ts).
import { drawBerry } from './art';

/** Длительность поедания ягоды и стены, мс. */
export const EAT_MS = 480;
export const WALL_EAT_MS = 460;
/** Момент, когда ложноножки сомкнулись на еде (мс от начала): к нему голова должна подъехать к еде. */
export const EAT_GRAB_MS = 150;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const ss = (e0: number, e1: number, x: number): number => {
  const u = clamp01((x - e0) / (e1 - e0));
  return u * u * (3 - 2 * u);
};
/** Гладкий горб 0 → 1 → 0 на [a, b]. */
const hump = (a: number, b: number, x: number): number => {
  const u = clamp01((x - a) / (b - a));
  const s = Math.sin(u * Math.PI);
  return s * s;
};

/**
 * Продольный сдвиг сегмента i (в клетках) при поедании: замах назад, бросок вперёд, затухающая пружина.
 * Волна бежит от головы к хвосту; в t = 0 и t = dur сдвиг ровно 0, скорость тоже непрерывна.
 */
export function eatOffset(t: number, i: number, dur = EAT_MS): number {
  if (t <= 0 || t >= dur || i < 0 || i > 9) return 0;
  const u = t - i * 16;
  if (u <= 0) return 0;
  const fall = Math.exp(-i * 0.5);
  let a: number;
  if (u < 90) a = -0.12 * ss(0, 90, u);
  else {
    const v = u - 90;
    const env = Math.exp(-v / 95);
    const w = Math.PI / 180;
    a = env * (-0.12 * Math.cos(w * v) + 0.62 * ss(0, 45, v) * Math.sin(w * v));
  }
  // Окно в конце: последние 60 мс всё плавно гаснет в ноль.
  return a * fall * (1 - ss(dur - 60, dur, t));
}

/** Сдвигает копию точек тела (px) вдоль локальной касательной (на прямой и на повороте). */
export function applyEatOffsets(pts: readonly { x: number; y: number }[], headAng: number, c: number, t: number, dur = EAT_MS): { x: number; y: number }[] {
  const out = pts.slice();
  for (let i = 0; i < pts.length; i++) {
    const off = eatOffset(t, i, dur) * c;
    if (!off) continue;
    let tx = Math.cos(headAng);
    let ty = Math.sin(headAng);
    if (i > 0) {
      const dx = pts[i - 1].x - pts[i].x;
      const dy = pts[i - 1].y - pts[i].y;
      const len = Math.hypot(dx, dy);
      if (len > 1e-3 && len < c * 1.6) {
        tx = dx / len;
        ty = dy / len;
      }
    }
    out[i] = { x: pts[i].x + tx * off, y: pts[i].y + ty * off };
  }
  return out;
}

// ---------- цвета (как у базовой амёбы drawAmoeba) ----------

export interface EatPal {
  open: string;
  body: string;
  head: string;
}

interface Cols {
  fill: string;
  rim: string;
  core: string;
  shadow: string;
  pupil: string;
  tint: string;
  vac: string;
}

const COLS = new Map<string, Cols>();
function rgbOf(h: string): [number, number, number] {
  const v = parseInt(h.replace('#', ''), 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function mix(a: string, b: string, t: number): string {
  const A = rgbOf(a);
  const B = rgbOf(b);
  const hx = (i: number) => Math.max(0, Math.min(255, Math.round(A[i] + (B[i] - A[i]) * t))).toString(16).padStart(2, '0');
  return `#${hx(0)}${hx(1)}${hx(2)}`;
}
function rgba(h: string, a: number): string {
  const [r, g, b] = rgbOf(h);
  return `rgba(${r},${g},${b},${a})`;
}
function colsOf(p: EatPal): Cols {
  const key = p.open + p.body + p.head;
  let c = COLS.get(key);
  if (!c) {
    const fill = mix(p.open, p.body, 0.58);
    c = {
      fill,
      rim: mix(p.open, p.head, 0.88),
      core: mix(fill, p.head, 0.28),
      shadow: mix(p.open, '#0A0618', 0.22),
      pupil: mix(p.body, '#0B1018', 0.84),
      tint: rgba(fill, 0.42),
      vac: rgba(mix(p.body, '#0B1A22', 0.78), 0.3),
    };
    COLS.set(key, c);
  }
  return c;
}

// ---------- голова и ложноножки ----------

const N = 32;

/** Передняя половина головы (x ≥ 0, x — вперёд) радиуса R; cheek — щёки шире (шея x = 0 не меняется). */
function traceFront(ctx: CanvasRenderingContext2D, R: number, cheek: number): void {
  ctx.beginPath();
  for (let j = 0; j <= N; j++) {
    const th = -Math.PI / 2 + (Math.PI * j) / N;
    const co = Math.cos(th);
    const x = R * co;
    const y = R * Math.sin(th) * (1 + cheek * 1.3 * co);
    if (j === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Ось ложноножки (sg = −1 верхняя, +1 нижняя): от плеча внутри головы дугой вперёд, кончик загибается к оси.
 * reach = 0 — ложноножка целиком спрятана в голове (невидима), 1 — вытянута на ~1 клетку от центра головы.
 */
function traceArm(ctx: CanvasRenderingContext2D, c: number, sg: number, reach: number, curl: number): void {
  const rx = 0.16 * c;
  const ry = 0.2 * c * sg;
  const tx = lerp(rx, (0.97 - 0.07 * curl) * c, reach);
  const ty = lerp(ry, lerp(0.31, 0.11, curl) * c * sg, reach);
  const cx = lerp(rx, (0.6 + 0.04 * curl) * c, reach);
  const cy = lerp(ry, (0.47 + 0.05 * curl) * c * sg, reach);
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.quadraticCurveTo(cx, cy, tx, ty);
}

// ---------- глаза (как drawCartoonEyes, но с плавным прищуром) ----------

function drawEyes(ctx: CanvasRenderingContext2D, c: number, cols: Cols, cheek: number, look: number, squint: number, scared: boolean, blink: boolean): void {
  const r = c * (scared ? 0.135 : 0.115);
  for (const s of [-1, 1] as const) {
    const ex = c * 0.12;
    const ey = s * c * 0.18 * (1 + cheek * 0.9);
    if (blink && squint < 0.5) {
      ctx.strokeStyle = cols.pupil;
      ctx.lineWidth = Math.max(1.5, c * 0.045);
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(ex, ey - r * 0.7);
      ctx.lineTo(ex, ey + r * 0.7);
      ctx.stroke();
      continue;
    }
    // Прищур «довольно»: глаз сплющивается по высоте, сверху проступает дужка ).
    const k = squint;
    const sy = 1 - 0.92 * k;
    if (sy > 0.04) {
      ctx.save();
      ctx.translate(ex, ey);
      ctx.scale(1, sy);
      ctx.fillStyle = '#F4F7FC';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = cols.pupil;
      ctx.beginPath();
      ctx.arc(r * look, 0, r * (scared ? 0.38 : 0.56), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(r * 0.14, -r * 0.22, Math.max(0.9, r * 0.22), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (k > 0.01) {
      ctx.save();
      ctx.globalAlpha = ss(0.15, 0.75, k);
      ctx.strokeStyle = cols.pupil;
      ctx.lineWidth = Math.max(1.5, c * 0.046);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex - r * 0.3, ey, r * 0.82, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
      ctx.restore();
    }
  }
}

// ---------- оверлей ----------

export interface EatOverlayParams {
  ctx: CanvasRenderingContext2D;
  /** Центр головы (px, уже со сдвигом eatOffset) и направление. */
  x: number;
  y: number;
  ang: number;
  c: number;
  /** Мс от начала поедания. */
  t: number;
  /** Часы кадра (для покачивания ягоды и моргания, как у drawAmoeba). */
  now: number;
  pal: EatPal;
  /** Живой радиус головы drawAmoeba (amoebaHeadR), px; 0 — взять средний. */
  r: number;
  /** Где лежала еда (центр клетки на экране, px). */
  foodX: number;
  foodY: number;
  /** Ягода: seed для покачивания как у drawBerry. */
  seed: number;
  /** Испуг (рядом опасность): глаза крупнее, как в drawCartoonEyes. */
  scared?: boolean;
  /** Облик не базовый (плазма/мембрана/кислота): контур головы не перерисовываем. */
  plain?: boolean;
}

/** Голова в системе (x вперёд): сдвиг с экрана в локальные координаты и обратно. */
function toLocal(p: EatOverlayParams): { x: number; y: number } {
  const dx = p.foodX - p.x;
  const dy = p.foodY - p.y;
  const co = Math.cos(p.ang);
  const si = Math.sin(p.ang);
  return { x: dx * co + dy * si, y: -dx * si + dy * co };
}

/** Шапка головы с ложноножками (как tubeUnion у drawAmoeba: тень → ободок → тело → сердцевина), швов нет. */
function capBody(ctx: CanvasRenderingContext2D, p: EatOverlayParams, cols: Cols, reach: number, curl: number, cheek: number): void {
  const { c } = p;
  const r = p.r > 0 ? p.r : c * 0.5;
  const lw = Math.max(1.5, c * 0.055);
  const armR = c * 0.125;
  const layer = (rad: number, armRad: number, col: string) => {
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    traceFront(ctx, rad, cheek);
    ctx.fill();
    if (reach > 0.001) {
      ctx.lineWidth = armRad * 2;
      ctx.lineCap = 'round';
      for (const sg of [-1, 1]) {
        traceArm(ctx, c, sg, reach, curl);
        ctx.stroke();
      }
    }
  };
  // Тень как у тела (1.02r, сдвиг вниз на экране), только впереди шеи.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, -c * 2, c * 3, c * 4);
  ctx.clip();
  ctx.translate(Math.sin(p.ang) * c * 0.05, Math.cos(p.ang) * c * 0.05);
  layer(r * 1.02, armR * 1.02 + lw / 2, cols.shadow);
  ctx.restore();
  layer(r + lw / 2, armR + lw / 2, cols.rim);
  layer(r - lw / 2, armR - lw / 2, cols.fill);
  const cr = r * 0.68;
  ctx.fillStyle = cols.core;
  ctx.beginPath();
  ctx.ellipse(0, 0, cr, cr * (1 + cheek * 1.1), 0, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fill();
}

/** Капли сока / крошки: летят из точки (ox, 0) веером вперёд. */
function drawSpray(ctx: CanvasRenderingContext2D, c: number, u: number, ox: number, kind: 'juice' | 'crumb', col: string, dark: string): void {
  if (u <= 0 || u >= 1) return;
  const ease = 1 - (1 - u) ** 2.2;
  const grow = ss(0, 0.12, u);
  const fade = 1 - ss(0.55, 1, u);
  const parts: readonly [number, number, number][] =
    kind === 'juice'
      ? [[-0.75, 0.36, 0.075], [0.02, 0.44, 0.088], [0.78, 0.34, 0.072]]
      : [[-1.05, 0.40, 0.085], [-0.45, 0.52, 0.07], [0.12, 0.46, 0.095], [0.62, 0.50, 0.075], [1.1, 0.38, 0.065]];
  ctx.save();
  ctx.globalAlpha = fade;
  for (let k = 0; k < parts.length; k++) {
    const [a, reach, size] = parts[k];
    const dist = (0.12 + reach * ease) * c;
    // Крошки падают по дуге (немного назад к голове), сок летит прямо.
    const drop = kind === 'crumb' ? c * 0.10 * u * u : 0;
    const px = ox + Math.cos(a) * dist - drop;
    const py = Math.sin(a) * dist;
    const s = c * size * grow * (1 - 0.3 * u);
    ctx.save();
    ctx.translate(px, py);
    if (kind === 'juice') {
      ctx.rotate(a);
      for (const [m, colr] of [[1.2, dark], [0.92, col]] as const) {
        const R = s * m;
        ctx.fillStyle = colr;
        ctx.beginPath();
        ctx.moveTo(-R * 1.1, 0);
        ctx.quadraticCurveTo(-R * 0.15, -R * 0.9, R * 0.32, -R * 0.72);
        ctx.arc(R * 0.32, 0, R * 0.72, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.quadraticCurveTo(-R * 0.15, R * 0.9, -R * 1.1, 0);
        ctx.fill();
      }
      ctx.fillStyle = '#FFF3C4';
      ctx.beginPath();
      ctx.arc(s * 0.34, -s * 0.2, Math.max(0.8, s * 0.26), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.rotate(a * 1.7 + u * (k % 2 ? 3 : -3));
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.roundRect(-s * 1.12, -s * 1.12, s * 2.24, s * 2.24, s * 0.55);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(-s * 0.82, -s * 0.82, s * 1.64, s * 1.64, s * 0.4);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Поедание ягоды (рисовать ПОВЕРХ drawAmoeba): ложноножки тянутся к ягоде, обхватывают и втягивают её,
 * голова «плюхает» (щёки шире), ягода тает в вакуоли, глаза довольно щурятся. 0 < t < EAT_MS.
 */
export function drawEatOverlay(p: EatOverlayParams): void {
  const { ctx, c, t } = p;
  if (t <= 0 || t >= EAT_MS) return;
  const cols = colsOf(p.pal);

  const reach = ss(40, 150, t) * (1 - ss(180, 290, t));
  const curl = ss(110, 190, t);
  const cheek = 0.15 * hump(175, 315, t) + 0.045 * hump(300, 420, t);
  const look = 0.28 + 0.12 * hump(0, 230, t);
  const squint = ss(235, 285, t) * (1 - ss(390, 460, t));

  // Ягода: из своей клетки в «карман» между ложноножками, затем внутрь тела.
  const f0 = toLocal(p);
  const g = ss(80, EAT_GRAB_MS + 15, t);
  let bx = lerp(f0.x, 0.72 * c, g);
  const by = lerp(f0.y, 0, g);
  bx = lerp(bx, 0.2 * c, ss(170, 250, t));
  bx = lerp(bx, -0.1 * c, ss(245, 330, t));
  const pinch = hump(150, 250, t);
  const shrink = 1 - 0.12 * ss(170, 240, t) - 0.2 * ss(330, 450, t);
  const bAlpha = 1 - ss(340, 445, t);
  const grab = ss(70, 190, t);
  const over = ss(150, 195, t);
  const tint = 0.16 * ss(215, 290, t);

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.ang);
  const berry = (alpha: number, bare: boolean) => {
    const a = alpha * bAlpha;
    if (a <= 0.01) return;
    // Ягоду рисуем в экранных осях (листики не крутятся с головой), сжатие — по оси головы.
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(shrink * (1 - 0.08 * pinch), shrink * (1 + 0.05 * pinch));
    ctx.rotate(-p.ang);
    ctx.globalAlpha = a;
    drawBerry({ ctx, x: 0, y: 0, c, now: p.now, born: 1, eaten: 0, seed: p.seed, epoch: 0, reduce: false, grab, bare });
    if (tint > 0.01) {
      ctx.globalAlpha = a * tint;
      ctx.fillStyle = cols.fill;
      ctx.beginPath();
      ctx.arc(0, 0, c * 0.27, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  if (p.plain) {
    berry(1, false);
  } else {
    // Ягода под ложноножками, голова поверх, потом ягода проступает уже внутри (плавно).
    if (over < 0.999) berry(1, false);
    capBody(ctx, p, cols, reach, curl, cheek);
    const vac = ss(225, 280, t) * (1 - ss(360, 450, t));
    if (vac > 0.01) {
      ctx.globalAlpha = vac;
      ctx.fillStyle = cols.vac;
      ctx.beginPath();
      ctx.ellipse(bx, by, 0.25 * c, 0.22 * c * (1 + cheek), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    const glow = ss(275, 330, t) * (1 - ss(380, 455, t));
    if (glow > 0.01) {
      ctx.fillStyle = `rgba(255,214,130,${0.3 * glow})`;
      ctx.beginPath();
      ctx.arc(bx, by, c * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    berry(over, true);
    drawEyes(ctx, c, cols, cheek, look, squint, !!p.scared, false);
  }

  // Брызги сока в момент обхвата.
  drawSpray(ctx, c, (t - 175) / 190, 0.78 * c, 'juice', '#FFC978', '#5C310C');
  ctx.restore();
}

export interface WallEatParams extends EatOverlayParams {
  /** Цвет стены (closed) — кусок и крошки. */
  wall: string;
}

/** Кусок стены: скруглённый «кирпичик» цвета стены с тёмной кромкой и светлым бликом. */
function drawChunk(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number, wall: string, dark: string, light: string, alpha: number): void {
  if (alpha <= 0.01 || s <= 0.5) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.roundRect(-s * 1.1, -s * 1.1, s * 2.2, s * 2.2, s * 0.62);
  ctx.fill();
  ctx.fillStyle = wall;
  ctx.beginPath();
  ctx.roundRect(-s * 0.9, -s * 0.9, s * 1.8, s * 1.8, s * 0.48);
  ctx.fill();
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.roundRect(-s * 0.62, -s * 0.66, s * 0.9, s * 0.42, s * 0.21);
  ctx.fill();
  ctx.restore();
}

const WALL_COLS = new Map<string, [string, string]>();

/**
 * Поедание стены (рисовать ПОВЕРХ drawAmoeba): ложноножки впиваются в клетку, отрывают кусок,
 * крошки разлетаются, голова коротко плюхает, кусок тает внутри. 0 < t < WALL_EAT_MS.
 */
export function drawWallEatOverlay(p: WallEatParams): void {
  const { ctx, c, t } = p;
  if (t <= 0 || t >= WALL_EAT_MS) return;
  const cols = colsOf(p.pal);
  let wc = WALL_COLS.get(p.wall);
  if (!wc) {
    wc = [mix(p.wall, '#140A26', 0.5), mix(p.wall, '#FFFFFF', 0.42)];
    WALL_COLS.set(p.wall, wc);
  }
  const [dark, light] = wc;

  // Ложноножки «цапают» резче, чем ягоду, и с рывком назад (отрывают кусок).
  const reach = ss(30, 125, t) * (1 - ss(160, 265, t));
  const curl = ss(95, 160, t);
  const cheek = 0.14 * hump(160, 300, t) + 0.04 * hump(290, 400, t);
  const look = 0.28 + 0.12 * hump(0, 210, t);
  const squint = 0.8 * ss(220, 265, t) * (1 - ss(360, 440, t));

  // Кусок: проступает в кармане между ложноножками (откушен от края клетки), уезжает внутрь и тает.
  const f0 = toLocal(p);
  // t=0: кусок = вся клетка на своём месте (игра уже открыла клетку — без «мигания»), потом сжимается в кармане.
  let kx = lerp(f0.x, 0.72 * c, ss(30, 150, t));
  kx = lerp(kx, 0.2 * c, ss(160, 240, t));
  kx = lerp(kx, -0.08 * c, ss(235, 320, t));
  const ky = f0.y * (1 - ss(30, 150, t));
  const kSize = c * lerp(0.42, 0.15, ss(20, 140, t)) * (1 - 0.2 * ss(160, 240, t)) * (1 - 0.35 * ss(320, 440, t));
  const kAlpha = 1 - ss(330, 430, t);
  const kRot = 0.4 * hump(40, 200, t) - 0.15 * ss(110, 300, t);
  const over = ss(140, 185, t);
  const tint = 0.16 * ss(205, 280, t);

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.ang);
  const chunk = (alpha: number) => {
    drawChunk(ctx, kx, ky, kSize, kRot, p.wall, dark, light, alpha * kAlpha);
    if (tint > 0.01 && alpha * kAlpha > 0.01) {
      ctx.globalAlpha = alpha * kAlpha * tint;
      ctx.fillStyle = cols.fill;
      ctx.beginPath();
      ctx.arc(kx, ky, kSize * 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  };
  if (p.plain) chunk(1);
  else {
    if (over < 0.999) chunk(1);
    capBody(ctx, p, cols, reach, curl, cheek);
    const vac = ss(210, 265, t) * (1 - ss(350, 440, t));
    if (vac > 0.01) {
      ctx.globalAlpha = vac;
      ctx.fillStyle = cols.vac;
      ctx.beginPath();
      ctx.ellipse(kx, ky, 0.22 * c, 0.2 * c * (1 + cheek), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    chunk(over);
    drawEyes(ctx, c, cols, cheek, look, squint, !!p.scared, false);
  }
  // Крошки стены веером из места отрыва.
  drawSpray(ctx, c, (t - 120) / 300, 0.8 * c, 'crumb', p.wall, dark);
  ctx.restore();
}
