// Патч 2026-12-03: «ощущения» режима — опасность закрытых клеток, смерть, вспышка бонуса, золотой плод.
// Чистые функции Canvas 2D; когда и где рисовать — решает EvoView. Это рабочий вариант кодом:
// художественную версию дизайнер делает картинками (design/PLAN.md, раздел 11).

import { sound } from '../audio/audio';

type Ctx = CanvasRenderingContext2D;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Заморозка кадра в момент взрыва, мс. */
export const HITSTOP_MS = 130;

/** Звезда с рваными лучами. */
function star(ctx: CanvasRenderingContext2D, r: number, n: number, inner: number, seed: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + seed;
    const k = i % 2 ? inner : 0.82 + 0.36 * (((seed * 13 + i * 29) % 17) / 17);
    ctx.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Взрыв мины под головой. t — мс с наезда: первый же кадр — полный взрыв (без нарастания),
 * держится на время заморозки, потом расходится и тает, открывая змейку.
 */
let blastLastT = Infinity;
/** Один раз на взрыв: t идёт вверх, а новый взрыв начинается с малого t (повторный вызов в кадре — тот же t). */
export function blastStarted(t: number): boolean {
  const fresh = t < blastLastT;
  blastLastT = t;
  return fresh;
}

export function drawBlast(ctx: CanvasRenderingContext2D, x: number, y: number, c: number, t: number, seed: number, frameAt: (i: number) => HTMLImageElement | null): void {
  if (t >= 0 && blastStarted(t)) sound.blast();
  const u0 = (v: number) => Math.max(0, Math.min(1, v));
  ctx.save();
  ctx.translate(x, y);
  // Воронка остаётся до рестарта.
  if (t >= HITSTOP_MS) {
    ctx.globalAlpha = 0.5;
    star(ctx, c * 0.8, 11, 0.7, seed, '#1A0610');
    ctx.globalAlpha = 1;
  }
  if (t < 620) {
    const e = u0((t - HITSTOP_MS) / 490);
    const grow = t < HITSTOP_MS ? 1 : 1 + 0.28 * (1 - Math.pow(1 - e, 3));
    ctx.globalAlpha = e < 0.35 ? 1 : Math.max(0, 1 - (e - 0.35) / 0.65);
    // Сразу максимум (boom-1), затем кольцо и остатки: без нарастания.
    const i = t < HITSTOP_MS || e < 0.14 ? 1 : e < 0.55 ? 2 : 3;
    const f = frameAt(i);
    if (f) {
      const d = c * 3.4 * grow;
      ctx.drawImage(f, -d / 2, -d / 2, d, d);
    } else {
      const r = c * 1.75 * grow;
      star(ctx, r, 13, 0.52, seed, '#4A0A18');
      star(ctx, r * 0.9, 13, 0.52, seed, '#FF4B3A');
      if (e < 0.6) star(ctx, r * 0.62, 10, 0.55, seed + 0.4, '#FFC24A');
      if (e < 0.3) star(ctx, r * 0.36, 8, 0.6, seed + 0.9, '#FFF8E0');
    }
  }
  ctx.restore();
  // Ударная волна и осколки — после заморозки.
  const u = (t - HITSTOP_MS) / 560;
  if (u <= 0 || u >= 1) return;
  const out = 1 - Math.pow(1 - u, 3);
  ctx.save();
  ctx.strokeStyle = `rgba(255,235,205,${0.8 * (1 - u)})`;
  ctx.lineWidth = Math.max(1, c * 0.14 * (1 - u));
  ctx.beginPath();
  ctx.arc(x, y, c * (1 + 2.6 * out), 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#7A1830';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + seed * 2;
    const d = c * (1 + ((seed * 11 + i * 23) % 100) / 60) * (0.4 + 1.2 * out);
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d + c * 0.9 * u * u, c * (0.09 + (i % 3) * 0.03) * (1 - u), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Отдача змейки из той позы, в которой она наехала: во время заморозки голова в клетке мины,
 * потом волна отбрасывает тело назад — от головы к хвосту — и затухает. Тело то же самое, без подмены.
 */
export function recoil(segs: { x: number; y: number }[], dx: number, dy: number, t: number): { x: number; y: number }[] {
  const u0 = (v: number) => Math.max(0, Math.min(1, v));
  return segs.map((q, i) => {
    let tx = dx;
    let ty = dy;
    if (i > 0) {
      const ex = segs[i - 1].x - q.x;
      const ey = segs[i - 1].y - q.y;
      const len = Math.hypot(ex, ey);
      if (len > 1e-3 && len < 1.6) {
        tx = ex / len;
        ty = ey / len;
      }
    }
    const u = Math.max(0, t - HITSTOP_MS - i * 38);
    const into = i === 0 ? 0.4 * (1 - u0(u / 110)) : 0;
    // Резкий отскок и мягкое возвращение к небольшой осадке назад.
    const back = u < 90 ? 0.55 * Math.sin((u / 90) * (Math.PI / 2)) : 0.22 + 0.33 * Math.exp(-(u - 90) / 110);
    const side = u > 0 ? Math.sin(u / 55 + i * 1.9) * 0.2 * Math.exp(-u / 260) * u0(u / 60) : 0;
    const j = into - back * Math.max(0.25, 1 - i * 0.12);
    return { x: q.x + tx * j - ty * side, y: q.y + ty * j + tx * side };
  });
}

/** Капли тела, выбитые из головы взрывом (цвет самой змейки). */
export function drawHurtDrops(ctx: CanvasRenderingContext2D, x: number, y: number, c: number, t: number, body: string, ang: number): void {
  const u = Math.min(1, (t - HITSTOP_MS) / 700);
  if (u <= 0) return;
  const out = 1 - Math.pow(1 - u, 3);
  ctx.fillStyle = body;
  for (let i = 0; i < 7; i++) {
    const a = ang + Math.PI + (i - 3) * 0.55;
    const d = c * (0.5 + (0.5 + ((i * 37) % 11) / 11) * out);
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, c * (0.07 + (i % 3) * 0.035) * (1 - 0.3 * out), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Укус своего хвоста: место укуса — красное кольцо и следы зубов, всё остальное притушено. */
export function drawSelfBite(ctx: Ctx, x: number, y: number, c: number, t: number, W: number, H: number): void {
  const k = clamp01(t / 250);
  ctx.save();
  // Притушить всё, кроме места укуса.
  const g = ctx.createRadialGradient(x, y, c * 0.8, x, y, Math.max(W, H));
  g.addColorStop(0, 'rgba(6,4,14,0)');
  g.addColorStop(0.12, `rgba(6,4,14,${0.5 * k})`);
  g.addColorStop(1, `rgba(6,4,14,${0.7 * k})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const pulse = 0.5 + 0.5 * Math.sin(t / 110);
  ctx.strokeStyle = `rgba(255,90,80,${0.6 + 0.4 * pulse})`;
  ctx.lineWidth = Math.max(2, c * 0.09);
  ctx.beginPath();
  ctx.arc(x, y, c * (0.62 + 0.08 * pulse), 0, Math.PI * 2);
  ctx.stroke();
  // Следы укуса: две дуги-вмятины.
  ctx.strokeStyle = 'rgba(255,235,230,0.9)';
  ctx.lineWidth = Math.max(1.5, c * 0.05);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x, y + s * c * 0.08, c * 0.2, s > 0 ? Math.PI * 1.15 : Math.PI * 0.15, s > 0 ? Math.PI * 1.85 : Math.PI * 0.85);
    ctx.stroke();
  }
  ctx.restore();
}

/** Красное кольцо на месте смерти от других причин (угорь, щупальце, иглы). */
export function drawDeathRing(ctx: Ctx, x: number, y: number, c: number, t: number): void {
  const pulse = 0.5 + 0.5 * Math.sin(t / 110);
  ctx.strokeStyle = `rgba(255,90,80,${0.5 + 0.5 * pulse})`;
  ctx.lineWidth = Math.max(2, c * 0.08);
  ctx.beginPath();
  ctx.arc(x, y, c * (0.6 + 0.1 * pulse), 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * «Уровень выше»: змейка вспыхивает и мерцает, от головы расходится кольцо, вверх летят искры.
 * pts — центры сегментов на экране; t — 0…1 за ~1,4 с; tier 1–3 — сила.
 */
let levelUpSounded = -1;
export function drawLevelUp(ctx: Ctx, pts: { x: number; y: number }[], c: number, t: number, tier: number, now: number): void {
  if (t <= 0 || t >= 1 || !pts.length) return;
  // Звук и вибро — в первом же кадре вспышки (≪100 мс), один раз на вспышку (ключ — момент старта).
  const start = Math.round(now - t * 1400);
  if (Math.abs(start - levelUpSounded) > 50) {
    levelUpSounded = start;
    sound.levelUp(tier);
  }
  const col = tier >= 3 ? '255,210,122' : tier === 2 ? '160,255,220' : '140,220,255';
  const flick = 0.65 + 0.35 * Math.sin(now / 45);
  const a = (1 - t) * flick;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of pts) {
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, c * 0.75);
    g.addColorStop(0, `rgba(${col},${0.55 * a})`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(p.x - c * 0.75, p.y - c * 0.75, c * 1.5, c * 1.5);
  }
  const h = pts[0];
  ctx.strokeStyle = `rgba(${col},${(1 - t) * 0.9})`;
  ctx.lineWidth = c * 0.1 * (1 - t);
  ctx.beginPath();
  ctx.arc(h.x, h.y, c * (0.5 + t * (1.5 + tier * 0.6)), 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 6 + tier * 3; i++) {
    const an = (i / (6 + tier * 3)) * Math.PI * 2;
    const d = c * (0.4 + t * 1.6);
    ctx.fillStyle = `rgba(${col},${(1 - t) * 0.9})`;
    ctx.beginPath();
    ctx.arc(h.x + Math.cos(an) * d, h.y + Math.sin(an) * d - t * c * 0.8, c * 0.06 * (1 - t), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Золотой плод: крупная золотая ягода со свечением и лучами. */
export function drawGolden(ctx: Ctx, x: number, y: number, c: number, now: number): void {
  const bob = Math.sin(now / 300) * c * 0.04;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, c * 0.9);
  g.addColorStop(0, `rgba(255,214,120,${0.5 + 0.15 * Math.sin(now / 180)})`);
  g.addColorStop(1, 'rgba(255,214,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - c * 0.9, y - c * 0.9, c * 1.8, c * 1.8);
  ctx.restore();
  const b = ctx.createRadialGradient(x - c * 0.1, y - c * 0.12 + bob, c * 0.04, x, y + bob, c * 0.3);
  b.addColorStop(0, '#FFF4C2');
  b.addColorStop(0.45, '#FFC84A');
  b.addColorStop(1, '#C47A12');
  ctx.fillStyle = b;
  ctx.beginPath();
  ctx.arc(x, y + bob, c * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5E9E3A';
  ctx.beginPath();
  ctx.ellipse(x + c * 0.06, y - c * 0.27 + bob, c * 0.1, c * 0.05, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

/** Экспериментальная сущность (рабочий вид кодом, до картинок дизайнера). */
export function drawEntity(ctx: Ctx, kind: string, x: number, y: number, c: number, now: number, dir = 0): void {
  const bob = Math.sin(now / 400 + x) * c * 0.03;
  const cy = y + bob;
  const disc = (col: string, r = 0.34) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, cy, c * r, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (kind) {
    case 'cache':
      disc('rgba(255,201,120,0.25)', 0.42);
      for (const [dx, dy] of [[-0.12, -0.06], [0.12, -0.06], [0, 0.12]]) {
        ctx.fillStyle = '#E0455A';
        ctx.beginPath();
        ctx.arc(x + dx * c, cy + dy * c, c * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'shell':
      disc('#F2C9B8', 0.3);
      ctx.strokeStyle = '#B9806C';
      ctx.lineWidth = c * 0.04;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(x, cy + c * 0.22);
        ctx.lineTo(x + k * c * 0.11, cy - c * 0.22);
        ctx.stroke();
      }
      break;
    case 'spore':
      ctx.fillStyle = '#E8DCC8';
      ctx.fillRect(x - c * 0.06, cy - c * 0.02, c * 0.12, c * 0.26);
      ctx.fillStyle = '#7FE0E0';
      ctx.beginPath();
      ctx.ellipse(x, cy - c * 0.04, c * 0.28, c * 0.18, 0, Math.PI, 0);
      ctx.fill();
      break;
    case 'vinegar':
      disc('rgba(190,255,120,0.3)', 0.32);
      ctx.fillStyle = '#9BE870';
      ctx.beginPath();
      ctx.moveTo(x, cy - c * 0.26);
      ctx.quadraticCurveTo(x + c * 0.22, cy + c * 0.05, x, cy + c * 0.22);
      ctx.quadraticCurveTo(x - c * 0.22, cy + c * 0.05, x, cy - c * 0.26);
      ctx.fill();
      break;
    case 'whirl':
      ctx.strokeStyle = '#8FC9FF';
      ctx.lineWidth = c * 0.06;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.arc(x, y, c * (0.12 + k * 0.1), now / 300 + k, now / 300 + k + 4);
        ctx.stroke();
      }
      break;
    case 'current': {
      const a = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][dir % 4];
      ctx.translate(x, y);
      ctx.rotate(a);
      const sh = ((now / 500) % 1) * c * 0.2;
      ctx.strokeStyle = 'rgba(175,242,255,0.85)';
      ctx.lineWidth = c * 0.07;
      for (const o of [-0.18, 0.06]) {
        ctx.beginPath();
        ctx.moveTo(c * o + sh - c * 0.1, -c * 0.16);
        ctx.lineTo(c * o + sh + c * 0.06, 0);
        ctx.lineTo(c * o + sh - c * 0.1, c * 0.16);
        ctx.stroke();
      }
      break;
    }
    case 'slime':
      ctx.fillStyle = 'rgba(150,220,90,0.55)';
      ctx.beginPath();
      ctx.ellipse(x, y + c * 0.05, c * 0.4, c * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(220,255,180,0.6)';
      ctx.beginPath();
      ctx.arc(x - c * 0.12, y - c * 0.02, c * 0.06, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'magnet':
      ctx.strokeStyle = '#E0455A';
      ctx.lineWidth = c * 0.12;
      ctx.beginPath();
      ctx.arc(x, cy - c * 0.02, c * 0.18, Math.PI, 0);
      ctx.moveTo(x - c * 0.18, cy - c * 0.02);
      ctx.lineTo(x - c * 0.18, cy + c * 0.2);
      ctx.moveTo(x + c * 0.18, cy - c * 0.02);
      ctx.lineTo(x + c * 0.18, cy + c * 0.2);
      ctx.stroke();
      break;
    case 'key':
      ctx.strokeStyle = '#FFD27A';
      ctx.lineWidth = c * 0.07;
      ctx.beginPath();
      ctx.arc(x - c * 0.1, cy, c * 0.12, 0, Math.PI * 2);
      ctx.moveTo(x + c * 0.02, cy);
      ctx.lineTo(x + c * 0.28, cy);
      ctx.moveTo(x + c * 0.2, cy);
      ctx.lineTo(x + c * 0.2, cy + c * 0.1);
      ctx.stroke();
      break;
    case 'egg':
      ctx.fillStyle = '#FFF1D6';
      ctx.beginPath();
      ctx.ellipse(x, cy, c * 0.2, c * 0.27, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFC84A';
      ctx.beginPath();
      ctx.arc(x + c * 0.05, cy - c * 0.06, c * 0.05, 0, Math.PI * 2);
      ctx.arc(x - c * 0.07, cy + c * 0.08, c * 0.04, 0, Math.PI * 2);
      ctx.fill();
      break;
  }
  ctx.restore();
}

/** Корка ловушки поверх клетки: тёплая треснувшая скорлупа. */
export function drawCrust(ctx: Ctx, x: number, y: number, c: number): void {
  ctx.fillStyle = 'rgba(214,150,80,0.55)';
  ctx.fillRect(x + c * 0.04, y + c * 0.04, c * 0.92, c * 0.92);
  ctx.strokeStyle = 'rgba(80,40,10,0.7)';
  ctx.lineWidth = Math.max(1, c * 0.04);
  ctx.beginPath();
  ctx.moveTo(x + c * 0.2, y + c * 0.3);
  ctx.lineTo(x + c * 0.45, y + c * 0.5);
  ctx.lineTo(x + c * 0.4, y + c * 0.78);
  ctx.moveTo(x + c * 0.45, y + c * 0.5);
  ctx.lineTo(x + c * 0.78, y + c * 0.42);
  ctx.stroke();
}

/** Ворота у портала: решётка, пока ключ не подобран. */
export function drawDoor(ctx: Ctx, x: number, y: number, c: number): void {
  ctx.fillStyle = 'rgba(40,30,20,0.6)';
  ctx.fillRect(x, y, c, c);
  ctx.strokeStyle = '#FFD27A';
  ctx.lineWidth = Math.max(1.5, c * 0.07);
  for (let k = 1; k <= 3; k++) {
    ctx.beginPath();
    ctx.moveTo(x + (c * k) / 4, y + c * 0.1);
    ctx.lineTo(x + (c * k) / 4, y + c * 0.9);
    ctx.stroke();
  }
}