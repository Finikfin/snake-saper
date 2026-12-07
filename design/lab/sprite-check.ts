// Проверка спрайтов в масштабе игры: укус поверх головы змейки, моб-вирус в клетке.
import { drawBiteSprite, drawMobBurstSprite, drawMobSprite, preloadSprites } from '../../src/alt/sprites';
import { EPOCHS } from '../../src/evo/epochs';
import { drawAmoeba } from '../../src/evo/view';

(globalThis as { __spriteBase?: string }).__spriteBase = '/';
const pal = EPOCHS[0].pal;
const cv = document.getElementById('camp-canvas') as HTMLCanvasElement;
const W = 420;
const H = 520;
cv.width = W * 2;
cv.height = H * 2;
cv.style.width = `${W}px`;
const ctx = cv.getContext('2d')!;
preloadSprites();
const c = 40;

function frame(now: number): void {
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.fillStyle = pal.open;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  for (let x = 0; x < W; x += c) for (let y = 0; y < H; y += c) ctx.strokeRect(x + 0.5, y + 0.5, c, c);
  // 4 змейки с укусом в фазах 0.1/0.35/0.6/0.85.
  [0.1, 0.35, 0.6, 0.85].forEach((t, row) => {
    const y = row * c * 1.5 + c * 1.5;
    const pts = [0, 1, 2, 3, 4].map((k) => ({ x: c * 5.5 - k * c, y }));
    drawAmoeba({ ctx, pts, headAng: 0, c, now, pal });
    drawBiteSprite(ctx, pts[0].x, y, c, 0, t);
  });
  // Мобы в клетках: вылез (покой), раздулся.
  ctx.fillStyle = pal.closed;
  for (const [i, wrap] of [[0, 0], [1, 0.9]] as const) {
    const x = c * 7.5 + i * c * 2;
    const y = c * 2.5;
    ctx.fillRect(x - c / 2 + 2, y - c / 2 + 2, c - 4, c - 4);
    drawMobSprite(ctx, x, y, c, 'a', 5000, wrap, now, 3, false);
  }
  // Жизнь моба по кругу (как в игре): вылез из клетки (320 мс) → покой → обвили (раздувается) → взрыв 900 мс → пауза.
  const L = 2600;
  const ph = now % L;
  for (const [i, cc] of [[0, 40], [1, 64]] as const) {
    const x = c * 7.5 + i * c * 1.7 + (i ? c * 0.3 : 0);
    const y = c * 5 + i * c * 0.2;
    ctx.fillStyle = pal.closed;
    if (ph < 1500) {
      const wrap = Math.max(0, Math.min(1, (ph - 700) / 600));
      drawMobSprite(ctx, x, y, cc, 'a', Math.max(0.5, ph), wrap, now, 3, false);
    } else if (ph < 2400) drawMobBurstSprite(ctx, x, y, cc, 'a', (ph - 1500) / 900);
    else drawMobSprite(ctx, x, y, cc, 'a', 0.5, 0, now, 3, false);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
