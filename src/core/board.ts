import { config } from '../config';
import type { Rng } from './rng';
import { DIRS, DX, DY, type Dir, type Terrain } from './types';

export interface Cell {
  mine: boolean;
  open: boolean;
  flag: boolean;
  number: number;
  terrain: Terrain;
  /** Для портала — индекс парного портала, иначе -1. */
  pair: number;
}

/** Поле — тор: соседи и цифры считаются через край (15.3). */
export interface Board {
  size: number;
  cells: Cell[];
  /** Наибольшая кучка мин на этом поле (по умолчанию config.board.maxMineGroup). */
  maxCluster?: number;
  /** Мины касаются только бок о бок: касание лишь углом (по диагонали) запрещено — для новичков. */
  noDiagonal?: boolean;
}

export interface Opened {
  i: number;
  dist: number;
}

export function createBoard(size: number): Board {
  const cells: Cell[] = [];
  for (let i = 0; i < size * size; i++) cells.push({ mine: false, open: false, flag: false, number: 0, terrain: 'floor', pair: -1 });
  return { size, cells };
}

export const wrap = (v: number, s: number): number => ((v % s) + s) % s;
export const idx = (b: Board, x: number, y: number): number => wrap(y, b.size) * b.size + wrap(x, b.size);
export const inBounds = (b: Board, x: number, y: number): boolean => x >= 0 && y >= 0 && x < b.size && y < b.size;
export const xy = (b: Board, i: number): [number, number] => [i % b.size, (i / b.size) | 0];

/** Стена или портал: не открывается, мин нет, при окружении считается границей. */
export const isSolid = (c: Cell): boolean => c.terrain === 'wall' || c.terrain === 'portal';

/** Клетка на шаг в направлении d с учётом сквозных краёв. */
export function step(b: Board, i: number, d: Dir): number {
  const [x, y] = xy(b, i);
  return idx(b, x + DX[d], y + DY[d]);
}

/** Направление шага a → b между соседями по стороне (с учётом краёв) или null. */
export function dirBetween(b: Board, from: number, to: number): Dir | null {
  for (const d of DIRS) if (step(b, from, d) === to) return d;
  return null;
}

/** Соседи по кругу (8): для цифр и каскада. Через край — только если включено config.board.wrapNeighbors. */
export function neighbors8(b: Board, i: number): number[] {
  const s = b.size;
  const [x, y] = xy(b, i);
  const out: number[] = [];
  const w = config.board.wrapNeighbors;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (!w && !inBounds(b, x + dx, y + dy)) continue;
      const n = wrap(y + dy, s) * s + wrap(x + dx, s);
      if (n !== i && !out.includes(n)) out.push(n);
    }
  }
  return out;
}

/** Соседи по сторонам (4): для окружения и групп мин. Край поля — граница, как стена. */
export function neighbors4(b: Board, i: number): number[] {
  const out: number[] = [];
  const [x, y] = xy(b, i);
  for (const d of DIRS) {
    if (!config.board.wrapNeighbors && !inBounds(b, x + DX[d], y + DY[d])) continue;
    const n = step(b, i, d);
    if (n !== i && !out.includes(n)) out.push(n);
  }
  return out;
}

/** Расстояние с учётом диагоналей и сквозных краёв. */
export function chebyshev(b: Board, a: number, c: number): number {
  const s = b.size;
  let dx = Math.abs((a % s) - (c % s));
  let dy = Math.abs(((a / s) | 0) - ((c / s) | 0));
  dx = Math.min(dx, s - dx);
  dy = Math.min(dy, s - dy);
  return Math.max(dx, dy);
}

/** Смещение b − a по оси с учётом края: от −s/2 до s/2. */
export function wrapDelta(d: number, s: number): number {
  d = wrap(d, s);
  return d > s / 2 ? d - s : d;
}

export function countMines(b: Board): number {
  let n = 0;
  for (const c of b.cells) if (c.mine) n++;
  return n;
}

