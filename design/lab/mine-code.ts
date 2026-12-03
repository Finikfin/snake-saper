// Мина эпохи 0, нарисованная кодом (Canvas 2D) — альтернатива рисованным спрайтам.
// Чистые функции, без состояния и без случайности: всё детерминировано от t / p.
// (x, y) — левый верхний угол клетки, c — размер клетки (30–60 px).
//
//   Вариант A «Шипастая спора»: стеклянная фиолетовая сфера, внутри тлеет тёмно-красное ядро,
//            по кругу 8 коротких мягких рожек, как у морской мины.
//   Вариант B «Луковица»: дольчатая колба с горлышком и закрученным усиком-фитилём,
//            красный жар просвечивает сквозь борозды между дольками.

type Ctx = CanvasRenderingContext2D;
export type Variant = 'A' | 'B';

const TAU = Math.PI * 2;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (v: number): number => 1 - Math.pow(1 - clamp01(v), 3);
const smooth = (a: number, b: number, v: number): number => {
  const u = clamp01((v - a) / (b - a));
  return u * u * (3 - 2 * u);
};

// ---------- Палитра (тон wall-a.png: фиолетовое стекло; внутри — тёплый тёмный красный) ----------
const P = {
  ink: '#2B1633', // единая обводка
  glassHi: '#E9DDF7',
  glass: '#9A86C6',
  glassMid: '#6E5A9E',
  glassDeep: '#45305F',
  plum: '#3B1C3F',
  wine: '#6A1E36',
  blood: '#9E2B3B',
  ember: '#D9573F',
  hot: '#FFB487',
  floor: '#3A2C55',
  floorDeep: '#211735',
};

function rgba(hex: string, a: number): string {
  const v = parseInt(hex.slice(1), 16);
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
}

// Сердцебиение: двойной удар, 0..1.
function heartbeat(t: number): number {
  const ph = (t * 0.9) % 1;
  const g = (m: number, s: number): number => Math.exp(-(((ph - m) / s) ** 2));
  return Math.min(1, g(0.1, 0.05) + 0.65 * g(0.27, 0.06));
}

