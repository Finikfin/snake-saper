import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { computeNumbers, idx } from '../../src/core/board';
import { Game } from '../../src/core/game';
import { LEVELS } from '../../src/levels/campaign';
import { newTutView } from '../../src/render/oceanfx';
import { Renderer } from '../../src/render/renderer';
import { EPOCH_SKINS, OCEAN_PALETTE } from '../../src/render/theme';

const skin = EPOCH_SKINS.find((s) => s.id === 'catboss') ?? EPOCH_SKINS[0];

function makeBaseGame(): Game {
  const def = LEVELS.find((l) => l.id === 'e1-1')!;
  const g = new Game({ mode: 'campaign', seed: def.seed, level: def });
  // Clear board cleanly for deterministic visual lab scenarios.
  for (const c of g.board.cells) {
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
  return g;
}

function renderCard(
  title: string,
  subtitle: string,
  setup: (g: Game, r: Renderer) => number,
  cssSize = 360,
): HTMLElement {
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

  const g = makeBaseGame();
  const r = new Renderer(cv);
  r.setTheme(OCEAN_PALETTE, skin);
  r.ocean.tut = newTutView();
  r.resize(cssSize, g.board.size);
  const now = setup(g, r);
  r.draw(g, now, { showGrid: true, reduceMotion: false });
  return card;
}

function openRect(g: Game, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = idx(g.board, x, y);
      if (!g.board.cells[i].mine) g.board.cells[i].open = true;
    }
  }
}

