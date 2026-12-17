/**
 * Арена: ядро аркады «длина — это жизнь» (farm/DESIGN_DECISIONS.md §1, T-203).
 * Строится на Run из src/evo/run.ts (правило окна, ягоды) через хуки `Run.arena`.
 *
 * Правила:
 *  - мина, укус моба (hurt) — минус половина длины; смерть, если осталось меньше minLength;
 *  - укус себя режет хвост с укушенного места, а не убивает;
 *  - ягода +1 (это делает Run);
 *  - цель — целевая длина (ArenaGoal 'length').
 * Всё, что происходит, пишется в `log` как ArenaEvent (metrics.ts).
 */
import { cluesHoldFast as cluesHold } from './clues-fast';
import { ALT } from '../../camp/config';
import { startPocket, type LevelLayout, type LevelWorld } from '../../camp/level-world';
import { FastLevelWorld } from './fast-world';
import { loadConfig } from '../../evo/config';
import { BONUS_TIER, Run, type ArenaHooks, type BonusKind, type Dir, type LevelRunSpec } from '../../evo/run';
import { around } from '../../alt/clues';
import { key, kx, ky, MAX_AREA } from '../../evo/world';
import type { ArenaRules } from './rules';
import { applyDepth } from './survival';
import { computeLevelMetrics, type ArenaEvent, type ArenaEventType, type LevelMetrics } from './metrics';

export type ArenaOutcome = 'playing' | 'won' | 'dead' | 'timeout';

/** Сколько длины отнимает удар: половина (округлена вниз), но не меньше 1. */
export const hitLoss = (length: number): number => Math.max(1, Math.floor(length / 2));

/** Маленький детерминированный генератор (без Math.random). */
function rngOf(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Раскладка арены: сквозное поле, мины по плотности. Вокруг стартового кармана и тела змейки мин нет —
 * правило окна: у входа всегда есть открытый ноль с закрытым соседом.
 */
/** Раскладка арены с элементами: створки (пары клеток) и гнёзда (кластеры мин) — индексы клеток поля. */
export interface ArenaLayout extends LevelLayout {
  valves?: number[][];
  nests?: number[][];
  /** Ягодные кусты: открытые клетки в опасной зоне (≥2 мин вокруг). */
  bushes?: number[];
}

export function arenaLayout(rules: ArenaRules, seed: number): ArenaLayout {
  const { width: w, height: h } = rules;
  const sx = Math.max(rules.startLength - 1, w >> 1) % w;
  const sy = h >> 1;
  const L: ArenaLayout = { w, h, wrap: !rules.scroll, walls: [], start: sy * w + sx, exit: -1, chests: [], mines: [] };
  const pocket = new Set(startPocket(L));
  // Зона без мин: карман, тело змейки и кольцо вокруг (по x от хвоста до +1 за головой, по y ±2).
  const banned = new Set(pocket);
  const mod = (a: number, n: number) => ((a % n) + n) % n;
  for (let dx = -rules.startLength; dx <= 1; dx++) {
    for (let dy = -2; dy <= 2; dy++) banned.add(mod(sy + dy, h) * w + mod(sx + dx, w));
  }
  const g = {
    w,
    h,
    wrap: !rules.scroll,
    wall: new Uint8Array(w * h),
    mine: new Uint8Array(w * h),
    open: new Uint8Array(w * h),
  };
  for (const p of pocket) g.open[p] = 1;
  // Элементы арены (отдельный генератор: без них раскладка мин та же, что раньше).
  const er = rngOf(seed ^ 0x7a3c9d15);
  const blocked = new Set(banned);
  const line = (a: number, vertical: boolean, len: number): number[] | null => {
    const x = a % w;
    const y = (a - x) / w;
    if (vertical ? y + len > h : x + len > w) return null;
    return Array.from({ length: len }, (_, i) => (vertical ? (y + i) * w + x : y * w + x + i));
  };
  const clear = (cs: number[]) => cs.every((c) => !blocked.has(c));
  const seal = (cs: number[]) => {
    for (const c of cs) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) blocked.add(mod(Math.floor(c / w) + dy, h) * w + mod((c % w) + dx, w));
  };
  /** Все прямые отрезки длины len по полю, начиная со случайного места (по кругу): перебор до первого подходящего. */
  const candidates = (len: number): number[][] => {
    const all: number[][] = [];
    for (let a = 0; a < w * h; a++) for (const vertical of [false, true]) {
      const cs = line(a, vertical, len);
      if (cs) all.push(cs);
    }
    const off = Math.floor(er() * all.length);
    return [...all.slice(off), ...all.slice(0, off)];
  };
  const valves: number[][] = [];
  for (let gi = 0; rules.valves && gi < rules.valves.count; gi++) {
    for (const cs of candidates(2)) {
      if (!clear(cs)) continue;
      valves.push(cs);
      seal(cs);
      for (const c of cs) g.open[c] = 1;
      break;
    }
  }
  const nests: number[][] = [];
  const nestMines = new Set<number>();
  for (let ni = 0; rules.nest && ni < rules.nest.count; ni++) {
    for (const cs of candidates(3)) {
      if (!clear(cs)) continue;
      for (const c of cs) g.mine[c] = 1;
      if (!cluesHold(g, L.start)) {
        for (const c of cs) g.mine[c] = 0;
        continue;
      }
      nests.push(cs);
      seal(cs);
      for (const c of cs) {
        nestMines.add(c);
        L.mines.push(c);
      }
      break;
    }
  }
  if (valves.length) {
    L.valves = valves;
    L.grass = valves.flat();
  }
  if (nests.length) L.nests = nests;
  const free = new Set<number>();
  for (let i = 0; i < w * h; i++) if (!banned.has(i) && !g.open[i] && !nestMines.has(i)) free.add(i);
  const rnd = rngOf(seed);
  const cells = [...free];
  const n = Math.min(cells.length + L.mines.length, Math.round(rules.mineDensity * (w * h - pocket.size)));
  while (cells.length > 0 && L.mines.length < n) {
    const c = cells.splice(Math.floor(rnd() * cells.length), 1)[0];
    g.mine[c] = 1;
    if (cluesHold(g, L.start)) L.mines.push(c);
    else g.mine[c] = 0;
  }
  // Кусты: открытая клетка в опасной зоне (больше всего мин вокруг, не меньше двух); ставим после мин.
  const bushes: number[] = [];
  const danger = (c: number): number => {
    let m = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        // Соседи по цифрам — только внутри поля (как nbrs8 мира), без переноса через край.
        const nx = (c % w) + dx;
        const ny = Math.floor(c / w) + dy;
        if ((dx || dy) && nx >= 0 && ny >= 0 && nx < w && ny < h && g.mine[ny * w + nx]) m++;
      }
    }
    return m;
  };
  for (let bi = 0; rules.bush && bi < rules.bush.count; bi++) {
    const cand: { c: number; d: number; r: number }[] = [];
    const usable = (c: number) => !banned.has(c) && !g.open[c] && !g.mine[c] && !nestMines.has(c) && !valves.some((v) => v.includes(c)) && !bushes.includes(c);
    for (let c = 0; c < w * h; c++) if (usable(c)) cand.push({ c, d: danger(c), r: er() });
    cand.sort((a, b) => b.d - a.d || a.r - b.r || a.c - b.c);
    const pick = cand.find(({ c }) => {
      // В разреженном поле опасную зону достраиваем: недостающие мины вокруг куста (если цифры по-прежнему решаются).
      const added: number[] = [];
      const x0 = c % w;
      const y0 = Math.floor(c / w);
      for (let dy = -1; dy <= 1 && danger(c) < 2; dy++) {
        for (let dx = -1; dx <= 1 && danger(c) < 2; dx++) {
          const nx = x0 + dx;
          const ny = y0 + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (!usable(j) || g.mine[j]) continue;
          g.mine[j] = 1;
          if (cluesHold(g, L.start)) added.push(j);
          else g.mine[j] = 0;
        }
      }
      g.open[c] = 1;
      if (danger(c) >= 2 && cluesHold(g, L.start)) {
        for (const j of added) L.mines.push(j);
        return true;
      }
      g.open[c] = 0;
      for (const j of added) g.mine[j] = 0;
      return false;
    });
    if (pick) bushes.push(pick.c);
  }
  if (bushes.length) {
    L.bushes = bushes;
    L.grass = [...(L.grass ?? []), ...bushes];
  }
  return L;
}

