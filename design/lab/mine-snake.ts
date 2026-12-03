// Мина в стиле змейки: рядом с настоящей амёбой из игры, в масштабе игры и крупно.
import { drawMineBlobBurst, drawMineVirus as drawMineBlob } from '../../src/alt/mine-blob';
import { EPOCHS } from '../../src/evo/epochs';
import { drawAmoeba } from '../../src/evo/view';

const pal = EPOCHS[0].pal;
const cv = document.getElementById('c') as HTMLCanvasElement;
const W = 380;
const H = 620;
const dpr = 2;
cv.width = W * dpr;
cv.height = H * dpr;
cv.style.width = `${W}px`;
cv.style.height = `${H}px`;
const ctx = cv.getContext('2d')!;

function tile(x: number, y: number, c: number, open: boolean): void {
  ctx.fillStyle = open ? pal.open : pal.closed;
  if (open) {
    ctx.fillRect(x, y, c, c);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.strokeRect(x + 0.5, y + 0.5, c - 1, c - 1);
    return;
  }
  const g = c * 0.05;
  ctx.beginPath();
  ctx.roundRect(x + g, y + g, c - 2 * g, c - 2 * g, c * 0.25);
  ctx.fill();
}

function frame(now: number): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#140C26';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#E8DFFF';
  ctx.font = '600 13px system-ui';
  ctx.fillText('Масштаб игры (клетка 36): змейка и мины', 14, 22);
  // Поле 9×6 в масштабе игры.
  const c = 36;
  const ox = 28;
  const oy = 34;
  for (let y = 0; y < 6; y++) for (let x = 0; x < 9; x++) tile(ox + x * c, oy + y * c, c, y >= 2 && y <= 3 && x <= 6);
  const pts = [0, 1, 2, 3, 4].map((k) => ({ x: ox + (5 - k) * c + c / 2, y: oy + 2.5 * c + Math.sin(now / 400 + k) * 2 }));
  drawAmoeba({ ctx, pts, headAng: 0, c, now, pal });
  // Мины: спокойная, раздутая, взрыв.
  drawMineBlob(ctx, ox + 7.5 * c, oy + 2.5 * c, c, now, pal, 1, 0);
  drawMineBlob(ctx, ox + 2.5 * c, oy + 0.5 * c, c, now, pal, 2, 0.9);
  drawMineBlobBurst(ctx, ox + 6.5 * c, oy + 4.5 * c, c, ((now / 1400) % 1), pal, 3);
  // Крупно.
  ctx.fillStyle = '#E8DFFF';
  ctx.fillText('Крупно: спокойная · раздулась · взрыв', 14, 270);
  const Z = 110;
  for (let i = 0; i < 3; i++) {
    const x = 20 + i * (Z + 10);
    tile(x, 285, Z, true);
    if (i === 0) drawMineBlob(ctx, x + Z / 2, 285 + Z / 2, Z, now, pal, 1, 0);
    if (i === 1) drawMineBlob(ctx, x + Z / 2, 285 + Z / 2, Z, now, pal, 2, 0.9);
    if (i === 2) drawMineBlobBurst(ctx, x + Z / 2, 285 + Z / 2, Z, ((now / 1400) % 1), pal, 3);
  }
  ctx.fillText('Змейка крупно — для сравнения', 14, 425);
  for (let x = 0; x < 3; x++) tile(20 + x * Z, 440, Z, true);
  const big = [0, 1, 2].map((k) => ({ x: 20 + (2 - k) * Z + Z / 2, y: 440 + Z / 2 }));
  drawAmoeba({ ctx, pts: big, headAng: 0, c: Z, now, pal });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
