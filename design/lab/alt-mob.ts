import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { drawBurst, drawGrumble, drawTailPop, paintRisk, type RiskTier } from '../../src/alt/art';
import { EPOCHS, type Biome, type EpochPal } from '../../src/evo/epochs';
import { EvoView } from '../../src/evo/view';

const q = new URLSearchParams(location.search);
const shot = q.get('shot') ?? 'all';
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
function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const q2 = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + q2, y);
  ctx.arcTo(x + w, y, x + w, y + h, q2);
  ctx.arcTo(x + w, y + h, x, y + h, q2);
  ctx.arcTo(x, y + h, x, y, q2);
  ctx.arcTo(x, y, x + w, y, q2);
  ctx.closePath();
}

function palOf(epoch: number, b: Biome): EpochPal {
  const ep = EPOCHS[Math.min(epoch, EPOCHS.length - 1)];
  return b.pal ? ({ ...ep.pal, ...b.pal } as EpochPal) : ep.pal;
}

function makeClosedTile(epoch: number, b: Biome, s: number, tier: RiskTier | null, variant = 0): HTMLCanvasElement {
  const pal = palOf(epoch, b);
  const cols = [pal.closed, pal.closed2, mix(pal.closed, pal.closed2, 0.5)];
  const base = cols[variant % 3];
  const cv = document.createElement('canvas');
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext('2d')!;
  const gap = Math.max(1.2, s * 0.045);
  const ox = gap;
  const oy = gap;
  const w = s - gap * 2;

  if (epoch === 0) {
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
  } else if (epoch === 1) {
    const r = w * 0.16;
    ctx.fillStyle = mix(base, '#2E2012', 0.32);
    roundRectPath(ctx, ox, oy, w, w, r);
    ctx.fill();
    ctx.fillStyle = base;
    roundRectPath(ctx, ox, oy, w, w * 0.92, r);
    ctx.fill();
  } else {
    const r = w * 0.18;
    ctx.fillStyle = mix(base, '#0A0806', 0.36);
    roundRectPath(ctx, ox, oy, w, w, r);
    ctx.fill();
    ctx.fillStyle = base;
    roundRectPath(ctx, ox, oy, w, w * 0.91, r);
    ctx.fill();
    ctx.fillStyle = mix(base, '#FFFFFF', 0.11);
    roundRectPath(ctx, ox + w * 0.08, oy + w * 0.07, w * 0.84, w * 0.22, r * 0.6);
    ctx.fill();
  }

  if (tier) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    paintRisk(ctx, s, tier, epoch);
    ctx.restore();
  }
  return cv;
}

