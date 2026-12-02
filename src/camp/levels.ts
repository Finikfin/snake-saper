// Кампания «Эволюция по уровням»: параметры уровня по номеру, генератор раскладок и проверка решателем.
// Уровни 1–5 каждой эпохи заданы в hand-levels.json (мины фиксированы), остальные строит генератор.
// Уровень определяется номером: для него ищется N честных раскладок, каждая попытка берёт следующую.
import { loadConfig } from '../evo/config';
import { EPOCHS, type Biome } from '../evo/epochs';
import type { EvoEventKind, LevelGoal, LevelRunSpec } from '../evo/run';
import { hash, key, kx, ky } from '../evo/world';
import { around, cluesHold, flood, type ClueGrid } from '../alt/clues';
import { ALT, configSig, loadCampConfig, type CampConfig, type CampMode } from './config';
import HAND from './hand-levels.json';
import { cellIndex, chestPocket, LevelWorld, startPocket, type LevelLayout } from './level-world';

export const LEVELS_PER_EPOCH = 20;
export const EPOCH_COUNT = EPOCHS.length;
export const TOTAL_LEVELS = LEVELS_PER_EPOCH * EPOCH_COUNT;

/** Номер уровня (сквозной, с 1) → эпоха и номер внутри эпохи (1–20). */
export function levelPos(n: number): { epoch: number; i: number } {
  return { epoch: Math.floor((n - 1) / LEVELS_PER_EPOCH), i: ((n - 1) % LEVELS_PER_EPOCH) + 1 };
}

export function levelNumber(epoch: number, i: number): number {
  return epoch * LEVELS_PER_EPOCH + i;
}

/** Биом уровня: эпохи 0 и 1 — по номеру (1–6, 7–13, 14–20), дальше пока один базовый. */
export function levelBiome(epoch: number, i: number): Biome {
  const bs = EPOCHS[Math.min(epoch, EPOCH_COUNT - 1)].biomes;
  if (epoch > 1) return bs[0];
  return bs[i <= 6 ? 0 : i <= 13 ? 1 : 2];
}

/** Множитель плотности биома в кампании. */
function biomeDensity(b: Biome): number {
  if (b.id === 'acid') return 1.3;
  if (b.id === 'shallows') return 0.8;
  return 1;
}

/** Расписание целей по номеру внутри эпохи (20-й — испытание с двумя целями). */
const GOALS: LevelGoal[][] = [
  [],
  [{ type: 'clear' }],
  [{ type: 'clear' }],
  [{ type: 'defuse', n: 1 }],
  [{ type: 'clear' }],
  [{ type: 'defuse', n: 1 }],
  [{ type: 'exit' }],
  [{ type: 'clear' }],
  [{ type: 'defuse', n: 1 }],
  [{ type: 'chests', n: 2 }],
  [{ type: 'exit' }],
  [{ type: 'defuse', n: 2 }],
  [{ type: 'chests', n: 2 }],
  [{ type: 'exit' }],
  [{ type: 'clear' }],
  [{ type: 'chests', n: 2 }],
  [{ type: 'defuse', n: 2 }],
  [{ type: 'exit' }],
  [{ type: 'chests', n: 3 }],
  [{ type: 'defuse', n: 2 }],
  [],
];

export function levelGoals(epoch: number, i: number): LevelGoal[] {
  if (i === 20) return epoch % 2 === 0 ? [{ type: 'clear' }, { type: 'chests', n: 2 }] : [{ type: 'exit' }, { type: 'defuse', n: 2 }];
  const g = GOALS[i];
  // «Кислотное пятно»: в нём чаще сундуки — расчистка и выход на чётных уровнях становятся сокровищами.
  if (levelBiome(epoch, i).id === 'acid' && i % 2 === 0 && (g[0].type === 'clear' || g[0].type === 'exit')) return [{ type: 'chests', n: 2 }];
  return g;
}

