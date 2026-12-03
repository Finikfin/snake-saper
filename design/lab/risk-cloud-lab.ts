// Лабораторная страница раздела 10:
// Показывает 3 варианта пятна заразы на поле 9×9 с цифрами, светлой зоной у нуля и одной r4,
// кадр с амёбой рядом, все 3 биома эпохи 0, а также крупный план в 3× увеличении.
import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import type { RiskTier } from '../../src/alt/art';
import { EPOCHS, type Biome, type EpochPal } from '../../src/evo/epochs';
import { drawAmoeba } from '../../src/evo/view';
import { paintRiskFieldA, paintRiskFieldB, paintRiskFieldC } from './risk-cloud';

type Ctx = CanvasRenderingContext2D;
type FieldFn = typeof paintRiskFieldA;

const stage = document.getElementById('stage')!;

function hexToRgb(h: string): [number, number, number] {
  const v = parseInt(h.replace('#', ''), 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const hex = (i: number) => Math.max(0, Math.min(255, Math.round(A[i] + (B[i] - A[i]) * t))).toString(16).padStart(2, '0');
  return `#${hex(0)}${hex(1)}${hex(2)}`;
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
function palOf(b: Biome): EpochPal {
  const ep = EPOCHS[0];
  return b.pal ? ({ ...ep.pal, ...b.pal } as EpochPal) : ep.pal;
}
function hashTile(x: number, y: number): number {
  const v = Math.sin(x * 91.3 + y * 217.9 + 40) * 43758.5453;
  return v - Math.floor(v);
}

// ============================================================================
// ПОЛЕ 9×9: ЧЕСТНАЯ САПЁРНАЯ СИТУАЦИЯ С ЗОНОЙ У НУЛЯ, ЦИФРАМИ И ОДНОЙ R4
// ============================================================================

const W_CELLS = 9;
const H_CELLS = 9;

// 7 мин, которые порождают все цифры и ступени риска.
const MINES = new Set([
  '3,0',
  '6,1',
  '7,2',
  '7,4',
  '4,4', // <- r4 (однозначно выведена по цифрам вокруг)
  '6,6',
  '8,7',
]);

// Открытые клетки (светлая зона нуля внизу слева + открытый фронт с цифрами).
const OPEN = new Set([
  // Нулевая светлая зона
  '0,4', '1,4', '2,4',
  '0,5', '1,5', '2,5',
  '0,6', '1,6', '2,6', '3,6', '4,6',
  '0,7', '1,7', '2,7', '3,7', '4,7',
  '0,8', '1,8', '2,8', '3,8', '4,8',
  // Цифры на границе и прорыв к минам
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

  // Проверяем всех открытых соседей: если рядом есть 0 -> safe.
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
    // Глубина: левый верх около (0..2,0..2) разреженный (d0), ближе к (3,0) -> d1, справа -> d2.
    if (x <= 1 && y <= 2) return 'd0';
    if (x <= 5 && y <= 2) return 'd1';
    if (x >= 6 && y <= 5) return 'd2';
    if (x >= 7 && y >= 6) return 'd2';
    return 'd1';
  }

  if (openNeighbors.some((o) => o.num === 0)) return 'safe';

  // Как в src/alt/risk.ts: отношение цифры к числу закрытых соседей.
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

// ============================================================================
// ОТРИСОВКА РЕАЛЬНОГО ПОЛЯ ЭПОХИ 0 (КАК В EvoView)
// ============================================================================

function drawEpoch0TileClosed(ctx: Ctx, pal: EpochPal, b: Biome, px: number, py: number, s: number, v: number): void {
  const cols = [pal.closed, pal.closed2, mix(pal.closed, pal.closed2, 0.5)];
  const base = cols[v % 3];
  const gap = Math.max(1.2, s * 0.045);
  const ox = px + gap;
  const oy = py + gap;
  const w = s - gap * 2;
  const r = w * 0.28;

  ctx.fillStyle = mix(base, '#120824', 0.32);
  roundRectPath(ctx, ox, oy, w, w, r);
  ctx.fill();

  ctx.fillStyle = base;
  roundRectPath(ctx, ox, oy, w, w * 0.92, r);
  ctx.fill();

  ctx.fillStyle = mix(base, '#FFFFFF', 0.16);
  roundRectPath(ctx, ox + w * 0.1, oy + w * 0.08, w * 0.8, w * 0.44, r * 0.7);
  ctx.fill();

  ctx.fillStyle = b.id === 'acid' ? 'rgba(175,245,70,0.34)' : 'rgba(255,255,255,0.16)';
  for (let k = 0; k < 3; k++) {
    const dx = ox + w * (0.26 + ((k * 29 + v * 17) % 48) / 100);
    const dy = oy + w * (0.30 + ((k * 43 + v * 23) % 46) / 100);
    ctx.beginPath();
    ctx.arc(dx, dy, Math.max(1.1, w * (k === 0 ? 0.075 : 0.045)), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEpoch0TileOpen(ctx: Ctx, pal: EpochPal, b: Biome, px: number, py: number, s: number): void {
  ctx.fillStyle = pal.open;
  ctx.fillRect(px, py, s + 0.4, s + 0.4);
  ctx.strokeStyle = rgba(pal.line, 0.28);
  ctx.lineWidth = Math.max(1, s * 0.02);
  ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
  ctx.fillStyle = b.id === 'acid' ? 'rgba(155,220,60,0.08)' : 'rgba(220,235,255,0.07)';
  ctx.beginPath();
  ctx.arc(px + s * 0.28, py + s * 0.32, s * 0.055, 0, Math.PI * 2);
  ctx.arc(px + s * 0.72, py + s * 0.68, s * 0.038, 0, Math.PI * 2);
  ctx.fill();
}

function drawBoard(
  ctx: Ctx,
  ox: number,
  oy: number,
  cell: number,
  b: Biome,
  paintFn: FieldFn,
  t: number,
  reduce: boolean,
  withAmoeba: boolean,
): void {
  const pal = palOf(b);
  const fw = W_CELLS * cell;
  const fh = H_CELLS * cell;

  ctx.save();
  ctx.translate(ox, oy);
  roundRectPath(ctx, 0, 0, fw, fh, Math.max(4, cell * 0.16));
  ctx.clip();

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, fw, fh);

  // 1. Базовый слой клеток (открытая плазма и закрытая ткань).
  for (let y = 0; y < H_CELLS; y++) {
    for (let x = 0; x < W_CELLS; x++) {
      const px = x * cell;
      const py = y * cell;
      if (OPEN.has(`${x},${y}`)) {
        drawEpoch0TileOpen(ctx, pal, b, px, py, cell);
      } else {
        const v = Math.floor(hashTile(x, y) * 3);
        drawEpoch0TileClosed(ctx, pal, b, px, py, cell, v);
      }
    }
  }

  // 2. Единый слой облака заразы поверх всего поля.
  paintFn(ctx, W_CELLS, H_CELLS, cell, tierAt, t, 0, reduce);

  // 3. Амёба рядом с облаком заразы и прорывом r4 (если включена).
  if (withAmoeba) {
    const pts = [
      { x: 3.5, y: 5.5 }, // голова прямо перед (4,4) r4!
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
      pal,
      emotion: 'scared',
      look: b.id === 'membrane' ? 'membrane' : b.id === 'acid' ? 'acid' : 'base',
      reduceMotion: reduce,
    });
  }

  // 4. Цифры (всё ещё должны читаться за <0.5 с; под змейкой не рисуются).
  const fs = Math.max(9, Math.round(cell * 0.5));
  ctx.font = `800 ${fs}px "Unbounded", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let y = 0; y < H_CELLS; y++) {
    for (let x = 0; x < W_CELLS; x++) {
      if (!OPEN.has(`${x},${y}`)) continue;
      if (withAmoeba && ((x === 3 && y === 5) || (x === 2 && y === 5) || (x === 1 && y >= 5 && y <= 7))) continue;
      const num = countMinesAround(x, y);
      if (num <= 0) continue;
      ctx.fillStyle = pal.num[num];
      ctx.fillText(String(num), (x + 0.5) * cell, (y + 0.52) * cell);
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

// ============================================================================
// ЭКРАНЫ ЛАБОРАТОРИИ
// ============================================================================

const VARIANTS: {
  id: string;
  title: string;
  sub: string;
  fn: FieldFn;
  note: string;
}[] = [
  {
    id: 'A',
    title: 'Вариант A — Акварельная капля',
    sub: 'диффузия без ступеней',
    fn: paintRiskFieldA,
    note: '<span class="pro">+</span> Самый мягкий и органичный край, сетка не читается вообще. <span class="con">−</span> Тонкая разница между соседними d0/r1.',
  },
  {
    id: 'B',
    title: 'Вариант B — Слоистая дымка',
    sub: 'плавные векторные изолинии',
    fn: paintRiskFieldB,
    note: '<span class="pro">+</span> Сразу видна глубина угрозы (1–3 слоя) и идеально чётко в зуме. <span class="con">−</span> Контуры чуть графичнее, чем «краска в воде».',
  },
  {
    id: 'C',
    title: 'Вариант C — Споровая взвесь',
    sub: 'дымка + облако живых капель',
    fn: paintRiskFieldC,
    note: '<span class="pro">+</span> Явно видно живую заразу-взвесь и не сереет на зелёном. <span class="con">−</span> Плотнее визуально рядом с границей.',
  },
];

function renderOverview(): void {
  const b = EPOCHS[0].biomes[0]; // Цитоплазма
  const W = 330;
  const cell = 15; // 9*15 = 135 px -> все 3 поля + плюсы/минусы свободно входят в 360x640!
  const board = W_CELLS * cell;

  for (const v of VARIANTS) {
    const H = board + 4;
    addCard(
      v.title,
      v.sub,
      W,
      H,
      (ctx) => {
        ctx.fillStyle = '#070B11';
        ctx.fillRect(0, 0, W, H);
        drawBoard(ctx, 12, 2, cell, b, v.fn, 0.18, false, false);
        drawBoard(ctx, 183, 2, cell, EPOCHS[0].biomes[1], v.fn, 0.18, false, false);
      },
      v.note,
    );
  }
}

function renderAmoebaAndBiomes(): void {
  const W = 330;
  const cell = 35; // реальный телефонный размер клетки (9*35 = 315 px)
  const board = W_CELLS * cell;

  // 1. Реальный игровой масштаб 1:1 с амёбой у прорыва r4 и светлой зоной нуля.
  addCard(
    'Игровой масштаб (35 px) + амёба у r4',
    'Цитоплазма · Вариант A · светлая зона и цифры',
    W,
    board + 8,
    (ctx) => {
      ctx.fillStyle = '#070B11';
      ctx.fillRect(0, 0, W, board + 8);
      drawBoard(ctx, Math.round((W - board) / 2), 4, cell, EPOCHS[0].biomes[0], paintRiskFieldA, 0.22, false, true);
    },
  );

  // 2. Проверка всех трёх биомов эпохи 0 (Цитоплазма, Мембраны, Кислотное пятно) и reduce=true.
  const miniCell = 11.2; // 9*11.2 = 100.8 px, 3 штуки в ряд = 330 px
  const mBoard = W_CELLS * miniCell;
  const mH = mBoard + 20;
  addCard(
    'Все биомы эпохи 0 (без грязи на зелёном)',
    'Цитоплазма | Мембраны | Кислота (reduce)',
    W,
    mH,
    (ctx) => {
      ctx.fillStyle = '#070B11';
      ctx.fillRect(0, 0, W, mH);
      const gap = (W - 3 * mBoard) / 4;
      const items: { b: Biome; label: string; fn: FieldFn; reduce: boolean }[] = [
        { b: EPOCHS[0].biomes[0], label: 'Цитоплазма (A)', fn: paintRiskFieldA, reduce: false },
        { b: EPOCHS[0].biomes[1], label: 'Мембраны (B)', fn: paintRiskFieldB, reduce: false },
        { b: EPOCHS[0].biomes[2], label: 'Кислота (C, red.)', fn: paintRiskFieldC, reduce: true },
      ];
      ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      items.forEach((it, idx) => {
        const bx = gap + idx * (mBoard + gap);
        ctx.fillStyle = '#B4C7DB';
        ctx.fillText(it.label, bx + mBoard / 2, 11);
        drawBoard(ctx, bx, 16, miniCell, it.b, it.fn, 0.35, it.reduce, false);
      });
    },
  );
}

function renderZoomClouds(): void {
  document.body.classList.add('zoom-mode');
  const b = EPOCHS[0].biomes[0];
  const W = 706;
  const cell = 105; // 3× от 35 px! Показываем срез 6×3 клеток (район цифр, safe, r1..r3, r4, d2).
  const cropW = 6.3 * cell; // ~661 px
  const cropH = 3.2 * cell; // ~336 px

  for (const v of VARIANTS) {
    addCard(
      `${v.title} — крупный план 3× (cell = ${cell} px)`,
      'край у нуля (safe), цифры 1/2, дымка r1–r3 и прорыв r4',
      W,
      cropH + 6,
      (ctx) => {
        ctx.fillStyle = '#070B11';
        ctx.fillRect(0, 0, W, cropH + 6);
        ctx.save();
        const ox = Math.round((W - cropW) / 2);
        roundRectPath(ctx, ox, 3, cropW, cropH, 10);
        ctx.clip();
        // Сдвигаем поле так, чтобы в кадре были клетки x ∈ [2.2..8.5], y ∈ [2.6..5.8].
        ctx.translate(ox - 2.2 * cell, 3 - 2.6 * cell);
        drawBoard(ctx, 0, 0, cell, b, v.fn, 0.25, false, true);
        ctx.restore();
      },
    );
  }
}

function renderZoomR4Frames(): void {
  document.body.classList.add('zoom-mode');
  const W = 706;
  const cell = 105; // 3× увеличение
  const ts = [0.0, 0.25, 0.5, 0.75];
  const box = 158;
  const gap = (W - 4 * box) / 5;
  const H = box + 24;

  // 1. Кадры шевеления r4 в трещине + окружающее облако при 3× зуме.
  addCard(
    'Клетка r4 (мина точно есть) — 3× зум, 4 фазы шевеления',
    'надорванная ткань и движение в трещине при t = 0 / 0.25 / 0.5 / 0.75',
    W,
    H,
    (ctx) => {
      ctx.fillStyle = '#070B11';
      ctx.fillRect(0, 0, W, H);
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ts.forEach((tv, i) => {
        const bx = gap + i * (box + gap);
        const by = 20;
        ctx.fillStyle = '#B4C7DB';
        ctx.fillText(`t = ${tv.toFixed(2)}`, bx + box / 2, 13);
        ctx.save();
        roundRectPath(ctx, bx, by, box, box, 8);
        ctx.clip();
        // Центрируем на (4.5, 4.5) — клетке r4.
        ctx.translate(bx + box * 0.5 - 4.5 * cell, by + box * 0.5 - 4.5 * cell);
        drawBoard(ctx, 0, 0, cell, EPOCHS[0].biomes[0], paintRiskFieldA, tv, false, false);
        ctx.restore();
      });
    },
  );

  // 2. Дыхание облака и дрейф спор при 3× зуме на биоме «Кислотное пятно» и «Мембраны».
  const bBox = 216;
  const bGap = (W - 3 * bBox) / 4;
  const H2 = bBox + 24;
  addCard(
    'Проверка краёв на всех биомах — 3× зум',
    'Цитоплазма (A) | Мембраны (B) | Кислотное пятно (C)',
    W,
    H2,
    (ctx) => {
      ctx.fillStyle = '#070B11';
      ctx.fillRect(0, 0, W, H2);
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      const items = [
        { b: EPOCHS[0].biomes[0], label: 'Цитоплазма (A)', fn: paintRiskFieldA },
        { b: EPOCHS[0].biomes[1], label: 'Мембраны (B)', fn: paintRiskFieldB },
        { b: EPOCHS[0].biomes[2], label: 'Кислотное пятно (C)', fn: paintRiskFieldC },
      ];
      items.forEach((it, i) => {
        const bx = bGap + i * (bBox + bGap);
        const by = 20;
        ctx.fillStyle = '#B4C7DB';
        ctx.fillText(it.label, bx + bBox / 2, 13);
        ctx.save();
        roundRectPath(ctx, bx, by, bBox, bBox, 8);
        ctx.clip();
        // Показываем границу между safe (5,6), цифрами (3,5 / 4,5 / 5,5) и r4 (4,4) + r3 (5,4).
        ctx.translate(bx + bBox * 0.5 - 4.8 * cell, by + bBox * 0.5 - 4.9 * cell);
        drawBoard(ctx, 0, 0, cell, it.b, it.fn, 0.3, false, false);
        ctx.restore();
      });
    },
  );
}

const q = new URLSearchParams(location.search);
const shot = q.get('shot') ?? 'all';
if (shot === 'overview') {
  renderOverview();
} else if (shot === 'amoeba') {
  renderAmoebaAndBiomes();
} else if (shot === 'zoom-clouds') {
  renderZoomClouds();
} else if (shot === 'zoom-r4') {
  renderZoomR4Frames();
} else {
  renderOverview();
  renderAmoebaAndBiomes();
}
