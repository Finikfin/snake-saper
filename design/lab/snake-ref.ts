// Референс для генератора: змейка-амёба крупно на поле, как в игре.
import { EPOCHS } from '../../src/evo/epochs';
import { drawAmoeba } from '../../src/evo/view';

const pal = EPOCHS[0].pal;
const cv = document.getElementById('c') as HTMLCanvasElement;
const W = 1024;
const H = 512;
cv.width = W;
cv.height = H;
const ctx = cv.getContext('2d')!;
const c = 150;
ctx.fillStyle = pal.open;
ctx.fillRect(0, 0, W, H);
ctx.strokeStyle = 'rgba(255,255,255,0.06)';
for (let x = 0; x < W; x += c) for (let y = 0; y < H; y += c) ctx.strokeRect(x + 0.5, y + 0.5, c - 1, c - 1);
const pts = [0, 1, 2, 3, 4, 5].map((k) => ({ x: 860 - k * c * 0.85, y: 256 + Math.sin(k * 0.9) * 40 }));
drawAmoeba({ ctx, pts, headAng: 0, c, now: 1000, pal });