function mineCount(b: Board, i: number): number {
  let n = 0;
  for (const j of neighbors8(b, i)) if (b.cells[j].mine) n++;
  return n;
}

/** Пересчитать цифры всех клеток. Возвращает индексы, у которых цифра изменилась. */
export function computeNumbers(b: Board): number[] {
  const changed: number[] = [];
  for (let i = 0; i < b.cells.length; i++) {
    const n = mineCount(b, i);
    if (n !== b.cells[i].number) {
      b.cells[i].number = n;
      changed.push(i);
    }
  }
  return changed;
}

/** Пересчитать цифры клетки и её соседей. */
export function recomputeAround(b: Board, i: number): number[] {
  const changed: number[] = [];
  for (const j of [i, ...neighbors8(b, i)]) {
    const n = mineCount(b, j);
    if (n !== b.cells[j].number) {
      b.cells[j].number = n;
      changed.push(j);
    }
  }
  return changed;
}

/**
 * Каскад: от открытых клеток с нулём открываются закрытые соседи по кругу (не дальше maxDepth шагов).
 * Стены и порталы каскад не открывает и через них не идёт. Флажки на открытых клетках снимаются.
 */
export function flood(b: Board, seeds: number[], maxDepth: number = config.board.cascadeDepth): Opened[] {
  const opened: Opened[] = [];
  const queue: Opened[] = [];
  const seen = new Set<number>();
  for (const s of seeds) {
    const c = b.cells[s];
    if (c.open && !isSolid(c) && c.number === 0 && !seen.has(s)) {
      seen.add(s);
      queue.push({ i: s, dist: 0 });
    }
  }
  for (let q = 0; q < queue.length; q++) {
    const cur = queue[q];
    if (cur.dist >= maxDepth) continue;
    for (const n of neighbors8(b, cur.i)) {
      const c = b.cells[n];
      if (c.open || c.mine || isSolid(c)) continue;
      c.open = true;
      c.flag = false;
      const o = { i: n, dist: cur.dist + 1 };
      opened.push(o);
      if (c.number === 0 && !seen.has(n)) {
        seen.add(n);
        queue.push(o);
      }
    }
  }
  return opened;
}

/** Открыть одну безопасную клетку и запустить каскад, если в ней ноль. */
export function openCell(b: Board, i: number, maxDepth: number = config.board.cascadeDepth): Opened[] {
  const c = b.cells[i];
  if (c.open || c.mine || isSolid(c)) return [];
  c.open = true;
  c.flag = false;
  const res: Opened[] = [{ i, dist: 0 }];
  if (c.number === 0) res.push(...flood(b, [i], maxDepth));
  return res;
}

/** Каскад от всех открытых нулей среди заданных клеток и их соседей. */
export function floodAround(b: Board, centers: number[]): Opened[] {
  const seeds = new Set<number>();
  for (const c of centers) {
    seeds.add(c);
    for (const n of neighbors8(b, c)) seeds.add(n);
  }
  return flood(b, [...seeds]);
}

/**
 * Куда попадает голова, шагнув из from в направлении d: через край и через портал
 * (въезд в портал выводит из парного в том же направлении).
 */
export function moveTarget(b: Board, from: number, d: Dir): number {
  let t = step(b, from, d);
  const c = b.cells[t];
  if (c.terrain === 'portal' && c.pair >= 0) t = step(b, c.pair, d);
  return t;
}

/** Все безопасные клетки (без мин, не стены и не порталы) достижимы от from шагами по сторонам. */
export function isConnected(b: Board, from: number): boolean {
  if (b.cells[from].mine || isSolid(b.cells[from])) return false;
  let safe = 0;
  for (const c of b.cells) if (!c.mine && !isSolid(c)) safe++;
  const seen = new Uint8Array(b.cells.length);
  const stack = [from];
  seen[from] = 1;
  let reached = 1;
  while (stack.length) {
    const cur = stack.pop()!;
    for (const d of DIRS) {
      const n = moveTarget(b, cur, d);
      const c = b.cells[n];
      if (seen[n] || c.mine || isSolid(c)) continue;
      seen[n] = 1;
      reached++;
      stack.push(n);
    }
  }
  return reached === safe;
}

