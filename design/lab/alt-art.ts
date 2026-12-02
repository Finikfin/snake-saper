import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import {
  drawBerry,
  drawBite,
  drawBurst,
  drawDust,
  drawGrumble,
  paintRisk,
  RISK_TIERS,
  type RiskTier,
} from '../../src/alt/art';
import { EPOCHS, type Biome, type EpochPal } from '../../src/evo/epochs';
import { drawAmoeba, drawGladeIcon, drawLizard, EvoView } from '../../src/evo/view';
import { drawCreature } from '../../src/render/creatures';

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

/** Рисует закрытую плитку эпохи как в EvoView.closedSprite + опциональный paintRisk. */
function makeClosedTile(epoch: number, b: Biome, s: number, tier: RiskTier | null, variant = 0): HTMLCanvasElement {
  const pal = palOf(epoch, b);
  const cols = [pal.closed, pal.closed2, mix(pal.closed, pal.closed2, 0.5)];
  const base = cols[variant % 3];
  const cv = document.createElement('canvas');
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext('2d')!;
  const gap = Math.max(1.5, s * 0.045);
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
    ctx.fillStyle = b.id === 'acid' ? 'rgba(175,245,70,0.34)' : 'rgba(255,255,255,0.16)';
    for (let k = 0; k < 3; k++) {
      const px = ox + w * (0.26 + ((k * 29 + variant * 17) % 48) / 100);
      const py = oy + w * (0.30 + ((k * 43 + variant * 23) % 46) / 100);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1.2, w * (k === 0 ? 0.075 : 0.045)), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (epoch === 1) {
    const r = w * 0.16;
    ctx.fillStyle = mix(base, '#2E2012', 0.32);
    roundRectPath(ctx, ox, oy, w, w, r);
    ctx.fill();
    ctx.fillStyle = base;
    roundRectPath(ctx, ox, oy, w, w * 0.92, r);
    ctx.fill();
    ctx.fillStyle = b.id === 'trench' ? 'rgba(170,185,205,0.08)' : 'rgba(255,248,230,0.12)';
    for (let k = 0; k < 5; k++) {
      const px = ox + w * (0.18 + ((k * 37 + variant * 13) % 64) / 100);
      const py = oy + w * (0.2 + ((k * 53 + variant * 29) % 58) / 100);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0.8, w * 0.026), 0, Math.PI * 2);
      ctx.fill();
    }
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
    ctx.fillStyle = rgba(mix(base, '#000000', 0.45), 0.24);
    for (let k = 0; k < 3; k++) {
      const px = ox + w * (0.24 + ((k * 31 + variant * 19) % 52) / 100);
      const py = oy + w * (0.34 + ((k * 47 + variant * 23) % 44) / 100);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0.9, w * (k === 0 ? 0.036 : 0.024)), 0, Math.PI * 2);
      ctx.fill();
    }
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
  ctx.strokeStyle = rgba(pal.line, 0.32);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
  if (num > 0) {
    const fs = Math.max(10, Math.round(s * 0.5));
    ctx.font = `800 ${fs}px "Unbounded", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.num[num];
    ctx.fillText(String(num), x + s * 0.5, y + s * 0.52);
  }
}

function addCard(title: string, sub: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, gray = false): void {
  const card = document.createElement('div');
  card.className = 'card';
  const hdr = document.createElement('div');
  hdr.className = 'hdr';
  hdr.innerHTML = `<strong>${title}</strong><span>${sub}</span>`;
  const cv = document.createElement('canvas');
  const dpr = 2;
  cv.width = w * dpr;
  cv.height = h * dpr;
  if (gray) cv.className = 'gray';
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  draw(ctx);
  card.append(hdr, cv);
  stage.append(card);
}

// ---------------- 1. paintRisk на всех биомах эпох 0–2 + ч/б проверка ----------------
function renderRiskSection(grayOnly = false): void {
  const cols = RISK_TIERS.length + 2; // open+num, plain, safe, r1..r4, d0..d2
  const W = 328;
  const s = Math.floor(W / cols); // 32 px
  const biomes: { epoch: number; b: Biome; label: string }[] = [
    { epoch: 0, b: EPOCHS[0].biomes[0], label: '0:Сир' },
    { epoch: 0, b: EPOCHS[0].biomes[1], label: '0:Фиол' },
    { epoch: 0, b: EPOCHS[0].biomes[2], label: '0:Кисл' },
    { epoch: 1, b: EPOCHS[1].biomes[0], label: '1:Отм' },
    { epoch: 1, b: EPOCHS[1].biomes[1], label: '1:Пес' },
    { epoch: 1, b: EPOCHS[1].biomes[2], label: '1:Впад' },
    { epoch: 2, b: EPOCHS[2].biomes[0], label: '2:Троп' },
    { epoch: 2, b: EPOCHS[2].biomes[1], label: '2:Пеп' },
    { epoch: 2, b: EPOCHS[2].biomes[2], label: '2:Топь' },
  ];

  const rows = grayOnly ? [biomes[0], biomes[2], biomes[3], biomes[5], biomes[6]] : biomes;
  const topPad = 16;
  const rowH = s + 4;
  const H = topPad + rows.length * rowH + 4;

  addCard(
    grayOnly ? 'paintRisk — ч/б (только форма)' : 'paintRisk — все биомы 0–2',
    'трава | пусто | safe | r1..r4 | d0..d2',
    W,
    H,
    (ctx) => {
      ctx.fillStyle = '#070B11';
      ctx.fillRect(0, 0, W, H);
      const labels = ['1/2', '—', ...RISK_TIERS];
      ctx.font = '700 8px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#B4C7DB';
      for (let i = 0; i < labels.length; i++) {
        ctx.fillText(labels[i], i * s + s / 2, 10);
      }
      rows.forEach((row, rIdx) => {
        const y = topPad + rIdx * rowH;
        const pal = palOf(row.epoch, row.b);
        ctx.fillStyle = pal.bg;
        ctx.fillRect(0, y, cols * s, s);
        drawOpenCell(ctx, row.epoch, row.b, 0, y, s, (rIdx % 4) + 1);
        const plainTile = makeClosedTile(row.epoch, row.b, s * 2, null, rIdx);
        ctx.drawImage(plainTile, s, y, s, s);
        RISK_TIERS.forEach((tier, tIdx) => {
          const tile = makeClosedTile(row.epoch, row.b, s * 2, tier, rIdx + tIdx);
          ctx.drawImage(tile, (tIdx + 2) * s, y, s, s);
        });
      });
    },
    grayOnly,
  );
}

// ---------------- 2. drawBerry + сравнение с сундуком/миной ----------------
function renderBerrySection(): void {
  const W = 328;
  const c = 42;
  const H = 186;
  addCard('drawBerry — рождение, покой, поедание', 'светлая/тёмная трава vs сундук/мина', W, H, (ctx) => {
    ctx.fillStyle = '#080E15';
    ctx.fillRect(0, 0, W, H);

    // Ряд 1: кадры born / idle / eaten на тёмной траве (эпоха 2 canopy).
    const frames = [
      { label: 'born 0.3', born: 0.3, eaten: 0 },
      { label: 'born 0.65', born: 0.65, eaten: 0 },
      { label: 'idle', born: 1, eaten: 0 },
      { label: 'eat 0.35', born: 1, eaten: 0.35 },
      { label: 'eat 0.72', born: 1, eaten: 0.72 },
    ];
    const gapX = (W - frames.length * c) / (frames.length + 1);
    ctx.font = '600 8.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    frames.forEach((f, i) => {
      const x = gapX + i * (c + gapX);
      const y = 14;
      drawOpenCell(ctx, 2, EPOCHS[2].biomes[0], x, y, c, 0);
      drawBerry({ ctx, x: x + c / 2, y: y + c / 2, c, now: 1200, born: f.born, eaten: f.eaten, seed: i + 1, epoch: 2, reduce: false });
      ctx.fillStyle = '#AFC4D8';
      ctx.fillText(f.label, x + c / 2, y + c + 11);
    });

    // Ряд 2: разные типы травы + сравнение с сундуком и минами.
    const row2Y = 86;
    const items: { label: string; epoch: number; b: Biome; draw: (cx: number, cy: number) => void }[] = [
      {
        label: 'отмель',
        epoch: 1,
        b: EPOCHS[1].biomes[0],
        draw: (cx, cy) => drawBerry({ ctx, x: cx, y: cy, c, now: 900, born: 1, eaten: 0, seed: 2, epoch: 1, reduce: false }),
      },
      {
        label: 'цитопл.',
        epoch: 0,
        b: EPOCHS[0].biomes[0],
        draw: (cx, cy) => drawBerry({ ctx, x: cx, y: cy, c, now: 1400, born: 1, eaten: 0, seed: 4, epoch: 0, reduce: false }),
      },
      {
        label: 'впадина',
        epoch: 1,
        b: EPOCHS[1].biomes[2],
        draw: (cx, cy) => drawBerry({ ctx, x: cx, y: cy, c, now: 1800, born: 1, eaten: 0, seed: 7, epoch: 1, reduce: false }),
      },
      {
        label: 'сундук',
        epoch: 2,
        b: EPOCHS[2].biomes[0],
        draw: (cx, cy) => drawGladeIcon(ctx, 'chest', cx, cy, c * 0.62, 1200),
      },
      {
        label: 'мина',
        epoch: 2,
        b: EPOCHS[2].biomes[0],
        draw: (cx, cy) => {
          const v = new EvoView(ctx.canvas);
          v.drawMine(2, cx, cy, c, 1200, false);
        },
      },
    ];
    items.forEach((it, i) => {
      const x = gapX + i * (c + gapX);
      drawOpenCell(ctx, it.epoch, it.b, x, row2Y, c, 0);
      it.draw(x + c / 2, row2Y + c / 2);
      ctx.fillStyle = '#AFC4D8';
      ctx.fillText(it.label, x + c / 2, row2Y + c + 11);
    });

    // Ряд 3: рядом с цифрой 2 на кислотном биоме (проверка контраста).
    drawOpenCell(ctx, 0, EPOCHS[0].biomes[2], gapX, 140, c, 2);
    drawOpenCell(ctx, 0, EPOCHS[0].biomes[2], gapX + c, 140, c, 0);
    drawBerry({ ctx, x: gapX + c * 1.5, y: 140 + c / 2, c, now: 1200, born: 1, eaten: 0, seed: 9, epoch: 0, reduce: false });
    ctx.font = '600 9.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9FB2C6';
    ctx.fillText('рядом с цифрой (кисл. биом)', gapX + c * 2.2, 164);
  });
}

// ---------------- 3. drawGrumble (эпохи 0, 1, 2, 3) ----------------
function renderGrumbleSection(): void {
  const W = 328;
  const c = 44;
  const H = 166;
  addCard('drawGrumble — вылезает и ворчит', 'эпоха 0 (брови+рот), 1, 2, 3: покой и бурчание', W, H, (ctx) => {
    ctx.fillStyle = '#080E15';
    ctx.fillRect(0, 0, W, H);
    const view = new EvoView(ctx.canvas);
    const eps = [
      { ep: 0, b: EPOCHS[0].biomes[0], name: '0: вирус' },
      { ep: 1, b: EPOCHS[1].biomes[1], name: '1: фуга' },
      { ep: 2, b: EPOCHS[2].biomes[0], name: '2: яйцо' },
      { ep: 3, b: EPOCHS[3].biomes[0], name: '3: общ.' },
    ];
    const padX = (W - 4 * c) / 5;
    ctx.font = '600 8.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';

    eps.forEach((item, i) => {
      const x = padX + i * (c + padX);
      const wallColor = palOf(item.ep, item.b).closed;
      // Верхний ряд: ворчит (talk ~ 1).
      const y1 = 16;
      const tile1 = makeClosedTile(item.ep, item.b, c * 2, 'r4', i);
      ctx.drawImage(tile1, x, y1, c, c);
      drawGrumble({
        ctx,
        x: x + c / 2,
        y: y1 + c / 2,
        c,
        now: 1480,
        age: 650,
        seed: 0,
        epoch: item.ep,
        reduce: false,
        mine: (mx, my, angry) => view.drawMine(item.ep, mx, my, c, 1480, angry),
        wrap: 0,
        wallColor,
      });

      // Нижний ряд: пауза между рывками (вредный покой).
      const y2 = 82;
      const tile2 = makeClosedTile(item.ep, item.b, c * 2, 'r4', i + 1);
      ctx.drawImage(tile2, x, y2, c, c);
      drawGrumble({
        ctx,
        x: x + c / 2,
        y: y2 + c / 2,
        c,
        now: 2600,
        age: 1500,
        seed: 0,
        epoch: item.ep,
        reduce: false,
        mine: (mx, my, angry) => view.drawMine(item.ep, mx, my, c, 2600, angry),
        wrap: 0,
        wallColor,
      });
      ctx.fillStyle = '#AFC4D8';
      ctx.fillText(item.name, x + c / 2, y2 + c + 14);
    });
  });
}

// ---------------- 4. drawBite на 4 формах змейки ----------------
function renderBiteSection(): void {
  const W = 328;
  const c = 28;
  const ts = [0.1, 0.3, 0.6, 0.9];
  const forms: { label: string; kind: 'wall' | 'berry'; epoch: number; b: Biome; color: string; drawHead: (ctx: CanvasRenderingContext2D, hx: number, hy: number) => void }[] = [
    {
      label: 'амёба (wall)',
      kind: 'wall',
      epoch: 0,
      b: EPOCHS[0].biomes[0],
      color: EPOCHS[0].pal.body,
      drawHead: (ctx, hx, hy) =>
        drawAmoeba({
          ctx,
          pts: [{ x: hx, y: hy }, { x: hx - c, y: hy }],
          headAng: 0,
          c,
          now: 800,
          pal: palOf(0, EPOCHS[0].biomes[0]),
        }),
    },
    {
      label: 'головаст. (berry)',
      kind: 'berry',
      epoch: 1,
      b: EPOCHS[1].biomes[1],
      color: '#7A5687',
      drawHead: (ctx, hx, hy) =>
        drawCreature({
          ctx,
          variant: 'catboss',
          chunks: [[{ x: hx, y: hy }, { x: hx - c * 0.7, y: hy }, { x: hx - c * 1.3, y: hy }]],
          hx,
          hy,
          headAng: 0,
          c,
          emotion: 'happy',
          now: 800,
          reduceMotion: false,
          blink: false,
        }),
    },
    {
      label: 'ящер (wall)',
      kind: 'wall',
      epoch: 2,
      b: EPOCHS[2].biomes[0],
      color: EPOCHS[2].pal.body,
      drawHead: (ctx, hx, hy) =>
        drawLizard({
          ctx,
          pts: [{ x: hx, y: hy }, { x: hx - c, y: hy }],
          headAng: 0,
          c,
          now: 800,
          pal: palOf(2, EPOCHS[2].biomes[0]),
        }),
    },
    {
      label: 'общая (berry)',
      kind: 'berry',
      epoch: 4,
      b: EPOCHS[4].biomes[0],
      color: EPOCHS[4].pal.body,
      drawHead: (ctx, hx, hy) => {
        const pal = EPOCHS[4].pal;
        ctx.fillStyle = pal.body;
        ctx.beginPath();
        ctx.arc(hx - c * 0.45, hy, c * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.head;
        ctx.beginPath();
        ctx.arc(hx, hy, c * 0.37, 0, Math.PI * 2);
        ctx.fill();
      },
    },
  ];

  const rowH = 44;
  const H = 16 + forms.length * rowH;
  addCard('drawBite — все 4 формы змейки', 't = 0.1 / 0.3 / 0.6 / 0.9', W, H, (ctx) => {
    ctx.fillStyle = '#080E15';
    ctx.fillRect(0, 0, W, H);
    ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    const colW = (W - 74) / 4;
    ts.forEach((tv, i) => {
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`t = ${tv}`, 74 + colW * (i + 0.5), 10);
    });

    forms.forEach((f, r) => {
      const y0 = 16 + r * rowH;
      ctx.fillStyle = '#AFC4D8';
      ctx.textAlign = 'left';
      ctx.fillText(f.label, 4, y0 + rowH * 0.5 + 3);
      ts.forEach((tv, i) => {
        const cx = 74 + colW * i;
        ctx.save();
        ctx.beginPath();
        ctx.rect(cx + 2, y0 + 2, colW - 4, rowH - 4);
        ctx.clip();
        drawOpenCell(ctx, f.epoch, f.b, cx + 2, y0 + 2, colW - 4, 0);
        const hx = cx + colW * 0.42;
        const hy = y0 + rowH * 0.5;
        f.drawHead(ctx, hx, hy);
        drawBite({ ctx, x: hx, y: hy, c: 28, ang: 0, t: tv, kind: f.kind, color: f.color, epoch: f.epoch, reduce: false });
        ctx.restore();
      });
    });
  });
}

// ---------------- 5. drawBurst & drawDust (t = 0.1 / 0.3 / 0.6 / 0.9) ----------------
function renderBurstAndDustSection(): void {
  const W = 328;
  const ts = [0.1, 0.3, 0.6, 0.9];
  const cellS = 54;
  const c = 30;
  const H = 18 + 3 * cellS;
  addCard('drawBurst — взрыв обезвреженной мины', 'эпохи 0, 1, 2 при t = 0.1 / 0.3 / 0.6 / 0.9', W, H, (ctx) => {
    ctx.fillStyle = '#080E15';
    ctx.fillRect(0, 0, W, H);
    const view = new EvoView(ctx.canvas);
    const colW = (W - 36) / 4;
    ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ts.forEach((tv, i) => {
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`t = ${tv}`, 36 + colW * (i + 0.5), 11);
    });
    [0, 1, 2].forEach((ep, r) => {
      const y0 = 18 + r * cellS;
      const b = EPOCHS[ep].biomes[ep === 1 ? 1 : 0];
      const pal = palOf(ep, b);
      ctx.fillStyle = '#AFC4D8';
      ctx.textAlign = 'left';
      ctx.fillText(`Эп.${ep}`, 4, y0 + cellS * 0.5 + 3);
      ts.forEach((tv, i) => {
        const rx = 36 + i * colW;
        ctx.fillStyle = pal.open;
        ctx.fillRect(rx + 2, y0 + 2, colW - 4, cellS - 4);
        drawBurst({
          ctx,
          x: rx + colW * 0.5,
          y: y0 + cellS * 0.5,
          c,
          t: tv,
          seed: ep * 11 + 3,
          epoch: ep,
          color: pal.mine,
          reduce: false,
          mine: (mx, my, angry) => view.drawMine(ep, mx, my, c, 1200, angry),
        });
      });
    });
  });

  const dH = 16 + 2 * 44;
  addCard('drawDust — укус стены (big) и каскад', 't = 0.1 / 0.3 / 0.6 / 0.9', W, dH, (ctx) => {
    ctx.fillStyle = '#080E15';
    ctx.fillRect(0, 0, W, dH);
    const colW = (W - 56) / 4;
    const rows = [
      { label: 'big (укус)', big: true, ep: 1, b: EPOCHS[1].biomes[1] },
      { label: 'каскад', big: false, ep: 0, b: EPOCHS[0].biomes[0] },
    ];
    ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
    ts.forEach((tv, i) => {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#B4C7DB';
      ctx.fillText(`t = ${tv}`, 56 + colW * (i + 0.5), 10);
    });
    rows.forEach((row, r) => {
      const y0 = 16 + r * 44;
      const pal = palOf(row.ep, row.b);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#AFC4D8';
      ctx.fillText(row.label, 4, y0 + 24);
      ts.forEach((tv, i) => {
        const rx = 56 + i * colW;
        ctx.fillStyle = pal.open;
        ctx.fillRect(rx + 2, y0 + 2, colW - 4, 40);
        drawDust({ ctx, x: rx + colW * 0.5, y: y0 + 21, c: 30, t: tv, seed: r * 17 + 5, epoch: row.ep, color: pal.closed, big: row.big, reduce: false });
      });
    });
  });
}

if (shot === 'risk') {
  renderRiskSection(false);
  renderRiskSection(true);
} else if (shot === 'actors') {
  renderBerrySection();
  renderGrumbleSection();
} else if (shot === 'fx') {
  renderBiteSection();
  renderBurstAndDustSection();
} else {
  renderRiskSection(false);
  renderRiskSection(true);
  renderBerrySection();
  renderGrumbleSection();
  renderBiteSection();
  renderBurstAndDustSection();
}