// Подёргивание: медленное дыхание + короткий спазм раз в 1.6 с. Форма жёсткая, двигается только трансформ.
function twitch(t: number): { sx: number; sy: number; rot: number; dy: number } {
  const b = Math.sin(t * TAU * 0.7) * 0.022;
  const ph = t % 1.6;
  const sp = ph < 0.4 ? Math.sin((ph / 0.4) * Math.PI * 3) * Math.exp(-ph * 8) : 0;
  return { sx: 1 + b + sp * 0.06, sy: 1 - b * 0.7 - sp * 0.05, rot: sp * 0.09, dy: -sp * 0.015 };
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Капля: голова — окружность (hx,hy,r), хвост сужается в точку (tx,ty). Только кривые Безье.
function dropPath(ctx: Ctx, tx: number, ty: number, hx: number, hy: number, r: number, fresh = true): void {
  const dx = tx - hx;
  const dy = ty - hy;
  const len = Math.hypot(dx, dy) || 1e-6;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const a = Math.atan2(uy, ux);
  const k = Math.min(len, r * 2.2);
  if (fresh) ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.bezierCurveTo(tx - ux * len * 0.45, ty - uy * len * 0.45, hx + nx * r + ux * k * 0.5, hy + ny * r + uy * k * 0.5, hx + nx * r, hy + ny * r);
  ctx.arc(hx, hy, r, a + Math.PI / 2, a + Math.PI * 1.5, false);
  ctx.bezierCurveTo(hx - nx * r + ux * k * 0.5, hy - ny * r + uy * k * 0.5, tx - ux * len * 0.45, ty - uy * len * 0.45, tx, ty);
  ctx.closePath();
}

// Детерминированный «шум» для разброса брызг (фиксированный, без Math.random).
function hash(i: number): number {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// =====================================================================================
//  Тела мин (в единичных координатах: центр 0,0; радиус тела ~0.3)
// =====================================================================================

const A_R = 0.27;
const A_HORNS = 8;

function hornPath(ctx: Ctx, ang: number, len: number, base: number, tip: number): void {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const nx = -s;
  const ny = c;
  const r0 = A_R * 0.86;
  const bx = c * r0;
  const by = s * r0;
  const ex = c * (A_R + len);
  const ey = s * (A_R + len);
  ctx.beginPath();
  ctx.moveTo(bx + nx * base, by + ny * base);
  ctx.bezierCurveTo(
    bx + nx * base * 0.55 + c * len * 0.35, by + ny * base * 0.55 + s * len * 0.35,
    ex + nx * tip - c * tip * 1.4, ey + ny * tip - s * tip * 1.4,
    ex + nx * tip, ey + ny * tip,
  );
  ctx.arc(ex, ey, tip, ang + Math.PI / 2, ang - Math.PI / 2, true);
  ctx.bezierCurveTo(
    ex - nx * tip - c * tip * 1.4, ey - ny * tip - s * tip * 1.4,
    bx - nx * base * 0.55 + c * len * 0.35, by - ny * base * 0.55 + s * len * 0.35,
    bx - nx * base, by - ny * base,
  );
  ctx.closePath();
}

function bodyA(ctx: Ctx, glow: number, lw: number): void {
  // Рожки (позади тела)
  for (let i = 0; i < A_HORNS; i++) {
    const ang = -Math.PI / 2 + (i / A_HORNS) * TAU;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    hornPath(ctx, ang, 0.085, 0.085, 0.038);
    const g = ctx.createLinearGradient(c * A_R * 0.8, s * A_R * 0.8, c * (A_R + 0.13), s * (A_R + 0.13));
    g.addColorStop(0, P.glassMid);
    g.addColorStop(0.55, P.glassDeep);
    g.addColorStop(1, P.wine);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = lw;
    ctx.strokeStyle = P.ink;
    ctx.stroke();
    // жарок на кончике
    const ex = c * (A_R + 0.085);
    const ey = s * (A_R + 0.085);
    const tg = ctx.createRadialGradient(ex, ey, 0, ex, ey, 0.034);
    tg.addColorStop(0, rgba(P.ember, 0.45 + 0.45 * glow));
    tg.addColorStop(1, rgba(P.ember, 0));
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(ex, ey, 0.034, 0, TAU);
    ctx.fill();
    // световая грань на рожке (со стороны света)
    ctx.strokeStyle = rgba(P.glassHi, 0.28);
    ctx.lineWidth = lw * 0.9;
    ctx.lineCap = 'round';
    const nx = -s;
    const ny = c;
    const side = nx * -1 + ny * -1 > 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(c * (A_R + 0.005) + nx * 0.045 * side, s * (A_R + 0.005) + ny * 0.045 * side);
    ctx.lineTo(c * (A_R + 0.065) + nx * 0.026 * side, s * (A_R + 0.065) + ny * 0.026 * side);
    ctx.stroke();
  }

  // Тело: стекло по краю (френель), тёмная слива, тлеющее ядро в глубине.
  const body = ctx.createRadialGradient(0.03, 0.04, 0, 0, 0, A_R);
  body.addColorStop(0, mixHex(P.blood, P.ember, glow));
  body.addColorStop(0.32, P.wine);
  body.addColorStop(0.62, P.plum);
  body.addColorStop(0.86, P.glassDeep);
  body.addColorStop(1, P.glassMid);
  ctx.beginPath();
  ctx.arc(0, 0, A_R, 0, TAU);
  ctx.fillStyle = body;
  ctx.fill();

  // Ядро: мягкое тёплое свечение
  const core = ctx.createRadialGradient(0.03, 0.04, 0, 0.03, 0.04, A_R * 0.6);
  core.addColorStop(0, rgba(P.hot, 0.35 + 0.5 * glow));
  core.addColorStop(0.35, rgba(P.ember, 0.3 + 0.35 * glow));
  core.addColorStop(1, rgba(P.ember, 0));
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0.03, 0.04, A_R * 0.6, 0, TAU);
  ctx.fill();

  // Ядро-зародыш: чёткая, но мягкая по краю тёмная оболочка с горячей сердцевиной
  const nx0 = 0.025;
  const ny0 = 0.035;
  const nr = 0.19 * (1 + 0.06 * glow);
  const nuc = ctx.createRadialGradient(nx0, ny0 + 0.02, 0, nx0, ny0, nr);
  nuc.addColorStop(0, rgba(P.hot, 0.45 + 0.4 * glow));
  nuc.addColorStop(0.3, rgba(P.ember, 0.6 + 0.2 * glow));
  nuc.addColorStop(0.7, rgba(P.blood, 0.45));
  nuc.addColorStop(1, rgba(P.wine, 0));
  ctx.fillStyle = nuc;
  ctx.beginPath();
  ctx.arc(nx0, ny0, nr, 0, TAU);
  ctx.fill();

  // Пузырьки в стекле (как на wall-a.png)
  const bubbles: Array<[number, number, number]> = [[-0.16, 0.08, 0.018], [0.13, -0.15, 0.013], [-0.05, 0.19, 0.011]];
  for (const [bx, by, br] of bubbles) {
    const bg = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.3, 0, bx, by, br);
    bg.addColorStop(0, rgba(P.glassHi, 0.7));
    bg.addColorStop(0.6, rgba(P.glass, 0.35));
    bg.addColorStop(1, rgba(P.glass, 0.1));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, TAU);
    ctx.fill();
  }

  // Стеклянный блик (мягкий) + точечный блик (чёткий)
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, A_R, 0, TAU);
  ctx.clip();
  const hl = ctx.createRadialGradient(-0.1, -0.13, 0, -0.1, -0.13, 0.2);
  hl.addColorStop(0, rgba(P.glassHi, 0.55));
  hl.addColorStop(0.5, rgba(P.glassHi, 0.15));
  hl.addColorStop(1, rgba(P.glassHi, 0));
  ctx.fillStyle = hl;
  ctx.beginPath();
  ctx.ellipse(-0.08, -0.11, 0.19, 0.14, -0.6, 0, TAU);
  ctx.fill();
  // отражённый красный свет снизу справа
  ctx.strokeStyle = rgba(P.ember, 0.35 + 0.3 * glow);
  ctx.lineWidth = lw * 1.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, A_R - lw * 1.6, 0.15, 1.45);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = rgba('#FFFFFF', 0.85);
  ctx.beginPath();
  ctx.ellipse(-0.115, -0.145, 0.034, 0.022, -0.6, 0, TAU);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, A_R, 0, TAU);
  ctx.lineWidth = lw;
  ctx.strokeStyle = P.ink;
  ctx.stroke();
}