/** Порядок знакомства с событиями океана (эпоха 1 и временно 2+): хорошее, плохое, хорошее… */
export const OCEAN_ORDER: EvoEventKind[] = ['bubble', 'eel', 'fry', 'puff', 'pilot', 'tentacle'];

/** События, которые помогают игроку: только они выпадают в режиме «Альтернативный». */
export const GOOD_EVENTS: EvoEventKind[] = ['split', 'bubble', 'fry', 'pilot'];

/** События уровня и новое событие (первый бросок — именно оно). */
export function levelEvents(epoch: number, i: number, c: CampConfig): { events: EvoEventKind[]; newEvent?: EvoEventKind; diceSec: number } {
  if (i < c.diceFrom) return { events: [], diceSec: 0 };
  const b = levelBiome(epoch, i);
  const diceSec = b.id === 'cytoplasm' || b.id === 'shallows' ? c.diceSecCalm : c.diceSec;
  if (epoch === 0) {
    const events: EvoEventKind[] = i >= 10 ? ['split', 'virus'] : ['split'];
    return { events, newEvent: i === 5 ? 'split' : i === 10 ? 'virus' : undefined, diceSec };
  }
  // Новое событие раз в 3 уровня, начиная с 5-го: 5, 8, 11, 14, 17, 20.
  const k = Math.min(OCEAN_ORDER.length, Math.floor((i - 5) / 3) + 1);
  const events = OCEAN_ORDER.slice(0, k);
  const newEvent = (i - 5) % 3 === 0 ? OCEAN_ORDER[k - 1] : undefined;
  return { events, newEvent, diceSec };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Размер, плотность и тик уровня. */
export function levelParams(epoch: number, i: number, c: CampConfig): { size: number; density: number; tickMs: number } {
  const t = (i - 1) / (LEVELS_PER_EPOCH - 1);
  const e = Math.min(epoch, 2);
  let size = c.sizeFrom[e] + Math.floor((i - 1) / c.sizeEvery);
  if (i === 20) size += c.challengeExtra;
  let density: number;
  let tickMs: number;
  if (epoch <= 1) {
    density = lerp(c.density[epoch][0], c.density[epoch][1], t);
    tickMs = lerp(c.tick[epoch][0], c.tick[epoch][1], t);
  } else {
    const d0 = Math.min(c.densityCap, c.densityBase + epoch / 100);
    density = d0 + c.densityRise * t;
    const t0 = c.tickBase - c.tickPerEpoch * epoch;
    tickMs = t0 - c.tickDrop * t;
  }
  return { size, density: density * biomeDensity(levelBiome(epoch, i)), tickMs: Math.round(tickMs) };
}

/** Полное описание уровня для приложения. */
export interface CampLevel {
  n: number;
  epoch: number;
  i: number;
  biome: Biome;
  goals: LevelGoal[];
  events: EvoEventKind[];
  newEvent?: EvoEventKind;
  diceSec: number;
  tickMs: number;
  /** Норматив времени для 2-й звезды, мс. */
  parMs: number;
  /** Честные раскладки (у ручных уровней и в эпохе 0 используется первая). */
  layouts: LevelLayout[];
  hand: boolean;
}

// ---------------- решатель ----------------

/**
 * Проверка «без угадываний»: от открытых карманов решатель (правило одной цифры и подмножества)
 * раз за разом находит безопасные клетки; голова входит только в клетку, соседнюю по стороне с открытой.
 * true — так раскапывается всё безопасное поле.
 */
export function solvable(L: LevelLayout, epoch = 0): boolean {
  return solveRounds(L, epoch) >= 0;
}

/**
 * Сколько раундов вывода нужно, чтобы раскопать всё поле (-1 — без угадывания не выйдет).
 * subset=false — только правило одной цифры (для самых первых уровней).
 */
export function solveRounds(L: LevelLayout, epoch = 0, subset = true): number {
  return solveStats(L, epoch, subset).rounds;
}

/** Раунды вывода и сколько клеток при этом раскопано головой (остальное открыл каскад). */
export function solveStats(L: LevelLayout, epoch = 0, subset = true): { rounds: number; digs: number } {
  let digs = 0;
  const rounds = solveRun(L, epoch, subset, () => digs++);
  return { rounds, digs };
}

function solveRun(L: LevelLayout, epoch: number, subset: boolean, onDig: () => void): number {
  const w = new LevelWorld(loadConfig(), epoch, 1, L, EPOCHS[0].biomes[0]);
  const cells: [number, number][] = [];
  for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) if (!w.isWall(x, y)) cells.push([x, y]);
  const isClosed = (x: number, y: number) => !w.isOpen(x, y) && !w.isWall(x, y);
  for (let round = 0; round < 400; round++) {
    if (w.closedSafeLeft() === 0) return round;
    const safe = solveStep(w, cells, isClosed, subset);
    let progress = false;
    for (const k of safe) {
      const x = kx(k);
      const y = ky(k);
      if (!isClosed(x, y)) continue;
      if (!N4.some(([dx, dy]) => w.isOpen(x + dx, y + dy) && !w.isWall(x + dx, y + dy))) continue;
      if (w.isMine(x, y)) return -1; // решатель ошибся бы — так не бывает, но лучше отказать
      if (w.open(x, y).length) onDig();
      progress = true;
    }
    if (!progress) return -1;
  }
  return -1;
}

