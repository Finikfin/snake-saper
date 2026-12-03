// Патч 2026-12-03: «ощущения» режима — опасность закрытых клеток, смерть, вспышка бонуса, золотой плод.
// Чистые функции Canvas 2D; когда и где рисовать — решает EvoView. Это рабочий вариант кодом:
// художественную версию дизайнер делает картинками (design/PLAN.md, раздел 11).

type Ctx = CanvasRenderingContext2D;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Смерть на мине. t — мс с момента укуса. 0–200: голова вгрызается, мина видна;
 * 200+: взрыв — вспышка, ударная волна, брызги слизи, куски передней части тела.
 */
export function drawMineDeath(ctx: Ctx, x: number, y: number, c: number, t: number, body: string, seed: number): void {
  const BITE = 200;
  if (t < BITE) {
    // Мина набухает и краснеет под укусом.
    const k = t / BITE;
    ctx.fillStyle = `rgba(255,60,50,${0.25 + 0.5 * k})`;
    ctx.beginPath();
    ctx.arc(x, y, c * (0.3 + 0.15 * k), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const e = (t - BITE) / 900;
  // Пятно слизи остаётся до рестарта.
  const splat = clamp01(e * 4);
  ctx.save();
  ctx.fillStyle = body;
  ctx.globalAlpha = 0.55;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + seed;
    const d = c * (0.45 + ((seed * 13 + i * 29) % 60) / 100) * splat;
    const r = c * (0.12 + ((seed * 7 + i * 17) % 20) / 100) * splat;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y, c * 0.55 * splat, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (e < 1) {
    // Вспышка и ударная волна.
    const f = 1 - e;
    const g = ctx.createRadialGradient(x, y, 0, x, y, c * (0.6 + e * 2.2));
    g.addColorStop(0, `rgba(255,245,200,${0.9 * f})`);
    g.addColorStop(0.35, `rgba(255,140,60,${0.6 * f})`);
    g.addColorStop(1, 'rgba(255,60,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, c * (0.6 + e * 2.2), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,220,180,${0.7 * f})`;
    ctx.lineWidth = c * 0.08 * f;
    ctx.beginPath();
    ctx.arc(x, y, c * (0.4 + e * 2.6), 0, Math.PI * 2);
    ctx.stroke();
    // Куски тела разлетаются по дугам.
    ctx.fillStyle = body;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + seed * 2;
      const sp = c * (1.2 + ((seed * 11 + i * 23) % 100) / 60);
      const px = x + Math.cos(a) * sp * e;
      const py = y + Math.sin(a) * sp * e + c * 1.4 * e * e;
      const r = c * (0.06 + ((i * 7) % 5) / 60) * (1 - e * 0.6);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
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
export function drawLevelUp(ctx: Ctx, pts: { x: number; y: number }[], c: number, t: number, tier: number, now: number): void {
  if (t <= 0 || t >= 1 || !pts.length) return;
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