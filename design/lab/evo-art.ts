import { defaultConfig, GLADE_TYPES, type GladeType } from '../../src/evo/config';
import { EPOCHS, GLADE_INFO } from '../../src/evo/epochs';
import { Run } from '../../src/evo/run';
import { drawGladeIcon, EvoView } from '../../src/evo/view';
import { key } from '../../src/evo/world';

const stage = document.getElementById('stage')!;

function makeCard(title: string, w: number, h: number): { card: HTMLElement; canvas: HTMLCanvasElement } {
  const card = document.createElement('div');
  card.className = 'card';
  const head = document.createElement('div');
  head.className = 'card-title';
  head.textContent = title;
  const cv = document.createElement('canvas');
  cv.style.width = `${w}px`;
  cv.style.height = `${h}px`;
  cv.width = w;
  cv.height = h;
  card.append(head, cv);
  return { card, canvas: cv };
}

function findBiomeCoord(run: Run, biomeId: string): { x: number; y: number } {
  for (let r = 0; r < 240; r += 6) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      const x = Math.round(Math.cos(ang) * r);
      const y = Math.round(Math.sin(ang) * r);
      if (run.world.biomeAt(x, y).id === biomeId && !run.world.isWall(x, y)) return { x, y };
    }
  }
  return { x: 0, y: 0 };
}

function renderScene(
  title: string,
  epoch: number,
  biomeId: string,
  opts: { w?: number; h?: number; zoom?: number; gladeType?: GladeType; exposeMines?: boolean; snakeLen?: number } = {},
): HTMLElement {
  const w = opts.w ?? 268;
  const h = opts.h ?? 250;
  const { card, canvas } = makeCard(title, w, h);

  const cfg = defaultConfig();
  cfg.seedMode = 'fixed';
  cfg.seed = 4242;
  const run = new Run(cfg, 4242);
  while (run.epoch < epoch) {
    run.xp = run.xpNeed;
    run.keys = run.keysNeed;
    run.evolve();
  }

  const pos = biomeId === run.world.ep.biomes[0].id ? { x: 0, y: 0 } : findBiomeCoord(run, biomeId);
  // Размещаем змейку в красивом изгибе около pos.
  const pts = [
    { x: pos.x + 1, y: pos.y },
    { x: pos.x, y: pos.y },
    { x: pos.x - 1, y: pos.y },
    { x: pos.x - 1, y: pos.y - 1 },
    { x: pos.x - 2, y: pos.y - 1 },
  ].slice(0, opts.snakeLen ?? 5);
  run.snake = pts;
  run.dir = 'right';
  // Открываем аккуратную полянку с цифрами вокруг головы.
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) + Math.abs(dy) <= 3 && !run.world.isWall(pos.x + dx, pos.y + dy) && !run.world.isMine(pos.x + dx, pos.y + dy)) {
        run.world.opened.add(key(pos.x + dx, pos.y + dy));
      }
    }
  }
  if (opts.exposeMines) {
    let shown = 0;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const mx = pos.x + dx;
        const my = pos.y + dy;
        if (run.world.isMine(mx, my)) {
          run.world.exposed.add(key(mx, my));
          if (shown === 0) run.puffMines.push(key(mx, my));
          shown++;
        }
      }
    }
  }
  if (opts.gladeType) {
    run.world.firstGlade.type = opts.gladeType;
    const gx = pos.x + (biomeId === 'trench' ? 4 : 2);
    const gy = pos.y + (biomeId === 'trench' ? -3 : -2);
    run.world.firstGlade.x = gx;
    run.world.firstGlade.y = gy;
    run.world.firstGlade.discs = [{ x: gx, y: gy, r: 2 }];
  }

  const view = new EvoView(canvas);
  // Подменяем getBoundingClientRect для offscreen-разметки.
  canvas.getBoundingClientRect = () => ({ width: w, height: h, top: 0, left: 0, right: w, bottom: h, x: 0, y: 0, toJSON: () => {} });
  view.resize();
  view.snapCamera(run);
  view.camX = pos.x + (biomeId === 'trench' ? 1.5 : 0.5);
  view.camY = pos.y + (biomeId === 'trench' ? -0.8 : 0.2);
  if (opts.zoom) view.zoom = opts.zoom;
  view.draw(run, 1200, 16);
  return card;
}

