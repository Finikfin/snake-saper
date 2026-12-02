import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { Game } from '../../src/core/game';
import { LEVELS } from '../../src/levels/campaign';
import { drawFugu, drawSpikeTips, type FuguMood } from '../../src/render/oceanfx';
import { Renderer } from '../../src/render/renderer';
import { EPOCH_SKINS, OCEAN_PALETTE } from '../../src/render/theme';
import {
  oceanBottomReef,
  oceanCoelacanth,
  oceanCoralRidge,
  oceanFarRidge,
  oceanMidSpire,
  oceanReefShelf,
  oceanSideReef,
} from '../../src/ui/art';

// Реальный океанский фон позади.
const box = document.getElementById('bg-fx')!;
box.style.background =
  'radial-gradient(90% 34% at 50% 2%, rgba(186, 224, 248, 0.45), rgba(82, 146, 190, 0.22) 45%, transparent 78%), linear-gradient(180deg, #275E88 0%, #19456B 16%, #0D2944 34%, #061727 56%, #081C2E 82%, #04101B 100%)';
box.innerHTML =
  '<div class="o-surface"></div><div class="o-rays"><i></i><i></i><i></i><i></i><i></i></div>' +
  oceanFarRidge() +
  `<div class="o-ancient" style="left: 14%; animation: none;">${oceanCoelacanth()}</div>` +
  oceanMidSpire() +
  oceanCoralRidge() +
  oceanReefShelf() +
  '<div class="o-field-calm"></div>' +
  oceanSideReef('left') +
  oceanSideReef('right') +
  oceanBottomReef();

const lab = document.getElementById('lab')!;

type SnakePose = 'short' | 'turn' | 'long';

function buildPoseGame(pose: SnakePose): Game {
  const def = LEVELS.find((l) => l.id === 'e1-1')!;
  const game = new Game({ mode: 'campaign', seed: def.seed, level: def });
  if (pose === 'short') {
    // 3 клетки прямо вправо в центре поля (чтобы и усы, и хвост с плавником полностью помещались).
    game.snake.segs = [
      { x: 5, y: 4 },
      { x: 4, y: 4 },
      { x: 3, y: 4 },
    ];
    game.snake.dir = 'right';
    game.prevSegs = game.snake.segs.map((p, k) => (k === 0 ? { x: 4, y: 4 } : { ...game.snake.segs[k - 1] }));
    for (const s of game.snake.segs) {
      const idx = s.y * game.board.size + s.x;
      game.board.cells[idx].open = true;
      game.board.cells[idx].mine = false;
    }
    return game;
  }
  if (pose === 'turn') {
    // 4-5 клеток с плавным S-изгибом.
    game.input('right');
    game.tick();
    game.tick();
    game.input('down');
    game.tick();
    game.input('right');
    game.tick();
    return game;
  }
  // Длинная (11 клеток) с прямой и поворотом на реальном поле.
  game.snake.segs = [
    { x: 7, y: 5 },
    { x: 6, y: 5 },
    { x: 5, y: 5 },
    { x: 4, y: 5 },
    { x: 4, y: 4 },
    { x: 4, y: 3 },
    { x: 3, y: 3 },
    { x: 2, y: 3 },
    { x: 1, y: 3 },
    { x: 1, y: 4 },
    { x: 1, y: 5 },
  ];
  game.snake.dir = 'right';
  game.prevSegs = game.snake.segs.map((p, k) => (k === 0 ? { x: 6, y: 5 } : { ...game.snake.segs[k - 1] }));
  for (const s of game.snake.segs) {
    const idx = s.y * game.board.size + s.x;
    game.board.cells[idx].open = true;
    game.board.cells[idx].mine = false;
  }
  return game;
}

function renderTadpoleCard(
  title: string,
  emo: 'normal' | 'happy' | 'scared' | 'hurt',
  cellPx: number,
  width: number,
  height: number,
  pose: SnakePose,
  fullSpan = false,
): HTMLElement {
  const card = document.createElement('div');
  card.className = 'lab-card';
  if (fullSpan) card.style.gridColumn = '1 / -1';
  const cv = document.createElement('canvas');
  const dpr = 2;
  cv.style.width = `${width}px`;
  cv.style.height = `${height}px`;
  cv.width = width * dpr;
  cv.height = height * dpr;

  const game = buildPoseGame(pose);
  const boardPx = cellPx * game.board.size;
  const full = document.createElement('canvas');
  const fr = new Renderer(full);
  fr.setTheme(OCEAN_PALETTE, EPOCH_SKINS[0]);
  fr.resize(boardPx, game.board.size);
  fr.reset(game.board.size, 0, game, false);
  fr.setEmotion(emo, 1000, 10000);
  fr.draw(game, 1500, { showGrid: true, reduceMotion: false });

  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const xs = game.snake.segs.map((s) => (s.x + 0.5) * cellPx);
  const ys = game.snake.segs.map((s) => (s.y + 0.5) * cellPx);
  const cx =
    pose === 'long'
      ? (Math.min(...xs) + Math.max(...xs)) / 2
      : pose === 'short' && cellPx <= 48
        ? (Math.min(...xs) + Math.max(...xs)) / 2
        : (game.snake.head.x + 0.5) * cellPx - width * 0.18;
  const cy = pose === 'long' ? (Math.min(...ys) + Math.max(...ys)) / 2 : (game.snake.head.y + 0.5) * cellPx;
  const sx = Math.max(0, Math.min(boardPx - width, cx - width * 0.5));
  const sy = Math.max(0, Math.min(boardPx - height, cy - height * 0.5));
  ctx.drawImage(
    full,
    sx * (full.width / boardPx),
    sy * (full.height / boardPx),
    width * (full.width / boardPx),
    height * (full.height / boardPx),
    0,
    0,
    width,
    height,
  );

  const label = document.createElement('span');
  label.textContent = title;
  card.append(cv, label);
  return card;
}