const N4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

function solveStep(w: LevelWorld, cells: [number, number][], isClosed: (x: number, y: number) => boolean, subset = true): Set<number> {
  const safe = new Set<number>();
  const mines = new Set<number>();
  const nums: { n: number; cells: number[] }[] = [];
  for (const [x, y] of cells) {
    if (!w.isOpen(x, y)) continue;
    const around: number[] = [];
    for (const [nx, ny] of w.nbrs8(x, y)) {
      if (!isClosed(nx, ny)) continue;
      const k = w.k(nx, ny);
      if (!around.includes(k)) around.push(k);
    }
    if (around.length) nums.push({ n: w.number(x, y), cells: around });
  }
  const unknown = (q: { n: number; cells: number[] }) => {
    const u = q.cells.filter((j) => !safe.has(j) && !mines.has(j));
    return { u, left: q.n - q.cells.filter((j) => mines.has(j)).length };
  };
  for (let r = 0; r < 8; r++) {
    let changed = false;
    for (const q of nums) {
      const { u, left } = unknown(q);
      if (!u.length) continue;
      if (left === 0) for (const j of u) { safe.add(j); changed = true; }
      else if (left === u.length) for (const j of u) { mines.add(j); changed = true; }
    }
    for (const a of subset ? nums : []) {
      const A = unknown(a);
      if (!A.u.length) continue;
      const setA = new Set(A.u);
      for (const b of nums) {
        if (b === a) continue;
        const B = unknown(b);
        if (B.u.length <= A.u.length || !A.u.every((j) => B.u.includes(j))) continue;
        const rest = B.u.filter((j) => !setA.has(j));
        const diff = B.left - A.left;
        if (diff === 0) for (const j of rest) { safe.add(j); changed = true; }
        else if (diff === rest.length) for (const j of rest) { mines.add(j); changed = true; }
      }
    }
    if (!changed) break;
  }
  return safe;
}

/**
 * Сколько тела нужно, чтобы обвить одиночную мину: закрыть все её стороны внутри поля.
 * 4 стороны — 7 клеток (дугой вокруг), у края (3) — 5, в углу (2) — 3, в тупике (1) — 1.
 */
export function wrapNeed(L: Pick<LevelLayout, 'w' | 'h' | 'walls'>, m: number): number {
  const x = m % L.w;
  const y = Math.floor(m / L.w);
  const walls = new Set(L.walls);
  const sides = N4.filter(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < L.w && y + dy < L.h && !walls.has((y + dy) * L.w + x + dx)).length;
  return [0, 1, 3, 5, 7][sides];
}

/** До какой длины змейка точно дорастёт: старт 3, +1 за 4 клетки, раскопанные головой (с запасом 25%). */
export function growLength(digs: number): number {
  return 3 + Math.floor((digs * 0.75) / 4);
}

