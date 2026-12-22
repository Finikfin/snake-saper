// Кампания «Эволюция по уровням»: параметры уровня по номеру, генератор раскладок и проверка решателем.
// Уровни 1–5 каждой эпохи заданы в hand-levels.json (мины фиксированы), остальные строит генератор.
// Уровень определяется номером: для него ищется N честных раскладок, каждая попытка берёт следующую.
import { loadConfig } from '../evo/config';
import { EPOCHS, type Biome } from '../evo/epochs';
import type { AltRules, BonusKind, EvoEventKind, LevelGoal, LevelRunSpec } from '../evo/run';
import { hash, key, kx, ky } from '../evo/world';
import { around, cluesHold, flood, type ClueGrid } from '../alt/clues';
import { ALT, configSig, loadCampConfig, type CampConfig, type CampMode } from './config';
import HAND from './hand-levels.json';
import { cellIndex, chestPocket, LevelWorld, startPocket, type LevelLayout } from './level-world';
import { entityOf, placeEntity, plannedEntity } from './entities';
import { loadTune, onTuneChange, tuneSig } from './tune';

const lpe = () => Math.max(6, Math.min(20, Math.round(loadTune().levelsPerEpoch)));
/** Уровней в эпохе: ручка «Механики → Уровней в эпохе» (меняется сразу при сохранении ручки). */
export let LEVELS_PER_EPOCH = lpe();
export const EPOCH_COUNT = EPOCHS.length;
export let TOTAL_LEVELS = LEVELS_PER_EPOCH * EPOCH_COUNT;
onTuneChange(() => {
  LEVELS_PER_EPOCH = lpe();
  TOTAL_LEVELS = LEVELS_PER_EPOCH * EPOCH_COUNT;
});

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
  // При 20 уровнях — 1–6, 7–13, 14–20 (как было); при другом числе — те же доли.
  return bs[i <= Math.floor(LEVELS_PER_EPOCH * 0.3) ? 0 : i <= Math.floor(LEVELS_PER_EPOCH * 0.65) ? 1 : 2];
}

