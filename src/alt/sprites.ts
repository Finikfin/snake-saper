// Нарисованные спрайты эпохи 0 (public/sprites/e0, нарезка — design/gen/cut_sprites.py):
// мины (4 кадра: под стеной, вылез, раздулся, лопнул), взрыв, иконки сущностей.
// Картинки грузятся лениво; пока не загрузились — рисуется прежний вид кодом.

import { loadTune } from '../camp/tune';

const cache = new Map<string, HTMLImageElement>();

function img(name: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let im = cache.get(name);
  if (!im) {
    im = new Image();
    // Лаборатории дизайна задают свой корень (window.__spriteBase), игра — относительный путь.
    im.src = `${(globalThis as { __spriteBase?: string }).__spriteBase ?? ''}sprites/e0/${name}.png`;
    cache.set(name, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

/** Заранее начать загрузку всего набора (при старте уровня). */
export function preloadSprites(): void {
  for (let i = 0; i < 4; i++) {
    img(`mob-a-${i}`);
    img(`mine2-${i}`);
    img(`boom-${i}`);
    img(`bite-${i}`);
  }
  for (const k of ['cache', 'shell', 'spore', 'vinegar', 'whirl', 'current', 'slime', 'magnet', 'key', 'egg']) img(`item-${k}`);
}

const frame = (v: string, i: number) => img(v === 'mine2' ? `mine2-${i}` : `mob-${v}-${i}`);

/** Новые мины mine2; пока их файлов нет — прежний вирус A. */
export function mobVariant(_seed: number): string {
  return mobReady('mine2') ? 'mine2' : 'a';
}

/** Готов ли набор кадров моба. */
export function mobReady(v: string): boolean {
  return [0, 1, 2, 3].map((i) => frame(v, i)).every(Boolean);
}

/** Удар сердца 0…1: два резких толчка и пауза (как у бомбы с фитилём). */
export function heartbeat(t: number, period: number): number {
  const u = (((t % period) + period) % period) / period;
  const beat = (at: number) => Math.max(0, 1 - Math.abs(u - at) / 0.09);
  return Math.max(beat(0.1), 0.65 * beat(0.32));
}

/** Тень и красное зарево под миной: читается на любой стене, пульсирует вместе с ней. */
export function drawMineAura(ctx: CanvasRenderingContext2D, x: number, y: number, c: number, beat: number, alpha = 1): void {
  const r = c * (0.62 + 0.14 * beat);
  const g = ctx.createRadialGradient(x, y, c * 0.2, x, y, r);
  g.addColorStop(0, `rgba(20,0,12,${0.7 * alpha})`);
  g.addColorStop(0.62, `rgba(255,70,60,${(0.28 + 0.4 * beat) * alpha})`);
  g.addColorStop(1, 'rgba(255,70,60,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Моб-мина. age — мс с появления; wrap 0…1 — насколько обвит (≥0,7 — раздулся и дрожит).
 * Возвращает false, если спрайты ещё не загрузились.
 */
export function drawMobSprite(ctx: CanvasRenderingContext2D, x: number, y: number, c: number, v: string, age: number, wrap: number, now: number, seed: number, reduce: boolean): boolean {
  if (!mobReady(v)) return false;
  const t = reduce ? 0 : now;
  const em = Math.max(0, Math.min(1, age / 320));
  const k = wrap <= 0.6 ? 0 : wrap >= 0.8 ? 1 : (wrap - 0.6) / 0.2;
  const sw = k * k * (3 - 2 * k);
  // Чем сильнее обвит, тем чаще бьётся.
  const beat = reduce ? 0 : heartbeat(t + seed * 137, 1100 - 650 * sw);
  const d = c * loadTune().mineScale;
  ctx.save();
  drawMineAura(ctx, x, y, d, beat, em);
  ctx.translate(x, y);
  if (em < 1) {
    ctx.save();
    ctx.globalAlpha = 1 - em;
    ctx.drawImage(frame(v, 0)!, -c * 0.48, -c * 0.48, c * 0.96, c * 0.96);
    ctx.restore();
  }
  const pop = em >= 1 ? 1 : 0.5 + 0.5 * (1 + 2.2 * Math.pow(em - 1, 3) + 1.2 * Math.pow(em - 1, 2));
  const fade = Math.min(1, em * 2.5);
  ctx.scale(pop, pop);
  if (sw < 1) {
    const s = (1 + 0.13 * beat) * (1 + 0.08 * sw);
    ctx.save();
    // Нижний кадр держим почти непрозрачным, верхний проявляется поверх — без «двоения» шипов.
    ctx.globalAlpha = fade * (1 - sw * sw);
    ctx.rotate(reduce ? 0 : Math.sin(t / 700 + seed) * 0.07);
    ctx.drawImage(frame(v, 1)!, -d * 0.47 * s, -d * 0.47 * s, d * 0.94 * s, d * 0.94 * s);
    ctx.restore();
  }
  if (sw > 0) {
    // Кадры mine2 растянуты на весь квадрат — раздувание делаем здесь.
    const s = (1 + 0.12 * beat) * (0.94 + 0.06 * sw) * (v === 'mine2' ? 1 + 0.2 * sw : 1);
    ctx.globalAlpha = fade * sw;
    if (!reduce) ctx.translate(Math.sin(t / 23 + seed) * c * 0.035 * sw, Math.cos(t / 29 + seed) * c * 0.035 * sw);
    ctx.drawImage(frame(v, 2)!, -d * 0.52 * s, -d * 0.52 * s, d * 1.04 * s, d * 1.04 * s);
  }
  ctx.restore();
  return true;
}

/** Взрыв моба, p 0…1: раздувшийся кадр → лопнувший, разлетается и тает. */
export function drawMobBurstSprite(ctx: CanvasRenderingContext2D, x: number, y: number, c: number, v: string, p: number): boolean {
  if (!mobReady(v)) return false;
  const d = c * loadTune().mineScale;
  ctx.save();
  ctx.translate(x, y);
  if (p < 0.08) {
    const s = (v === 'mine2' ? 1.28 : 1.1) + p * 3;
    ctx.drawImage(frame(v, 2)!, -d * 0.5 * s, -d * 0.5 * s, d * s, d * s);
  } else {
    const e = (p - 0.08) / 0.92;
    const s = 1 + 0.6 * Math.sqrt(e);
    // Лопнувший кадр тёмный: под ним яркая вспышка и разлетающееся кольцо, чтобы хлопок читался.
    if (e < 0.5) {
      const k = 1 - e / 0.5;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, d * 0.75);
      g.addColorStop(0, `rgba(255,248,224,${k})`);
      g.addColorStop(0.45, `rgba(255,160,70,${0.8 * k})`);
      g.addColorStop(1, 'rgba(255,107,94,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, d * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(255,214,180,${k})`;
      ctx.lineWidth = c * 0.1 * k;
      ctx.beginPath();
      ctx.arc(0, 0, d * (0.4 + e), 0, Math.PI * 2);
      ctx.stroke();
    }
    // Кадр mine2-3 читается слабо: держим его коротко, а хлопок договаривают кадры взрыва.
    ctx.globalAlpha = e < 0.25 ? 1 : Math.max(0, 1 - (e - 0.25) / 0.3);
    ctx.drawImage(frame(v, 3)!, -d * 0.55 * s, -d * 0.55 * s, d * 1.1 * s, d * 1.1 * s);
    const b = boomFrame(e < 0.16 ? 1 : e < 0.5 ? 2 : 3);
    if (b) {
      const w = d * (e < 0.16 ? 1.5 : 1.3 + 0.7 * Math.sqrt(e));
      ctx.globalAlpha = e < 0.5 ? 1 : Math.max(0, 1 - (e - 0.5) / 0.5);
      ctx.drawImage(b, -w / 2, -w / 2, w, w);
    }
  }
  ctx.restore();
  return true;
}

/** Кадр нарисованного взрыва 0…3 (null — файла ещё нет, рисуем кодом). */
export function boomFrame(i: number): HTMLImageElement | null {
  return img(`boom-${i}`);
}

/** Иконка сущности; false — ещё не загрузилась. */
export function drawItemSprite(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, c: number, now: number, dir: number): boolean {
  const f = img(`item-${kind}`);
  if (!f) return false;
  const bob = Math.sin(now / 400 + x) * c * 0.04;
  ctx.save();
  ctx.translate(x, y + bob);
  if (kind === 'current') ctx.rotate([-Math.PI / 2, 0, Math.PI / 2, Math.PI][dir % 4]);
  if (kind === 'whirl') ctx.rotate(now / 600);
  ctx.drawImage(f, -c * 0.42, -c * 0.42, c * 0.84, c * 0.84);
  ctx.restore();
  return true;
}

/**
 * Укус ягоды без зубов (кадры bite-0…3): берётся передняя часть амёбы с ложноножками и ягодой
 * и кладётся поверх головы змейки, повёрнутая по движению. t 0…1. false — спрайты не загрузились.
 */
export function drawBiteSprite(ctx: CanvasRenderingContext2D, x: number, y: number, c: number, ang: number, t: number): boolean {
  const i = Math.min(3, Math.floor(t * 4));
  const f = img(`bite-${i}`);
  if (!f) return false;
  // Передняя половина кадра: голова с глазами и ядром, ложноножки и ягода — закрывает голову змейки целиком.
  const sw = f.width * 0.5;
  const sx = f.width - sw;
  const h = c * 1.2;
  const w = (h * sw) / f.height;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalAlpha = t > 0.85 ? (1 - t) / 0.15 : 1;
  ctx.drawImage(f, sx, 0, sw, f.height, -w + c * 0.5, -h / 2, w, h);
  ctx.restore();
  return true;
}