/** Мины, которые можно обвить: одиночные (вокруг нет мин) и змейке хватит длины. */
function wrappable(L: LevelLayout, maxLen = Infinity): number {
  const mines = new Set(L.mines);
  const walls = new Set(L.walls);
  let n = 0;
  for (const m of L.mines) {
    const x = m % L.w;
    const y = Math.floor(m / L.w);
    let ok = true;
    const inside = (ax: number, ay: number) => ax >= 0 && ay >= 0 && ax < L.w && ay < L.h;
    for (const [dx, dy] of N8) {
      if (inside(x + dx, y + dy) && mines.has((y + dy) * L.w + x + dx)) ok = false;
    }
    // Край поля и стены — граница обвивания; хотя бы 2 стороны свободны, чтобы змейка встала вокруг.
    const free = N4.filter(([dx, dy]) => inside(x + dx, y + dy) && !walls.has((y + dy) * L.w + x + dx)).length;
    if (ok && free >= 2 && wrapNeed(L, m) <= maxLen) n++;
  }
  return n;
}

// ---------------- генератор ----------------

function rng(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    return hash(s, 31, 7, 11);
  };
}

/** Стены биома: мембраны — перегородки с узкими проходами, кораллы — кусты-лабиринт. */
function makeWalls(L: LevelLayout, biome: Biome, share: number, rnd: () => number, keep: Set<number>): number[] {
  const walls = new Set<number>();
  const { w, h } = L;
  if (biome.walls === 'membrane') {
    // 1–2 перегородки поперёк поля (вертикальные или горизонтальные), в каждой 1–2 прохода.
    const lines = share >= 0.6 ? 2 : 1;
    for (let k = 0; k < lines; k++) {
      const vert = (k === 0) === rnd() < 0.5;
      const span = vert ? w : h;
      const len = vert ? h : w;
      const at = Math.floor(span * (k + 1) / (lines + 1)) + (rnd() < 0.5 ? 0 : 1) - 1;
      const gaps = new Set<number>();
      const g1 = Math.floor(rnd() * len);
      gaps.add(g1);
      if (len > 7) gaps.add((g1 + Math.floor(len / 2)) % len);
      for (let t = 0; t < len; t++) {
        if (gaps.has(t)) continue;
        const i = vert ? cellIndex(L, at, t) : cellIndex(L, t, at);
        if (i >= 0 && !keep.has(i)) walls.add(i);
      }
    }
  } else if (biome.walls === 'coral') {
    // Кусты 1–2 клетки, всего около share × 18% поля.
    const target = Math.round(w * h * 0.18 * share);
    for (let t = 0; t < 400 && walls.size < target; t++) {
      const x = Math.floor(rnd() * w);
      const y = Math.floor(rnd() * h);
      const cells = [cellIndex(L, x, y)];
      if (rnd() < 0.6) cells.push(rnd() < 0.5 ? cellIndex(L, x + 1, y) : cellIndex(L, x, y + 1));
      if (cells.some((i) => i < 0 || keep.has(i))) continue;
      // Не слипаться в сплошные стены: соседи по сторонам свободны.
      const nearWall = cells.some((i) => N4.some(([dx, dy]) => walls.has(cellIndex(L, (i % w) + dx, Math.floor(i / w) + dy))));
      if (nearWall) continue;
      for (const i of cells) walls.add(i);
    }
  }
  return [...walls];
}

/** Расстояние между клетками с учётом сквозных краёв (по сторонам). */
function dist(L: LevelLayout, a: number, b: number): number {
  let dx = Math.abs((a % L.w) - (b % L.w));
  let dy = Math.abs(Math.floor(a / L.w) - Math.floor(b / L.w));
  if (L.wrap) {
    dx = Math.min(dx, L.w - dx);
    dy = Math.min(dy, L.h - dy);
  }
  return dx + dy;
}

