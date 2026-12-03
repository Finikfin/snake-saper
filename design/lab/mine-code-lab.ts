// Превью мины эпохи 0, нарисованной кодом: ?v=A | ?v=B | без параметра — оба варианта.
import { MINE, type Variant } from './mine-code';

type Ctx = CanvasRenderingContext2D;
const stage = document.getElementById('stage')!;
const params = new URLSearchParams(location.search);
const only = params.get('v') as Variant | null;
const BURST_P = [0.1, 0.3, 0.5, 0.8];

const wall = new Image();
wall.src = '/sprites/e0/wall-a.png';

function canvas(w: number, h: number, parent: HTMLElement): Ctx {
  const cv = document.createElement('canvas');
  const dpr = 1;
  cv.width = w * dpr;
  cv.height = h * dpr;
  cv.style.width = `${w}px`;
  cv.style.height = `${h}px`;
  parent.appendChild(cv);
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  return ctx;
}

function label(text: string, parent: HTMLElement): void {
  const d = document.createElement('div');
  d.className = 'lbl';
  d.textContent = text;
  parent.appendChild(d);
}

// Фон поля + закрытая клетка (спрайт wall-a) + вскрытая клетка (тёмная ткань).
function field(ctx: Ctx, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2E2448');
  g.addColorStop(1, '#231B3A');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}
function tile(ctx: Ctx, x: number, y: number, c: number): void {
  const b = c * 0.03;
  ctx.drawImage(wall, x - b, y - b, c + 2 * b, c + 2 * b);
}
function openCell(ctx: Ctx, x: number, y: number, c: number): void {
  const r = c * 0.18;
  ctx.beginPath();
  ctx.roundRect(x + c * 0.04, y + c * 0.04, c * 0.92, c * 0.92, r);
  const g = ctx.createLinearGradient(x, y, x, y + c);
  g.addColorStop(0, '#3E3060');
  g.addColorStop(1, '#4A3A6E');
  ctx.fillStyle = g;
  ctx.fill();
}

function section(v: Variant): void {
  const M = MINE[v];
  const card = document.createElement('div');
  card.className = 'card';
  stage.appendChild(card);
  const h = document.createElement('h2');
  h.textContent = v === 'A' ? 'Вариант A — «Шипастая спора»' : 'Вариант B — «Луковица с фитилём»';
  card.appendChild(h);

  // --- масштаб игры: 9x3 клеток по 36 px
  label('Масштаб игры (клетка 36 px): скрытая t=0 / t=пик · показалась t=0 / спазм · взрыв p=0.1 0.3 0.5 0.8', card);
  const C = 36;
  const cols = 9;
  const rows = 3;
  const g = canvas(cols * C, rows * C, card);
  field(g, cols * C, rows * C);
  const openSet = new Set(['3,1', '4,1', '5,1', '6,1', '7,1', '8,1', '2,1']);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      if (openSet.has(`${x},${y}`)) openCell(g, x * C, y * C, C);
      else tile(g, x * C, y * C, C);
    }
  M.drawMineHidden(g, 0 * C, 1 * C, C, 0.5);
  M.drawMineHidden(g, 1 * C, 1 * C, C, 0.11);
  M.drawMineSurfaced(g, 2 * C, 1 * C, C, 0.9);
  M.drawMineSurfaced(g, 3 * C, 1 * C, C, 1.68);
  // взрывы на 4 открытых клетках
  BURST_P.forEach((p, i) => M.drawMineBurst(g, (5 + i) * C, 1 * C, C, p));

  // --- зум 4x: c = 144, отрисовано векторно
  label('Зум 4x (c = 144): скрытая (покой / удар) · показалась (покой / спазм)', card);
  const Z = 144;
  const z = canvas(Z * 4 + 30, Z, card);
  field(z, Z * 4 + 30, Z);
  tile(z, 0, 0, Z);
  M.drawMineHidden(z, 0, 0, Z, 0.5);
  tile(z, Z, 0, Z);
  M.drawMineHidden(z, Z, 0, Z, 0.11);
  openCell(z, 2 * Z + 30, 0, Z);
  M.drawMineSurfaced(z, 2 * Z + 30, 0, Z, 0.9);
  openCell(z, 3 * Z + 30, 0, Z);
  M.drawMineSurfaced(z, 3 * Z + 30, 0, Z, 1.68);

  label('Зум 4x: взрыв p = 0.1 / 0.3 / 0.5 / 0.8', card);
  const bz = canvas(Z * 4 + 30, Z * 1.5, card);
  field(bz, Z * 4 + 30, Z * 1.5);
  BURST_P.forEach((p, i) => {
    const x = i * (Z + 10);
    openCell(bz, x, Z * 0.25, Z);
    M.drawMineBurst(bz, x, Z * 0.25, Z, p);
  });
}

wall.onload = () => {
  const list: Variant[] = only ? [only] : ['A', 'B'];
  list.forEach(section);
  document.body.dataset.ready = '1';
};
