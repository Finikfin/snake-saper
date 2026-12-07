// Желейное поедание ягоды: та же формула, что AltView.jelly, змейка и ягода как в игре; повтор каждые 1,4 с.
import { drawBerry } from '../../src/alt/art';
import { EPOCHS } from '../../src/evo/epochs';
import { drawAmoeba } from '../../src/evo/view';

const pal = EPOCHS[0].pal;
const cv = document.getElementById('camp-canvas') as HTMLCanvasElement;
const W = 360;
const H = 200;
cv.width = W * 2;
cv.height = H * 2;
cv.style.width = `${W}px`;
const ctx = cv.getContext('2d')!;
const c = 44;

function jelly(t: number, i: number): number {
  const now = t;
  const START = 0;
    // Одна упругая пружина на всё тело: голова прыгает дальше всех, к хвосту сдвиг плавно затухает,
    // все сегменты в одной фазе — тело тянется и сжимается как желе, без дёрганья.
    const tau = (now - START) / 1000 + 0.1;
    if (tau <= 0 || tau > 1.1) return 0;
    const fall = Math.exp(-i * 0.5);
    let a: number;
    if (tau < 0.12) a = -0.14 * Math.sin((tau / 0.12) * Math.PI * 0.5) ** 2;
    else {
      const s = tau - 0.12;
      a = 0.42 * Math.exp(-s * 4.2) * Math.sin(s * 10.5 + 0.35) - 0.14 * Math.exp(-s * 30);
    }
    return a * fall;
}

const info = document.createElement('div');
info.style.cssText = 'color:#cfc4ea;font:13px system-ui;margin:6px 0';
document.body.appendChild(info);
let last = 0;
let avg = 16;
let worst = 0;

function frame(now: number): void {
  if (last) {
    const dt = now - last;
    avg += (dt - avg) * 0.05;
    worst = Math.max(worst * 0.995, dt);
    info.textContent = `кадр: ${avg.toFixed(1)} мс (${Math.round(1000 / avg)} к/с), худший: ${worst.toFixed(0)} мс`;
  }
  last = now;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.fillStyle = pal.open;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  for (let x = 0; x < W; x += c) for (let y = 0; y < H; y += c) ctx.strokeRect(x + 0.5, y + 0.5, c, c);
  const t = (now % 1400) - 250;
  const y = c * 2.2;
  const hx = c * 5.5;
  const pts = [0, 1, 2, 3, 4, 5].map((k) => ({ x: hx - k * c + jelly(t, k) * c, y }));
  const eaten = Math.max(0, Math.min(1, (t - 40) / 170));
  drawBerry({ ctx, c, now, epoch: 0, reduce: false, x: hx + c * 0.55, y, born: 1, eaten, seed: 3 });
  drawAmoeba({ ctx, pts, headAng: 0, c, now, pal });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