function drawOpenCell(ctx: CanvasRenderingContext2D, epoch: number, b: Biome, x: number, y: number, s: number, num = 0): void {
  const pal = palOf(epoch, b);
  ctx.fillStyle = pal.open;
  ctx.fillRect(x, y, s, s);
  ctx.strokeStyle = rgba(pal.line, 0.34);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
  if (num > 0) {
    const fs = Math.max(9, Math.round(s * 0.48));
    ctx.font = `800 ${fs}px "Unbounded", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = 0.58;
    ctx.fillStyle = pal.num[num];
    ctx.fillText(String(num), x + s * 0.5, y + s * 0.53);
    ctx.globalAlpha = 1;
  }
}

function addCard(title: string, sub: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): void {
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
  stage.append(card);
}

// ---------------- 1. Мобы всех эпох (0..8) на поле 3×3 (вокруг трава с цифрами) ----------------
function renderAllEpochs3x3(): void {
  const W = 328;
  const gridS = 98;
  const c = 32;
  const gapX = (W - 3 * gridS) / 4;
  const rowH = gridS + 20;
  const H = 10 + 3 * rowH;

  addCard('Мобы всех эпох (0–8) на поле 3×3', 'трава с цифрами вокруг, ворчание (wrap=0)', W, H, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, H);
    const view = new EvoView(ctx.canvas);

    for (let ep = 0; ep < 9; ep++) {
      const col = ep % 3;
      const row = Math.floor(ep / 3);
      const gx = gapX + col * (gridS + gapX);
      const gy = 8 + row * rowH;
      const b = ep === 1 ? EPOCHS[1].biomes[1] : EPOCHS[ep].biomes[0];
      const pal = palOf(ep, b);

      ctx.save();
      roundRectPath(ctx, gx, gy, gridS, gridS, 6);
      ctx.clip();
      ctx.fillStyle = pal.bg;
      ctx.fillRect(gx, gy, gridS, gridS);

      const nums = [
        [1, 1, 1],
        [1, 0, 2],
        [1, 2, 1],
      ];
      for (let cy = 0; cy < 3; cy++) {
        for (let cx = 0; cx < 3; cx++) {
          const px = gx + 1 + cx * c;
          const py = gy + 1 + cy * c;
          if (cx === 1 && cy === 1) {
            const tile = makeClosedTile(ep, b, c * 2, 'r4', ep);
            ctx.drawImage(tile, px, py, c, c);
          } else {
            drawOpenCell(ctx, ep, b, px, py, c, nums[cy][cx]);
          }
        }
      }

      drawGrumble({
        ctx,
        x: gx + 1 + c * 1.5,
        y: gy + 1 + c * 1.5,
        c,
        now: 1480,
        age: 680,
        seed: ep + 2,
        epoch: ep,
        reduce: false,
        mine: (mx, my, angry) => view.drawMine(ep, mx, my, c, 1480, angry),
        wrap: 0,
        wallColor: pal.closed,
      });
      ctx.restore();

      ctx.font = '600 8.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#AFC4D8';
      ctx.fillText(`${ep}: ${EPOCHS[ep].mineName}`, gx + gridS / 2, gy + gridS + 11);
    }
  });
}

// ---------------- 2. Появление (100 / 250 / 350 / 600 мс) + wrap (0 / 0.5 / 1) + группа из 3 ----------------
function renderStatesAndGroup(): void {
  const W = 328;

  // Появление: 100 / 250 / 350 / 600 мс (эпохи 0, 1, 2).
  const ages = [100, 250, 350, 600];
  const eCell = 42;
  const ePadX = (W - 42 - 4 * eCell) / 4;
  const eRowH = 54;
  const eH = 18 + 3 * eRowH;

  addCard('Появление моба из плитки', 'age = 100 / 250 / 350 / 600 мс (эпохи 0, 1, 2)', W, eH, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, eH);
    const view = new EvoView(ctx.canvas);

    ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ages.forEach((a, i) => {
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`${a} мс`, 40 + i * (eCell + ePadX) + eCell / 2, 11);
    });

    [0, 1, 2].forEach((ep, r) => {
      const b = ep === 1 ? EPOCHS[1].biomes[1] : EPOCHS[ep].biomes[0];
      const pal = palOf(ep, b);
      const y = 18 + r * eRowH;
      ctx.font = '600 8.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#AFC4D8';
      ctx.fillText(`Эп.${ep}`, 4, y + eCell / 2 + 4);

      ages.forEach((age, i) => {
        const x = 40 + i * (eCell + ePadX);
        const tile = makeClosedTile(ep, b, eCell * 2, 'r4', r + i);
        ctx.drawImage(tile, x, y + 6, eCell, eCell);
        drawGrumble({
          ctx,
          x: x + eCell / 2,
          y: y + 6 + eCell / 2,
          c: eCell,
          now: 900 + age,
          age,
          seed: ep * 7 + 3,
          epoch: ep,
          reduce: false,
          mine: (mx, my, angry) => view.drawMine(ep, mx, my, eCell, 900 + age, angry),
          wrap: 0,
          wallColor: pal.closed,
        });
      });
    });
  });

  // wrap = 0 / 0.5 / 1 (ворчание -> паника) для эпох 0, 1, 2.
  const wraps = [0, 0.5, 1];
  const wCell = 44;
  const wPadX = (W - 44 - 3 * wCell) / 3;
  const wRowH = 54;
  const wH = 18 + 3 * wRowH;

  addCard('Переход от ворчания к панике', 'wrap = 0 / 0.5 / 1 (эпохи 0, 1, 2)', W, wH, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, wH);
    const view = new EvoView(ctx.canvas);

    ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    wraps.forEach((wv, i) => {
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`wrap = ${wv}`, 44 + i * (wCell + wPadX) + wCell / 2, 11);
    });

    [0, 1, 2].forEach((ep, r) => {
      const b = ep === 1 ? EPOCHS[1].biomes[1] : EPOCHS[ep].biomes[0];
      const pal = palOf(ep, b);
      const y = 18 + r * wRowH;
      ctx.font = '600 8.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#AFC4D8';
      ctx.fillText(`Эп.${ep}`, 4, y + wCell / 2 + 4);

      wraps.forEach((wv, i) => {
        const x = 44 + i * (wCell + wPadX);
        const tile = makeClosedTile(ep, b, wCell * 2, 'r4', r + i);
        ctx.drawImage(tile, x, y + 6, wCell, wCell);
        drawGrumble({
          ctx,
          x: x + wCell / 2,
          y: y + 6 + wCell / 2,
          c: wCell,
          now: 1480,
          age: 680,
          seed: ep * 5 + 1,
          epoch: ep,
          reduce: false,
          mine: (mx, my, angry) => view.drawMine(ep, mx, my, wCell, 1480, angry),
          wrap: wv,
          wallColor: pal.closed,
        });
      });
    });
  });

  // Группа из трёх мобов рядом (проверка габаритов и пересечений).
  const gC = 38;
  const gCols = 6;
  const gRows = 3;
  const gW = gCols * gC;
  const gH = gRows * gC + 10;
  addCard('Группа из трёх мобов рядом', 'проверка границ (~0.25 клетки), эпоха 1 и 2', W, gH, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, gH);
    const view = new EvoView(ctx.canvas);
    const ox = (W - gW) / 2;
    const oy = 5;
    const ep = 1;
    const b = EPOCHS[1].biomes[1];
    const pal = palOf(ep, b);

    const mines = new Set(['1,1', '2,1', '2,2']);
    const counts = [
      [1, 2, 2, 1, 0, 0],
      [1, 0, 0, 2, 0, 0],
      [1, 3, 0, 2, 1, 0],
    ];
    for (let r = 0; r < gRows; r++) {
      for (let col = 0; col < gCols; col++) {
        const px = ox + col * gC;
        const py = oy + r * gC;
        if (mines.has(`${col},${r}`)) {
          const tile = makeClosedTile(ep, b, gC * 2, 'r4', r + col);
          ctx.drawImage(tile, px, py, gC, gC);
        } else {
          drawOpenCell(ctx, ep, b, px, py, gC, counts[r][col]);
        }
      }
    }

    const group: [number, number, number][] = [
      [1, 1, 0],
      [2, 1, 0.5],
      [2, 2, 1],
    ];
    for (const [col, r, wv] of group) {
      drawGrumble({
        ctx,
        x: ox + (col + 0.5) * gC,
        y: oy + (r + 0.5) * gC,
        c: gC,
        now: 1480,
        age: 720,
        seed: col * 11 + r,
        epoch: ep,
        reduce: false,
        mine: (mx, my, angry) => view.drawMine(ep, mx, my, gC, 1480, angry),
        wrap: wv,
        wallColor: pal.closed,
      });
    }
  });
}

// ---------------- 3. drawBurst и drawTailPop при t = 0.1 / 0.25 / 0.4 / 0.6 / 0.85 ----------------
function renderBurstAndTailPop(): void {
  const W = 328;
  const ts = [0.1, 0.25, 0.4, 0.6, 0.85];
  const colW = (W - 36) / 5;
  const cellS = 54;
  const c = 30;
  const burstRows = [
    { label: 'Эп.0', ep: 0, reduce: false },
    { label: 'Эп.1', ep: 1, reduce: false },
    { label: 'Эп.2', ep: 2, reduce: false },
    { label: 'red.', ep: 1, reduce: true },
  ];
  const bH = 18 + burstRows.length * cellS;

  addCard('drawBurst — взрывается сам моб', 't = 0.1 / 0.25 / 0.4 / 0.6 / 0.85', W, bH, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, bH);
    const view = new EvoView(ctx.canvas);
    ctx.font = '700 8px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ts.forEach((tv, i) => {
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`t=${tv}`, 36 + colW * (i + 0.5), 11);
    });

    burstRows.forEach((row, r) => {
      const y0 = 18 + r * cellS;
      const b = row.ep === 1 ? EPOCHS[1].biomes[1] : EPOCHS[row.ep].biomes[0];
      const pal = palOf(row.ep, b);
      ctx.fillStyle = '#AFC4D8';
      ctx.textAlign = 'left';
      ctx.fillText(row.label, 4, y0 + cellS * 0.5 + 3);
      ts.forEach((tv, i) => {
        const rx = 36 + i * colW;
        ctx.fillStyle = pal.open;
        ctx.fillRect(rx + 1.5, y0 + 1.5, colW - 3, cellS - 3);
        drawBurst({
          ctx,
          x: rx + colW * 0.5,
          y: y0 + cellS * 0.5,
          c,
          t: tv,
          seed: row.ep * 13 + 5,
          epoch: row.ep,
          color: pal.mine,
          reduce: row.reduce,
          mine: (mx, my, angry) => view.drawMine(row.ep, mx, my, c, 1200, angry),
        });
      });
    });
  });

  // drawTailPop.
  const tailRows = [
    { label: 'амёба', ep: 0, color: EPOCHS[0].pal.body, bg: EPOCHS[0].pal.open, reduce: false },
    { label: 'фуга/сом', ep: 1, color: EPOCHS[1].pal.body, bg: EPOCHS[1].pal.open, reduce: false },
    { label: 'ящер', ep: 2, color: EPOCHS[2].pal.body, bg: EPOCHS[2].pal.open, reduce: false },
    { label: 'цифра', ep: 6, color: EPOCHS[6].pal.body, bg: EPOCHS[6].pal.open, reduce: false },
  ];
  const tCell = 46;
  const tH = 18 + tailRows.length * tCell;

  addCard('drawTailPop — укорочение хвоста', 't = 0.1 / 0.25 / 0.4 / 0.6 / 0.85 (без красного)', W, tH, (ctx) => {
    ctx.fillStyle = '#070B11';
    ctx.fillRect(0, 0, W, tH);
    ctx.font = '700 8px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ts.forEach((tv, i) => {
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`t=${tv}`, 42 + ((W - 42) / 5) * (i + 0.5), 11);
    });

    const cw = (W - 42) / 5;
    tailRows.forEach((row, r) => {
      const y0 = 18 + r * tCell;
      ctx.fillStyle = '#AFC4D8';
      ctx.textAlign = 'left';
      ctx.fillText(row.label, 3, y0 + tCell * 0.5 + 3);
      ts.forEach((tv, i) => {
        const rx = 42 + i * cw;
        ctx.fillStyle = row.bg;
        ctx.fillRect(rx + 1.5, y0 + 1.5, cw - 3, tCell - 3);
        drawTailPop({
          ctx,
          x: rx + cw * 0.5,
          y: y0 + tCell * 0.5,
          c: 28,
          t: tv,
          seed: r * 17 + 3,
          epoch: row.ep,
          color: row.color,
          reduce: row.reduce,
        });
      });
    });
  });
}

if (shot === 'epochs') {
  renderAllEpochs3x3();
} else if (shot === 'states') {
  renderStatesAndGroup();
} else if (shot === 'fx') {
  renderBurstAndTailPop();
} else {
  renderAllEpochs3x3();
  renderStatesAndGroup();
  renderBurstAndTailPop();
}
