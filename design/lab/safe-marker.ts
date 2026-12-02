import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { computeNumbers, idx } from '../../src/core/board';
import { Game } from '../../src/core/game';
import { solve } from '../../src/core/solver';
import { LEVELS } from '../../src/levels/campaign';
import { drawDeducedFugu, newTutView } from '../../src/render/oceanfx';
import { Renderer } from '../../src/render/renderer';
import { EPOCH_SKINS, LANG, OCEAN_PALETTE, rgba } from '../../src/render/theme';

const skin = EPOCH_SKINS.find((s) => s.id === 'catboss') ?? EPOCH_SKINS[0];

type SafeStyle = 'optA' | 'optB' | 'optC';

function makeScenarioGame(): Game {
  const def = LEVELS.find((l) => l.id === 'e1-1')!;
  const g = new Game({ mode: 'campaign', seed: def.seed, level: def });
  const b = g.board;
  for (const c of b.cells) {
    c.mine = false;
    c.open = false;
    c.flag = false;
    c.number = 0;
    c.terrain = 'floor';
  }
  g.waypoints.clear();
  g.highlights = [];
  g.ocean.exposed.clear();
  g.ocean.marked.clear();

  // Mines arranged so solver deduces both safe cells and fugu cells, leaving unknown sand adjacent for contrast.
  b.cells[idx(b, 5, 2)].mine = true;
  b.cells[idx(b, 6, 4)].mine = true;
  b.cells[idx(b, 2, 5)].mine = true;
  b.cells[idx(b, 3, 6)].mine = true;

  const openCoords: [number, number][] = [
    [2, 2], [3, 2], [4, 2],
    [2, 3], [3, 3], [4, 3], [5, 3],
    [2, 4], [3, 4], [4, 4], [5, 4],
    [3, 5], [4, 5], [5, 5],
    [4, 1], [5, 1], [6, 2], [6, 3],
  ];
  for (const [x, y] of openCoords) {
    b.cells[idx(b, x, y)].open = true;
  }

  computeNumbers(b);

  g.state = 'playing';
  g.tickCount = 7;
  g.acc = g.tickMs * 0.25;
  g.snake.segs = [
    { x: 4, y: 3 },
    { x: 3, y: 3 },
    { x: 3, y: 4 },
    { x: 2, y: 4 },
  ];
  g.prevSegs = g.snake.segs.map((s) => ({ ...s }));
  g.snake.dir = 'right';
  return g;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawMicroSeam(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number, h: number, c: number, variant: number): void {
  ctx.strokeStyle = rgba('#1E1810', 0.34);
  ctx.lineWidth = Math.max(1, c * 0.026);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (variant === 0) {
    ctx.moveTo(ox + s * 0.16, oy + h * 0.72);
    ctx.lineTo(ox + s * 0.30, oy + h * 0.62);
    ctx.lineTo(ox + s * 0.41, oy + h * 0.67);
  } else if (variant === 1) {
    ctx.moveTo(ox + s * 0.56, oy + h * 0.76);
    ctx.lineTo(ox + s * 0.70, oy + h * 0.64);
    ctx.lineTo(ox + s * 0.80, oy + h * 0.69);
  } else {
    ctx.moveTo(ox + s * 0.24, oy + h * 0.32);
    ctx.lineTo(ox + s * 0.36, oy + h * 0.42);
    ctx.lineTo(ox + s * 0.48, oy + h * 0.38);
  }
  ctx.stroke();
}

function drawSafeOption(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  c: number,
  i: number,
  now: number,
  style: SafeStyle,
): void {
  const gap = Math.max(1, Math.round(c * 0.04));
  const s = c - gap * 2;
  const ox = x + gap;
  const oy = y + gap;
  const r = c * 0.14;
  const topH = s * 0.92;
  const phase = (i * 0.37) % 1;
  const variant = (i * 5 + (i >> 2)) % 3;

  ctx.save();
  if (style === 'optA') {
    // Option A: Lightened loose sand + varied subtle seam + soft corner turquoise glint
    const pulse = 0.72 + 0.28 * Math.sin(now / 520 + i * 1.1);
    roundRectPath(ctx, ox, oy, s, topH, r);
    ctx.fillStyle = rgba('#EFE4CE', 0.14);
    ctx.fill();

    ctx.save();
    roundRectPath(ctx, ox, oy, s, topH, r);
    ctx.clip();
    ctx.strokeStyle = rgba(LANG.safe, 0.24);
    ctx.lineWidth = Math.max(1, c * 0.036);
    ctx.beginPath();
    ctx.moveTo(ox + r * 0.5, oy + c * 0.022);
    ctx.lineTo(ox + s - r * 0.5, oy + c * 0.022);
    ctx.stroke();
    drawMicroSeam(ctx, ox, oy, s, topH, c, variant);
    ctx.restore();

    const gx = ox + s * (variant === 1 ? 0.30 : 0.72);
    const gy = oy + topH * 0.28;
    const halo = ctx.createRadialGradient(gx, gy, 0, gx, gy, c * 0.16);
    halo.addColorStop(0, rgba(LANG.safe, 0.30 * pulse));
    halo.addColorStop(1, rgba(LANG.safe, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(gx, gy, c * 0.16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgba(LANG.safe, 0.80 * pulse);
    ctx.beginPath();
    ctx.arc(gx, gy, Math.max(1.5, c * 0.048), 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'optB') {
    // Option B: Lightened sand + subtle seam + occasional rising turquoise bubble
    roundRectPath(ctx, ox, oy, s, topH, r);
    ctx.fillStyle = rgba('#ECE0C9', 0.13);
    ctx.fill();

    ctx.save();
    roundRectPath(ctx, ox, oy, s, topH, r);
    ctx.clip();
    ctx.strokeStyle = rgba(LANG.safe, 0.18);
    ctx.lineWidth = Math.max(1, c * 0.03);
    roundRectPath(ctx, ox + 0.6, oy + 0.6, s - 1.2, topH - 1.2, Math.max(1, r - 0.6));
    ctx.stroke();
    drawMicroSeam(ctx, ox, oy, s, topH, c, variant);
    ctx.restore();

    // Gentle staggered bubble rising smoothly
    const t = ((now / 2400) + phase) % 1;
    const a = Math.sin(t * Math.PI);
    if (a > 0.05) {
      const bx = ox + s * (0.34 + 0.32 * ((i * 3) % 3) / 2) + Math.sin(t * Math.PI * 2 + i) * c * 0.025;
      const by = oy + topH * (0.72 - t * 0.46);
      const br = Math.max(1.5, c * 0.052);
      ctx.fillStyle = rgba(LANG.safe, 0.78 * a);
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba('#E8FFFF', 0.65 * a);
      ctx.beginPath();
      ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Option C: Buoyed lighter sand plate + soft turquoise upper sheen + tiny calm bead
    const pulse = 0.78 + 0.22 * Math.sin(now / 650 + i * 0.85);
    roundRectPath(ctx, ox, oy, s, topH, r);
    const grad = ctx.createLinearGradient(ox, oy, ox, oy + topH);
    grad.addColorStop(0, rgba('#F2E8D2', 0.19));
    grad.addColorStop(0.65, rgba('#E6D9C0', 0.11));
    grad.addColorStop(1, rgba(LANG.safe, 0.05));
    ctx.fillStyle = grad;
    ctx.fill();

    // Soft turquoise rim (subtle, no heavy outline)
    ctx.strokeStyle = rgba(LANG.safe, 0.26);
    ctx.lineWidth = Math.max(1, c * 0.03);
    roundRectPath(ctx, ox + 0.6, oy + 0.6, s - 1.2, topH - 1.2, Math.max(1, r - 0.6));
    ctx.stroke();

    // Tiny calm turquoise glint bead + soft glow
    const bx = ox + s * 0.5;
    const by = oy + topH * 0.5;
    const halo = ctx.createRadialGradient(bx, by, 0, bx, by, c * 0.18);
    halo.addColorStop(0, rgba(LANG.safe, 0.28 * pulse));
    halo.addColorStop(1, rgba(LANG.safe, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(bx, by, c * 0.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgba(LANG.safe, 0.76 * pulse);
    ctx.beginPath();
    ctx.arc(bx, by, Math.max(1.5, c * 0.048), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderCard(title: string, subtitle: string, style: SafeStyle): HTMLElement {
  const card = document.createElement('div');
  card.className = 'card';
  const hdr = document.createElement('div');
  hdr.className = 'hdr';
  hdr.innerHTML = `<strong>${title}</strong><span>${subtitle}</span>`;
  const slot = document.createElement('div');
  slot.className = 'board-slot';
  const cv = document.createElement('canvas');
  slot.append(cv);
  card.append(hdr, slot);

  const g = makeScenarioGame();
  const r = new Renderer(cv);
  r.setTheme(OCEAN_PALETTE, skin);
  r.ocean.tut = newTutView();
  r.ocean.help = false;
  r.resize(g.board.size * 40, g.board.size); // exact 40 px cell
  r.reset(g.board.size, 0, g, false);
  const now = 1350;
  r.draw(g, now, { showGrid: true, reduceMotion: false });

  const ctx = cv.getContext('2d')!;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const c = r.cell;
  const S = g.board.size;
  const solved = solve(g.board);
  for (const i of solved.safe) {
    if (!g.board.cells[i].open) {
      drawSafeOption(ctx, (i % S) * c, Math.floor(i / S) * c, c, i, now, style);
    }
  }
  for (const i of solved.mines) {
    if (!g.board.cells[i].open) {
      drawDeducedFugu(ctx, ((i % S) + 0.5) * c, (Math.floor(i / S) + 0.5) * c, c, 0.95, now, false);
    }
  }
  ctx.restore();
  return card;
}

const stage = document.getElementById('stage')!;
stage.append(
  renderCard('A) Lightened Sand + Micro-Seam', 'Lifted plate, varied seam, corner glint', 'optA'),
  renderCard('B) Loose Seam + Rising Bubble', 'Subtle fracture + drifting micro-bubble', 'optB'),
  renderCard('C) Buoyed Plate + Calm Bead', 'Clean tonal lift, soft rim, gentle bead', 'optC'),
);