/** Клетка, которая скоро зарастёт: флаг «скоро зарастёт» для рисования (ui-dev). */
export interface RegrowWarning {
  cell: { x: number; y: number };
  /** Внутри зреет мина (кромка мигает коралловым). */
  mine: boolean;
  /** Тиков до зарастания. */
  ticksLeft: number;
}

/** Створка клапана для рисования и бота. */
export interface ValveView {
  cells: { x: number; y: number }[];
  /** Сейчас стена. */
  closed: boolean;
  /** Тиков до смены состояния. */
  ticksLeft: number;
  /** Идёт телеграф смены (последние telegraphSec). */
  warning: boolean;
}

interface ValveState {
  idx: number[];
  keys: number[];
  closed: boolean;
  /** Тик следующей смены. */
  due: number;
  /** Пора закрыться, но створка ждёт (змейка в проёме и т. п.). */
  pending: boolean;
  /** Сколько тиков створка уже ждёт, пока тело выйдет из проёма. */
  waited: number;
  warned: boolean;
  passed: boolean;
}

interface BushState {
  k: number;
  /** Тик следующего урожая. */
  due: number;
}

/** Заражённая клетка: ключ мира и тик заражения. */
interface BlightCell {
  k: number;
  since: number;
}

interface NestState {
  keys: number[];
  alive: boolean;
  due: number;
  warned: boolean;
}

/** «Выживание»: состояние бегущего поля для рисования и бота. */
export interface ScrollView {
  /** Сколько рядов ушло вниз. */
  depth: number;
  /** Тиков до сдвига. */
  ticksLeft: number;
  /** Идёт предупреждение: нижний ряд краснеет. */
  warning: boolean;
  /** Ряд, который уйдёт (y нижнего ряда). */
  edgeY: number;
}

export class Arena implements ArenaHooks {
  readonly run: Run;
  readonly log: ArenaEvent[] = [];
  readonly layout: LevelLayout;
  /** Тиков змейки с начала уровня. */
  tickCount = 0;
  outcome: ArenaOutcome = 'playing';
  /** Сколько длины потеряно за уровень (для звёзд). */
  damageTaken = 0;
  /** T-322: рассыпанные ягоды: клетка → тик, когда растают. */
  private readonly scattered = new Map<number, number>();
  /** T-322: сколько ягод рассыпано / подобрано / растаяло за уровень (метрики прототипа). */
  scatterStats = { dropped: 0, eaten: 0, melted: 0 };
  maxLength: number;
  private stepped = false;
  /** Клетки с предупреждением: ключ клетки мира → тик, когда зарастёт, и будет ли мина. */
  private readonly regrowing = new Map<number, { due: number; mine: boolean }>();
  private nextRegrowAt = 0;
  private readonly regrowRnd: () => number;
  private readonly closedCells: number;
  /** Мины: ключ → тик, когда её впервые заметили (возраст нетронутой мины). */
  private mineGraceUntil = 0;
  private mineHitTick = -1;
  /** Клетки, с которых уже засчитан обход по цифре (skirt). */
  private readonly skirted = new Set<number>();
  private readonly mineSince = new Map<number, number>();
  /** Мины, которые трескаются (телеграф): ключ → тик вылупления. */
  private readonly hatching = new Map<number, number>();
  /** Живые охотники (вылупившиеся из мин): клетка мира и тик рождения. */
  /** Тик, до которого охотники замерли после укуса. */
  private biteGraceUntil = 0;
  /** Тик последнего объявленного вылупления. */
  private lastHatchAt = -1e9;
  private readonly hunterList: { k: number; k0: number; born: number }[] = [];
  private readonly nearFlagged = new Set<string>();
  private readonly fw: FastLevelWorld;
  private readonly valveList: ValveState[] = [];
  private readonly nestList: NestState[] = [];
  /** Ключи клеток всех гнёзд: эти мины не вылупляются сами. */
  private readonly nestKeys = new Set<number>();
  private readonly bushList: BushState[] = [];
  /** Заражённые клетки (стены) по порядку заражения. */
  private readonly blightCells: BlightCell[] = [];
  /** Клетка, которая заражается (телеграф): тик заражения. */
  private blightPending: { k: number; due: number; near: boolean } | null = null;
  private nextBlightAt = 0;
  private blightEdge = 0;

  /** «Выживание»: глубина (рядов ушло вниз), тик последнего сдвига, предупреждение показано, сид рядов. */
  depth = 0;
  private lastScrollAt = 0;
  private scrollWarned = false;
  private readonly seed: number;
  readonly rules: ArenaRules;

  constructor(
    rulesIn: ArenaRules,
    seed: number,
    /** Своя раскладка (тесты, обучающий уровень); по умолчанию — генератор. */
    layout: LevelLayout = arenaLayout(rulesIn, seed),
  ) {
    this.seed = seed;
    // Давление «Выживания» растёт с глубиной и пишется в правила партии: у партии своя копия, пресет не портится.
    const rules: ArenaRules = rulesIn.scroll
      ? { ...rulesIn, threats: [...rulesIn.threats], scroll: { ...rulesIn.scroll, milestones: [...rulesIn.scroll.milestones] } }
      : rulesIn;
    this.rules = rules;
    this.layout = layout;
    const L = this.layout;
    const world = new FastLevelWorld(loadConfig(), 0, seed, L, 'ocean' as never);
    this.fw = world;
    const sx = L.start % L.w;
    const sy = Math.floor(L.start / L.w);
    const bonuses = rules.bonuses.filter((b): b is BonusKind => b in BONUS_TIER);
    const spec: LevelRunSpec = {
      // Цель Run — недостижимая: победу объявляет арена по длине.
      goals: [{ type: 'exit' }],
      diceSec: 0,
      events: [],
      tickMs: rules.tickMs || 420, // «Пазл»: tickMs 0 — Run нужен номинальный шаг, змейку двигает move()
      alt: {
        ...ALT,
        minLength: rules.minLength,
        defuseCost: 0,
        digGrowEvery: 0,
        bonuses: bonuses.length ? bonuses : undefined,
        // Без бонусов полоска не нужна.
        xpNeed: bonuses.length ? rules.xpNeed : Infinity,
      },
      snake: Array.from({ length: rules.startLength }, (_, i) => ({ x: sx - i, y: sy })),
    };
    this.regrowRnd = rngOf(seed ^ 0x5bd1e995);
    this.nextRegrowAt = this.regrowIntervalTicks;
    this.run = Run.forLevel(loadConfig(), 0, world, spec, '', seed);
    this.run.arena = this;
    this.maxLength = rules.startLength;
    this.closedCells = L.w * L.h - startPocket(L).length - (L.grass?.length ?? 0);
    const AL = L as ArenaLayout;
    const keyOf = (i: number) => world.k(i % L.w, Math.floor(i / L.w));
    const vr = rules.valves;
    if (vr) {
      const cycle = this.byMoves ? this.rules.valveMoves : this.secTicks(vr.cycleSec);
      (AL.valves ?? []).slice(0, vr.count).forEach((idx, gi) => {
        const v: ValveState = { idx, keys: idx.map(keyOf), closed: gi % 2 === 1, due: cycle, pending: false, waited: 0, warned: false, passed: false };
        if (v.closed) for (const i of idx) world.setValveWall(i, true);
        this.valveList.push(v);
      });
    }
    if (rules.blight) {
      this.nextBlightAt = this.secTicks(rules.blight.spreadSec);
      this.blightEdge = Math.floor(rngOf(seed ^ 0x2f6b1c07)() * L.w);
    }
    if (rules.bush) {
      for (const i of (AL.bushes ?? []).slice(0, rules.bush.count)) this.bushList.push({ k: keyOf(i), due: this.secTicks(rules.bush.growSec) });
    }
    const nr = rules.nest;
    if (nr) {
      for (const idx of (AL.nests ?? []).slice(0, nr.count)) {
        const keys = idx.map(keyOf);
        for (const k of keys) this.nestKeys.add(k);
        this.nestList.push({ keys, alive: true, due: this.secTicks(nr.spawnSec), warned: false });
      }
    }
  }

  /** «Пазл»: часы мира считают ходы игрока, а не секунды (docs/mechanics/mode-puzzle.md). */
  get byMoves(): boolean {
    return this.rules.clock === 'moves';
  }

  private secTicks(sec: number): number {
    if (this.byMoves) return Math.max(1, Math.round(sec));
    return Math.max(1, Math.round((sec * 1000) / this.rules.tickMs));
  }

  /** Секунды Классики или ходы «Пазла» → тики арены. */
  private units(sec: number, moves: number): number {
    return this.byMoves ? Math.max(1, Math.ceil(moves)) : Math.ceil((sec * 1000) / this.rules.tickMs);
  }

