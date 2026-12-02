import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { Game } from '../../src/core/game';
import { LEVELS } from '../../src/levels/campaign';
import { drawCreature, type CreatureEmotion } from '../../src/render/creatures';
import { newTutView } from '../../src/render/oceanfx';
import { Renderer } from '../../src/render/renderer';
import { EPOCH_SKINS, OCEAN_PALETTE, rgba, type Skin } from '../../src/render/theme';

const EPOCH1 = EPOCH_SKINS.filter((s) => s.epoch === 1);

function renderBigCreature(skin: Skin, emotion: CreatureEmotion, W: number, H: number): HTMLCanvasElement {
  const dpr = 2;
  const cv = document.createElement('canvas');
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  cv.width = W * dpr;
  cv.height = H * dpr;
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const c = 62;
  ctx.fillStyle = OCEAN_PALETTE.open;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = rgba(OCEAN_PALETTE.light, 0.08);
  ctx.lineWidth = 1;
  for (let gx = 32; gx < W; gx += c) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, H / 2 - c / 2);
  ctx.lineTo(W, H / 2 - c / 2);
  ctx.moveTo(0, H / 2 + c / 2);
  ctx.lineTo(W, H / 2 + c / 2);
  ctx.stroke();

  const startX = W - 76;
  const cy = H / 2 + 2;
  const pts = [
    { x: startX, y: cy },
    { x: startX - c, y: cy },
    { x: startX - c * 2, y: cy },
    { x: startX - c * 3, y: cy },
    { x: startX - c * 4, y: cy },
  ];
  drawCreature({
    ctx,
    variant: skin.variant ?? 'catboss',
    chunks: [pts],
    hx: pts[0].x,
    hy: pts[0].y,
    headAng: 0,
    c,
    emotion,
    now: 500,
    reduceMotion: true,
    blink: false,
    staticWave: true,
  });
  return cv;
}

function buildFieldGame(pose: 'straight' | 'turning'): Game {
  const def = LEVELS.find((l) => l.id === 'e1-1')!;
  const game = new Game({ mode: 'campaign', seed: def.seed, level: def });
  if (pose === 'straight') {
    game.snake.segs = [
      { x: 5, y: 4 },
      { x: 4, y: 4 },
      { x: 3, y: 4 },
      { x: 2, y: 4 },
    ];
    game.snake.dir = 'right';
  } else {
    game.snake.segs = [
      { x: 5, y: 5 },
      { x: 4, y: 5 },
      { x: 4, y: 4 },
      { x: 3, y: 4 },
      { x: 2, y: 4 },
    ];
    game.snake.dir = 'right';
  }
  game.prevSegs = game.snake.segs.map((s) => ({ ...s }));
  for (const s of game.snake.segs) {
    const idx = s.y * game.board.size + s.x;
    game.board.cells[idx].open = true;
    game.board.cells[idx].mine = false;
  }
  for (let y = 3; y <= 6; y++) {
    for (let x = 2; x <= 6; x++) {
      if ((x === 6 && y === 3) || (x === 2 && y === 6)) continue;
      const idx = y * game.board.size + x;
      if (!game.board.cells[idx].mine) game.board.cells[idx].open = true;
    }
  }
  return game;
}

function renderFieldSlot(skin: Skin, pose: 'straight' | 'turning'): HTMLElement {
  const colWrap = document.createElement('div');
  colWrap.className = 'slot-col';
  const cap = document.createElement('div');
  cap.className = 'slot-caption';
  cap.textContent = pose === 'straight' ? 'Real field 40 px · straight' : 'Real field 40 px · turning';

  const wrap = document.createElement('div');
  wrap.className = 'slot';

  const W = 206;
  const H = 120;
  const dpr = 2;
  const cellPx = 40;
  const cv = document.createElement('canvas');
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  cv.width = W * dpr;
  cv.height = H * dpr;

  const game = buildFieldGame(pose);
  const boardPx = cellPx * game.board.size;
  const full = document.createElement('canvas');
  const fr = new Renderer(full);
  fr.setTheme(OCEAN_PALETTE, skin);
  fr.ocean.tut = newTutView();
  fr.resize(boardPx, game.board.size);
  fr.reset(game.board.size, 0, game, false);
  fr.draw(game, 1500, { showGrid: true, reduceMotion: true });

  const fScale = full.width / boardPx;
  const sx = 68;
  const sy = pose === 'straight' ? 120 : 140;
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.drawImage(full, sx * fScale, sy * fScale, W * fScale, H * fScale, 0, 0, W, H);

  wrap.append(cv);
  colWrap.append(cap, wrap);
  return colWrap;
}

