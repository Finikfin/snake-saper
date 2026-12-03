// Лаборатория раздела 10 (спрайтовая версия, эпоха 0 «Цитоплазма»):
// Все стены, облака заразы (3 плотности) и прорыв r4 — прозрачные PNG-спрайты из public/sprites/e0/.
// Два заметно разных рисованных стиля:
//   Вариант A — «Живая акварель/гуашь» (мягкие органические переходы, диффузия краски в воде)
//   Вариант B — «Мультяшная графика» (чёткий контур, лепной цел-шейдинг, вихри био-дымки)
import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import type { RiskTier } from '../../src/alt/art';
import { EPOCHS, type Biome, type EpochPal } from '../../src/evo/epochs';
import { drawAmoeba } from '../../src/evo/view';

type Ctx = CanvasRenderingContext2D;
type VariantId = 'A' | 'B';

interface VariantAssets {
  id: VariantId;
  title: string;
  sub: string;
  note: string;
  wall: HTMLImageElement;
  wallR4: HTMLImageElement;
  clouds: [HTMLImageElement, HTMLImageElement, HTMLImageElement];
}

const stage = document.getElementById('stage')!;
const BIOME: Biome = EPOCHS[0].biomes[0]; // Цитоплазма
const PAL: EpochPal = BIOME.pal ? ({ ...EPOCHS[0].pal, ...BIOME.pal } as EpochPal) : EPOCHS[0].pal;

const W_CELLS = 9;
const H_CELLS = 9;

// 7 мин, которые порождают все цифры, светлую зону у нуля, ступени d0..d2, r1..r3 и однозначную r4.
const MINES = new Set([
  '3,0',
  '6,1',
  '7,2',
  '7,4',
  '4,4', // r4: вирус точно здесь
  '6,6',
  '8,7',
]);

const OPEN = new Set([
  // Светлая зона нуля (слева внизу)
  '0,4', '1,4', '2,4',
  '0,5', '1,5', '2,5',
  '0,6', '1,6', '2,6', '3,6', '4,6',
  '0,7', '1,7', '2,7', '3,7', '4,7',
  '0,8', '1,8', '2,8', '3,8', '4,8',
  // Открытый фронт с цифрами вокруг заразы
  '3,3', '3,4', '3,5',
  '4,5', '5,5',
  '5,2', '5,3', '6,3',
  '5,7',
]);

function countMinesAround(x: number, y: number): number {
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      if (MINES.has(`${x + dx},${y + dy}`)) n++;
    }
  }
  return n;
}

function tierAt(x: number, y: number): RiskTier | null {
  if (x < 0 || y < 0 || x >= W_CELLS || y >= H_CELLS) return null;
  if (OPEN.has(`${x},${y}`)) return null;

  const openNeighbors: { x: number; y: number; num: number }[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W_CELLS || ny >= H_CELLS) continue;
      if (OPEN.has(`${nx},${ny}`)) openNeighbors.push({ x: nx, y: ny, num: countMinesAround(nx, ny) });
    }
  }

  if (openNeighbors.length === 0) {
    if (x <= 1 && y <= 2) return 'd0';
    if (x <= 5 && y <= 2) return 'd1';
    if (x >= 6 && y <= 5) return 'd2';
    if (x >= 7 && y >= 6) return 'd2';
    return 'd1';
  }

  if (openNeighbors.some((o) => o.num === 0)) return 'safe';

  const ratios = openNeighbors.map((o) => {
    let closed = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const cx = o.x + dx;
        const cy = o.y + dy;
        if (cx >= 0 && cy >= 0 && cx < W_CELLS && cy < H_CELLS && !OPEN.has(`${cx},${cy}`)) closed++;
      }
    }
    return o.num / Math.max(1, closed);
  });

  const p = ratios.some((r) => r >= 1) ? 1 : ratios.reduce((a, b) => a + b, 0) / ratios.length;
  if (p >= 1) return 'r4';
  if (p >= 0.4) return 'r3';
  if (p >= 0.25) return 'r2';
  return 'r1';
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error(`Failed to load ${src}`));
    im.src = src;
  });
}