  /** «Пазл»: один ход игрока: свайп + шаг мира. false — змейка упёрлась и ход не состоялся (счётчик не тратится). */
  move(d: Dir): boolean {
    if (this.outcome !== 'playing') return false;
    this.run.input(d);
    return this.tick();
  }

  /** «Пазл»: осталось ходов (Infinity — без лимита). */
  get movesLeft(): number {
    return this.rules.moveLimit > 0 ? Math.max(0, this.rules.moveLimit - this.tickCount) : Infinity;
  }

  /** «Пазл»: звёзды уровня (0 — не пройден): 1 — цель; +1 — уложился в par; +1 — без потерянной длины. */
  get stars(): number {
    if (this.outcome !== 'won') return 0;
    const { par } = this.rules;
    return 1 + (par > 0 && this.tickCount <= par ? 1 : 0) + (this.damageTaken === 0 ? 1 : 0);
  }

  get length(): number {
    return this.run.snake.length;
  }

  /** Длина с учётом ягод, которые змейка ещё отрастит. */
  private get lengthAfter(): number {
    return this.run.snake.length + this.run.pendingGrow;
  }

  input(d: Dir): void {
    this.run.input(d);
  }

  /** Записать событие (для внешних угроз и бонусов: мобы, предупреждения). */
  record(type: ArenaEventType, cell: { x: number; y: number }, extra: Partial<ArenaEvent> = {}): void {
    this.log.push({ tick: this.tickCount, type, cell, length: this.lengthAfter, ...extra });
  }

  // ---------- хуки Run ----------

  onStep(): void {
    this.stepped = true;
  }

  mine(cell: number): boolean {
    return this.hurtAt('mine', cell);
  }

  selfBite(idx: number, cell: number): boolean {
    const keep = idx;
    const lost = this.run.snake.length - keep;
    if (lost <= 0) return true;
    if (keep < this.rules.minLength) return this.kill('self', cell, lost, keep);
    this.run.arenaCut(keep);
    this.damageTaken += lost;
    this.logHit('self', cell, keep + this.run.pendingGrow);
    this.scatter(lost, cell);
    return true;
  }

  damage(cause: string, cell: number): void {
    this.hurtAt(cause, cell);
  }

  // ---------- публичное API угроз ----------

  /** Угроза нанесла удар (укус моба, угорь): минус половина длины. true — змейка жива. */
  hurt(kind: string, cell?: number): boolean {
    const h = this.run.head;
    return this.hurtAt(kind, cell ?? this.run.world.k(h.x, h.y));
  }

  private hurtAt(kind: string, cell: number): boolean {
    if (this.outcome !== 'playing') return false;
    // Окно милости: со следующего тика после удара (в том же тике — тот же шаг, второй раз не щадим).
    if (kind === 'mine' && this.tickCount > this.mineHitTick && this.tickCount < this.mineGraceUntil) return true;
    const len = this.run.snake.length;
    // Милость: пока длина выше порога, удар не добивает — режем не глубже minLength (смерть только от удара на самом пороге).
    const lost = len > this.rules.minLength ? Math.min(hitLoss(len), len - this.rules.minLength) : hitLoss(len);
    const keep = len - lost;
    // Режем до keep: если это мина под головой, шаг добавит голову и уберёт хвост, итог тот же keep.
    if (keep < this.rules.minLength) return this.kill(kind, cell, lost, keep);
    this.run.arenaCut(keep);
    this.damageTaken += lost;
    if (kind === 'mine') {
      this.mineHitTick = this.tickCount;
      this.grownMines.delete(cell);
    }
    this.mineGraceUntil = this.tickCount + this.units(this.rules.mineGraceSec, this.rules.mineGraceMoves);
    this.logHit(kind, cell, keep + this.run.pendingGrow);
    this.scatter(lost, cell);
    return true;
  }

  /** T-322: потерянная длина падает ягодами рядом с ударом и тает через scatterLoss секунд. */
  private scatter(lost: number, cell: number): void {
    const sec = this.rules.scatterLoss;
    if (sec <= 0 || lost <= 0 || this.byMoves) return;
    const w = this.run.world as LevelWorld;
    const born = this.dropBerries(w, cell, [], this.run.occupancy(), lost);
    const due = this.tickCount + Math.ceil((sec * 1000) / this.rules.tickMs);
    for (const c of born) this.scattered.set(c, due);
    this.scatterStats.dropped += born.length;
  }

  /** T-322: подобранные ягоды выходят из учёта, просроченные — тают. */
  private scatterStep(): void {
    if (!this.scattered.size) return;
    const A = this.run.level!.alt!;
    for (const [c, due] of [...this.scattered]) {
      if (!A.berries.has(c)) {
        this.scattered.delete(c);
        this.scatterStats.eaten++;
      } else if (this.tickCount >= due) {
        A.berries.delete(c);
        this.scattered.delete(c);
        this.scatterStats.melted++;
      }
    }
  }

  private kill(kind: string, cell: number, lost: number, keep: number): boolean {
    this.damageTaken += lost;
    this.logHit(kind, cell, keep);
    this.outcome = 'dead';
    this.run.arenaDie(kind, cell);
    this.log.push({ tick: this.tickCount, type: 'death', cell: this.xy(cell), length: keep, cause: kind });
    return false;
  }

  private logHit(kind: string, cell: number, length: number): void {
    this.log.push({ tick: this.tickCount, type: 'hit', cell: this.xy(cell), length, kind });
  }

  private xy(k: number): { x: number; y: number } {
    return { x: kx(k), y: ky(k) };
  }

  // ---------- ход ----------

  /** Один тик змейки. false — уровень закончен или змейка стоит (упёрлась и ждёт ввода). */
  tick(): boolean {
    const run = this.run;
    if (this.outcome !== 'playing' || run.state !== 'playing') return false;
    const fx0 = run.fx.length;
    const before = this.nearestBerry(run.head.x, run.head.y);
    const prevIdx = this.headIdx();
    this.stepped = false;
    for (let guard = 0; guard < 400 && !this.stepped && run.state === 'playing'; guard++) run.update(Math.min(50, run.tickMs));
    if (!this.stepped) return false;
    this.tickCount++;

    let progress = false;
    for (const e of run.fx.slice(fx0)) {
      const head = { x: run.head.x, y: run.head.y };
      switch (e.t) {
        case 'open':
          if (e.head) {
            this.record('dig', head, this.isZeroHere() ? { kind: 'zero' } : {});
            progress = true;
          }
          break;
        case 'berry':
          this.record('berry', this.xy(e.at));
          progress = true;
          break;
        case 'defuse':
          for (const m of e.mines) {
            this.record('wrap', this.xy(m), { kind: 'mine' });
            // T-313: выросшую мину обвили, не наступив, — угроза обойдена.
            if (this.grownMines.delete(m)) this.record('dodge', this.xy(m), { kind: 'regrow' });
          }
          progress = progress || e.mines.length > 0;
          break;
        case 'bonus':
          this.record('bonus', head, { kind: e.kind });
          break;
      }
      // T-319: клетки, открытые не копанием головы (метеор, бур, молния, волна, золото), — разрушение бонусом.
      if (e.t === 'open' && !e.head && e.keys.length) this.record('bonus_break', head, { count: e.keys.length });
    }
    if (this.isDead) return true;
    this.valveStep();
    if (this.isDead) return true;
    this.hunterStep();
    if (this.isDead) return true;
    this.nestStep();
    this.blightStep();
    this.bushStep();
    this.scatterStep();
    this.regrowStep();
    this.skirtCheck(prevIdx);
    this.nearMissStep();
    if (this.rules.scroll) {
      this.scrollStep();
      if (this.isDead) return true;
    }
    const after = this.nearestBerry(run.head.x, run.head.y);
    this.record('move', { x: run.head.x, y: run.head.y }, { toward: progress || (before !== null && after !== null && after < before) });
    this.maxLength = Math.max(this.maxLength, run.snake.length);
    this.checkEnd();
    return true;
  }

  private headIdx(): number {
    const { w, h } = this.layout;
    const hd = this.run.head;
    return (((hd.y % h) + h) % h) * w + (((hd.x % w) + w) % w);
  }

  /** Голова стоит на открытом нуле: рядом нет мин. */
  private isZeroHere(): boolean {
    const g = (this.run.world as LevelWorld).clueGrid();
    const i = this.headIdx();
    return !g.mine[i] && !around(g, i).some((j) => g.mine[j]);
  }