function renderProfileCard(skin: Skin, locked: boolean): HTMLElement {
  const card = document.createElement('div');
  card.className = 'pcard' + (!locked && skin.id === 'catboss' ? ' on' : '') + (locked ? ' locked' : '');
  const cv = document.createElement('canvas');
  cv.width = 160;
  cv.height = 60;
  const ctx = cv.getContext('2d')!;
  const pts = [
    { x: 118, y: 31 },
    { x: 88, y: 34 },
    { x: 56, y: 26 },
    { x: 24, y: 33 },
  ];
  drawCreature({
    ctx,
    variant: skin.variant ?? 'catboss',
    chunks: [pts],
    hx: pts[0].x,
    hy: pts[0].y,
    headAng: -0.06,
    c: 32,
    emotion: 'normal',
    now: 0,
    reduceMotion: true,
    blink: false,
    silhouette: locked,
    staticWave: true,
  });
  const label = document.createElement('span');
  label.innerHTML = locked ? `${skin.name}<small>${skin.how ?? ''}</small>` : skin.name;
  card.append(cv, label);
  return card;
}

// 1. Emotions for main skin
const emoGrid = document.getElementById('emotions')!;
const mainSkin = EPOCH1[0];
const emoLabels: Record<CreatureEmotion, string> = {
  normal: 'normal · dumb grumpy caveman + buck tooth',
  happy: 'happy · goofy wide grin + lifted lids',
  scared: 'scared · tiny pupils + open mouth',
  hurt: 'hurt · crossed X eyes + grimace',
};
for (const emo of ['normal', 'happy', 'scared', 'hurt'] as const) {
  const card = document.createElement('div');
  card.className = 'card';
  const lbl = document.createElement('div');
  lbl.className = 'label';
  lbl.innerHTML = `<strong>${mainSkin.name}</strong> — ${emoLabels[emo]}`;
  const slot = document.createElement('div');
  slot.className = 'slot';
  slot.append(renderBigCreature(mainSkin, emo, 396, 120));
  card.append(lbl, slot);
  emoGrid.append(card);
}

// 2. All 6 variants
const varList = document.getElementById('variants')!;
for (const skin of EPOCH1) {
  const card = document.createElement('div');
  card.className = 'card';
  const lbl = document.createElement('div');
  lbl.className = 'label';
  lbl.innerHTML = `<strong>${skin.id} · ${skin.name}</strong> — ${skin.how ?? ''}`;
  const row = document.createElement('div');
  row.className = 'variant-row';

  const bigCol = document.createElement('div');
  bigCol.className = 'slot-col';
  const bigCap = document.createElement('div');
  bigCap.className = 'slot-caption';
  bigCap.textContent = 'Big · ~120 px';
  const bigSlot = document.createElement('div');
  bigSlot.className = 'slot';
  bigSlot.append(renderBigCreature(skin, 'normal', 380, 120));
  bigCol.append(bigCap, bigSlot);

  row.append(bigCol, renderFieldSlot(skin, 'straight'), renderFieldSlot(skin, 'turning'));
  card.append(lbl, row);
  varList.append(card);
}

// 3. Profile previews
const pOpen = document.getElementById('profile-unlocked')!;
const pLocked = document.getElementById('profile-locked')!;
for (const skin of EPOCH1) {
  pOpen.append(renderProfileCard(skin, false));
  pLocked.append(renderProfileCard(skin, true));
}