function hexToRgb(h: string): [number, number, number] {
  const v = parseInt(h.replace('#', ''), 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function rgba(h: string, a: number): string {
  const [r, g, b] = hexToRgb(h);
  return `rgba(${r},${g},${b},${a})`;
}

function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const q = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
}

function drawOpenCell(ctx: Ctx, px: number, py: number, s: number): void {
  ctx.fillStyle = PAL.open;
  ctx.fillRect(px, py, s + 0.4, s + 0.4);
  ctx.strokeStyle = rgba(PAL.line, 0.28);
  ctx.lineWidth = Math.max(1, s * 0.02);
  ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
  ctx.fillStyle = 'rgba(220,235,255,0.06)';
  ctx.beginPath();
  ctx.arc(px + s * 0.28, py + s * 0.32, s * 0.05, 0, Math.PI * 2);
  ctx.arc(px + s * 0.72, py + s * 0.68, s * 0.036, 0, Math.PI * 2);
  ctx.fill();
}

interface CloudPatch {
  gx: number;
  gy: number;
  wCells: number;
  hCells: number;
  level: 0 | 1 | 2; // 0=faint, 1=medium, 2=heavy
  rot: number;
  flipX?: boolean;
  flipY?: boolean;
  alpha: number;
}

/**
 * Раскладывает многоклеточные облака заразы по зонам риска (без поклеточной сетки и без «штампов»):
 * сначала мягкая непрерывная дымка объединяет всю зону заразы, затем средние и густые облака
 * с разным масштабом, поворотом и отражением наращивают плотность к очагам угрозы.
 */
function buildCloudPatches(): CloudPatch[] {
  return [
    // 1. Непрерывная бледная дымка-подложка по всей зоне риска (d0 / r1)
    { gx: 1.5, gy: 1.4, wCells: 3.8, hCells: 3.3, level: 0, rot: -0.22, alpha: 0.72 },
    { gx: 4.5, gy: 1.6, wCells: 4.4, hCells: 3.6, level: 0, rot: 0.42, flipX: true, alpha: 0.72 },
    { gx: 7.4, gy: 3.2, wCells: 4.2, hCells: 5.2, level: 0, rot: 1.25, flipY: true, alpha: 0.76 },
    { gx: 6.9, gy: 7.3, wCells: 3.8, hCells: 3.5, level: 0, rot: -0.65, alpha: 0.74 },

    // 2. Средняя плотность (d1 / r2): перетекает из верхнего центра на правый фланг и вниз
    { gx: 4.2, gy: 1.3, wCells: 3.7, hCells: 3.0, level: 1, rot: 0.28, alpha: 0.80 },
    { gx: 5.4, gy: 3.8, wCells: 3.2, hCells: 2.9, level: 1, rot: -0.88, flipX: true, alpha: 0.76 },
    { gx: 7.3, gy: 2.2, wCells: 3.8, hCells: 3.4, level: 1, rot: 0.95, flipY: true, alpha: 0.82 },
    { gx: 7.5, gy: 5.3, wCells: 3.8, hCells: 3.5, level: 1, rot: -0.35, alpha: 0.82 },
    { gx: 6.7, gy: 7.8, wCells: 3.2, hCells: 2.8, level: 1, rot: 0.45, flipX: true, alpha: 0.78 },

    // 3. Густая зараза (d2 / r3): непрерывный плотный очаг справа
    { gx: 7.4, gy: 1.7, wCells: 3.6, hCells: 3.2, level: 2, rot: -0.30, alpha: 0.88 },
    { gx: 7.7, gy: 4.2, wCells: 3.4, hCells: 3.6, level: 2, rot: 0.78, flipX: true, alpha: 0.90 },
    { gx: 7.6, gy: 6.6, wCells: 3.5, hCells: 3.1, level: 2, rot: -1.15, flipY: true, alpha: 0.86 },
  ];
}

const CLOUD_PATCHES = buildCloudPatches();

let cloudBuf: HTMLCanvasElement | null = null;
function getCloudBuffer(w: number, h: number): HTMLCanvasElement {
  if (!cloudBuf) cloudBuf = document.createElement('canvas');
  if (cloudBuf.width !== w || cloudBuf.height !== h) {
    cloudBuf.width = w;
    cloudBuf.height = h;
  }
  return cloudBuf;
}

function drawMultiCellClouds(
  ctx: Ctx,
  assets: VariantAssets,
  cell: number,
  t: number,
): void {
  const fw = Math.round(W_CELLS * cell);
  const fh = Math.round(H_CELLS * cell);
  const buf = getCloudBuffer(fw * 2, fh * 2);
  const bctx = buf.getContext('2d')!;
  bctx.save();
  bctx.setTransform(2, 0, 0, 2, 0, 0);
  bctx.clearRect(0, 0, fw, fh);

  const phase = t * Math.PI * 2;
  for (let i = 0; i < CLOUD_PATCHES.length; i++) {
    const p = CLOUD_PATCHES[i];
    const img = assets.clouds[p.level];
    const breath = 1 + 0.03 * Math.sin(phase + i * 1.4);
    const pw = p.wCells * cell * breath;
    const ph = p.hCells * cell * breath;
    const dx = Math.cos(phase + i) * cell * 0.04;
    const dy = Math.sin(phase + i * 1.3) * cell * 0.04;

    bctx.save();
    bctx.translate(p.gx * cell + dx, p.gy * cell + dy);
    bctx.rotate(p.rot + Math.sin(phase + i) * 0.03);
    bctx.scale(p.flipX ? -1 : 1, p.flipY ? -1 : 1);
    bctx.globalAlpha = p.alpha;
    bctx.drawImage(img, -pw * 0.5, -ph * 0.5, pw, ph);
    bctx.restore();
  }

  // Мягко очищаем открытые клетки (цифры всегда читаемы) и здоровые safe-клетки без «выкусов» в соседях
  bctx.globalCompositeOperation = 'destination-out';
  bctx.globalAlpha = 1;
  for (let y = 0; y < H_CELLS; y++) {
    for (let x = 0; x < W_CELLS; x++) {
      const tr = tierAt(x, y);
      if (tr !== null && tr !== 'safe') continue;
      const cx = (x + 0.5) * cell;
      const cy = (y + 0.5) * cell;
      const rad = cell * (tr === null ? 0.62 : 0.56);
      const g = bctx.createRadialGradient(cx, cy, cell * 0.24, cx, cy, rad);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.65, tr === null ? 'rgba(0,0,0,0.94)' : 'rgba(0,0,0,0.88)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      bctx.fillStyle = g;
      bctx.beginPath();
      bctx.arc(cx, cy, rad, 0, Math.PI * 2);
      bctx.fill();
    }
  }
  bctx.restore();

  ctx.drawImage(buf, 0, 0, fw, fh);
}

function drawBoard(
  ctx: Ctx,
  ox: number,
  oy: number,
  cell: number,
  assets: VariantAssets,
  t: number,
  withAmoeba: boolean,
): void {
  const fw = W_CELLS * cell;
  const fh = H_CELLS * cell;

  ctx.save();
  ctx.translate(ox, oy);
  roundRectPath(ctx, 0, 0, fw, fh, Math.max(4, cell * 0.16));
  ctx.clip();

  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, fw, fh);

  // 1. Открытый пол (цитоплазма) и здоровые стены-спрайты
  for (let y = 0; y < H_CELLS; y++) {
    for (let x = 0; x < W_CELLS; x++) {
      const px = x * cell;
      const py = y * cell;
      if (OPEN.has(`${x},${y}`)) {
        drawOpenCell(ctx, px, py, cell);
      } else {
        const tr = tierAt(x, y);
        if (tr !== 'r4') {
          ctx.drawImage(assets.wall, px, py, cell, cell);
        }
      }
    }
  }

  // 2. Многоклеточные рисованные облака заразы поверх стен (safe и открытые зоны чистые)
  drawMultiCellClouds(ctx, assets, cell, t);

  // 3. Клетка r4 (надорванная стена с вирусом внутри) — рисуется чётко поверх, без замыливания
  for (let y = 0; y < H_CELLS; y++) {
    for (let x = 0; x < W_CELLS; x++) {
      if (tierAt(x, y) === 'r4') {
        const bleed = assets.id === 'B' ? cell * 0.02 : 0;
        ctx.drawImage(assets.wallR4, x * cell - bleed, y * cell - bleed, cell + bleed * 2, cell + bleed * 2);
      }
    }
  }

  // 4. Амёба из реального кода игры рядом с прорывом r4
  if (withAmoeba) {
    const pts = [
      { x: 3.5, y: 5.5 },
      { x: 2.5, y: 5.5 },
      { x: 1.5, y: 5.5 },
      { x: 1.5, y: 6.5 },
      { x: 1.5, y: 7.5 },
    ].map((p) => ({ x: p.x * cell, y: p.y * cell }));
    drawAmoeba({
      ctx,
      pts,
      headAng: 0,
      c: cell,
      now: Math.round(t * 2400),
      pal: PAL,
      emotion: 'scared',
      look: 'base',
      reduceMotion: false,
    });
  }

  // 5. Цифры (под змейкой не рисуются)
  const fs = Math.max(9, Math.round(cell * 0.52));
  ctx.font = `800 ${fs}px "Unbounded", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let y = 0; y < H_CELLS; y++) {
    for (let x = 0; x < W_CELLS; x++) {
      if (!OPEN.has(`${x},${y}`)) continue;
      if (withAmoeba && ((x === 3 && y === 5) || (x === 2 && y === 5) || (x === 1 && y >= 5 && y <= 7))) continue;
      const num = countMinesAround(x, y);
      if (num <= 0) continue;
      ctx.fillStyle = PAL.num[num];
      ctx.fillText(String(num), (x + 0.5) * cell, (y + 0.53) * cell);
    }
  }

  ctx.restore();
}

function addCard(title: string, sub: string, w: number, h: number, draw: (ctx: Ctx) => void, noteHtml?: string): void {
  const card = document.createElement('div');
  card.className = 'card';
  const hdr = document.createElement('div');
  hdr.className = 'hdr';
  hdr.innerHTML = `<strong>${title}</strong><span>${sub}</span>`;
  const cv = document.createElement('canvas');
  const dpr = 2;
  cv.width = w * dpr;
  cv.height = h * dpr;
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  draw(ctx);
  card.append(hdr, cv);
  if (noteHtml) {
    const n = document.createElement('div');
    n.className = 'note';
    n.innerHTML = noteHtml;
    card.append(n);
  }
  stage.append(card);
}

function drawSpriteSheetRow(ctx: Ctx, W: number, H: number, assets: VariantAssets): void {
  ctx.fillStyle = '#090D18';
  ctx.fillRect(0, 0, W, H);
  const items: { label: string; img: HTMLImageElement; bg: string }[] = [
    { label: 'стена', img: assets.wall, bg: PAL.bg },
    { label: 'дымка', img: assets.clouds[0], bg: PAL.bg },
    { label: 'средняя', img: assets.clouds[1], bg: PAL.bg },
    { label: 'густая', img: assets.clouds[2], bg: PAL.bg },
    { label: 'r4 вирус', img: assets.wallR4, bg: PAL.bg },
  ];
  const box = 56;
  const gap = (W - items.length * box) / (items.length + 1);
  ctx.font = '600 8.5px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  items.forEach((it, idx) => {
    const bx = gap + idx * (box + gap);
    const by = 6;
    ctx.fillStyle = it.bg;
    roundRectPath(ctx, bx, by, box, box, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(168,154,208,0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.drawImage(it.img, bx + 4, by + 4, box - 8, box - 8);
    ctx.fillStyle = '#B8C6DF';
    ctx.fillText(it.label, bx + box / 2, by + box + 12);
  });
}

function renderSingleVariant(assets: VariantAssets): void {
  const W = 330;
  const cell = 35; // Игровой масштаб 1:1 для экрана 360x640
  const board = W_CELLS * cell;

  addCard(
    assets.title,
    `${assets.sub} · клетка ${cell} px`,
    W,
    board + 8,
    (ctx) => {
      ctx.fillStyle = '#070B11';
      ctx.fillRect(0, 0, W, board + 8);
      drawBoard(ctx, Math.round((W - board) / 2), 4, cell, assets, 0.2, true);
    },
    assets.note,
  );

  addCard(
    `Спрайты варианта ${assets.id} (PNG с прозрачностью)`,
    'public/sprites/e0/',
    W,
    80,
    (ctx) => drawSpriteSheetRow(ctx, W, 80, assets),
  );
}

function renderCompare(a: VariantAssets, b: VariantAssets): void {
  const W = 330;
  const cell = 17; // два 9x9 поля рядом: 2 * 153 + зазор = 330
  const board = W_CELLS * cell;
  addCard(
    'Сравнение A и B — поле 9×9 (Цитоплазма)',
    'рядом: акварель vs мультяшная графика',
    W,
    board + 24,
    (ctx) => {
      ctx.fillStyle = '#070B11';
      ctx.fillRect(0, 0, W, board + 24);
      const gap = (W - 2 * board) / 3;
      ctx.font = '700 9.5px "Unbounded", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFC978';
      ctx.fillText('Вариант A (акварель)', gap + board / 2, 12);
      ctx.fillText('Вариант B (графика)', gap * 2 + board * 1.5, 12);
      drawBoard(ctx, gap, 18, cell, a, 0.2, true);
      drawBoard(ctx, gap * 2 + board, 18, cell, b, 0.2, true);
    },
  );

  for (const v of [a, b]) {
    addCard(
      `Набор спрайтов — ${v.title}`,
      v.sub,
      W,
      80,
      (ctx) => drawSpriteSheetRow(ctx, W, 80, v),
      v.note,
    );
  }
}

function renderZoom(a: VariantAssets, b: VariantAssets): void {
  document.body.classList.add('zoom-mode');
  const W = 706;
  const cell = 105; // 3x от игровых 35 px!
  const cropW = 6.3 * cell;
  const cropH = 3.1 * cell;

  for (const v of [a, b]) {
    addCard(
      `${v.title} — крупный план 3× (клетка = ${cell} px)`,
      'чистый safe слева, цифры 1/2, 3 плотности облаков и прорыв r4 с вирусом',
      W,
      cropH + 6,
      (ctx) => {
        ctx.fillStyle = '#070B11';
        ctx.fillRect(0, 0, W, cropH + 6);
        ctx.save();
        const ox = Math.round((W - cropW) / 2);
        roundRectPath(ctx, ox, 3, cropW, cropH, 10);
        ctx.clip();
        ctx.translate(ox - 2.2 * cell, 3 - 2.65 * cell);
        drawBoard(ctx, 0, 0, cell, v, 0.22, true);
        ctx.restore();
      },
      v.note,
    );
  }
}

async function boot(): Promise<void> {
  const [
    wallA, wallR4A, cA1, cA2, cA3,
    wallB, wallR4B, cB1, cB2, cB3,
  ] = await Promise.all([
    loadImg('/sprites/e0/wall-a.png'),
    loadImg('/sprites/e0/wall-r4-a.png'),
    loadImg('/sprites/e0/cloud-a-1.png'),
    loadImg('/sprites/e0/cloud-a-2.png'),
    loadImg('/sprites/e0/cloud-a-3.png'),
    loadImg('/sprites/e0/wall-b.png'),
    loadImg('/sprites/e0/wall-r4-b.png'),
    loadImg('/sprites/e0/cloud-b-1.png'),
    loadImg('/sprites/e0/cloud-b-2.png'),
    loadImg('/sprites/e0/cloud-b-3.png'),
  ]);

  const varA: VariantAssets = {
    id: 'A',
    title: 'Вариант A — Живая акварель',
    sub: 'мягкая гуашь + диффузное облако',
    note: '<span class="pro">+</span> Самый органичный вид ткани и акварельной заразы без резкой сетки. <span class="con">−</span> Меньше контраста краёв на совсем мелкой клетке.',
    wall: wallA,
    wallR4: wallR4A,
    clouds: [cA1, cA2, cA3],
  };

  const varB: VariantAssets = {
    id: 'B',
    title: 'Вариант B — Мультяшная графика',
    sub: 'чёткий контур + вихревые облака',
    note: '<span class="pro">+</span> Максимальная читаемость в 35 px и цельный стиль с амёбой (slither.io). <span class="con">−</span> Вихревые ленты чуть графичнее акварели.',
    wall: wallB,
    wallR4: wallR4B,
    clouds: [cB1, cB2, cB3],
  };

  const shot = new URLSearchParams(location.search).get('shot') ?? 'a';
  if (shot === 'a') {
    renderSingleVariant(varA);
  } else if (shot === 'b') {
    renderSingleVariant(varB);
  } else if (shot === 'compare') {
    renderCompare(varA, varB);
  } else if (shot === 'zoom') {
    renderZoom(varA, varB);
  } else {
    renderSingleVariant(varA);
    renderSingleVariant(varB);
  }
  (window as unknown as { __LAB_READY?: boolean }).__LAB_READY = true;
}

boot();
