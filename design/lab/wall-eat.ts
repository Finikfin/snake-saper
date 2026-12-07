// Лаборатория: амёба грызёт стену (без зубов): ложноножки хватают кусок клетки, крошки, короткий «плюх».
// Сама анимация — src/alt/eat.ts (drawWallEatOverlay), её же рисует игра в эпохе 0. Стены — «бульон» из игры.
// Живой цикл: поедание 460 мс → пауза → клетка снова зарастает → пауза. Всё от одних часов.
import { BrothWalls, brothWallColor } from '../../src/alt/broth';
import { WALL_EAT_MS, applyEatOffsets, drawWallEatOverlay } from '../../src/alt/eat';
import { EPOCHS } from '../../src/evo/epochs';
import { amoebaHeadR, drawAmoeba } from '../../src/evo/view';

const pal = EPOCHS[0].pal;
const DPR = Math.min(2, window.devicePixelRatio || 1);
const C = 40;
const CYCLE = 1500;
const REGROW_AT = WALL_EAT_MS + 260;
const REGROW_MS = 380;

const params = new URLSearchParams(location.search);
const frozen = params.get('t');

function setup(cv: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
  cv.width = w * DPR;
  cv.height = h * DPR;
  cv.style.width = `${w}px`;
  cv.style.height = `${h}px`;
  return cv.getContext('2d')!;
}

const LW = 396;
const LH = 300;
const lctx = setup(document.getElementById('camp-canvas') as HTMLCanvasElement, LW, LH);
const SW = 396;
const SH = 330;
const sctx = setup(document.getElementById('strip-canvas') as HTMLCanvasElement, SW, SH);
// Слой «клетка заросла» — один раз, перерисовывается в него же (без создания холстов в кадре).
const regrowCv = document.createElement('canvas');
const rctx = setup(regrowCv, LW, LH);
const fpsBar = document.getElementById('fps-bar')!;
const phaseInfo = document.getElementById('phase-info')!;
const broth = new BrothWalls();
const wallCol = brothWallColor(pal.closed);

interface Scene {
  /** Клетки тела (мировые), голова первой. */
  body: [number, number][];
  /** Клетка, которую грызём. */
  food: [number, number];
  ang: number;
}

function field(ctx: CanvasRenderingContext2D, ox: number, oy: number, cols: number, rows: number, c: number, now: number, sc: Scene, foodShut: boolean): void {
  ctx.fillStyle = pal.open;
  ctx.fillRect(ox, oy, cols * c, rows * c);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= cols; x++) {
    ctx.moveTo(ox + x * c + 0.5, oy);
    ctx.lineTo(ox + x * c + 0.5, oy + rows * c);
  }
  for (let y = 0; y <= rows; y++) {
    ctx.moveTo(ox, oy + y * c + 0.5);
    ctx.lineTo(ox + cols * c, oy + y * c + 0.5);
  }
  ctx.stroke();
  const open = (x: number, y: number) => sc.body.some(([bx, by]) => bx === x && by === y) || (!foodShut && x === sc.food[0] && y === sc.food[1]);
  broth.draw({
    ctx, x0: 0, y0: 0, x1: cols - 1, y1: rows - 1, sx: (x) => ox + x * c, sy: (y) => oy + y * c, c, now,
    closed: (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && !open(x, y),
    risk: (x, y) => ((x * 7 + y * 3) % 5 === 0 ? 0 : (x + y) % 4 === 0 ? 0.55 : 0.15),
    base: pal.closed, still: false, dpr: DPR,
  });
}

function snake(ctx: CanvasRenderingContext2D, ox: number, oy: number, c: number, now: number, sc: Scene, eatT: number): void {
  const base = sc.body.map(([x, y]) => ({ x: ox + (x + 0.5) * c, y: oy + (y + 0.5) * c }));
  const eating = eatT > 0 && eatT < WALL_EAT_MS;
  const pts = eating ? applyEatOffsets(base, sc.ang, c, eatT, WALL_EAT_MS) : base;
  drawAmoeba({ ctx, pts, headAng: sc.ang, c, now, pal });
  if (eating) {
    drawWallEatOverlay({
      ctx, x: pts[0].x, y: pts[0].y, ang: sc.ang, c, t: eatT, now, pal, r: amoebaHeadR(),
      foodX: ox + (sc.food[0] + 0.5) * c, foodY: oy + (sc.food[1] + 0.5) * c, seed: 5, wall: wallCol,
    });
  }
}