// 1. Эпоха 0: 3 биома.
const h0 = document.createElement('h1');
h0.textContent = 'Эпоха 0 «Молекулярный мир»: амёба, вирусы, биомы';
stage.appendChild(h0);
const g0 = document.createElement('div');
g0.className = 'grid-3';
g0.append(
  renderScene('Цитоплазма (светлая, спокойная)', 0, 'cytoplasm', { exposeMines: true, gladeType: 'altar' }),
  renderScene('Мембраны (камеры со стенками)', 0, 'membrane', { exposeMines: true }),
  renderScene('Кислотное пятно (ядовито-зелёное)', 0, 'acid', { exposeMines: true }),
);
stage.appendChild(g0);

// 2. Эпоха 1: 3 биома.
const h1 = document.createElement('h1');
h1.textContent = 'Эпоха 1 «Первичный океан»: сом-тупица, фуги, биомы и тьма впадины';
stage.appendChild(h1);
const g1 = document.createElement('div');
g1.className = 'grid-3';
g1.append(
  renderScene('Отмель (светлый песок, мелководье)', 1, 'shallows', { exposeMines: true, gladeType: 'spring' }),
  renderScene('Коралловый риф (лабиринт стен)', 1, 'reef', { exposeMines: true }),
  renderScene('Тёмная впадина (свет у головы и полян)', 1, 'trench', { exposeMines: true, gladeType: 'key', zoom: 0.65 }),
);
stage.appendChild(g1);

// 3. Иконки полян + зум 0.5 + эпохи 2-8.
const h2 = document.createElement('h1');
h2.textContent = 'Иконки полян (Canvas 2D), зум 0.5 и плавные тела эпох 2–8';
stage.appendChild(h2);

const gladeRow = document.createElement('div');
gladeRow.className = 'card';
const gladeTitle = document.createElement('div');
gladeTitle.className = 'card-title';
gladeTitle.textContent = 'Иконки полян: Алтарь · Сундук · Гнездо · Источник · Маяк · Ключ';
const gcv = document.createElement('canvas');
gcv.width = 828;
gcv.height = 84;
const gctx = gcv.getContext('2d')!;
gctx.fillStyle = '#0B1A2B';
gctx.fillRect(0, 0, 828, 84);
GLADE_TYPES.forEach((t, i) => {
  const cx = 69 + i * 138;
  const cy = 42;
  const col = GLADE_INFO[t].color;
  const gr = gctx.createRadialGradient(cx, cy, 4, cx, cy, 38);
  gr.addColorStop(0, col + '44');
  gr.addColorStop(1, col + '00');
  gctx.fillStyle = gr;
  gctx.fillRect(cx - 38, cy - 38, 76, 76);
  gctx.strokeStyle = col;
  gctx.lineWidth = 1.6;
  gctx.beginPath();
  gctx.arc(cx, cy, 24, 0, Math.PI * 2);
  gctx.stroke();
  drawGladeIcon(gctx, t, cx, cy, 28, 1200);
});
gladeRow.append(gladeTitle, gcv);
stage.appendChild(gladeRow);

const g3 = document.createElement('div');
g3.className = 'grid-4';
g3.style.marginTop = '10px';
for (let ep = 2; ep <= 8; ep++) {
  g3.append(renderScene(`${ep}. ${EPOCHS[ep].name}`, ep, EPOCHS[ep].biomes[0].id, { w: 200, h: 155, exposeMines: true }));
}
g3.append(renderScene('Зум 0.5 (Океан / Кораллы)', 1, 'reef', { w: 200, h: 155, zoom: 0.5 }));
stage.appendChild(g3);