  /**
   * Обход по цифре: клетка p открыта, её цифра n > 0 и закрытых соседей ровно n (все — мины по цифре);
   * змейка ушла с p на открытую клетку, не наступив на закрытую. Один раз на клетку p.
   */
  private skirtCheck(p: number): void {
    if (this.skirted.has(p) || this.headIdx() === p) return;
    const g = (this.run.world as LevelWorld).clueGrid();
    const here = this.headIdx();
    if (!g.open[p] || g.wall[p] || !g.open[here]) return;
    let n = 0;
    for (const j of around(g, p)) if (g.mine[j]) n++;
    if (n === 0) return;
    const closed = around(g, p).filter((j) => !g.open[j] && !g.wall[j]);
    if (closed.length !== n) return;
    this.skirted.add(p);
    this.record('skirt', { x: closed[0] % this.layout.w, y: Math.floor(closed[0] / this.layout.w) }, { kind: 'number' });
  }

  /** «На волосок»: голова прошла рядом с угрозой и не пострадала. Одна запись на угрозу. */
  private nearMissStep(): void {
    const hx = this.run.head.x;
    const hy = this.run.head.y;
    const flag = (id: string, k: number, kind: string, reach: number): void => {
      if (this.nearFlagged.has(id)) return;
      if (Math.max(Math.abs(kx(k) - hx), Math.abs(ky(k) - hy)) > reach) return;
      this.nearFlagged.add(id);
      this.record('near_miss', this.xy(k), { kind });
    };
    for (const h of this.hunterList) flag(`h${h.born}:${h.k0}`, h.k, 'hunter', 2);
    for (const [k, due] of this.hatching) flag(`m${k}:${due}`, k, 'hunter', 1);
    for (const [k, v] of this.regrowing) if (v.mine) flag(`r${k}:${v.due}`, k, 'regrow', 1);
  }

  private get isDead(): boolean {
    return this.run.state === 'dead';
  }

  /** Расстояние до цели хода (ягода, иначе закрытая клетка); поле тороидальное (змейка переходит через край), как и у бота. */
  private nearestBerry(x: number, y: number): number | null {
    const A = this.run.level!.alt!;
    const w = this.layout.w;
    const h = this.layout.h;
    const torus = (cx: number, cy: number) => {
      const dx = Math.abs(cx - x);
      const dy = Math.abs(cy - y);
      return Math.min(dx, w - dx) + Math.min(dy, h - dy);
    };
    let best: number | null = null;
    for (const k of A.berries) {
      const d = torus(kx(k), ky(k));
      if (best === null || d < best) best = d;
    }
    if (best !== null) return best;
    // Ягод нет: цель — копать, то есть ближайшая закрытая клетка (так же целится бот и игрок).
    const world = this.run.world;
    for (let cy = 0; cy < h; cy++) {
      for (let cx = 0; cx < w; cx++) {
        if (world.isOpen(cx, cy) || world.isWall(cx, cy)) continue;
        const d = torus(cx, cy);
        if (best === null || d < best) best = d;
      }
    }
    return best;
  }

  private checkEnd(): void {
    const g = this.rules.goal;
    if (g.kind === 'length' && this.run.snake.length >= g.target) {
      this.outcome = 'won';
      this.run.arenaWin();
      return;
    }
    if (this.rules.moveLimit > 0 && this.tickCount >= this.rules.moveLimit) {
      // «Пазл»: ходы кончились, а цели нет — попытка проиграна (поле то же, перезапуск мгновенный).
      this.outcome = 'timeout';
      this.run.arenaDie('moves');
      this.log.push({ tick: this.tickCount, type: 'death', cell: { x: this.run.head.x, y: this.run.head.y }, length: this.run.snake.length, cause: 'moves' });
      return;
    }
    if (this.rules.durationSec > 0 && (this.tickCount * this.rules.tickMs) / 1000 >= this.rules.durationSec) {
      this.outcome = 'timeout';
      if (g.kind === 'maxLength') this.run.arenaWin();
      else {
        this.run.arenaDie('time');
        this.log.push({ tick: this.tickCount, type: 'death', cell: { x: this.run.head.x, y: this.run.head.y }, length: this.run.snake.length, cause: 'time' });
      }
    }
  }

  // ---------- «Выживание»: поле едет вниз (T-656) ----------

  /** Бегущее поле: глубина, тиков до сдвига, идёт ли предупреждение. null — поле стоит. */
  get scrollView(): ScrollView | null {
    const sc = this.rules.scroll;
    if (!sc) return null;
    const ticksLeft = Math.max(0, this.lastScrollAt + sc.everyTicks - this.tickCount);
    return { depth: this.depth, ticksLeft, warning: ticksLeft <= this.secTicks(sc.warnSec), edgeY: this.layout.h - 1 };
  }

  private scrollStep(): void {
    const sc = this.rules.scroll;
    if (!sc || this.outcome !== 'playing') return;
    const left = this.lastScrollAt + sc.everyTicks - this.tickCount;
    if (left > 0) {
      if (!this.scrollWarned && left <= this.secTicks(sc.warnSec)) {
        this.scrollWarned = true;
        this.record('threat', { x: this.layout.w >> 1, y: this.layout.h - 1 }, { kind: 'scroll' });
      }
      return;
    }
    this.doScroll();
  }

  /** Нижний ряд уходит за край (хвост в нём отрезается, голова — смерть), поле едет вниз, сверху въезжает новый ряд. */
  private doScroll(): void {
    const { w, h } = this.layout;
    const run = this.run;
    const world = this.fw;
    const A = run.level!.alt!;
    const bottom = h - 1;
    const snake = run.snake;
    let cutAt = snake.findIndex((p) => p.y === bottom);
    // Милость, как у мины: пока длина выше порога, край режет не глубже minLength (добивает только голова за краем или удар на пороге).
    if (cutAt > 0 && cutAt < this.rules.minLength && snake.length > this.rules.minLength) cutAt = this.rules.minLength;
    if (cutAt === 0) {
      this.kill('edge', world.k(snake[0].x, snake[0].y), snake.length, 0);
      return;
    }
    let cut = false;
    if (cutAt > 0) {
      const lost = snake.length - cutAt;
      const at = world.k(snake[cutAt].x, snake[cutAt].y);
      if (cutAt < this.rules.minLength) {
        this.kill('edge', at, lost, cutAt);
        return;
      }
      run.arenaCut(cutAt);
      this.damageTaken += lost;
      this.logHit('edge', at, cutAt + run.pendingGrow);
      cut = true;
    }
    // Охотник и мина за краем пропадают: это бесплатный способ избавиться от угрозы.
    for (const hn of [...this.hunterList]) {
      if (ky(hn.k) !== bottom) continue;
      this.hunterList.splice(this.hunterList.indexOf(hn), 1);
      this.record('dodge', this.xy(hn.k), { kind: 'hunter' });
    }
    if (!cut) this.record('dodge', { x: w >> 1, y: bottom }, { kind: 'scroll' });
    const down = (k: number): number => key(kx(k), ky(k) + 1);
    const keep = (k: number): boolean => ky(k) + 1 < h;
    world.scrollDown();
    for (const p of snake) p.y++;
    const inner = run as unknown as { history: { x: number; y: number }[][] };
    for (const hs of inner.history) for (const p of hs) p.y++;
    if (run.daughter) run.daughter.y++;
    const moved = (set: Set<number>): void => {
      const next = [...set].filter(keep).map(down);
      set.clear();
      for (const k of next) set.add(k);
    };
    moved(A.berries);
    moved(A.found);
    A.fresh = A.fresh.filter(keep).map(down);
    if (A.golden !== undefined && A.golden >= 0) A.golden = keep(A.golden) ? down(A.golden) : -1;
    const movedMap = <V>(m: Map<number, V>): void => {
      const next = [...m].filter(([k]) => keep(k)).map(([k, v]) => [down(k), v] as [number, V]);
      m.clear();
      for (const [k, v] of next) m.set(k, v);
    };
    movedMap(this.mineSince);
    movedMap(this.hatching);
    movedMap(this.scattered);
    moved(this.grownMines);
    for (const hn of this.hunterList) {
      hn.k = down(hn.k);
      hn.k0 = down(hn.k0);
    }
    const nextSkirt = [...this.skirted].filter((i) => i + w < w * h).map((i) => i + w);
    this.skirted.clear();
    for (const i of nextSkirt) this.skirted.add(i);

    this.depth++;
    this.lastScrollAt = this.tickCount;
    this.scrollWarned = false;
    applyDepth(this.rules, this.depth);
    run.level!.spec.tickMs = this.rules.tickMs;
    this.newRow();
    this.record('scroll', { x: 0, y: 0 }, { kind: `depth${this.depth}` });
    if (this.rules.scroll!.milestones.includes(this.depth)) this.milestone();
  }