/** Раскладка без мин (старт, стены, выход, сундуки), клетки под мины и сколько мин по норме. */
function skeleton(epoch: number, i: number, c: CampConfig, rnd: () => number): { L: LevelLayout; cand: number[]; count: number } | null {
  const { size, density } = levelParams(epoch, i, c);
  const biome = levelBiome(epoch, i);
  const goals = levelGoals(epoch, i);
  const L: LevelLayout = { w: size, h: size, wrap: c.edges === 'wrap', walls: [], start: 0, exit: -1, chests: [], mines: [] };
  // Старт: в поле со стенами карман целиком внутри.
  const sx = L.wrap ? Math.floor(rnd() * size) : 2 + Math.floor(rnd() * (size - 3));
  const sy = L.wrap ? Math.floor(rnd() * size) : 1 + Math.floor(rnd() * (size - 2));
  L.start = cellIndex(L, sx, sy);
  const pocket = startPocket(L);
  const keep = new Set<number>(pocket);
  // Кольцо вокруг кармана и клетка перед головой — без стен.
  for (const p of pocket) for (const [dx, dy] of N8) {
    const q = cellIndex(L, (p % size) + dx, Math.floor(p / size) + dy);
    if (q >= 0) keep.add(q);
  }
  L.walls = makeWalls(L, biome, c.wallShare, rnd, keep);
  const walls = new Set(L.walls);
  const free = (q: number) => q >= 0 && !walls.has(q) && !keep.has(q);
  const pocketSet = new Set(pocket);
  const all: number[] = [];
  for (let q = 0; q < size * size; q++) all.push(q);
  // Выход — среди самых далёких от старта клеток.
  if (goals.some((g) => g.type === 'exit')) {
    const cand = all.filter(free).sort((a, b) => dist(L, b, L.start) - dist(L, a, L.start));
    const top = cand.slice(0, Math.max(1, Math.ceil(cand.length * 0.15)));
    if (!top.length) return null;
    L.exit = top[Math.floor(rnd() * top.length)];
  }
  // Сундуки — в карманах подальше от старта и друг от друга.
  const chestGoal = goals.find((g) => g.type === 'chests');
  if (chestGoal && chestGoal.type === 'chests') {
    for (let t = 0; t < 300 && L.chests.length < chestGoal.n; t++) {
      const q = all[Math.floor(rnd() * all.length)];
      if (!free(q) || q === L.exit) continue;
      if (dist(L, q, L.start) < 3 || L.chests.some((o) => dist(L, o, q) < 3) || (L.exit >= 0 && dist(L, q, L.exit) < 2)) continue;
      // Карман сундука не задевает стартовый карман, стены и другие сундуки.
      const cp = chestPocket(L, q);
      if (cp.some((p) => pocketSet.has(p) || walls.has(p) || L.chests.some((o) => chestPocket(L, o).includes(p)))) continue;
      L.chests.push(q);
    }
    if (L.chests.length < chestGoal.n) return null;
  }
  const busy = new Set<number>(keep);
  for (const ch of L.chests) for (const p of chestPocket(L, ch)) busy.add(p);
  if (L.exit >= 0) busy.add(L.exit);
  const cand = all.filter((q) => !walls.has(q) && !busy.has(q));
  return { L, cand, count: Math.max(1, Math.round(density * (size * size - L.walls.length))) };
}

/** Одна попытка сгенерировать раскладку уровня. null — не вышло (ограничения не выполнились). */
export function generateLayout(epoch: number, i: number, c: CampConfig, seed: number, minesOverride?: number): LevelLayout | null {
  const rnd = rng(seed);
  const sk = skeleton(epoch, i, c, rnd);
  if (!sk) return null;
  const { L, cand } = sk;
  const goals = levelGoals(epoch, i);
  const count = minesOverride ?? sk.count;
  for (let k = 0; k < count && cand.length; k++) {
    const j = Math.floor(rnd() * cand.length);
    L.mines.push(cand[j]);
    cand.splice(j, 1);
  }
  // Цель «сапёр»: нужно столько одиночных мин, которые можно обвить.
  const def = goals.find((g) => g.type === 'defuse');
  if (def && def.type === 'defuse' && wrappable(L) < def.n) return null;
  const st = solveStats(L, epoch);
  if (st.rounds < 0) return null;
  // Цель «сапёр»: змейка должна успеть дорасти до длины, нужной для обвивания.
  if (def && def.type === 'defuse' && wrappable(L, growLength(st.digs)) < def.n) return null;
  return L;
}

