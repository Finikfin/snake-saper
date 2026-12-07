// Лаборатория: амёба ест ягоду. Сама анимация — src/alt/eat.ts (её же рисует игра, эпоха 0).
// Живой цикл: поедание 480 мс → спокойная пауза → ягода снова вырастает → пауза. Всё от одних часов, без сбросов.
import { drawBerry } from '../../src/alt/art';
import { EAT_MS, applyEatOffsets, drawEatOverlay } from '../../src/alt/eat';
import { EPOCHS } from '../../src/evo/epochs';
import { amoebaHeadR, drawAmoeba } from '../../src/evo/view';

const pal = EPOCHS[0].pal;
const DPR = Math.min(2, window.devicePixelRatio || 1);
const C = 40;
/** Цикл: еда, пауза 220 мс, рост ягоды 420 мс, пауза до конца. */
const CYCLE = 1500;
const REGROW_AT = EAT_MS + 220;
const BORN_MS = 420;

const params = new URLSearchParams(location.search);
const frozen = params.get('t');
const qNow = params.get('now');

function setup(id: string, w: number, h: number): CanvasRenderingContext2D {
  const cv = document.getElementById(id) as HTMLCanvasElement;
  cv.width = w * DPR;
  cv.height = h * DPR;
  cv.style.width = `${w}px`;
  cv.style.height = `${h}px`;
  return cv.getContext('2d')!;
}

const LW = 396;
const LH = 300;
const lctx = setup('camp-canvas', LW, LH);
const SW = 396;
const SH = 330;
const sctx = setup('strip-canvas', SW, SH);
const fpsBar = document.getElementById('fps-bar')!;
const phaseInfo = document.getElementById('phase-info')!;

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, cell: number): void {
  ctx.fillStyle = pal.open;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= w; x += cell) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = 0; y <= h; y += cell) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();
}

/** Одна сцена: тело, ягода в клетке впереди, поедание в момент eatT (мс; вне 0..EAT_MS — нет). */
function scene(ctx: CanvasRenderingContext2D, base: { x: number; y: number }[], ang: number, c: number, now: number, eatT: number, born: number): void {
  const fx = base[0].x + Math.cos(ang) * c * 0.62;
  const fy = base[0].y + Math.sin(ang) * c * 0.62;
  const eating = eatT > 0 && eatT < EAT_MS;
  if (!eating && born > 0) drawBerry({ ctx, x: fx, y: fy, c, now, born, eaten: 0, seed: 3, epoch: 0, reduce: false });
  const pts = eating ? applyEatOffsets(base, ang, c, eatT) : base;
  drawAmoeba({ ctx, pts, headAng: ang, c, now, pal });
  if (eating) {
    drawEatOverlay({ ctx, x: pts[0].x, y: pts[0].y, ang, c, t: eatT, now, pal, r: amoebaHeadR(), foodX: fx, foodY: fy, seed: 3 });
  }
}

const straight = (x: number, y: number, c: number, n: number) => Array.from({ length: n }, (_, k) => ({ x: x - k * c, y }));

function renderLive(now: number, eatT: number, born: number): void {
  lctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawGrid(lctx, LW, LH, C);
  scene(lctx, straight(C * 5.5, C * 1.5, C, 5), 0, C, now, eatT, born);
  const tx = C * 6.5;
  const ty = C * 5.5;
  const turn = [{ x: tx, y: ty }, { x: tx, y: ty + C }, { x: tx - C, y: ty + C }, { x: tx - 2 * C, y: ty + C }, { x: tx - 3 * C, y: ty + C }];
  // Поворот: голова вверх, тело снизу-слева. Сдвигаем сцену так, чтобы влезла.
  lctx.save();
  lctx.translate(0, -C * 1.2);
  scene(lctx, turn, -Math.PI / 2, C, now, eatT, born);
  lctx.restore();
}

function renderStrip(now: number): void {
  sctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  sctx.fillStyle = '#18102a';
  sctx.fillRect(0, 0, SW, SH);
  const cards = [60, 140, 210, 290, 380];
  const cw = 76;
  const ch = 92;
  for (let k = 0; k < cards.length; k++) {
    const x0 = 4 + k * (cw + 2);
    sctx.save();
    sctx.beginPath();
    sctx.roundRect(x0, 6, cw, ch, 6);
    sctx.clip();
    sctx.translate(x0, 6);
    drawGrid(sctx, cw, ch, 38);
    scene(sctx, straight(cw * 0.42, ch * 0.58, 38, 2), 0, 38, now, cards[k], 1);
    sctx.fillStyle = '#dfd5f7';
    sctx.font = '10px system-ui, sans-serif';
    sctx.fillText(`${cards[k]} мс`, 6, 14);
    sctx.restore();
  }
  const zoom = [140, 210, 290, 380];
  for (let k = 0; k < zoom.length; k++) {
    const x0 = 4 + (k % 2) * 196;
    const y0 = 108 + Math.floor(k / 2) * 110;
    sctx.save();
    sctx.beginPath();
    sctx.roundRect(x0, y0, 192, 104, 8);
    sctx.clip();
    sctx.translate(x0, y0);
    drawGrid(sctx, 192, 104, 58);
    scene(sctx, straight(192 * 0.46, 104 * 0.56, 58, 3), 0, 58, now, zoom[k], 1);
    sctx.fillStyle = '#dfd5f7';
    sctx.font = '11px system-ui, sans-serif';
    sctx.fillText(`${zoom[k]} мс`, 8, 16);
    sctx.restore();
  }
}

let start = -1;
let last = 0;
let avgFrame = 16.7;
let avgDraw = 0.5;
let peakDraw = 0;

function tick(now: number): void {
  if (start < 0) start = now;
  const t0 = performance.now();
  const phase = frozen !== null ? Number(frozen) : (now - start) % CYCLE;
  // После поедания клетка пуста, потом ягода вырастает заново (анимация рождения из игры).
  const born = phase < EAT_MS ? 1 : Math.max(0, Math.min(1, (phase - REGROW_AT) / BORN_MS));
  const sceneNow = qNow !== null ? Number(qNow) : now;
  renderLive(sceneNow, phase, born);
  const d = performance.now() - t0;
  avgDraw += (d - avgDraw) * 0.1;
  peakDraw = Math.max(peakDraw * 0.99, d);
  if (last) avgFrame += (Math.min(100, now - last) - avgFrame) * 0.08;
  last = now;
  fpsBar.textContent = `FPS: ${Math.round(1000 / avgFrame)} | отрисовка ${avgDraw.toFixed(2)} мс (пик ${peakDraw.toFixed(2)})`;
  phaseInfo.textContent = phase < EAT_MS ? `t = ${Math.round(phase)} мс` : 'пауза';
  if (frozen === null) requestAnimationFrame(tick);
}

renderStrip(qNow !== null ? Number(qNow) : 700);
requestAnimationFrame(tick);