/** Множитель плотности биома в кампании. */
function biomeDensity(b: Biome): number {
  if (b.id === 'acid') return 1.3;
  // Сложность не сбрасывается: отмель в начале 2-й эпохи лишь чуть спокойнее.
  if (b.id === 'shallows') return loadTune().noEpochReset ? 0.92 : 0.8;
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
  const t = loadTune();
  const N = LEVELS_PER_EPOCH;
  if (N === 20 && t.goalDefuse && !t.chestsHard) {
    // Старое расписание (20 уровней, все цели) — как было до патча.
    if (i === 20) return epoch % 2 === 0 ? [{ type: 'clear' }, { type: 'chests', n: 2 }] : [{ type: 'exit' }, { type: 'defuse', n: 2 }];
    const g = GOALS[i];
    if (levelBiome(epoch, i).id === 'acid' && i % 2 === 0 && (g[0].type === 'clear' || g[0].type === 'exit')) return [{ type: 'chests', n: 2 }];
    return g;
  }
  const chests: LevelGoal = { type: 'chests', n: Math.max(1, Math.round(t.chestCount)) };
  // Испытание эпохи: две цели.
  if (i === N) return epoch % 2 === 0 ? [{ type: 'clear' }, chests] : [{ type: 'exit' }, chests];
  if (i === 1) return [{ type: 'clear' }];
  // Цикл: расчистка → портал → сундуки (+ «обвей мину», если включена), со сдвигом по эпохе.
  const cycle: LevelGoal[] = [{ type: 'clear' }, { type: 'exit' }, chests];
  if (t.goalDefuse) cycle.push({ type: 'defuse', n: i > N / 2 ? 2 : 1 });
  return [cycle[(i - 2 + epoch) % cycle.length]];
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

/** Потолок плотности мин на ранних уровнях: от 14% на первом до 24% к третьей эпохе, дальше без потолка. */
export function earlyDensityCap(n: number): number {
  const g = (n - 1) / (2 * LEVELS_PER_EPOCH);
  return g >= 1 ? Infinity : 0.14 + 0.1 * g;
}

/** Размер, плотность и тик уровня. */
export function levelParams(epoch: number, i: number, c: CampConfig): { size: number; density: number; tickMs: number } {
  const t = (i - 1) / (LEVELS_PER_EPOCH - 1);
  const T = loadTune();
  if (T.noEpochReset) {
    // Сложность идёт через всю игру (g), epochRamp добавляет крутизны; нигде не откатывается назад.
    const g = (levelNumber(epoch, i) - 1) / Math.max(1, TOTAL_LEVELS - 1);
    const r = T.epochRamp * g;
    let size = 7 + Math.round(g * 7) + Math.round(r * 2);
    if (i === LEVELS_PER_EPOCH) size += c.challengeExtra;
    if (T.portalWalled && levelGoals(epoch, i).some((q) => q.type === 'exit')) size = Math.max(8, size);
    size = Math.min(12, size);
    const density = Math.min(0.3, (0.15 + 0.09 * g + 0.05 * r) * T.difficulty);
    const tickMs = 450 - 110 * g - 30 * r;
    const d = density * biomeDensity(levelBiome(epoch, i));
    const n = levelNumber(epoch, i);
    const cap = T.easyStart ? earlyDensityCap(n) * T.difficulty : Infinity;
    return { size, density: Math.min(d, cap, n > 24 ? 0.16 * T.difficulty : Infinity), tickMs: Math.round(tickMs) };
  }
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
  return { size, density: density * biomeDensity(levelBiome(epoch, i)) * T.difficulty, tickMs: Math.round(tickMs) };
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
  // Корку и двери игрок рано или поздно открывает — решатель считает их обычными клетками.
  w.crustLocked = false;
  w.doorsLocked = false;
  const cells: [number, number][] = [];
  for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) if (!w.isWall(x, y)) cells.push([x, y]);
  const isClosed = (x: number, y: number) => !w.isOpen(x, y) && !w.isWall(x, y);
  for (let round = 0; round < 400; round++) {
    if (w.closedSafeLeft() === 0) return round;
    const safe = solveStep(w, cells, isClosed, subset);
    // Островки травы под предметами дают цифры, но копать можно только от травы, связанной со стартом.
    const reach = L.grass?.length ? new Set(w.gladeCells(L.start % L.w, Math.floor(L.start / L.w))) : null;
    let progress = false;
    for (const k of safe) {
      const x = kx(k);
      const y = ky(k);
      if (!isClosed(x, y)) continue;
      if (!N4.some(([dx, dy]) => w.isOpen(x + dx, y + dy) && !w.isWall(x + dx, y + dy) && (!reach || reach.has(w.k(x + dx, y + dy))))) continue;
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
  const T = loadTune();
  // Уровень-ловушка: старт заперт кольцом корки на расстоянии 3 от кармана; корка лопается за ягоды.
  if (isTrapLevel(epoch, i) && size >= 10) {
    const cx = sx - 1;
    const ring: number[] = [];
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== 3) continue;
      const q = cellIndex(L, cx + dx, sy + dy);
      if (q >= 0 && !ring.includes(q)) ring.push(q);
    }
    L.crust = ring;
    for (const q of ring) keep.add(q);
  }
  L.walls = makeWalls(L, biome, c.wallShare, rnd, keep);
  const walls = new Set(L.walls);
  const crust = new Set(L.crust ?? []);
  const free = (q: number) => q >= 0 && !walls.has(q) && !keep.has(q);
  const pocketSet = new Set(pocket);
  const all: number[] = [];
  for (let q = 0; q < size * size; q++) all.push(q);
  const portalClear: number[] = [];
  // Выход — среди самых далёких от старта клеток (или в самом дальнем углу).
  if (goals.some((g) => g.type === 'exit')) {
    const cand = all.filter(free).sort((a, b) => dist(L, b, L.start) - dist(L, a, L.start));
    const top = cand.slice(0, Math.max(1, Math.ceil(cand.length * (T.portalFar ? 0.05 : 0.15))));
    if (!top.length) return null;
    L.exit = top[Math.floor(rnd() * top.length)];
    if (T.portalWalled) {
      // Непробиваемые стены вокруг портала с одним проходом: к нему надо подобраться через мины.
      const ex = L.exit % size;
      const ey = Math.floor(L.exit / size);
      const sides = N4.filter(([dx, dy]) => {
        const q = cellIndex(L, ex + dx, ey + dy);
        // Щель и клетка за ней — внутри поля, без wrap-туннеля через край (бот и игрок упираются в тупик).
        const bx = ex + 2 * dx;
        const by = ey + 2 * dy;
        return q >= 0 && !keep.has(q) && bx >= 0 && by >= 0 && bx < size && by < size && ex + dx >= 0 && ey + dy >= 0 && ex + dx < size && ey + dy < size;
      });
      // Вход к порталу на ранних уровнях (3, 6) — со стороны, наиболее удалённой от старта.
      if (levelNumber(epoch, i) <= 6) {
        sides.sort((a, b) => dist(L, cellIndex(L, ex + b[0], ey + b[1]), L.start) - dist(L, cellIndex(L, ex + a[0], ey + a[1]), L.start));
      }
      const side = sides.length ? sides[levelNumber(epoch, i) <= 6 ? 0 : Math.floor(rnd() * sides.length)] : null;
      if (!side) return null;
      const gap = cellIndex(L, ex + side[0], ey + side[1]);
      const beyond = cellIndex(L, ex + 2 * side[0], ey + 2 * side[1]);
      for (const [dx, dy] of N8) {
        const q = cellIndex(L, ex + dx, ey + dy);
        if (q < 0 || q === gap || keep.has(q) || crust.has(q)) continue;
        walls.add(q);
      }
      // Проход наружу от щели не замуровывать: щель и клетка за ней — без стен и без мин.
      walls.delete(beyond);
      portalClear.push(gap, beyond);
      L.walls = [...walls];
    }
  }
  // Сундуки — подальше от старта и друг от друга. «Спрятанные» закопаны: открытого кармана нет.
  const chestGoal = goals.find((g) => g.type === 'chests');
  if (chestGoal && chestGoal.type === 'chests') {
    L.buried = T.chestsHard;
    const minStart = T.chestsHard ? Math.max(3, Math.round(size * 0.45)) : 3;
    const minApart = T.chestsHard ? Math.max(3, Math.round(size * 0.35)) : 3;
    for (let t = 0; t < 600 && L.chests.length < chestGoal.n; t++) {
      const q = all[Math.floor(rnd() * all.length)];
      if (!free(q) || q === L.exit || crust.has(q)) continue;
      const apart = t < 400 ? minApart : 3;
      if (dist(L, q, L.start) < (t < 400 ? minStart : 3) || L.chests.some((o) => dist(L, o, q) < apart) || (L.exit >= 0 && dist(L, q, L.exit) < 2)) continue;
      // Карман сундука не задевает стартовый карман, стены и другие сундуки.
      const cp = L.buried ? [q] : chestPocket(L, q);
      if (cp.some((p) => pocketSet.has(p) || walls.has(p) || L.chests.some((o) => chestPocket(L, o).includes(p)))) continue;
      L.chests.push(q);
    }
    if (L.chests.length < chestGoal.n) return null;
  }
  const busy = new Set<number>([...keep, ...portalClear]);
  for (const ch of L.chests) for (const p of L.buried ? [ch] : chestPocket(L, ch)) busy.add(p);
  if (L.exit >= 0) busy.add(L.exit);
  // Внутри ловушки мин нет: там змейка копает, чтобы набрать ягод на прорыв.
  if (L.crust) {
    const cx = sx - 1;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) busy.add(cellIndex(L, cx + dx, sy + dy));
  }
  // Патч 2: сундуки и портал лежат на траве — под ними заведомо нет мины.
  if (T.itemsOnGrass) {
    const grass = [...L.chests, ...(L.exit >= 0 ? [L.exit] : [])];
    if (grass.length) L.grass = grass;
  }
  const cand = all.filter((q) => !walls.has(q) && !busy.has(q));
  return { L, cand, count: Math.max(1, Math.round(density * (size * size - L.walls.length))) };
}