// ---------------- режим «Альтернативный» ----------------

/** Поле раскладки для правила окна: открыты стартовый карман и карманы сундуков. */
export function clueGrid(L: LevelLayout): ClueGrid {
  const n = L.w * L.h;
  const g: ClueGrid = { w: L.w, h: L.h, wrap: L.wrap, wall: new Uint8Array(n), mine: new Uint8Array(n), open: new Uint8Array(n) };
  for (const q of L.walls) g.wall[q] = 1;
  for (const q of L.mines) g.mine[q] = 1;
  for (const q of startPocket(L)) g.open[q] = 1;
  for (const ch of L.chests) for (const q of chestPocket(L, ch)) if (!g.wall[q]) g.open[q] = 1;
  return g;
}

/**
 * Одна попытка для режима «Альтернативный»: мины ставятся по одной, и каждая остаётся, только если
 * правило окна (src/alt/clues.ts) после неё всё ещё выполняется при любом порядке копания.
 */
export function generateAltLayout(epoch: number, i: number, c: CampConfig, seed: number): { L: LevelLayout; target: number } | null {
  const rnd = rng(seed);
  const sk = skeleton(epoch, i, c, rnd);
  if (!sk) return null;
  const { L, cand, count } = sk;
  for (let k = cand.length - 1; k > 0; k--) {
    const j = Math.floor(rnd() * (k + 1));
    [cand[k], cand[j]] = [cand[j], cand[k]];
  }
  const g = clueGrid(L);
  if (!cluesHold(g, L.start)) return null;
  const cap = ALT.groupCap[Math.min(epoch, ALT.groupCap.length - 1)];
  // Для цели «сапёр» первые мины — одиночные, другие к ним не приклеиваются.
  const def = levelGoals(epoch, i).find((q) => q.type === 'defuse');
  const alone = def && def.type === 'defuse' ? def.n : 0;
  const target = Math.max(count, alone);
  const lone = new Set<number>();
  for (const q of cand) {
    if (L.mines.length >= target) break;
    const near = around(g, q).filter((j) => g.mine[j]);
    const first = L.mines.length < alone;
    if (near.length && (first || near.some((j) => lone.has(j)))) continue;
    // Размер группы, в которую попадёт мина.
    const group = new Set([q]);
    for (const a of group) for (const b of around(g, a)) if (g.mine[b]) group.add(b);
    if (group.size > cap) continue;
    if (first && !wrappable({ ...L, mines: [q] })) continue;
    g.mine[q] = 1;
    if (!cluesHold(g, L.start)) {
      g.mine[q] = 0;
      continue;
    }
    L.mines.push(q);
    if (first) lone.add(q);
  }
  if (!L.mines.length || wrappable(L) < alone) return null;
  // До каждой клетки без мины (сундуки, выход) можно доползти.
  const safe = flood(g, L.start, (q) => !g.mine[q] && !g.wall[q]);
  for (let q = 0; q < safe.length; q++) if (!safe[q] && !g.mine[q] && !g.wall[q]) return null;
  return { L, target };
}

/** Раскладки альтернативного уровня: правило окна держится всегда, мин — как можно ближе к норме уровня. */
export function findAltLayouts(n: number, c: CampConfig, count = c.layouts): LevelLayout[] {
  const { epoch, i } = levelPos(n);
  const found: { L: LevelLayout; miss: number; sig: string }[] = [];
  for (let t = 0; t < 2000; t++) {
    if (t >= ALT.tries && found.length >= count) break;
    const r = generateAltLayout(epoch, i, c, (Math.imul(n, 0x9e3779b1) ^ Math.imul(t + 1, 0xc2b2ae35)) | 0);
    if (!r) continue;
    const sig = r.L.mines.slice().sort((a, b) => a - b).join();
    if (found.some((f) => f.sig === sig)) continue;
    found.push({ L: r.L, miss: r.target - r.L.mines.length, sig });
    if (found.filter((f) => f.miss === 0).length >= count) break;
  }
  return found.sort((a, b) => a.miss - b.miss).slice(0, count).map((f) => f.L);
}