  /** Новый верхний ряд: мины по плотности глубины (правило окна и «не больше 2 подряд»), ягода с шансом 0,6, золотая каждые 10 рядов. */
  private newRow(): void {
    const { w } = this.layout;
    const sc = this.rules.scroll!;
    const rnd = rngOf((this.seed ^ 0x51ed270b) + Math.imul(this.depth, 0x9e3779b1));
    const world = this.fw;
    const A = this.run.level!.alt!;
    const order = Array.from({ length: w }, (_, i) => i);
    for (let i = w - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const mines = new Set<number>();
    const want = this.depth <= sc.safeRows ? 0 : Math.round(w * this.rules.mineDensity);
    const g = world.clueGrid();
    // Верх запечатан старыми минами (лесенка по диагонали): снимаем самые дешёвые мины на пути, чтобы безопасный путь был всегда.
    if (!this.topReachable(g)) this.unseal(g);
    for (const c of order) {
      if (mines.size >= want) break;
      if ((mines.has(c - 1) && mines.has(c - 2)) || (mines.has(c + 1) && mines.has(c + 2)) || (mines.has(c - 1) && mines.has(c + 1))) continue;
      world.rowMineOn(c);
      // Правило окна: новая мина не должна запечатать верх от открытой клетки.
      if (!this.topReachable(g)) {
        world.rowMineOff(c);
        continue;
      }
      mines.add(c);
    }
    this.rowFair = this.topReachable(g);
    if (!this.rowFair) this.unfairRows++;
    const rest = order.filter((c) => !mines.has(c));
    if (rest.length && rnd() < 0.6) A.berries.add(world.k(rest.shift() as number, 0));
    if (this.depth % 10 === 0 && rest.length && (A.golden === undefined || A.golden < 0)) A.golden = world.k(rest.shift() as number, 0);
  }

  /** Самый дешёвый путь от открытой клетки к верхнему ряду: мины на нём снимаются (случается редко, ~1 ряд из 500). */
  private unseal(g: { w: number; h: number; wall: Uint8Array; mine: Uint8Array; open: Uint8Array }): void {
    const { w, h } = g;
    const n = w * h;
    const cost = new Int32Array(n).fill(1 << 20);
    const from = new Int32Array(n).fill(-1);
    const dq: number[] = [];
    for (let i = 0; i < n; i++) {
      if (g.open[i] && !g.wall[i]) {
        cost[i] = 0;
        dq.push(i);
      }
    }
    // Дейкстра на малом поле: стоимость шага — мина в клетке.
    const done = new Uint8Array(n);
    for (;;) {
      let best = -1;
      for (const i of dq) if (!done[i] && (best < 0 || cost[i] < cost[best])) best = i;
      if (best < 0) return;
      done[best] = 1;
      const x = best % w;
      for (const j of [best - w, best + w, x > 0 ? best - 1 : -1, x < w - 1 ? best + 1 : -1]) {
        if (j < 0 || j >= n || g.wall[j] || done[j]) continue;
        const c = cost[best] + (g.mine[j] ? 1 : 0);
        if (c < cost[j]) {
          cost[j] = c;
          from[j] = best;
          dq.push(j);
        }
      }
      if (best < w) {
        for (let i = best; i >= 0; i = from[i]) if (g.mine[i]) this.fw.rowMineOff(i);
        return;
      }
    }
  }

  /** Есть ли безопасный путь (по клеткам без мин) от открытой клетки до верхнего ряда: новый ряд его не запечатал. */
  private topReachable(g: { w: number; h: number; wall: Uint8Array; mine: Uint8Array; open: Uint8Array }): boolean {
    const { w, h } = g;
    const seen = new Uint8Array(w * h);
    const q: number[] = [];
    for (let i = 0; i < w * h; i++) {
      if (g.open[i] && !g.wall[i] && !g.mine[i]) {
        seen[i] = 1;
        q.push(i);
      }
    }
    for (let n = 0; n < q.length; n++) {
      const i = q[n];
      if (i < w) return true;
      const x = i % w;
      for (const j of [i - w, i + w, x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1]) {
        if (j < 0 || j >= w * h || seen[j] || g.wall[j] || g.mine[j]) continue;
        seen[j] = 1;
        q.push(j);
      }
    }
    return h === 0;
  }

  /** «Выживание»: безопасный путь к верху после последнего ряда есть (метрика честности). */
  rowFair = true;
  /** «Выживание»: сколько рядов въехало с нарушенным правилом окна. */
  unfairRows = 0;

  /** Веха глубины: золотая вспышка (событие unlock) и ягода-награда на свободной открытой клетке. */
  private milestone(): void {
    const A = this.run.level!.alt!;
    const w = this.run.world as LevelWorld;
    const head = this.run.head;
    const body = this.run.occupancy();
    const free = w.gladeCells(head.x, head.y).filter((k) => !body.has(k) && !A.berries.has(k));
    if (free.length) {
      const born = free[Math.floor(rngOf(this.seed ^ this.depth)() * free.length)];
      A.berries.add(born);
      this.run.fx.push({ t: 'berrySpawn', keys: [born] });
    }
    this.record('unlock', { x: head.x, y: head.y }, { kind: `milestone${this.depth}` });
  }

  // ---------- охотник из мины (T-205) ----------

  /** Охотники на поле (для рисования): клетка и сколько тиков живёт. */
  get hunters(): { cell: { x: number; y: number }; age: number }[] {
    return this.hunterList.map((h) => ({ cell: this.xy(h.k), age: this.tickCount - h.born }));
  }

  /** Мины, которые трескаются: клетка и тиков до вылупления (красная зона 2 с). */
  get hatchWarnings(): { cell: { x: number; y: number }; ticksLeft: number }[] {
    return [...this.hatching].map(([k, due]) => ({ cell: this.xy(k), ticksLeft: Math.max(0, due - this.tickCount) }));
  }

  private get hatchTicks(): number {
    return this.byMoves ? Math.max(1, this.rules.hatchMoves) : Math.max(1, Math.round((this.rules.hatchSec * 1000) / this.rules.tickMs));
  }

  /** Вылупление включено: секунды Классики или ходы «Пазла». */
  private get hatchOn(): boolean {
    return this.byMoves ? this.rules.hatchMoves > 0 : this.rules.hatchSec > 0;
  }

  private get hatchWarnTicks(): number {
    if (this.byMoves) return Math.max(1, Math.min(this.rules.warnMoves, this.rules.hatchMoves));
    return Math.max(1, Math.ceil((Math.min(this.rules.hatchWarnSec, this.rules.hatchSec) * 1000) / this.rules.tickMs));
  }

  /** Проходимая для охотника клетка: любая, кроме стены (под закрытыми клетками он ползёт, не раскрывая их). */
  private walkable(w: LevelWorld, x: number, y: number): boolean {
    return !w.isWall(x, y);
  }

  private hunterStep(): void {
    const r = this.rules;
    if (r.maxHunters <= 0 || (!this.hatchOn && this.nestList.length === 0)) return;
    const w = this.run.world as LevelWorld;
    // Возраст мин и отмена вылупления, если мину обвили (или убрали).
    const mines = new Set<number>();
    for (let y = 0; y < this.layout.h; y++) {
      for (let x = 0; x < this.layout.w; x++) {
        if (w.isMine(x, y) && !w.isOpen(x, y)) {
          const k = w.k(x, y);
          mines.add(k);
          if (!this.mineSince.has(k)) this.mineSince.set(k, this.tickCount);
        }
      }
    }
    for (const k of [...this.mineSince.keys()]) if (!mines.has(k)) this.mineSince.delete(k);
    for (const k of [...this.hatching.keys()]) {
      if (mines.has(k)) continue;
      // Мину обвили до вылупления: угроза не сработала.
      this.hatching.delete(k);
      this.record('dodge', this.xy(k), { kind: 'hunter' });
    }
    // Созревшие трещины → охотник.
    for (const [k, due] of [...this.hatching]) {
      if (due > this.tickCount) continue;
      this.hatching.delete(k);
      this.mineSince.delete(k);
      w.removeMine(kx(k), ky(k));
      w.opened.add(k);
      w.ver++;
      this.hunterList.push({ k, k0: k, born: this.tickCount });
    }
    // Охотники: укус, обвивание, шаг.
    if (this.checkHunters(w)) return;
    // T-313: охотник, не догнавший хвост за hunterLifeSec, выдыхается: змейка ушла от погони.
    if (this.byMoves ? r.hunterLifeMoves > 0 : r.hunterLifeSec > 0) {
      const life = this.units(r.hunterLifeSec, r.hunterLifeMoves);
      for (const h of [...this.hunterList]) {
        if (this.tickCount - h.born < life) continue;
        this.hunterList.splice(this.hunterList.indexOf(h), 1);
        this.record('dodge', this.xy(h.k), { kind: 'hunter' });
      }
    }
    // I.9: пока змейка на пороге длины, охотники замирают: укус на пороге смертелен, а обойти охотника вплотную нельзя.
    if (this.tickCount >= this.biteGraceUntil && this.run.snake.length > r.minLength && this.tickCount % Math.max(1, this.byMoves ? r.hunterStepEvery : r.hunterStepTicks) === 0) {
      for (const h of this.hunterList) h.k = this.stepHunter(w, h.k);
      if (this.checkHunters(w)) return;
    }
    // Новая трещина: самая старая нетронутая мина у открытой травы.
    if (!this.hatchOn) return;
    if (this.hunterList.length + this.hatching.size >= r.maxHunters) return;
    if (this.tickCount - this.lastHatchAt < this.units(r.hatchGapSec, r.hatchGapMoves)) return;
    const ripe = this.hatchTicks - this.hatchWarnTicks;
    let best: number | null = null;
    for (const [k, since] of this.mineSince) {
      if (this.tickCount - since < ripe || this.hatching.has(k) || this.nestKeys.has(k)) continue;
      if (best === null || since < (this.mineSince.get(best) as number)) best = k;
    }
    if (best === null) return;
    this.lastHatchAt = this.tickCount;
    this.hatching.set(best, this.tickCount + this.hatchWarnTicks);
    this.record('threat', this.xy(best), { kind: 'hunter' });
  }

  /** Один шаг охотника к хвосту по открытой траве (кратчайший путь, детерминированно). */
  private stepHunter(w: LevelWorld, from: number): number {
    const snake = this.run.snake;
    const tail = snake[snake.length - 1];
    const target = w.k(tail.x, tail.y);
    // Охотник кусает хвост: клетки передней половины тела для него закрыты, заднюю он может занять (укус).
    const front = new Set(snake.slice(0, Math.ceil(snake.length / 2)).map((p) => w.k(p.x, p.y)));
    const prev = new Map<number, number>([[from, -1]]);
    const q = [from];
    for (let i = 0; i < q.length; i++) {
      const cur = q[i];
      if (cur === target) break;
      for (const [nx, ny] of w.nbrs4(kx(cur), ky(cur))) {
        const nk = w.k(nx, ny);
        if (prev.has(nk) || front.has(nk) || !this.walkable(w, nx, ny)) continue;
        prev.set(nk, cur);
        q.push(nk);
      }
    }
    if (!prev.has(target) || target === from) return from;
    let k = target;
    while (prev.get(k) !== from) k = prev.get(k) as number;
    return k;
  }

  /** Укусы и обвивания. true — змейка погибла. */
  private checkHunters(w: LevelWorld): boolean {
    const body = this.run.occupancy();
    for (const h of [...this.hunterList]) {
      if (body.has(h.k)) {
        // Охотник и тело в одной клетке: укус, охотник выдохся; остальные замирают.
        this.hunterList.splice(this.hunterList.indexOf(h), 1);
        this.biteGraceUntil = this.tickCount + this.units(this.rules.biteGraceSec, this.rules.hunterBiteCooldownMoves);
        if (!this.hurt('hunter', h.k)) return true;
        continue;
      }
      const area = this.floodAround(w, h.k, body);
      if (area.length > MAX_AREA) continue;
      // Обвит: стены, край поля и тело — закрытые стороны.
      this.hunterList.splice(this.hunterList.indexOf(h), 1);
      this.record('wrap', this.xy(h.k), { kind: 'hunter' });
      this.record('dodge', this.xy(h.k), { kind: 'hunter' });
      this.dropBerries(w, h.k, area, body);
    }
    return false;
  }

  /** Клетки, достижимые от k, не пересекая тело и стены; обрывается, как только их больше MAX_AREA. */
  private floodAround(w: LevelWorld, k: number, body: Set<number>): number[] {
    const seen = new Set<number>([k]);
    const q = [k];
    for (let i = 0; i < q.length && q.length <= MAX_AREA; i++) {
      for (const [nx, ny] of w.nbrs4(kx(q[i]), ky(q[i]))) {
        const nk = w.k(nx, ny);
        if (seen.has(nk) || body.has(nk) || w.isWall(nx, ny)) continue;
        seen.add(nk);
        q.push(nk);
      }
    }
    return q;
  }

  /** Лопнувший охотник сыплет ягоды: сначала в обвитой области, потом на ближайшей свободной траве. */
  private dropBerries(w: LevelWorld, k: number, area: number[], body: Set<number>, count = this.rules.hunterBerryDrop): number[] {
    const A = this.run.level!.alt!;
    const hx = kx(k);
    const hy = ky(k);
    const inArea = new Set(area);
    const free: number[] = [];
    for (let y = 0; y < this.layout.h; y++) {
      for (let x = 0; x < this.layout.w; x++) {
        const c = w.k(x, y);
        if (!w.isOpen(x, y) || w.isWall(x, y) || body.has(c) || A.berries.has(c) || this.hunterList.some((h) => h.k === c)) continue;
        free.push(c);
      }
    }
    const rank = (c: number) => (inArea.has(c) ? 0 : 100) + Math.abs(kx(c) - hx) + Math.abs(ky(c) - hy);
    free.sort((a, b) => rank(a) - rank(b) || a - b);
    const born = free.slice(0, count);
    for (const c of born) A.berries.add(c);
    if (born.length) this.run.fx.push({ t: 'berrySpawn', keys: born });
    return born;
  }

  // ---------- клапаны (T-215) ----------

  /** Створки для рисования и бота. */
  get valves(): ValveView[] {
    const tele = this.valveTele;
    return this.valveList.map((v) => ({
      cells: v.idx.map((i) => ({ x: i % this.layout.w, y: Math.floor(i / this.layout.w) })),
      closed: v.closed,
      ticksLeft: Math.max(0, v.due - this.tickCount),
      warning: v.due - this.tickCount <= tele,
    }));
  }

  /** Сколько тиков створка ждёт тело в проёме, прежде чем отрезать хвост. */
  private get valveGraceTicks(): number {
    return this.secTicks(2);
  }

  private get valveTele(): number {
    if (!this.rules.valves) return 0;
    return this.byMoves ? this.rules.warnMoves : this.secTicks(this.rules.valves.telegraphSec);
  }

  private valveStep(): void {
    const vr = this.rules.valves;
    if (!vr || !this.valveList.length) return;
    const cycle = this.byMoves ? this.rules.valveMoves : this.secTicks(vr.cycleSec);
    const tele = this.valveTele;
    const hi = this.headIdx();
    for (const v of this.valveList) {
      if (this.tickCount >= v.due) {
        v.due += cycle;
        v.warned = false;
        v.passed = false;
        if (v.pending) v.pending = false; // не успела закрыться — цикл пропущен, остаётся открытой
        else if (v.closed) this.setValve(v, false);
        else {
          v.pending = true;
          v.waited = 0;
        }
      }
      if (!v.closed && !v.pending && !v.warned && v.due - this.tickCount <= tele) {
        v.warned = true;
        this.record('threat', this.xy(v.keys[0]), { kind: 'valve' });
      }
      // Проскок: голова в проёме, пока створка уже готовится закрыться.
      if (!v.closed && v.warned && !v.passed && v.idx.includes(hi)) {
        v.passed = true;
        this.record('near_miss', { x: this.run.head.x, y: this.run.head.y }, { kind: 'valve_pass' });
      }
      if (v.pending && this.tryClose(v)) v.pending = false;
    }
  }

  private setValve(v: ValveState, closed: boolean): void {
    v.closed = closed;
    for (const i of v.idx) this.fw.setValveWall(i, closed);
  }

  /** Закрыть створку, если это никого не убьёт и не запрёт: иначе подождать. Закрытие на теле режет хвост по створке. */
  private tryClose(v: ValveState): boolean {
    const w = this.run.world as LevelWorld;
    const hi = this.headIdx();
    if (v.idx.includes(hi)) return false;
    const A = this.run.level!.alt!;
    for (const k of v.keys) {
      if (A.berries.has(k) || A.golden === k || this.hunterList.some((h) => h.k === k)) return false;
    }
    // Хвост в створке: режем с самой ближней к голове клетки.
    const snake = this.run.snake;
    let keep = snake.length;
    snake.forEach((p, i) => {
      if (v.keys.includes(w.k(p.x, p.y))) keep = Math.min(keep, i);
    });
    if (keep < snake.length && keep < this.rules.minLength) return false;
    // Милость: тело ещё в проёме — створка ждёт пару секунд, пока оно выйдет; потом режет.
    if (keep < snake.length && v.waited++ < this.valveGraceTicks) return false;
    // Правило окна и ход у головы: створка не должна запереть игрока.
    const g0 = w.clueGrid();
    const prev = v.idx.map((i) => g0.wall[i]);
    for (const i of v.idx) g0.wall[i] = 1;
    let ok = false;
    try {
      const hd = this.run.head;
      const c = w.canon(hd.x, hd.y);
      ok = !!c && cluesHold(g0, c[1] * this.layout.w + c[0]);
      if (ok) {
        const neck = snake[1];
        const exits = w.nbrs4(hd.x, hd.y).filter(([nx, ny]) => {
          if (neck && nx === neck.x && ny === neck.y) return false;
          const cc = w.canon(nx, ny);
          return !w.isWall(nx, ny) && !(cc && v.idx.includes(cc[1] * this.layout.w + cc[0]));
        });
        ok = exits.length > 0;
      }
    } finally {
      v.idx.forEach((i, n) => (g0.wall[i] = prev[n]));
    }
    if (!ok) return false;
    if (keep < snake.length) {
      const lost = snake.length - keep;
      const cutAt = snake[keep];
      this.run.arenaCut(keep);
      this.damageTaken += lost;
      this.logHit('valve_tail_cut', w.k(cutAt.x, cutAt.y), keep + this.run.pendingGrow);
      this.scatter(lost, w.k(cutAt.x, cutAt.y));
    } else {
      this.record('dodge', this.xy(v.keys[0]), { kind: 'valve' });
    }
    this.setValve(v, true);
    return true;
  }

  // ---------- гнездо (T-215) ----------

  /** Гнёзда для рисования: клетки мин, жив ли кокон, тиков до выхода охотника и телеграф. */
  get nests(): { cells: { x: number; y: number }[]; alive: boolean; ticksLeft: number; warning: boolean }[] {
    return this.nestList.map((n) => ({
      cells: n.keys.map((k) => this.xy(k)),
      alive: n.alive,
      ticksLeft: Math.max(0, n.due - this.tickCount),
      warning: n.warned,
    }));
  }

  private nestStep(): void {
    const nr = this.rules.nest;
    if (!nr || !this.nestList.length) return;
    const w = this.run.world as LevelWorld;
    const tele = this.secTicks(nr.telegraphSec);
    for (const n of this.nestList) {
      if (!n.alive) continue;
      const center = n.keys[Math.floor(n.keys.length / 2)];
      if (!n.keys.some((k) => w.isMine(kx(k), ky(k)) && !w.isOpen(kx(k), ky(k)))) {
        // Обвили (мины обезврежены): гнездо лопается и сыплет ягоды.
        n.alive = false;
        for (const k of n.keys) this.nestKeys.delete(k);
        this.record('wrap', this.xy(center), { kind: 'nest_wrap' });
        if (n.warned) this.record('dodge', this.xy(center), { kind: 'nest' });
        this.dropBerries(w, center, [], this.run.occupancy(), nr.berryReward);
        continue;
      }
      const room = this.hunterList.length + this.hatching.size < this.rules.maxHunters;
      if (!n.warned) {
        if (room && this.tickCount >= n.due - tele) {
          n.warned = true;
          this.record('threat', this.xy(center), { kind: 'nest' });
        }
        continue;
      }
      if (this.tickCount < n.due || !room) continue;
      const cell = this.nestExit(w, n);
      if (cell === null) continue;
      this.hunterList.push({ k: cell, k0: cell, born: this.tickCount });
      n.warned = false;
      n.due = this.tickCount + this.secTicks(nr.spawnSec);
    }
  }

  /** Клетка выхода охотника: сосед гнезда, ближайший к голове; без стен, мин, тела и других охотников. */
  private nestExit(w: LevelWorld, n: NestState): number | null {
    const body = this.run.occupancy();
    let best: number | null = null;
    let bestD = Infinity;
    for (const nk of n.keys) {
      for (const [nx, ny] of w.nbrs4(kx(nk), ky(nk))) {
        const k = w.k(nx, ny);
        if (w.isWall(nx, ny) || w.isMine(nx, ny) || body.has(k) || this.hunterList.some((h) => h.k === k)) continue;
        const d = this.distToHead(this.cellIdx(k));
        if (d < bestD || (d === bestD && best !== null && k < best)) {
          best = k;
          bestD = d;
        }
      }
    }
    return best;
  }

  // ---------- зараза (T-216) ----------

  /** Клетка заражена (стена). */
  isInfected(k: number): boolean {
    return this.blightCells.some((c) => c.k === k);
  }

  /** Зараза для рисования: заражённые клетки и клетка, что заразится следующей (красная зона 2 с). */
  get blight(): { cells: { x: number; y: number }[]; next: { x: number; y: number } | null; ticksLeft: number } {
    const p = this.blightPending;
    return {
      cells: this.blightCells.map((c) => this.xy(c.k)),
      next: p ? this.xy(p.k) : null,
      ticksLeft: p ? Math.max(0, p.due - this.tickCount) : 0,
    };
  }

  /** Можно ли заразить клетку k: не угроза/награда/створка/тело, не у головы, правило окна держится. */
  private blightable(w: LevelWorld, k: number): boolean {
    const x = kx(k);
    const y = ky(k);
    if (w.isWall(x, y) || w.isMine(x, y) || this.nestKeys.has(k)) return false;
    if (this.hatching.has(k) || this.hunterList.some((h) => h.k === k)) return false;
    if (this.bushList.some((b) => b.k === k)) return false;
    const A = this.run.level!.alt!;
    if (A.berries.has(k) || A.golden === k) return false;
    const i = this.cellIdx(k);
    if (this.valveList.some((v) => v.idx.includes(i))) return false;
    if (this.run.occupancy().has(k) || this.distToHead(i) < 2) return false;
    const g0 = w.clueGrid();
    const prev = g0.wall[i];
    g0.wall[i] = 1;
    try {
      const hd = this.run.head;
      const c = w.canon(hd.x, hd.y);
      return !!c && cluesHold(g0, c[1] * this.layout.w + c[0]);
    } finally {
      g0.wall[i] = prev;
    }
  }

  private blightStep(): void {
    const br = this.rules.blight;
    if (!br) return;
    const w = this.run.world as LevelWorld;
    const p = this.blightPending;
    if (p) {
      const pi = this.cellIdx(p.k);
      // «На волосок»: голова рядом с клеткой, пока она готова заразиться.
      if (!p.near && this.distToHead(pi) <= 1 && this.headIdx() !== pi) {
        p.near = true;
        this.record('near_miss', this.xy(p.k), { kind: 'blight' });
      }
      if (this.tickCount < p.due) return;
      this.blightPending = null;
      this.nextBlightAt = this.tickCount + this.secTicks(br.spreadSec);
      if (!this.blightable(w, p.k)) {
        // Змейка зашла на клетку (или окно не позволило): заражение сорвалось.
        this.record('dodge', this.xy(p.k), { kind: 'blight' });
        this.nextBlightAt = this.tickCount + this.secTicks(1);
        return;
      }
      this.fw.setValveWall(pi, true);
      this.blightCells.push({ k: p.k, since: this.tickCount });
      this.record('regrow', this.xy(p.k), { kind: 'blight' });
      // Потолок: старейшая клетка очищается — фронт ползёт, а не запирает поле.
      if (this.blightCells.length > br.maxCells) {
        const old = this.blightCells.shift() as BlightCell;
        this.fw.setValveWall(this.cellIdx(old.k), false);
      }
      return;
    }
    if (this.tickCount < this.nextBlightAt) return;
    const k = this.pickBlight(w);
    if (k === null) return;
    this.blightPending = { k, due: this.tickCount + this.secTicks(br.telegraphSec), near: false };
    this.record('threat', this.xy(k), { kind: 'blight' });
  }

  /** Следующая клетка заразы: у края арены, затем соседи заражённых; из них ближайшая к голове (давит, но не ловит). */
  private pickBlight(w: LevelWorld): number | null {
    const cand = new Set<number>();
    if (!this.blightCells.length) {
      for (let y = 0; y < this.layout.h; y++) cand.add(w.k(this.blightEdge, y));
    } else {
      for (const c of this.blightCells) for (const [nx, ny] of w.nbrs4(kx(c.k), ky(c.k))) cand.add(w.k(nx, ny));
    }
    let best: number | null = null;
    let bestD = Infinity;
    for (const k of cand) {
      if (!this.blightable(w, k)) continue;
      const d = this.distToHead(this.cellIdx(k));
      if (d < bestD || (d === bestD && best !== null && k < best)) {
        best = k;
        bestD = d;
      }
    }
    return best;
  }

  // ---------- ягодный куст (T-216) ----------

  /** Кусты для рисования: клетка, есть ли сейчас ягоды и тиков до урожая. */
  get bushes(): { cell: { x: number; y: number }; ripe: boolean; ticksLeft: number }[] {
    const A = this.run.level!.alt!;
    return this.bushList.map((b) => ({ cell: this.xy(b.k), ripe: A.berries.has(b.k), ticksLeft: Math.max(0, b.due - this.tickCount) }));
  }

  private bushStep(): void {
    const br = this.rules.bush;
    if (!br || !this.bushList.length) return;
    const w = this.run.world as LevelWorld;
    const A = this.run.level!.alt!;
    for (const b of this.bushList) {
      if (this.tickCount < b.due) continue;
      if (A.berries.has(b.k)) {
        b.due = this.tickCount + this.secTicks(br.growSec); // ягоды не съели: куст ждёт
        continue;
      }
      const body = this.run.occupancy();
      // Ягоды — на клетке куста и открытых клетках рядом (в той же опасной зоне).
      const spots = [b.k];
      for (const [nx, ny] of [...w.nbrs8(kx(b.k), ky(b.k))].sort((p, q) => w.k(p[0], p[1]) - w.k(q[0], q[1]))) {
        const c = w.k(nx, ny);
        if (w.isOpen(nx, ny) && !w.isWall(nx, ny) && !w.isMine(nx, ny) && !A.berries.has(c)) spots.push(c);
      }
      const born = spots.filter((c) => !body.has(c) && !this.hunterList.some((h) => h.k === c)).slice(0, br.yield);
      if (!born.length) {
        b.due = this.tickCount + this.secTicks(2);
        continue;
      }
      for (const c of born) A.berries.add(c);
      this.run.fx.push({ t: 'berrySpawn', keys: born });
      this.record('grow', this.xy(b.k), { kind: 'bush' });
      b.due = this.tickCount + this.secTicks(br.growSec);
    }
  }

  // ---------- зарастание (T-204) ----------

  /** Мины, выросшие на месте травы и ещё не обвитые/не взорвавшиеся (T-313: для учёта уворота). */
  private grownMines = new Set<number>();

  private get regrowIntervalTicks(): number {
    const r = this.rules;
    if (this.byMoves) return Math.max(1, r.regrowEveryMoves);
    return Math.max(1, Math.round((r.regrowIntervalSec * 1000) / (r.tickMs * Math.max(0.01, r.regrowSpeed))));
  }

  /** Клетки, которые скоро зарастут (для рисования красной зоны/ростков). */
  get regrowWarnings(): RegrowWarning[] {
    return [...this.regrowing].map(([k, v]) => ({ cell: this.xy(k), mine: v.mine, ticksLeft: Math.max(0, v.due - this.tickCount) }));
  }

  /** Клетка (ключ мира) предупреждает, что зарастёт. */
  isRegrowing(k: number): boolean {
    return this.regrowing.has(k);
  }

  private regrowStep(): void {
    const r = this.rules;
    if (this.byMoves ? r.regrowEveryMoves <= 0 : r.regrowIntervalSec <= 0) return;
    // Созревшие предупреждения.
    for (const [k, v] of [...this.regrowing]) {
      if (v.due > this.tickCount) continue;
      this.regrowing.delete(k);
      if (!this.commitRegrow(k, v.mine)) {
        // Змейка зашла на клетку или правило окна не позволяет: заросшей не будет, берём другую.
        if (v.mine) this.record('dodge', this.xy(k), { kind: 'regrow' });
        this.nextRegrowAt = Math.min(this.nextRegrowAt, this.tickCount);
      }
    }
    if (this.tickCount < this.nextRegrowAt) return;
    const w = this.run.world as LevelWorld;
    if (w.opened.size <= r.regrowMinOpen) return;
    const k = this.pickRegrow();
    if (k === null) return;
    this.nextRegrowAt = this.tickCount + this.regrowIntervalTicks;
    const mine = this.regrowRnd() < r.regrowMineChance;
    this.regrowing.set(k, { due: this.tickCount + this.units(r.regrowWarnSec, r.warnMoves), mine });
    // T-313: красная зона и событие есть всегда, но в счёт угроз идёт только зарастание с миной: пустая трава никому не вредит.
    this.record('threat', this.xy(k), mine ? { kind: 'regrow' } : { kind: 'regrow', harmless: true });
  }

  private cellIdx(k: number): number {
    return ky(k) * this.layout.w + kx(k);
  }

  /** Расстояние (по Чебышёву, со сквозными краями) от клетки до головы. */
  private distToHead(i: number): number {
    const { w, h } = this.layout;
    const hd = this.run.head;
    const dx = Math.abs((i % w) - (((hd.x % w) + w) % w));
    const dy = Math.abs(Math.floor(i / w) - (((hd.y % h) + h) % h));
    return Math.max(Math.min(dx, w - dx), Math.min(dy, h - dy));
  }

  /** Самая старая раскопанная клетка, которую можно закрыть: не под змейкой, не рядом с головой, без ягоды, не уже предупреждающая. */
  private pickRegrow(): number | null {
    const w = this.run.world as LevelWorld;
    const g0 = w.clueGrid();
    for (const k of w.opened) {
      if (this.regrowing.has(k) || this.regrowBlocked(w, k)) continue;
      if (this.windowHolds(k, false, g0)) return k;
    }
    return null;
  }

  private regrowBlocked(w: LevelWorld, k: number): boolean {
    if (this.hunterList.some((h) => h.k === k) || this.hatching.has(k)) return true;
    if (this.isInfected(k) || this.blightPending?.k === k || this.bushList.some((b) => b.k === k)) return true;
    if (w.defused.has(k) || this.run.level!.alt!.berries.has(k)) return true;
    if (this.run.level!.alt!.golden === k) return true;
    for (const p of this.run.snake) if (w.k(p.x, p.y) === k) return true;
    return this.distToHead(this.cellIdx(k)) < 2;
  }

  /** Правило окна после зарастания клетки k (с миной или без) — мир не трогаем. */
  private windowHolds(k: number, mine: boolean, g0 = (this.run.world as LevelWorld).clueGrid()): boolean {
    const w = this.run.world as LevelWorld;
    const i = this.cellIdx(k);
    // Правим кеш поля на месте и возвращаем как было: проверка синхронная, копии не нужны.
    const wasOpen = g0.open[i];
    const wasMine = g0.mine[i];
    g0.open[i] = 0;
    if (mine) g0.mine[i] = 1;
    try {
      const hd = this.run.head;
      const c = w.canon(hd.x, hd.y);
      return !!c && cluesHold(g0, c[1] * this.layout.w + c[0]);
    } finally {
      g0.open[i] = wasOpen;
      g0.mine[i] = wasMine;
    }
  }

  private commitRegrow(k: number, mine: boolean): boolean {
    const w = this.run.world as LevelWorld;
    if (!w.opened.has(k) || this.regrowBlocked(w, k)) return false;
    const g0 = w.clueGrid();
    const withMine = mine && this.windowHolds(k, true, g0);
    if (!withMine && !this.windowHolds(k, false, g0)) return false;
    w.opened.delete(k);
    if (withMine) {
      w.addMine(kx(k), ky(k));
      this.grownMines.add(k);
    }
    w.ver++;
    this.record('regrow', this.xy(k), withMine ? { kind: 'mine' } : {});
    return true;
  }

  /** Метрики уровня из журнала (I.4). */
  metrics(): LevelMetrics {
    return computeLevelMetrics(this.log, {
      tickMs: this.rules.tickMs || 420,
      startLength: this.rules.startLength,
      closedCells: this.closedCells,
      durationTicks: this.tickCount,
    });
  }
}