const STRAIGHT: Scene = { body: [[4, 1], [3, 1], [2, 1], [1, 1], [0, 1]], food: [5, 1], ang: 0 };
const TURN: Scene = { body: [[6, 5], [6, 6], [5, 6], [4, 6], [3, 6]], food: [6, 4], ang: -Math.PI / 2 };

function renderLive(now: number, phase: number): void {
  const eatT = phase < WALL_EAT_MS ? phase : -1;
  const regrow = Math.max(0, Math.min(1, (phase - REGROW_AT) / REGROW_MS));
  lctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  lctx.fillStyle = pal.bg;
  lctx.fillRect(0, 0, LW, LH);
  const cols = 10;
  const rows = 7;
  const ox = -2;
  const oy = 10;
  // Обе сцены на одном поле: тела прокопаны, цели — перед головами.
  const both: Scene = { body: [...STRAIGHT.body, ...TURN.body], food: [-9, -9], ang: 0 };
  field(lctx, ox, oy, cols, rows, C, now, { ...both, body: [...both.body, STRAIGHT.food, TURN.food] }, false);
  if (regrow > 0) {
    // Клетка зарастает: поле с закрытыми целями проявляется только в их клетках.
    rctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    field(rctx, ox, oy, cols, rows, C, now, both, false);
    lctx.save();
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalAlpha = regrow * regrow * (3 - 2 * regrow);
    for (const sc of [STRAIGHT, TURN]) {
      const x = (ox + sc.food[0] * C - C * 0.15) * DPR;
      const y = (oy + sc.food[1] * C - C * 0.15) * DPR;
      const w = C * 1.3 * DPR;
      lctx.drawImage(regrowCv, x, y, w, w, x, y, w, w);
    }
    lctx.restore();
  }
  snake(lctx, ox, oy, C, now, STRAIGHT, eatT);
  snake(lctx, ox, oy, C, now, TURN, eatT);
}

function renderStrip(now: number): void {
  sctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  sctx.fillStyle = '#18102a';
  sctx.fillRect(0, 0, SW, SH);
  const sc: Scene = { body: [[1, 1], [0, 1]], food: [2, 1], ang: 0 };
  const cards = [40, 110, 180, 260, 360];
  const cw = 76;
  const ch = 92;
  for (let k = 0; k < cards.length; k++) {
    const x0 = 4 + k * (cw + 2);
    sctx.save();
    sctx.beginPath();
    sctx.roundRect(x0, 6, cw, ch, 6);
    sctx.clip();
    field(sctx, x0 - 38 * 0.6, 6 + ch / 2 - 38 * 1.5, 4, 3, 38, now, { ...sc, body: [...sc.body, sc.food] }, false);
    snake(sctx, x0 - 38 * 0.6, 6 + ch / 2 - 38 * 1.5, 38, now, sc, cards[k]);
    sctx.fillStyle = '#dfd5f7';
    sctx.font = '10px system-ui, sans-serif';
    sctx.fillText(`${cards[k]} мс`, x0 + 6, 20);
    sctx.restore();
  }
  const zoom = [110, 180, 260, 360];
  for (let k = 0; k < zoom.length; k++) {
    const x0 = 4 + (k % 2) * 196;
    const y0 = 108 + Math.floor(k / 2) * 110;
    sctx.save();
    sctx.beginPath();
    sctx.roundRect(x0, y0, 192, 104, 8);
    sctx.clip();
    const ox = x0 + 192 * 0.46 - 58 * 1.5;
    const oy = y0 + 104 * 0.56 - 58 * 1.5;
    field(sctx, ox, oy, 4, 3, 58, now, { ...sc, body: [...sc.body, sc.food] }, false);
    snake(sctx, ox, oy, 58, now, sc, zoom[k]);
    sctx.fillStyle = '#dfd5f7';
    sctx.font = '11px system-ui, sans-serif';
    sctx.fillText(`${zoom[k]} мс`, x0 + 8, y0 + 16);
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
  renderLive(now, phase);
  const d = performance.now() - t0;
  avgDraw += (d - avgDraw) * 0.1;
  peakDraw = Math.max(peakDraw * 0.99, d);
  if (last) avgFrame += (Math.min(100, now - last) - avgFrame) * 0.08;
  last = now;
  fpsBar.textContent = `FPS: ${Math.round(1000 / avgFrame)} | отрисовка ${avgDraw.toFixed(2)} мс (пик ${peakDraw.toFixed(2)})`;
  phaseInfo.textContent = phase < WALL_EAT_MS ? `t = ${Math.round(phase)} мс` : 'пауза';
  if (frozen === null) requestAnimationFrame(tick);
}

renderStrip(700);
requestAnimationFrame(tick);