/**
 * Доля мин, поставленных по правилу окна: 1 — уровень без тупиков, проход всегда через нули (как раньше).
 * Так устроены windowLevels уровней (90%); на остальных — «windows» (дальше по цифрам).
 */
export function windowShare(epoch: number, i: number): number {
  const T = loadTune();
  // Патч 2: уровни без окон с нулём — не раньше второй эпохи (в первой окна есть всегда).
  if (T.easyStart && epoch < 1) return 1;
  const n = levelNumber(epoch, i);
  const h = ((Math.imul(n, 2246822519) >>> 0) % 1000) / 1000;
  return h < T.windowLevels ? 1 : Math.max(0, Math.min(1, T.windows));
}

/** Уровень-ловушка: во второй половине игры (с 61-го уровня), примерно каждый 4-й уровень, не испытание. */
export function isTrapLevel(epoch: number, i: number): boolean {
  const T = loadTune();
  if (!T.traps || i === LEVELS_PER_EPOCH || i < 3) return false;
  const n = levelNumber(epoch, i);
  return n > TOTAL_LEVELS * 0.55 && (n * 7 + 3) % 4 === 0;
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
  // До каждой клетки без мины (сундуки, выход) можно доползти.
  const g = clueGrid(L);
  const safe = flood(g, L.start, (q) => !g.mine[q] && !g.wall[q]);
  for (let q = 0; q < safe.length; q++) if (!safe[q] && !g.mine[q] && !g.wall[q]) return null;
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
  for (const q of L.grass ?? []) g.open[q] = 1;
  if (!L.buried) for (const ch of L.chests) for (const q of chestPocket(L, ch)) if (!g.wall[q]) g.open[q] = 1;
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
  // Ручка «Окна»: столько мин ставится с правилом окна, остальные — так, чтобы поле решалось по цифрам.
  const windowed = Math.max(alone, Math.round(target * windowShare(epoch, i)));
  const rest: number[] = [];
  for (const q of cand) {
    if (L.mines.length >= windowed) {
      if (!g.mine[q]) rest.push(q);
      continue;
    }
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
  // Остальные мины — без правила окна, но поле должно решаться по цифрам без угадываний.
  // Пробуем добавить всё, при неудаче — всё меньше (за 4 шага).
  let want = windowShare(epoch, i) < 1 ? target - L.mines.length : 0;
  if (want > 0) {
    const pool = rest.filter((q) => {
      const group = new Set([q]);
      for (const b of around(g, q)) if (g.mine[b]) group.add(b);
      return group.size <= cap && !(alone && around(g, q).some((j) => lone.has(j)));
    });
    const base = L.mines.slice();
    for (let step = 0; step < 4 && want > 0; step++) {
      L.mines = base.concat(pool.slice(0, want));
      if (solvable(L, epoch)) break;
      L.mines = base;
      want = Math.floor(want * 0.6);
    }
    g.mine.fill(0);
    for (const q of L.mines) g.mine[q] = 1;
  }
  if (!L.mines.length || wrappable(L) < alone) return null;
  // Спрятанные сундуки — среди мин: рядом с каждым хотя бы одна.
  if (L.buried && L.chests.some((ch) => !around(g, ch).some((j) => g.mine[j]))) return null;
  // Экспериментальная сущность — только на редких уровнях.
  const T = loadTune();
  if (T.entities) {
    const walled = L.exit >= 0 && T.portalWalled;
    const kind = T.placedItems ? plannedEntity(epoch, i, walled) : entityOf(levelNumber(epoch, i), T.entityRate, walled);
    if (kind) placeEntity(L, kind, rnd, T.placedItems);
    // Предметы на траве: клетки под ними открыты. Правило окна должно остаться в силе.
    if (T.itemsOnGrass && L.items?.length) {
      const under = L.items.filter((it) => it.kind !== 'door').map((it) => it.at);
      L.grass = [...(L.grass ?? []), ...under];
      for (const q of under) g.open[q] = 1;
      if (windowShare(epoch, i) === 1 && !cluesHold(g, L.start)) return null;
      if (!solvable(L, epoch)) return null;
    }
  }
  // До каждой клетки без мины (сундуки, выход) можно доползти.
  const safe = flood(g, L.start, (q) => !g.mine[q] && !g.wall[q]);
  for (let q = 0; q < safe.length; q++) if (!safe[q] && !g.mine[q] && !g.wall[q]) return null;
  return { L, target };
}

/** Раскладки альтернативного уровня: правило окна держится всегда, мин — как можно ближе к норме уровня. */
/** T-454: уровни, где первая сетка зерна даёт угадывания у бота, берут другую серию зёрен (номер уровня → соль). */
const ALT_SEED_SALT: Record<number, number> = { 83: 16 };

export function findAltLayouts(n: number, c: CampConfig, count = c.layouts): LevelLayout[] {
  const { epoch, i } = levelPos(n);
  const found: { L: LevelLayout; miss: number; sig: string }[] = [];
  for (let t = 0; t < 2000; t++) {
    if (t >= ALT.tries && found.length >= count) break;
    const r = generateAltLayout(epoch, i, c, (Math.imul(n, 0x9e3779b1) ^ Math.imul(t + 1, 0xc2b2ae35) ^ Math.imul(ALT_SEED_SALT[n] ?? 0, 0x27d4eb2f)) | 0);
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

/**
 * Сколько первых честных раскладок уровня пропустить: у них по плейтесту (farm:playtest, режим кампании)
 * есть мёртвый отрезок дольше 3 с — голова идёт к последней клетке без единого открытия.
 * Следующая раскладка той же генерации (тот же номер, тот же отбор) такого отрезка не даёт.
 */
export const LAYOUT_SKIP: Record<number, number> = { 3: 5, 5: 1, 6: 5, 15: 1, 16: 4, 24: 4, 27: 2, 28: 1, 34: 1, 36: 29, 48: 8, 52: 14, 60: 35 };

/** Найти N честных раскладок уровня (детерминированно от номера). */
export function findLayouts(n: number, c: CampConfig, count = c.layouts): LevelLayout[] {
  const { epoch, i } = levelPos(n);
  const out: LevelLayout[] = [];
  let skip = LAYOUT_SKIP[n] ?? 0;
  for (let t = 0; t < 4000 && out.length < count; t++) {
    const L = generateLayout(epoch, i, c, (Math.imul(n, 0x9e3779b1) ^ Math.imul(t + 1, 0x85ebca6b)) | 0);
    if (!L) continue;
    if (skip > 0) { skip--; continue; }
    out.push(L);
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
    const sig = mode === 'alt' ? `${configSig(c)}:alt4:${ALT.groupCap.join()}:${ALT.tries}:${tuneSig()}` : `${configSig(c)}:live3`;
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
    alt: mode === 'alt' ? altRules(lv) : undefined,
    snake: [{ x: sx, y: sy }, { x: sx - 1, y: sy }, { x: sx - 2, y: sy }],
  };
}

/** Пул бонусов эпохи (порядок — порядок знакомства по уровням: сначала самое понятное). */
export const EPOCH_BONUSES: BonusKind[][] = [
  ['meteor', 'bubble', 'zap', 'split'],
  ['fry', 'wave', 'pilot', 'bubble', 'meteor'],
  ['drill', 'meteor', 'scan', 'golden', 'diet'],
  ['zap', 'diet', 'drill', 'wave', 'fry'],
  ['wave', 'bubble', 'meteor', 'insight', 'split'],
  ['fry', 'golden', 'zap', 'diet', 'drill'],
  ['scan', 'zap', 'insight', 'pilot', 'wave'],
  ['meteor', 'golden', 'wave', 'insight', 'zap'],
  ['insight', 'golden', 'drill', 'zap', 'split'],
];

/** Набор бонусов уровня: один, на каждом третьем и на испытании эпохи — два. */
export function levelBonusSet(epoch: number, i: number): BonusKind[] {
  const pool = EPOCH_BONUSES[Math.min(epoch, EPOCH_BONUSES.length - 1)];
  const first = pool[(i - 1) % pool.length];
  if (i % 3 !== 0 && i !== LEVELS_PER_EPOCH) return [first];
  return [first, pool[(i + 1) % pool.length]];
}

/** Правила «Альтернативного» уровня: базовые ALT + ручки из «Механик». */
export function altRules(lv: CampLevel): AltRules {
  const T = loadTune();
  // Без новых бонусов и с силой 1 — старые хорошие события кубика (как до патча).
  const legacy = !T.newBonuses && T.bonusPower === 1;
  let bonuses: BonusKind[] = ['split', 'bubble', 'fry', 'pilot'];
  if (T.newBonuses) {
    bonuses.push('scan', 'diet', 'golden', 'drill', 'insight', 'meteor', 'zap', 'wave');
    if (T.levelBonuses) bonuses = levelBonusSet(lv.epoch, lv.i);
  }
  return {
    ...ALT,
    xpNeed: Math.max(1, Math.round(T.berriesPerBonus)),
    cellsPerBerry: Math.max(1, T.cellsPerBerry),
    defuseCost: Math.round(T.defuseCost),
    defuseXp: Math.round(T.defuseXp),
    digGrowEvery: T.digGrow ? Math.max(1, Math.round(T.digGrowEvery)) : 0,
    bonusPower: T.bonusPower,
    bonuses: legacy ? undefined : bonuses,
    bonusTiers: T.bonusTiers,
    progress: (lv.n - 1) / Math.max(1, TOTAL_LEVELS - 1),
    trapBerries: Math.max(1, Math.round(T.trapBerries)),
  };
}

/** Цель — повелительно и коротко (плашка в шапке и карточка на старте). */
export function goalTitle(g: LevelGoal): string {
  switch (g.type) {
    case 'clear':
      return 'Расчисти поле';
    case 'defuse':
      return g.n > 1 ? `Обвей ${g.n} мины` : 'Обвей мину';
    case 'exit':
      return 'Найди портал';
    case 'chests':
      return g.n > 1 ? `Откопай ${g.n} сундука` : 'Откопай сундук';
  }
}

/** Как выполнить цель — мелкая строка на карточке старта. */
export function goalHow(g: LevelGoal): string {
  switch (g.type) {
    case 'clear':
      return 'Все клетки без мин';
    case 'defuse':
      return 'Окружи её телом';
    case 'exit':
      return 'Он за стенами — ищи проход';
    case 'chests':
      return 'Они среди мин';
  }
}

/** Текст цели со счётчиком. */
export function goalText(g: LevelGoal, left: number): string {
  if (left === 0) return `✓ ${goalTitle(g)}`;
  switch (g.type) {
    case 'clear':
      return `Расчисти поле · ${left}`;
    case 'defuse':
      return `Обвей мину · ${g.n - left}/${g.n}`;
    case 'exit':
      return 'Найди портал';
    case 'chests':
      return `Сундуки · ${g.n - left}/${g.n}`;
  }
}

export const keyOf = key;