// Колба B: симметричный контур из 4 кривых Безье.
function bulbPath(ctx: Ctx): void {
  ctx.beginPath();
  ctx.moveTo(0, 0.33);
  ctx.bezierCurveTo(0.22, 0.33, 0.33, 0.18, 0.33, 0.02);
  ctx.bezierCurveTo(0.33, -0.15, 0.2, -0.24, 0.085, -0.28);
  ctx.bezierCurveTo(0.055, -0.29, 0.045, -0.31, 0.045, -0.34);
  ctx.lineTo(-0.045, -0.34);
  ctx.bezierCurveTo(-0.045, -0.31, -0.055, -0.29, -0.085, -0.28);
  ctx.bezierCurveTo(-0.2, -0.24, -0.33, -0.15, -0.33, 0.02);
  ctx.bezierCurveTo(-0.33, 0.18, -0.22, 0.33, 0, 0.33);
  ctx.closePath();
}

// Борозда k (−2..2): от горлышка к низу по выпуклости колбы.
function groovePts(k: number): number[] {
  const w = k / 2.6;
  return [w * 0.05, -0.29, w * 0.36, -0.2, w * 0.42, 0.18, w * 0.12, 0.325];
}
function groovePath(ctx: Ctx, k: number): void {
  const g = groovePts(k);
  ctx.beginPath();
  ctx.moveTo(g[0], g[1]);
  ctx.bezierCurveTo(g[2], g[3], g[4], g[5], g[6], g[7]);
}
// Долька между бороздами k и k+1 (замкнутая область).
function lobePath(ctx: Ctx, k: number): void {
  const a = groovePts(k);
  const b = groovePts(k + 1);
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.bezierCurveTo(a[2], a[3], a[4], a[5], a[6], a[7]);
  ctx.lineTo(b[6], b[7]);
  ctx.bezierCurveTo(b[4], b[5], b[2], b[3], b[0], b[1]);
  ctx.closePath();
}