const scenarios: Record<string, () => HTMLElement> = {
  wake: () =>
    renderCard('a) Head Wake', '2-cell wake ahead', (g, r) => {
      g.state = 'playing';
      g.tickCount = 4;
      g.acc = g.tickMs * 0.35;
      g.snake.segs = [
        { x: 3, y: 4 },
        { x: 2, y: 4 },
        { x: 1, y: 4 },
        { x: 1, y: 5 },
      ];
      g.prevSegs = [
        { x: 2, y: 4 },
        { x: 1, y: 4 },
        { x: 1, y: 5 },
        { x: 1, y: 6 },
      ];
      g.snake.dir = 'right';
      openRect(g, 1, 2, 6, 6);
      computeNumbers(g.board);
      r.reset(g.board.size, 0, g, false);
      return 1250;
    }),

  start: () =>
    renderCard('b) Start Arrows', '4 pulsing arrows pre-start', (g, r) => {
      g.state = 'ready';
      r.startArrows = true;
      g.snake.segs = [
        { x: 4, y: 4 },
        { x: 3, y: 4 },
        { x: 2, y: 4 },
      ];
      g.prevSegs = g.snake.segs.map((s) => ({ ...s }));
      g.snake.dir = 'right';
      openRect(g, 2, 3, 5, 5);
      computeNumbers(g.board);
      r.reset(g.board.size, 0, g, false);
      return 1120;
    }),

  ring: () =>
    renderCard('c) Number-Zone Ring', 'Ring pulse over 8 neighbours', (g, r) => {
      g.state = 'playing';
      g.tickCount = 5;
      const b = g.board;
      b.cells[idx(b, 5, 3)].mine = true;
      b.cells[idx(b, 5, 5)].mine = true;
      openRect(g, 2, 3, 4, 5);
      computeNumbers(b);
      g.snake.segs = [
        { x: 4, y: 4 },
        { x: 3, y: 4 },
        { x: 2, y: 4 },
      ];
      g.prevSegs = g.snake.segs.map((s) => ({ ...s }));
      g.snake.dir = 'right';
      r.reset(b.size, 0, g, false);
      const cell = idx(b, 4, 4);
      r.numberPulse(cell, 1000, true);
      return 1340;
    }),

  deduced: () =>
    renderCard('d) Deduced Fugu', 'Dark spiny silhouette under sand', (g, r) => {
      g.state = 'playing';
      g.tickCount = 6;
      const b = g.board;
      b.cells[idx(b, 5, 4)].mine = true;
      b.cells[idx(b, 3, 2)].mine = true;
      openRect(g, 2, 3, 4, 5);
      openRect(g, 4, 3, 4, 5);
      // Leave (5,4), (5,3), (5,5) closed; make (4,3) open=1, (4,4) open=1, (4,5) open=1?
      // Better: open (3,3),(4,3),(3,4),(4,4),(3,5),(4,5) while only (5,4) is closed around (4,4) -> solver proves (5,4) is a mine!
      b.cells[idx(b, 5, 3)].open = true;
      b.cells[idx(b, 5, 5)].open = true;
      openRect(g, 2, 2, 4, 6);
      b.cells[idx(b, 3, 2)].open = false; // proved mine at (3,2) if only closed neighbor of (3,3)
      computeNumbers(b);
      g.snake.segs = [
        { x: 2, y: 5 },
        { x: 2, y: 6 },
        { x: 3, y: 6 },
      ];
      g.prevSegs = g.snake.segs.map((s) => ({ ...s }));
      g.snake.dir = 'up';
      r.ocean.help = true;
      r.reset(b.size, 0, g, false);
      return 1200;
    }),

  wrap: () =>
    renderCard('e) Wrap Outline', 'Golden dashed 4-neighbours + lit occupied', (g, r) => {
      g.state = 'playing';
      g.tickCount = 9;
      const b = g.board;
      const fugu = idx(b, 5, 4);
      b.cells[fugu].mine = true;
      openRect(g, 2, 2, 7, 6);
      computeNumbers(b);
      g.ocean.exposed.add(fugu);
      g.snake.segs = [
        { x: 5, y: 3 },
        { x: 4, y: 3 },
        { x: 4, y: 4 },
        { x: 4, y: 5 },
        { x: 3, y: 5 },
      ];
      g.prevSegs = g.snake.segs.map((s) => ({ ...s }));
      g.snake.dir = 'right';
      r.reset(b.size, 0, g, false);
      return 1400;
    }),

  magnet: () =>
    renderCard('f) Plankton Magnet', 'Drifts toward head within 2 cells', (g, r) => {
      g.state = 'playing';
      g.tickCount = 4;
      const b = g.board;
      openRect(g, 1, 1, 7, 7);
      computeNumbers(b);
      g.snake.segs = [
        { x: 3, y: 4 },
        { x: 2, y: 4 },
        { x: 1, y: 4 },
      ];
      g.prevSegs = g.snake.segs.map((s) => ({ ...s }));
      g.snake.dir = 'right';
      // One magnetized within 2 cells (4,3), one far (7,1) for comparison.
      g.waypoints.add(idx(b, 4, 3));
      g.waypoints.add(idx(b, 7, 1));
      r.reset(b.size, 0, g, false);
      return 1300;
    }),

  edge: () =>
    renderCard('g) Edge Windows', 'Torus preview strips + edge wrap', (g, r) => {
      g.state = 'playing';
      g.tickCount = 7;
      g.acc = g.tickMs * 0.72;
      const b = g.board;
      const S = b.size;
      // Populate opposite edges with distinct sand, open numbers, plankton, walls, and snake!
      b.cells[idx(b, 2, S - 1)].open = true;
      b.cells[idx(b, 3, S - 1)].open = true;
      b.cells[idx(b, 5, S - 1)].mine = true;
      g.ocean.exposed.add(idx(b, 5, S - 1));
      b.cells[idx(b, 0, 2)].open = true;
      b.cells[idx(b, 0, 3)].open = true;
      b.cells[idx(b, 0, 4)].open = true;
      b.cells[idx(b, 1, 4)].open = true;
      b.cells[idx(b, S - 1, 4)].open = true;
      b.cells[idx(b, S - 2, 4)].open = true;
      b.cells[idx(b, S - 1, 2)].terrain = 'wall';
      g.waypoints.add(idx(b, 0, 6));
      g.waypoints.add(idx(b, 6, 0));
      openRect(g, 0, 0, 2, 0);
      computeNumbers(b);
      g.snake.segs = [
        { x: S - 1, y: 4 },
        { x: S - 2, y: 4 },
        { x: S - 3, y: 4 },
        { x: S - 4, y: 4 },
      ];
      g.prevSegs = [
        { x: S - 2, y: 4 },
        { x: S - 3, y: 4 },
        { x: S - 4, y: 4 },
        { x: S - 5, y: 4 },
      ];
      g.snake.dir = 'right';
      r.reset(b.size, 0, g, false);
      return 1500;
    }),
};

const stage = document.getElementById('stage')!;
const q = new URLSearchParams(location.search).get('item') || 'all';
const keys = q === 'all' ? Object.keys(scenarios) : [q];
for (const k of keys) {
  if (scenarios[k]) stage.append(scenarios[k]());
}