// ---------------- ручные уровни ----------------

interface HandLevel {
  n: number;
  rows: string[];
  goals: LevelGoal[];
}

/** Ручной уровень из JSON: . пол, # стена, S голова (карман 3×3 вокруг), E выход, C сундук, M мина. */
export function parseHand(h: HandLevel, wrap: boolean): LevelLayout {
  const H = h.rows.length;
  const W = Math.max(...h.rows.map((r) => r.length));
  const L: LevelLayout = { w: W, h: H, wrap, walls: [], start: 0, exit: -1, chests: [], mines: [] };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ch = h.rows[y][x] ?? '.';
      const i = y * W + x;
      if (ch === '#') L.walls.push(i);
      else if (ch === 'S') L.start = i;
      else if (ch === 'E') L.exit = i;
      else if (ch === 'C') L.chests.push(i);
      else if (ch === 'M') L.mines.push(i);
    }
  }
  return L;
}

/** Раскладка в виде строк (для hand-levels.json и отладки). */
export function layoutRows(L: LevelLayout): string[] {
  const rows: string[] = [];
  for (let y = 0; y < L.h; y++) {
    let r = '';
    for (let x = 0; x < L.w; x++) {
      const i = y * L.w + x;
      r += L.walls.includes(i) ? '#' : i === L.start ? 'S' : i === L.exit ? 'E' : L.chests.includes(i) ? 'C' : L.mines.includes(i) ? 'M' : '.';
    }
    rows.push(r);
  }
  return rows;
}

export const HAND_LEVELS = HAND as HandLevel[];

// ---------------- кеш и сборка уровня ----------------

const CACHE_KEYS: Record<CampMode, string> = { camp: 'snake-sweeper:campLayouts', alt: 'snake-sweeper:altLayouts' };

type Cache = { sig: string; levels: Record<string, LevelLayout[]> };

function readCache(sig: string, mode: CampMode): Cache {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEYS[mode]) || 'null') as Cache | null;
    if (c && c.sig === sig && c.levels) return c;
  } catch {
    /* нет хранилища */
  }
  return { sig, levels: {} };
}

function writeCache(c: Cache, mode: CampMode): void {
  try {
    localStorage.setItem(CACHE_KEYS[mode], JSON.stringify(c));
  } catch {
    /* переполнено — кеш не обязателен */
  }
}

export function resetLevelCache(): void {
  try {
    for (const k of Object.values(CACHE_KEYS)) localStorage.removeItem(k);
  } catch {
    /* нет хранилища */
  }
}

/** Найти N честных раскладок уровня (детерминированно от номера). */
export function findLayouts(n: number, c: CampConfig, count = c.layouts): LevelLayout[] {
  const { epoch, i } = levelPos(n);
  const out: LevelLayout[] = [];
  for (let t = 0; t < 4000 && out.length < count; t++) {
    const L = generateLayout(epoch, i, c, (Math.imul(n, 0x9e3779b1) ^ Math.imul(t + 1, 0x85ebca6b)) | 0);
    if (L) out.push(L);
  }
  return out;
}