/** Клетки квадрата (2r+1)×(2r+1) вокруг центра, через края. */
export function square(b: Board, center: number, r: number): number[] {
  const [cx, cy] = xy(b, center);
  const out: number[] = [];
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      const i = idx(b, x, y);
      if (!out.includes(i)) out.push(i);
    }
  }
  return out;
}

export interface GenOptions {
  /** Поле с рельефом (стены, лёд, туман, порталы); мины на нём расставляются заново. */
  base: Board;
  mines: number;
  /** Клетки, где мин быть не может. */
  safe: Set<number>;
  /** Откуда проверяется проходимость. */
  from: number;
  maxAttempts: number;
  /** Проверка поля; по умолчанию — только связность. */
  check?: (b: Board, from: number) => boolean;
  /** Мины, которые стоят всегда (обучение). */
  fixedMines?: number[];
  /** Только одна попытка без уменьшения мин (для npm run bake). */
  once?: boolean;
}

export interface GenResult {
  board: Board;
  mines: number;
  attempts: number;
}

/** Копия поля: рельеф и состояние клеток. */
export function cloneBoard(b: Board): Board {
  return { size: b.size, cells: b.cells.map((c) => ({ ...c })), maxCluster: b.maxCluster, noDiagonal: b.noDiagonal };
}

/**
 * Генерация мин: случайная раскладка вне безопасной зоны и рельефа, затем проверка поля.
 * После maxAttempts неудач число мин уменьшается на 1 (15.6).
 */
export function generateBoard(opts: GenOptions, rng: Rng): GenResult {
  const b = cloneBoard(opts.base);
  const fixed = new Set(opts.fixedMines ?? []);
  const candidates: number[] = [];
  for (let i = 0; i < b.cells.length; i++) {
    const c = b.cells[i];
    if (!opts.safe.has(i) && !isSolid(c) && !fixed.has(i)) candidates.push(i);
  }
  const check = opts.check ?? isConnected;
  let mines = Math.max(0, Math.min(opts.mines - fixed.size, candidates.length));
  let attempts = 0;
  let fails = 0;
  for (;;) {
    attempts++;
    for (const c of b.cells) c.mine = false;
    for (const f of fixed) b.cells[f].mine = true;
    const pool = candidates.slice();
    for (let k = 0; k < mines; k++) {
      const j = k + rng.int(pool.length - k);
      const t = pool[k];
      pool[k] = pool[j];
      pool[j] = t;
      b.cells[pool[k]].mine = true;
    }
    if (check(b, opts.from)) break;
    if (opts.once) {
      attempts = -1;
      break;
    }
    fails++;
    if (fails >= opts.maxAttempts) {
      fails = 0;
      if (mines === 0) break;
      mines--;
    }
  }
  computeNumbers(b);
  return { board: b, mines: mines + fixed.size, attempts };
}

export function closedSafeCount(b: Board): number {
  let n = 0;
  for (const c of b.cells) if (!c.open && !c.mine) n++;
  return n;
}

/** Безопасные клетки поля (для норматива времени). */
export function safeCellCount(b: Board): number {
  let n = 0;
  for (const c of b.cells) if (!c.mine && !isSolid(c)) n++;
  return n;
}

/** Рельеф помечается открытым, чтобы не считаться закрытой клеткой. */
export function setTerrain(b: Board, i: number, t: Terrain, pair = -1): void {
  const c = b.cells[i];
  c.terrain = t;
  c.pair = pair;
  if (t === 'wall' || t === 'portal') {
    c.open = true;
    c.mine = false;
  }
}

/** Направление по смещению соседней клетки (используется трейлом). */
export function dirOf(dx: number, dy: number): Dir | null {
  if (dx === 1 && dy === 0) return 'right';
  if (dx === -1 && dy === 0) return 'left';
  if (dx === 0 && dy === 1) return 'down';
  if (dx === 0 && dy === -1) return 'up';
  return null;
}