// Усик-фитиль: сужающаяся лента вдоль кубической кривой.
function fusePath(ctx: Ctx, phase: number): void {
  const sw = Math.sin(phase) * 0.015;
  const p0 = [0, -0.33];
  const p1 = [0.0, -0.43];
  const p2 = [0.12 + sw, -0.47];
  const p3 = [0.13 + sw, -0.39];
  const N = 18;
  const L: number[][] = [];
  const R: number[][] = [];
  let tx = 0;
  let ty = 0;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const m = 1 - u;
    const x = m * m * m * p0[0] + 3 * m * m * u * p1[0] + 3 * m * u * u * p2[0] + u * u * u * p3[0];
    const y = m * m * m * p0[1] + 3 * m * m * u * p1[1] + 3 * m * u * u * p2[1] + u * u * u * p3[1];
    const dx = 3 * m * m * (p1[0] - p0[0]) + 6 * m * u * (p2[0] - p1[0]) + 3 * u * u * (p3[0] - p2[0]);
    const dy = 3 * m * m * (p1[1] - p0[1]) + 6 * m * u * (p2[1] - p1[1]) + 3 * u * u * (p3[1] - p2[1]);
    const l = Math.hypot(dx, dy) || 1;
    const w = 0.03 * (1 - u) + 0.011 * u;
    L.push([x - (dy / l) * w, y + (dx / l) * w]);
    R.push([x + (dy / l) * w, y - (dx / l) * w]);
    tx = dx / l;
    ty = dy / l;
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i <= N; i++) ctx.lineTo(L[i][0], L[i][1]);
  // скруглённый кончик
  const a = Math.atan2(ty, tx);
  ctx.arc(p3[0], p3[1], 0.011, a + Math.PI / 2, a - Math.PI / 2, true);
  for (let i = N; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.closePath();
}

