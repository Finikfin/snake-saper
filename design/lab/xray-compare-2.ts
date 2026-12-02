import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { Game } from '../../src/core/game';
import { LEVELS } from '../../src/levels/campaign';
import { drawCreature, type CreatureEmotion } from '../../src/render/creatures';
import { newTutView } from '../../src/render/oceanfx';
import { Renderer } from '../../src/render/renderer';
import { EPOCH_SKINS, OCEAN_PALETTE, rgba, type Skin } from '../../src/render/theme';

const XRAY_GREEN = EPOCH_SKINS.find((s) => s.id === 'xray')!;
const XRAY_GHOST: Skin = {
  id: 'xray2',
  name: 'Рентген-призрак',
  body: '#D6E2F0',
  head: '#FFFFFF',
  pattern: 'stripes',
  world: 0,
  shape: 'catfish',
  variant: 'xray2',
  epoch: 1,
  source: 'pass',
  how: 'Пройти эпоху',
};

const SKINS_TO_SHOW = [XRAY_GREEN, XRAY_GHOST];

function renderBigCreature(
  skin: Skin,
  emotion: CreatureEmotion,
  W: number,
  H: number,
  c: number,
  ptsCount: number,
  now = 700,
): HTMLCanvasElement {
  const dpr = 2;
  const cv = document.createElement('canvas');
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  cv.width = W * dpr;
  cv.height = H * dpr;
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = OCEAN_PALETTE.open;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = rgba(OCEAN_PALETTE.light, 0.08);
  ctx.lineWidth = 1;
  for (let gx = 28; gx < W; gx += c) {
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

  const startX = W - c * 1.18;
  const cy = H / 2 + 1;
  const pts = Array.from({ length: ptsCount }, (_, i) => ({
    x: startX - i * c * 0.85,
    y: cy,
  }));
  drawCreature({
    ctx,
    variant: skin.variant ?? 'catboss',
    chunks: [pts],
    hx: pts[0].x,
    hy: pts[0].y,
    headAng: 0,
    c,
    emotion,
    now,
    reduceMotion: false,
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
  const card = document.createElement('div');
  card.className = 'card';
  const cap = document.createElement('div');
  cap.className = 'slot-caption';
  cap.textContent = pose === 'straight' ? '40 px field · straight' : '40 px field · turning';

  const wrap = document.createElement('div');
  wrap.className = 'slot';

  const W = 182;
  const H = 112;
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
  fr.draw(game, 1200, { showGrid: true, reduceMotion: false });

  const fScale = full.width / boardPx;
  const sx = 92;
  const sy = pose === 'straight' ? 124 : 144;
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.drawImage(full, sx * fScale, sy * fScale, W * fScale, H * fScale, 0, 0, W, H);

  wrap.append(cv);
  card.append(cap, wrap);
  return card;
}

function renderProfileCard(skin: Skin, locked: boolean): HTMLElement {
  const card = document.createElement('div');
  card.className = 'pcard' + (!locked ? ' on' : ' locked');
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
  label.innerHTML = locked ? `${skin.name} (locked)<small>${skin.how ?? ''}</small>` : `${skin.name}<small>${skin.variant}</small>`;
  card.append(cv, label);
  return card;
}

const stage = document.getElementById('stage')!;
const cols = document.createElement('div');
cols.className = 'compare-cols';

for (const skin of SKINS_TO_SHOW) {
  const col = document.createElement('div');
  col.className = 'col';

  const hdr = document.createElement('div');
  hdr.className = 'lab-header';
  hdr.innerHTML = `<h1>${skin.name} (${skin.variant})</h1><span>${skin.id === 'xray' ? 'soft x-ray green glow' : 'translucent ghost white'}</span>`;
  col.append(hdr);

  const bigCard = document.createElement('div');
  bigCard.className = 'card';
  const bigCap = document.createElement('div');
  bigCap.className = 'slot-caption';
  bigCap.textContent = 'Big · full body (normal)';
  const bigSlot = document.createElement('div');
  bigSlot.className = 'slot';
  bigSlot.append(renderBigCreature(skin, 'normal', 380, 118, 48, 6, 700));
  bigCard.append(bigCap, bigSlot);
  col.append(bigCard);

  const fieldRow = document.createElement('div');
  fieldRow.className = 'field-row';
  fieldRow.append(renderFieldSlot(skin, 'straight'), renderFieldSlot(skin, 'turning'));
  col.append(fieldRow);

  const emoGrid = document.createElement('div');
  emoGrid.className = 'emo-grid';
  for (const emo of ['normal', 'happy', 'scared', 'hurt'] as const) {
    const card = document.createElement('div');
    card.className = 'card';
    const cap = document.createElement('div');
    cap.className = 'slot-caption';
    cap.textContent = `Emotion · ${emo}`;
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.append(renderBigCreature(skin, emo, 182, 92, 46, 3, 700));
    card.append(cap, slot);
    emoGrid.append(card);
  }
  col.append(emoGrid);

  const profRow = document.createElement('div');
  profRow.className = 'profile-row';
  profRow.append(renderProfileCard(skin, false), renderProfileCard(skin, true));
  col.append(profRow);

  cols.append(col);
}

stage.append(cols);
