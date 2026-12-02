import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { computeNumbers, idx } from '../../src/core/board';
import { Game } from '../../src/core/game';
import { LEVELS } from '../../src/levels/campaign';
import { newTutView } from '../../src/render/oceanfx';
import { Renderer } from '../../src/render/renderer';
import { EPOCH_SKINS, LANG, OCEAN_PALETTE } from '../../src/render/theme';

const skin = EPOCH_SKINS.find((s) => s.id === 'catboss') ?? EPOCH_SKINS[0];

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

  b.cells[idx(b, 5, 2)].mine = true;
  b.cells[idx(b, 6, 4)].mine = true;
  b.cells[idx(b, 2, 5)].mine = true;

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

function makeCard(
  title: string,
  subtitle: string,
  setup: (g: Game, r: Renderer, now: number) => void,
  now = 1000,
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

  const g = makeScenarioGame();
  const r = new Renderer(cv);
  r.setTheme(OCEAN_PALETTE, skin);
  r.ocean.tut = newTutView();
  r.ocean.help = false;
  r.resize(g.board.size * 40, g.board.size); // exact 40 px cell
  r.reset(g.board.size, 0, g, false);
  setup(g, r, now);
  r.draw(g, now, { showGrid: true, reduceMotion: false });
  return card;
}

const stage = document.getElementById('stage')!;
stage.append(
  makeCard(
    'A) Stuck Fugu Hint',
    'Coral ping ripple + ! badge (no fish)',
    (g, r, now) => {
      const fuguCell = idx(g.board, 5, 2);
      r.ocean.hint(fuguCell, now - 420);
    },
  ),
  makeCard(
    'B1) Teaching Tip — Safe / Number',
    'Vignette + desaturation + || + pointer bubble',
    (g, r, now) => {
      const numCell = idx(g.board, 4, 2);
      r.ocean.spot(numCell, now - 520);
      r.ocean.tut!.captions.push({
        cell: numCell,
        text: 'Цифра = фуги рядом',
        color: LANG.safe,
        t0: now - 520,
        until: now + 1480,
      });
    },
  ),
  makeCard(
    'B2) Teaching Tip — Fugu Warning',
    'Spotlight + coral ping + pointer bubble',
    (g, r, now) => {
      const fuguCell = idx(g.board, 5, 2);
      r.ocean.hint(fuguCell, now - 460);
      r.ocean.spot(fuguCell, now - 460);
      r.ocean.tut!.captions.push({
        cell: fuguCell,
        text: 'Это фуга!',
        color: LANG.danger,
        t0: now - 460,
        until: now + 1440,
      });
    },
  ),
);