function renderFuguCard(): HTMLElement {
  const card = document.createElement('div');
  card.className = 'lab-card';
  card.style.gridColumn = '1 / -1';
  const cv = document.createElement('canvas');
  const W = 380;
  const H = 110;
  const dpr = 2;
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  cv.width = W * dpr;
  cv.height = H * dpr;
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = OCEAN_PALETTE.open;
  ctx.fillRect(0, 0, W, H);

  const moods: FuguMood[] = ['calm', 'puffed', 'scared'];
  moods.forEach((m, i) => {
    const cx = 56 + i * 94;
    drawFugu(ctx, cx, 42, 66, m, 1, 1400);
    drawFugu(ctx, cx, 108, 40, m, 1, 1400);
  });
  ctx.fillStyle = '#4E4636';
  ctx.fillRect(310, 14, 56, 56);
  drawSpikeTips(ctx, 304, 8, 68, 1);
  ctx.fillStyle = '#4E4636';
  ctx.fillRect(318, 88, 40, 40);
  drawSpikeTips(ctx, 318, 88, 40, 1);

  const label = document.createElement('span');
  label.textContent = 'Fugu (approved): calm · puffed · scared · spikes';
  card.append(cv, label);
  return card;
}

function renderEmotions40Card(): HTMLElement {
  const card = document.createElement('div');
  card.className = 'lab-card';
  card.style.gridColumn = '1 / -1';
  const cv = document.createElement('canvas');
  const W = 380;
  const H = 76;
  const dpr = 2;
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  cv.width = W * dpr;
  cv.height = H * dpr;
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const emos: ('normal' | 'happy' | 'scared' | 'hurt')[] = ['normal', 'happy', 'scared', 'hurt'];
  const cellPx = 40;
  const slotW = W / 4;
  emos.forEach((emo, i) => {
    const game = buildPoseGame('short');
    const boardPx = cellPx * game.board.size;
    const full = document.createElement('canvas');
    const fr = new Renderer(full);
    fr.setTheme(OCEAN_PALETTE, EPOCH_SKINS[0]);
    fr.resize(boardPx, game.board.size);
    fr.reset(game.board.size, 0, game, false);
    fr.setEmotion(emo, 1000, 10000);
    fr.draw(game, 1500, { showGrid: true, reduceMotion: false });
    const hx = (game.snake.head.x + 0.5) * cellPx;
    const hy = (game.snake.head.y + 0.5) * cellPx;
    const sx = Math.max(0, hx - slotW * 0.62);
    const sy = Math.max(0, hy - H * 0.5);
    ctx.drawImage(
      full,
      sx * (full.width / boardPx),
      sy * (full.height / boardPx),
      slotW * (full.width / boardPx),
      H * (full.height / boardPx),
      i * slotW,
      0,
      slotW,
      H,
    );
  });

  const label = document.createElement('span');
  label.textContent = 'все эмоции (40px): normal · happy · scared · hurt';
  card.append(cv, label);
  return card;
}

const h1 = document.createElement('p');
h1.className = 'lab-title';
h1.textContent = '1 · Эмоции крупно (72px) и на поле (40px)';
const row1 = document.createElement('div');
row1.className = 'lab-row';
row1.append(
  renderTadpoleCard('normal (72px)', 'normal', 72, 184, 88, 'short'),
  renderTadpoleCard('happy — ярче (72px)', 'happy', 72, 184, 88, 'short'),
  renderTadpoleCard('scared — шире + flinch (72px)', 'scared', 72, 184, 88, 'short'),
  renderTadpoleCard('hurt — тусклое мерцание (72px)', 'hurt', 72, 184, 88, 'short'),
  renderEmotions40Card(),
  renderTadpoleCard('короткая 3 кл. · прямая (40px)', 'normal', 40, 184, 94, 'short'),
  renderTadpoleCard('поворот · изгиб (40px)', 'happy', 40, 184, 94, 'turn'),
  renderTadpoleCard('длинная 11 кл. · реальное поле (40px)', 'normal', 40, 380, 146, 'long', true),
);

const h2 = document.createElement('p');
h2.className = 'lab-title';
h2.textContent = '2 · Фуга (утверждена)';

lab.append(h1, row1, h2, renderFuguCard());