function bodyB(ctx: Ctx, glow: number, lw: number, phase: number): void {
  // Фитиль позади горлышка
  fusePath(ctx, phase);
  const fg = ctx.createLinearGradient(0, -0.33, 0.13, -0.47);
  fg.addColorStop(0, P.glassDeep);
  fg.addColorStop(1, P.plum);
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.lineWidth = lw * 0.85;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = P.ink;
  ctx.stroke();
  // тлеющий кончик фитиля
  const tx = 0.13 + Math.sin(phase) * 0.015;
  const eg = ctx.createRadialGradient(tx, -0.39, 0, tx, -0.39, 0.05);
  eg.addColorStop(0, rgba(P.hot, 0.6 + 0.4 * glow));
  eg.addColorStop(0.4, rgba(P.ember, 0.5 + 0.3 * glow));
  eg.addColorStop(1, rgba(P.ember, 0));
  ctx.fillStyle = eg;
  ctx.beginPath();
  ctx.arc(tx, -0.39, 0.05, 0, TAU);
  ctx.fill();

  // Тело
  bulbPath(ctx);
  const body = ctx.createRadialGradient(0.04, 0.06, 0.02, 0, 0.02, 0.36);
  body.addColorStop(0, mixHex(P.wine, P.blood, glow));
  body.addColorStop(0.45, P.plum);
  body.addColorStop(0.8, P.glassDeep);
  body.addColorStop(1, P.glassMid);
  ctx.fillStyle = body;
  ctx.fill();

  ctx.save();
  bulbPath(ctx);
  ctx.clip();
  ctx.lineCap = 'round';
  // Дольки: каждая выпуклая — светлее в середине, темнее к бороздам
  for (let k = -3; k <= 2; k++) {
    lobePath(ctx, k);
    const xa = groovePts(k)[4] * 0.85;
    const xb = groovePts(k + 1)[4] * 0.85;
    const lg = ctx.createLinearGradient(xa, 0, xb, 0);
    lg.addColorStop(0, rgba(P.floorDeep, 0.55));
    lg.addColorStop(0.5, rgba(P.glass, 0.16));
    lg.addColorStop(1, rgba(P.floorDeep, 0.55));
    ctx.fillStyle = lg;
    ctx.fill();
  }
  // Жар в бороздах: тлеет в глубине, сильнее внизу, у горлышка гаснет
  const gg = ctx.createLinearGradient(0, -0.3, 0, 0.33);
  gg.addColorStop(0, rgba(P.ember, 0));
  gg.addColorStop(0.45, rgba(P.ember, 0.3 + 0.3 * glow));
  gg.addColorStop(1, rgba(P.ember, 0.45 + 0.35 * glow));
  const gl = ctx.createLinearGradient(0, -0.3, 0, 0.33);
  gl.addColorStop(0, rgba(P.hot, 0));
  gl.addColorStop(0.5, rgba(mixHex(P.ember, P.hot, glow * 0.6), 0.55 + 0.3 * glow));
  gl.addColorStop(1, rgba(P.ember, 0.4));
  for (let k = -2; k <= 2; k++) {
    groovePath(ctx, k);
    ctx.strokeStyle = gg;
    ctx.lineWidth = lw * 3;
    ctx.stroke();
    ctx.strokeStyle = gl;
    ctx.lineWidth = lw * 0.7;
    ctx.stroke();
  }
  // Объём долек: тень справа внизу
  const sh = ctx.createLinearGradient(-0.3, -0.25, 0.3, 0.3);
  sh.addColorStop(0, rgba(P.glassHi, 0.0));
  sh.addColorStop(0.6, rgba(P.floorDeep, 0.0));
  sh.addColorStop(1, rgba(P.floorDeep, 0.45));
  ctx.fillStyle = sh;
  ctx.fillRect(-0.4, -0.4, 0.8, 0.8);
  // Мягкий стеклянный блик слева сверху
  const hl = ctx.createRadialGradient(-0.13, -0.1, 0, -0.13, -0.1, 0.18);
  hl.addColorStop(0, rgba(P.glassHi, 0.5));
  hl.addColorStop(0.55, rgba(P.glassHi, 0.12));
  hl.addColorStop(1, rgba(P.glassHi, 0));
  ctx.fillStyle = hl;
  ctx.beginPath();
  ctx.ellipse(-0.13, -0.08, 0.13, 0.19, 0.35, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Точечный блик
  ctx.fillStyle = rgba('#FFFFFF', 0.8);
  ctx.beginPath();
  ctx.ellipse(-0.2, -0.1, 0.018, 0.04, 0.35, 0, TAU);
  ctx.fill();

  bulbPath(ctx);
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = P.ink;
  ctx.stroke();
}

function mixHex(a: string, b: string, t: number): string {
  const va = parseInt(a.slice(1), 16);
  const vb = parseInt(b.slice(1), 16);
  const u = clamp01(t);
  const ch = (s: number): number => Math.round(((va >> s) & 255) + (((vb >> s) & 255) - ((va >> s) & 255)) * u);
  return '#' + ((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1);
}

// =====================================================================================
//  Общие слои клетки
// =====================================================================================

// Вскрытая клетка: влажная тёмная ямка с мягкой внутренней тенью и красным отсветом.
function pit(ctx: Ctx, glow: number): void {
  ctx.save();
  const g = ctx.createRadialGradient(0, 0.05, 0.05, 0, 0.02, 0.46);
  g.addColorStop(0, rgba(P.blood, 0.35 + 0.25 * glow));
  g.addColorStop(0.45, rgba(P.floorDeep, 0.85));
  g.addColorStop(1, rgba(P.floorDeep, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0.04, 0.46, 0.42, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function contactShadow(ctx: Ctx, y: number, w: number): void {
  const g = ctx.createRadialGradient(0, y, 0, 0, y, w);
  g.addColorStop(0, 'rgba(10,4,16,0.55)');
  g.addColorStop(1, 'rgba(10,4,16,0)');
  ctx.save();
  ctx.translate(0, y);
  ctx.scale(1, 0.4);
  ctx.translate(0, -y);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, y, w, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function begin(ctx: Ctx, x: number, y: number, c: number): number {
  ctx.save();
  ctx.translate(x + c / 2, y + c / 2);
  ctx.scale(c, c);
  // ровная толщина обводки в пикселях: ~1.6 px в игре, ~4 px на зуме 4x
  return Math.max(1.3, c * 0.034) / c;
}

// =====================================================================================
//  Скрытое состояние: под закрытой клеткой что-то вздувается (рисуется поверх плитки)
// =====================================================================================

function hidden(ctx: Ctx, x: number, y: number, c: number, t: number, v: Variant): void {
  const lw = begin(ctx, x, y, c);
  const hb = heartbeat(t);
  const sw = 1 + 0.06 * hb;
  ctx.save();
  roundRect(ctx, -0.42, -0.42, 0.84, 0.84, 0.17);
  ctx.clip();

  // 1) Мягкое тёмно-красное пятно в толще ткани
  const r = 0.3 * sw;
  const g = ctx.createRadialGradient(0.01, 0.03, 0, 0.01, 0.03, r);
  g.addColorStop(0, rgba(P.blood, 0.55 + 0.25 * hb));
  g.addColorStop(0.5, rgba(P.wine, 0.32 + 0.15 * hb));
  g.addColorStop(1, rgba(P.wine, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0.01, 0.03, r, 0, TAU);
  ctx.fill();

  // 2) Силуэт существа, размытый толщей стекла
  ctx.save();
  ctx.translate(0.01, 0.03);
  ctx.scale(0.62 * sw, 0.62 * sw);
  if (v === 'A') {
    for (let i = 0; i < A_HORNS; i++) {
      const a = -Math.PI / 2 + (i / A_HORNS) * TAU;
      const hx = Math.cos(a) * 0.33;
      const hy = Math.sin(a) * 0.33;
      const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 0.08);
      hg.addColorStop(0, rgba(P.plum, 0.5));
      hg.addColorStop(1, rgba(P.plum, 0));
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(hx, hy, 0.08, 0, TAU);
      ctx.fill();
    }
    const bg = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.32);
    bg.addColorStop(0, rgba(P.ember, 0.35 + 0.4 * hb));
    bg.addColorStop(0.5, rgba(P.plum, 0.6));
    bg.addColorStop(0.85, rgba(P.plum, 0.35));
    bg.addColorStop(1, rgba(P.plum, 0));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, 0.32, 0, TAU);
    ctx.fill();
  } else {
    const bg = ctx.createRadialGradient(0, 0.03, 0, 0, 0.0, 0.36);
    bg.addColorStop(0, rgba(P.plum, 0.6));
    bg.addColorStop(0.75, rgba(P.plum, 0.4));
    bg.addColorStop(1, rgba(P.plum, 0));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(0, 0.0, 0.36, 0.38, 0, 0, TAU);
    ctx.fill();
    ctx.lineCap = 'round';
    for (let k = -2; k <= 2; k++) {
      groovePath(ctx, k);
      ctx.strokeStyle = rgba(P.ember, 0.1 + 0.22 * hb);
      ctx.lineWidth = 0.06;
      ctx.stroke();
    }
  }
  ctx.restore();

  // 3) Вздутие поверхности: свет на верхнем скате бугра и тень на нижнем
  const bump = 0.26 * sw;
  const top = ctx.createRadialGradient(-0.06, -0.08, 0, -0.06, -0.08, bump);
  top.addColorStop(0, rgba(P.glassHi, 0.28 + 0.2 * hb));
  top.addColorStop(1, rgba(P.glassHi, 0));
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.arc(-0.06, -0.08, bump, 0, TAU);
  ctx.fill();
  void lw;
  // глянцевая искра на вершине бугра
  ctx.fillStyle = rgba('#FFFFFF', 0.35 + 0.35 * hb);
  ctx.beginPath();
  ctx.ellipse(-0.08, -0.1, 0.028 * sw, 0.016 * sw, -0.6, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

export function drawMineHiddenA(ctx: Ctx, x: number, y: number, c: number, t: number): void {
  hidden(ctx, x, y, c, t, 'A');
}
export function drawMineHiddenB(ctx: Ctx, x: number, y: number, c: number, t: number): void {
  hidden(ctx, x, y, c, t, 'B');
}

// =====================================================================================
//  Показалась: мина в ямке вскрытой клетки, раздутая, дёргается
// =====================================================================================

function surfaced(ctx: Ctx, x: number, y: number, c: number, t: number, v: Variant): void {
  const lw = begin(ctx, x, y, c);
  const hb = heartbeat(t);
  const tw = twitch(t);
  pit(ctx, hb);
  contactShadow(ctx, v === 'A' ? 0.25 : 0.3, 0.3);
  ctx.save();
  ctx.translate(0, tw.dy + 0.03);
  ctx.rotate(tw.rot);
  ctx.scale(tw.sx * (1 + 0.035 * hb), tw.sy * (1 + 0.035 * hb));
  if (v === 'A') {
    ctx.translate(0, -0.02);
    bodyA(ctx, hb, lw / tw.sx);
  } else {
    ctx.translate(0, 0.02);
    ctx.scale(0.95, 0.95);
    bodyB(ctx, hb, lw / tw.sx / 0.95, t * 5);
  }
  ctx.restore();
  ctx.restore();
}

export function drawMineSurfacedA(ctx: Ctx, x: number, y: number, c: number, t: number): void {
  surfaced(ctx, x, y, c, t, 'A');
}
export function drawMineSurfacedB(ctx: Ctx, x: number, y: number, c: number, t: number): void {
  surfaced(ctx, x, y, c, t, 'B');
}

// =====================================================================================
//  Взрыв: вспышка, ударное кольцо, клочья мембраны, брызги слизи, пятно
// =====================================================================================

// Клочок оболочки: изогнутая скорлупка (две квадратичные кривые).
function shredPath(ctx: Ctx, L: number, H: number): void {
  ctx.beginPath();
  ctx.moveTo(-L, 0);
  ctx.quadraticCurveTo(0, -H * 2, L, 0);
  ctx.quadraticCurveTo(0, -H * 0.15, -L, 0);
  ctx.closePath();
}

// Пятно слизи: гладкое ядро + лучи-капли + спутники.
function splat(ctx: Ctx, s: number, alpha: number, seed: number, lw: number): void {
  if (s <= 0) return;
  ctx.save();
  ctx.scale(s, s);
  const rays = 8;
  const fill = ctx.createRadialGradient(-0.04, -0.05, 0, 0, 0, 0.4);
  fill.addColorStop(0, '#8E2A44');
  fill.addColorStop(0.5, P.wine);
  fill.addColorStop(1, '#45122C');
  const shapes: Array<() => void> = [];
  shapes.push(() => {
    ctx.beginPath();
    ctx.ellipse(0.01, 0.01, 0.18, 0.15, 0.5, 0, TAU);
  });
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * TAU + (hash(seed + i) - 0.5) * 0.75;
    const big = hash(seed + i * 2.9) > 0.45;
    const len = (big ? 0.25 : 0.17) + hash(seed + i * 3.1) * 0.1;
    const r = (big ? 0.042 : 0.03) + hash(seed + i * 7.7) * 0.01;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    shapes.push(() => dropPath(ctx, ca * 0.08, sa * 0.08, ca * len, sa * len, r));
    if (big) {
      const d2 = len + 0.075;
      shapes.push(() => {
        ctx.beginPath();
        ctx.arc(ca * d2, sa * d2, r * 0.5, 0, TAU);
      });
    }
  }
  // мягкая тёмная кайма под пятном (вместо жёсткой обводки), затем заливка одним градиентом
  ctx.strokeStyle = 'rgba(30,8,26,0.4)';
  ctx.lineWidth = (lw * 1.8) / s;
  ctx.lineJoin = 'round';
  for (const sh of shapes) {
    sh();
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  for (const sh of shapes) {
    sh();
    ctx.fill();
  }
  // Глянец слизи
  ctx.fillStyle = rgba('#F2C7D6', 0.55 * alpha);
  ctx.beginPath();
  ctx.ellipse(-0.06, -0.06, 0.05, 0.025, -0.6, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.9;
    const len = 0.24;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * len - 0.01, Math.sin(a) * len - 0.012, 0.011, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function burst(ctx: Ctx, x: number, y: number, c: number, p: number, v: Variant): void {
  const lw = begin(ctx, x, y, c);
  p = clamp01(p);

  // 0) пятно на полу растёт под всем остальным
  pit(ctx, 1 - smooth(0.2, 1, p));
  const sg = smooth(0.12, 0.38, p);
  const over = sg < 1 ? 1 + Math.sin(sg * Math.PI) * 0.12 : 1;
  splat(ctx, sg * over * (v === 'A' ? 1.05 : 1.15), 1 - 0.35 * smooth(0.75, 1, p), v === 'A' ? 11 : 37, lw);

  // 1) раздувание тела перед разрывом (p < 0.16)
  if (p < 0.16) {
    const q = p / 0.16;
    ctx.save();
    const s = 1 + 0.28 * q * q;
    ctx.scale(s, s);
    if (v === 'A') bodyA(ctx, 0.6 + q * 0.4, lw / s);
    else {
      ctx.translate(0, 0.04);
      ctx.scale(0.95, 0.95);
      bodyB(ctx, 0.6 + q * 0.4, lw / s / 0.95, 0);
    }
    // перекал: ядро светлеет
    ctx.fillStyle = rgba(P.hot, 0.45 * q);
    ctx.beginPath();
    ctx.arc(0, 0.02, 0.24, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 2) брызги-капли: летят наружу, вытянуты по скорости
  const drops = 12;
  const dq = smooth(0.12, 0.7, p);
  if (p > 0.12 && p < 0.95) {
    for (let i = 0; i < drops; i++) {
      const a = (i / drops) * TAU + hash(i + (v === 'A' ? 3 : 9)) * 0.5;
      const dist = (0.25 + hash(i * 2.3 + 1) * 0.45) * easeOut(dq);
      const r = (0.032 + hash(i * 4.1) * 0.022) * (1 - 0.6 * dq);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const hx = ca * (0.12 + dist);
      const hy = sa * (0.12 + dist);
      const tail = 0.04 + 0.22 * (1 - dq);
      ctx.globalAlpha = 1 - smooth(0.7, 0.95, p);
      dropPath(ctx, hx - ca * tail, hy - sa * tail, hx, hy, r);
      const dg = ctx.createRadialGradient(hx - r * 0.3, hy - r * 0.3, 0, hx, hy, r * 1.4);
      dg.addColorStop(0, i % 3 === 0 ? P.blood : '#82263F');
      dg.addColorStop(1, '#4A1530');
      ctx.fillStyle = dg;
      ctx.fill();
      ctx.fillStyle = rgba('#F2C7D6', 0.6);
      ctx.beginPath();
      ctx.arc(hx - r * 0.35, hy - r * 0.35, r * 0.28, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // 3) клочья мембраны
  const shreds = v === 'A' ? 7 : 6;
  const sq = smooth(0.12, 0.85, p);
  if (p > 0.12 && p < 1) {
    for (let i = 0; i < shreds; i++) {
      const a = (i / shreds) * TAU + 0.3 + hash(i * 9.7 + 2) * 0.4;
      const dist = 0.18 + (0.3 + hash(i * 1.7) * 0.18) * easeOut(sq);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.save();
      ctx.globalAlpha = 1 - smooth(0.7, 1, p);
      ctx.translate(ca * dist, sa * dist);
      ctx.rotate(a + Math.PI / 2 + (hash(i * 3.3) - 0.5) * 5 * easeOut(sq));
      const sc = 1 - 0.45 * sq;
      ctx.scale(sc, sc);
      const L = 0.1 + hash(i * 6.1) * 0.035;
      const H = 0.055;
      shredPath(ctx, L, H);
      const g = ctx.createLinearGradient(0, -H * 1.1, 0, 0);
      g.addColorStop(0, '#C7B6E4');
      g.addColorStop(0.35, P.glass);
      g.addColorStop(0.8, P.glassMid);
      g.addColorStop(1, P.ember);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineJoin = 'round';
      ctx.lineWidth = (lw * 0.6) / sc;
      ctx.strokeStyle = P.ink;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4) вспышка: короткая, тёплая, без «огня»
  const fl = smooth(0.0, 0.14, p) * (1 - smooth(0.14, 0.42, p));
  if (fl > 0) {
    const R = 0.25 + 0.3 * smooth(0.05, 0.4, p);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, rgba('#FFF3E6', 0.95 * fl));
    g.addColorStop(0.3, rgba(P.hot, 0.7 * fl));
    g.addColorStop(0.65, rgba(P.ember, 0.3 * fl));
    g.addColorStop(1, rgba(P.blood, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.fill();
  }

  // 5) ударная волна: мягкая светлая полоса, а не линия
  const rq = smooth(0.1, 0.5, p);
  if (rq > 0 && rq < 1) {
    const R = 0.22 + 0.3 * easeOut(rq);
    const w = 0.07 * (1 - 0.5 * rq);
    const g = ctx.createRadialGradient(0, 0, Math.max(0, R - w), 0, 0, R + w);
    const a = 0.35 * (1 - rq);
    g.addColorStop(0, rgba('#F1C9D8', 0));
    g.addColorStop(0.6, rgba('#F1C9D8', a));
    g.addColorStop(1, rgba('#F1C9D8', 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R + w, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function drawMineBurstA(ctx: Ctx, x: number, y: number, c: number, p: number): void {
  burst(ctx, x, y, c, p, 'A');
}
export function drawMineBurstB(ctx: Ctx, x: number, y: number, c: number, p: number): void {
  burst(ctx, x, y, c, p, 'B');
}

// Сводный API в форме, которую просили: drawMineHidden / drawMineSurfaced / drawMineBurst.
export const MINE: Record<Variant, {
  drawMineHidden: (ctx: Ctx, x: number, y: number, c: number, t: number) => void;
  drawMineSurfaced: (ctx: Ctx, x: number, y: number, c: number, t: number) => void;
  drawMineBurst: (ctx: Ctx, x: number, y: number, c: number, p: number) => void;
}> = {
  A: { drawMineHidden: drawMineHiddenA, drawMineSurfaced: drawMineSurfacedA, drawMineBurst: drawMineBurstA },
  B: { drawMineHidden: drawMineHiddenB, drawMineSurfaced: drawMineSurfacedB, drawMineBurst: drawMineBurstB },
};
