// Мина эпохи 0 в стиле змейки-амёбы (drawAmoeba в src/evo/view.ts): те же слои мембраны — тень,
// светлый ободок, тело, светлая плазма, вакуоли и ядро, та же толщина обводки и «дыхание» края.
// Отличие: без глаз и лица, круглая, тёмно-винная, медленно выпускает ложноножки, ядро тлеет.

type Ctx = CanvasRenderingContext2D;

function hexToRgb(h: string): [number, number, number] {
  const v = parseInt(h.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const f = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${f(r1, r2)}${f(g1, g2)}${f(b1, b2)}`;
}
function rgba(h: string, a: number): string {
  const [r, g, b] = hexToRgb(h);
  return `rgba(${r},${g},${b},${a})`;
}

/** Палитра мины: тёмное вино с красным ободком, на фоне пола эпохи. */
export interface MineBlobPal {
  /** Цвет открытого пола (для тени и смешивания, как у змейки). */
  open: string;
}

const BODY = '#5A1530';
const RIM = '#E0606E';
const CORE = '#FF8A70';

/** Замкнутый контур «дышащей» клетки: радиус r, lobes ложноножек, t — время. */
function blobPath(ctx: Ctx, x: number, y: number, r: number, t: number, seed: number, swell: number): void {
  const N = 48;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    // Медленные ложноножки (3 доли) + мелкое дыхание края — как волна вдоль тела змейки.
    const lobe = Math.sin(a * 3 + t / 900 + seed) * 0.09 + Math.sin(a * 5 - t / 640 + seed * 2) * 0.04;
    const rr = r * (1 + lobe * (0.7 + swell * 0.6) + Math.sin(t / 320 + a * 2) * 0.02);
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/**
 * Мина-клетка. x, y — центр клетки, c — размер клетки, t — время (мс),
 * swell 0…1 — насколько раздулась (1 — сейчас рванёт: сильнее пульс и дрожь).
 */
export function drawMineBlob(ctx: Ctx, x: number, y: number, c: number, t: number, pal: MineBlobPal, seed = 0, swell = 0): void {
  const lw = Math.max(1.5, c * 0.055);
  const beat = 0.5 + 0.5 * Math.sin(t / (520 - swell * 300) + seed);
  const shake = swell > 0.6 ? (swell - 0.6) * c * 0.06 : 0;
  const cx = x + Math.sin(t / 37 + seed) * shake;
  const cy = y + Math.cos(t / 43 + seed) * shake;
  const R = c * (0.36 + 0.04 * beat * (0.5 + swell));
  const body = mix(pal.open, BODY, 0.82);
  const rim = mix(pal.open, RIM, 0.85);

  // Тень (как у змейки: тот же сдвиг вниз).
  ctx.fillStyle = mix(pal.open, '#0A0618', 0.3);
  blobPath(ctx, cx, cy + c * 0.05, R * 1.02, t, seed, swell);
  ctx.fill();
  // Светлый ободок-мембрана.
  ctx.fillStyle = rim;
  blobPath(ctx, cx, cy, R + lw / 2, t, seed, swell);
  ctx.fill();
  // Тело.
  ctx.fillStyle = body;
  blobPath(ctx, cx, cy, R - lw / 2, t, seed, swell);
  ctx.fill();
  // Внутренний светлый слой плазмы (как tubeUnion 0.68 у змейки).
  ctx.fillStyle = mix(body, RIM, 0.22);
  blobPath(ctx, cx - c * 0.03, cy - c * 0.03, R * 0.66, t * 1.3, seed + 1, swell);
  ctx.fill();
  // Вакуоли.
  ctx.fillStyle = rgba(RIM, 0.45);
  for (let i = 0; i < 3; i++) {
    const a = seed + i * 2.1 + t / (1400 + i * 300);
    const d = R * 0.5;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, Math.max(1.2, R * 0.13), 0, Math.PI * 2);
    ctx.fill();
  }
  // Ядро: тёмное, внутри тлеет красным в такт.
  ctx.fillStyle = rgba(mix(BODY, '#080208', 0.7), 0.85);
  ctx.beginPath();
  ctx.ellipse(cx + c * 0.06, cy + c * 0.05, R * 0.3, R * 0.22, 0.6 + Math.sin(t / 800) * 0.3, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(cx + c * 0.06, cy + c * 0.05, 0, cx + c * 0.06, cy + c * 0.05, R * 0.55);
  g.addColorStop(0, rgba(CORE, 0.55 + 0.4 * beat * (0.4 + swell)));
  g.addColorStop(1, rgba(CORE, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx + c * 0.06, cy + c * 0.05, R * 0.55, 0, Math.PI * 2);
  ctx.fill();
  // Блик мембраны сверху слева (как у змейки — светлая кромка).
  ctx.strokeStyle = rgba('#FFFFFF', 0.35);
  ctx.lineWidth = Math.max(1, c * 0.03);
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.78, Math.PI * 1.1, Math.PI * 1.45);
  ctx.stroke();
}

/**
 * Мина-вирус в стиле змейки: шар-капсид с шипами-белками (ножка + шарик на конце), как у вируса;
 * слои те же, что у змейки (тень, светлый ободок, тело, светлая плазма), без лица.
 * swell 0…1 — раздулся перед взрывом (шипы топорщатся, пульс чаще, дрожь).
 */
export function drawMineVirus(ctx: Ctx, x: number, y: number, c: number, t: number, pal: MineBlobPal, seed = 0, swell = 0): void {
  const lw = Math.max(1.5, c * 0.055);
  const beat = 0.5 + 0.5 * Math.sin(t / (600 - swell * 380) + seed);
  const shake = swell > 0.6 ? (swell - 0.6) * c * 0.06 : 0;
  const cx = x + Math.sin(t / 37 + seed) * shake;
  const cy = y + Math.cos(t / 43 + seed) * shake;
  const R = c * (0.25 + 0.025 * beat * (0.5 + swell));
  const body = mix(pal.open, BODY, 0.85);
  const rim = mix(pal.open, RIM, 0.85);
  const spin = t / 4000 + seed;
  const N = 9;
  const spikes = Array.from({ length: N }, (_, i) => {
    const a = spin + (i / N) * Math.PI * 2;
    const wob = Math.sin(t / 300 + i * 1.7) * 0.06;
    const len = R * (0.62 + 0.12 * swell + wob);
    return { a, len };
  });
  // Тень.
  ctx.fillStyle = mix(pal.open, '#0A0618', 0.3);
  ctx.beginPath();
  ctx.arc(cx, cy + c * 0.05, R * 1.05, 0, Math.PI * 2);
  ctx.fill();
  // Шипы: ножка (ободок → тело) и шарик на конце, как узелки на мембране змейки.
  ctx.lineCap = 'round';
  for (const s of spikes) {
    const ex = cx + Math.cos(s.a) * (R + s.len);
    const ey = cy + Math.sin(s.a) * (R + s.len);
    ctx.strokeStyle = rim;
    ctx.lineWidth = lw * 2.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(s.a) * R * 0.8, cy + Math.sin(s.a) * R * 0.8);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.strokeStyle = body;
    ctx.lineWidth = lw * 1.0;
    ctx.stroke();
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(ex, ey, lw * 1.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mix(body, RIM, 0.35);
    ctx.beginPath();
    ctx.arc(ex, ey, lw * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  // Капсид: ободок, тело, плазма.
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(cx, cy, R + lw / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, R - lw / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = mix(body, RIM, 0.2);
  ctx.beginPath();
  ctx.arc(cx - R * 0.12, cy - R * 0.12, R * 0.62, 0, Math.PI * 2);
  ctx.fill();
  // Тлеющая сердцевина в такт пульсу (без «глаза» — размытое свечение).
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.8);
  g.addColorStop(0, rgba(CORE, 0.25 + 0.4 * beat * (0.4 + swell)));
  g.addColorStop(1, rgba(CORE, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.8, 0, Math.PI * 2);
  ctx.fill();
  // Белковые точки на капсиде.
  ctx.fillStyle = rgba(RIM, 0.55);
  for (let i = 0; i < 4; i++) {
    const a = spin * 1.3 + i * 1.6;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * R * 0.5, cy + Math.sin(a) * R * 0.5, Math.max(1, R * 0.1), 0, Math.PI * 2);
    ctx.fill();
  }
  // Блик.
  ctx.strokeStyle = rgba('#FFFFFF', 0.35);
  ctx.lineWidth = Math.max(1, c * 0.03);
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.72, Math.PI * 1.1, Math.PI * 1.45);
  ctx.stroke();
}

/** Взрыв мины-клетки: мембрана рвётся, во все стороны — винная слизь и клочья ободка. p 0…1. */
export function drawMineBlobBurst(ctx: Ctx, x: number, y: number, c: number, p: number, pal: MineBlobPal, seed = 0): void {
  const body = mix(pal.open, BODY, 0.82);
  const rim = mix(pal.open, RIM, 0.85);
  if (p < 0.12) {
    // Последний вздох: раздувается.
    drawMineBlob(ctx, x, y, c * (1 + p * 2.5), seed * 100, pal, seed, 1);
    return;
  }
  const e = (p - 0.12) / 0.88;
  // Лужа слизи остаётся.
  ctx.fillStyle = rgba(body, 0.85 * Math.min(1, e * 3));
  for (let i = 0; i < 7; i++) {
    const a = seed + i * 0.9;
    const d = c * 0.28 * Math.min(1, e * 2.5);
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, c * (0.13 + (i % 3) * 0.03) * Math.min(1, e * 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y, c * 0.24 * Math.min(1, e * 3), 0, Math.PI * 2);
  ctx.fill();
  // Капли и клочья мембраны разлетаются.
  for (let i = 0; i < 10; i++) {
    const a = seed * 2 + (i / 10) * Math.PI * 2;
    const d = c * (0.35 + 0.55 * e) * (0.8 + (i % 3) * 0.15);
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d + c * 0.25 * e * e;
    const r = c * (0.05 + (i % 2) * 0.03) * (1 - e * 0.5);
    ctx.fillStyle = i % 3 === 0 ? rim : body;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Короткая вспышка ядра.
  if (e < 0.35) {
    const f = 1 - e / 0.35;
    const g = ctx.createRadialGradient(x, y, 0, x, y, c * 0.6);
    g.addColorStop(0, rgba(CORE, 0.8 * f));
    g.addColorStop(1, rgba(CORE, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, c * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}