/** Уровень по номеру: ручной из JSON или сгенерированный (из кеша — мгновенно). */
export function buildLevel(n: number, c: CampConfig = loadCampConfig(), mode: CampMode = 'camp'): CampLevel {
  const { epoch, i } = levelPos(n);
  const biome = levelBiome(epoch, i);
  const ev = levelEvents(epoch, i, c);
  if (mode === 'alt') {
    // События здесь — награда за ягоды, а не таймер, поэтому только хорошие.
    // Где хороших ещё нет (до «кубиковых» уровней), полоска даёт одно простое.
    ev.diceSec = 0;
    ev.events = ev.events.filter((k) => GOOD_EVENTS.includes(k));
    if (ev.newEvent && !ev.events.includes(ev.newEvent)) ev.newEvent = undefined;
    if (!ev.events.length) ev.events = [epoch === 0 ? 'split' : 'bubble'];
  }
  const { tickMs } = levelParams(epoch, i, c);
  // В альтернативном режиме правилу окна подчиняются все уровни, поэтому ручных раскладок в нём нет.
  const hand = mode === 'camp' && i <= 5 ? HAND_LEVELS.find((h) => h.n === n) : undefined;
  let layouts: LevelLayout[];
  let goals: LevelGoal[];
  if (hand) {
    layouts = [parseHand(hand, c.edges === 'wrap')];
    goals = hand.goals;
  } else {
    goals = levelGoals(epoch, i);
    const sig = mode === 'alt' ? `${configSig(c)}:alt1:${ALT.groupCap.join()}:${ALT.tries}` : configSig(c);
    const cache = readCache(sig, mode);
    layouts = cache.levels[n] ?? [];
    if (!layouts.length) {
      layouts = (mode === 'alt' ? findAltLayouts : findLayouts)(n, c, epoch === 0 ? 1 : c.layouts);
      cache.levels[n] = layouts;
      writeCache(cache, mode);
    }
  }
  const L0 = layouts[0];
  const safeCells = L0 ? L0.w * L0.h - L0.walls.length - L0.mines.length : 30;
  return { n, epoch, i, biome, goals, ...ev, tickMs, parMs: Math.round(safeCells * c.parPerCell * 1000), layouts, hand: !!hand };
}

/** Что нужно Run для уровня: змейка длиной 3 в кармане, цели, кубик. */
export function runSpec(lv: CampLevel, L: LevelLayout, mode: CampMode = 'camp'): LevelRunSpec {
  const sx = L.start % L.w;
  const sy = Math.floor(L.start / L.w);
  return {
    goals: lv.goals,
    diceSec: lv.diceSec,
    events: lv.events,
    newEvent: lv.newEvent,
    tickMs: lv.tickMs,
    alt: mode === 'alt' ? ALT : undefined,
    snake: [{ x: sx, y: sy }, { x: sx - 1, y: sy }, { x: sx - 2, y: sy }],
  };
}

/** Цель — повелительно и коротко (плашка в шапке и карточка на старте). */
export function goalTitle(g: LevelGoal): string {
  switch (g.type) {
    case 'clear':
      return 'Расчисти поле';
    case 'defuse':
      return g.n > 1 ? `Окружи ${g.n} мины, чтобы обезвредить` : 'Окружи мину, чтобы обезвредить';
    case 'exit':
      return 'Доберись до портала';
    case 'chests':
      return g.n > 1 ? `Собери ${g.n} сундука` : 'Собери сундук';
  }
}

/** Как выполнить цель — мелкая строка на карточке старта. */
export function goalHow(g: LevelGoal): string {
  switch (g.type) {
    case 'clear':
      return 'Открой все клетки без мин';
    case 'defuse':
      return 'Обвей мину телом со всех сторон — она погаснет';
    case 'exit':
      return 'Портал спрятан под плитами — найди его';
    case 'chests':
      return 'Раскопай клетки с сундуками';
  }
}

/** Текст цели со счётчиком. */
export function goalText(g: LevelGoal, left: number): string {
  if (left === 0) return `✓ ${goalTitle(g)}`;
  switch (g.type) {
    case 'clear':
      return `Расчисти поле · ещё ${left}`;
    case 'defuse':
      return `Окружи мину, чтобы обезвредить · ${g.n - left}/${g.n}`;
    case 'exit':
      return 'Доберись до портала';
    case 'chests':
      return `Собери сундуки · ${g.n - left}/${g.n}`;
  }
}

export const keyOf = key;
