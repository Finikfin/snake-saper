import { config, levelParams, zenMines } from '../config';
import {
  chebyshev,
  closedSafeCount,
  computeNumbers,
  countMines,
  dirBetween,
  dirOf,
  flood,
  floodAround,
  generateBoard,
  idx,
  isSolid,
  moveTarget,
  neighbors4,
  neighbors8,
  openCell,
  safeCellCount,
  square,
  wrap,
  wrapDelta,
  xy,
  type Board,
  type Opened,
} from './board';
import { areaMinePoints, defuseAreas, isPassable, removeMine } from './defuse';
import { Dice, isRare, mole, pickFruitCell, pickMeteorTargets, pickStarCenter, quake, type DiceSignal } from './dice';
import { openMap, parseLayout, proceduralMap, type LevelDef, type MapSpec, type ProcFeatures } from './level';
import { createLight, updateLight, type LightState, type LightWorld } from './light';
import { createOcean, LEFT, pickEelLine, pickPuffMines, pickTentacle, pilotPath, RIGHT, spikeCells, stepCell, type OceanState } from './ocean';
import { mixSeed, Rng } from './rng';
import { Snake } from './snake';
import {
  OPPOSITE,
  type DeathCause,
  type Dir,
  type Enemy,
  type EventKind,
  type Face,
  type GameEvent,
  type GameState,
  type Goal,
  type InputEntry,
  type ModeId,
  type OpenBy,
  type Pt,
  type Rare,
} from './types';

export interface GameOptions {
  mode: ModeId;
  /** Сид забега: от него зависят кубик и процедурные поля. */
  seed: number;
  /** Хаос и бесконечная кампания: с какого уровня начать. */
  startLevel?: number;
  /** Размер поля для «Дзена». */
  zenSize?: number;
  /** Уровень кампании или поля дня. */
  level?: LevelDef;
  /** Бесконечная кампания из процедурных карт. */
  endless?: boolean;
  /** Проба сида для npm run bake: одна попытка раскладки. */
  probe?: boolean;
}

export interface LevelResult {
  level: number;
  levelScore: number;
  timeMs: number;
  defused: number;
  seed: number;
  clearBonus: number;
  timeBonus: number;
  /** Три звезды: пройден, быстрее норматива, особое условие. */
  stars: [boolean, boolean, boolean];
}

/** Параметры текущего поля. */
interface FieldSpec {
  map: MapSpec;
  mines: number;
  tickMs: number;
  diceSec: number;
  meteors: number;
  goal: Goal;
  /** Сид раскладки мин (кампания — из карты). */
  mineSeed: number;
}

/**
 * Состояние забега. Ядро не знает про DOM, реальное время и Math.random:
 * всё считается по игровым часам, которые каждый тик сдвигаются на его длительность (15.16).
 */
export class Game {
  readonly mode: ModeId;
  readonly runSeed: number;
  readonly startLevel: number;
  readonly zenSize: number;
  readonly def: LevelDef | null;
  readonly endless: boolean;
  private readonly probe: boolean;

  state: GameState = 'ready';
  level: number;
  /** Номер поля в марафоне и охоте. */
  field = 1;
  levelSeed = 0;
  rng!: Rng;
  board!: Board;
  snake!: Snake;
  prevSegs: Pt[] = [];
  trail: Pt[] = [];
  dice: Dice | null = null;
  goal: Goal = { type: 'clear' };
  exit = -1;
  waypoints = new Set<number>();
  /** Подсвеченные мины обучения. */
  highlights: number[] = [];
  /** Эпоха «Первичный океан»: состояние событий (16.5). */
  ocean: OceanState = createOcean();
  /** Сколько раз лопнул пузырь (скин «Рыба-капля» за 20). */
  bubblesPopped = 0;
  /** Обучение: планктон появляется по одному. */
  private planktonQueue: number[] = [];
  /** Обучение: змейка дорастает до этой длины по ходу движения (0 — выкл.). */
  growTo = 0;
  /** Новое событие уровня: первое его появление — знакомство (ослабленное). */
  private introFace: EventKind | null = null;
  /** События, ещё не появлявшиеся в этом забеге: первое появление каждого — знакомство (eventIntro). */
  private introPending = new Set<EventKind>();
  /** Последние положения змейки — для отскока назад в обучении. */
  private history: Pt[][] = [];

  score = 0;
  shield = 0;
  minesOnField = 0;
  defusedThisLevel = 0;
  defusedTotal = 0;
  levelScoreStart = 0;
  /** Игровые часы забега, мс. */
  clock = 0;
  levelElapsedMs = 0;
  /** Накопитель реального времени до следующего тика (только для отрисовки и update). */
  acc = 0;
  tickCount = 0;
  private baseTickMs = 400;
  private meteors = 3;

  deathCause: DeathCause | null = null;
  deathCell = -1;
  lastResult: LevelResult | null = null;

  // Эффекты событий.
  xrayOn = false;
  fogOn = false;
  eclipseOn = false;
  slowOn = false;
  fruit = -1;
  /** Лжецы: клетка → показываемая неверная цифра. */
  liars = new Map<number, number>();

  // Милосердие.
  private mercyReadyAt = 0;
  private mercyForce = false;
  private mercyHold = 0;
  mercyTick = -1;
  mercyUsed = 0;

  // Комбо, голод, таяние.
  combo = 1;
  maxCombo = 1;
  sinceNewMs = 0;
  hungry = false;
  private meltTimer = 0;

  // Статистика для звёзд.
  meteorLost = 0;
  shieldsUsed = 0;

  // Охота.
  enemies: Enemy[] = [];
  private enemyId = 1;
  private nextBugAt = 0;
  private nextMinerAt = 0;
  private minerCarryAt = 0;

  /** Свет мира (15.18): только для отрисовки, своё состояние и свой генератор. */
  light!: LightState;
  private lightRng!: Rng;

  /** Лог ввода для реплея (15.16). */
  log: InputEntry[] = [];
  /** Отладочные вмешательства: такой забег не отправляется в рейтинг. */
  tainted = false;
  /** Сколько попыток раскладки понадобилось (npm run bake добивается 1). */
  genAttempts = 0;

  /**
   * Какие кучки мин допустимы на поле. Новичкам (обучение и мир 1) — одиночки и пары бок о бок,
   * без касания углом; дальше — кучки до 3 мин в квадрате 2×2 (окружаются одним кольцом).
   */
  private applyClusterRules(b: Board): void {
    const w = this.def?.world;
    const novice = w !== undefined && w <= 1;
    b.maxCluster = novice ? 2 : config.board.maxMineGroup;
    // По диагонали фуги касаются с 1-2 (там этому учат); на 1-1 и в обучении — только одиночные.
    b.noDiagonal = w === 0 || (w === 1 && (this.def?.index ?? 1) <= 1);
  }
  /** Сколько мин просил уровень. */
  minesWanted = 0;

  // ---------- прототипы ядра ----------
  /** A: змейка стоит в упоре и ждёт свайпа. */
  stalled = false;
  /** A: клетка, в которую упёрлась голова, и направление упора. */
  stallTarget = -1;
  stallDir: Dir = 'right';
  /** A: время в упоре за уровень и текущий упор, мс. */
  stallMs = 0;
  private stallRun = 0;
  private stallMelt = 0;
  /** A: следующий шаг может раскопать закрытую клетку (игрок сам велел). */
  private digArmed = false;
  /** Клеток раскопано головой за уровень. */
  dug = 0;

  get proto(): 'A' | 'B' | 'C' | undefined {
    return this.def?.proto;
  }

  /** A: клетка остановит змейку — закрыта, а копать туда не велено. */
  protoStops(i: number): boolean {
    return this.def?.proto === 'A' && !this.digArmed && !this.board.cells[i].open;
  }

  /** B: среди 8 соседей головы есть мина (голова-сенсор). */
  get senseOn(): boolean {
    if (this.def?.proto !== 'B' || !this.def.protoSense) return false;
    return neighbors8(this.board, this.headIndex).some((n) => this.board.cells[n].mine && !this.board.cells[n].open);
  }

  private events: GameEvent[] = [];

  constructor(opts: GameOptions) {
    this.mode = opts.mode;
    this.runSeed = opts.seed >>> 0;
    this.startLevel = Math.max(1, opts.startLevel ?? 1);
    this.zenSize = opts.zenSize ?? 10;
    this.def = opts.level ?? null;
    this.endless = !!opts.endless;
    this.probe = !!opts.probe;
    this.level = this.def ? this.def.index : this.mode === 'chaos' || this.endless ? this.startLevel : 1;
    this.setupLevel();
  }

  // ---------- параметры ----------

  get modeCfg() {
    return config.modes[this.mode];
  }

  get tutorial(): boolean {
    return !!this.def?.tutorial;
  }

  /** Номер, на который умножаются очки (в марафоне и охоте — номер поля). */
  get scoreLevel(): number {
    if (this.mode === 'marathon' || this.mode === 'hunt') return this.field;
    if (this.def) return Math.max(1, this.def.world);
    return this.level;
  }

  get tickMs(): number {
    let t = this.baseTickMs;
    if (this.mode === 'marathon') {
      const m = config.modes.marathon;
      const steps = Math.floor(this.clock / m.tickEveryMs!);
      t = Math.max(m.tickMinMs!, m.tickStartMs! - m.tickStepMs! * steps);
    }
    return this.slowOn ? t * config.dice.slowFactor : t;
  }

  get tickProgress(): number {
    return Math.min(1, this.acc / this.tickMs);
  }

  get minesLeft(): number {
    let flags = 0;
    for (const c of this.board.cells) if (c.flag && !c.open) flags++;
    return this.minesOnField - flags;
  }

  get headIndex(): number {
    return idx(this.board, this.snake.head.x, this.snake.head.y);
  }

  /** Сколько осталось до конца цели «выживание», мс. */
  get surviveLeftMs(): number {
    return this.goal.type === 'survive' ? Math.max(0, (this.goal.count ?? 0) * 1000 - this.levelElapsedMs) : 0;
  }

  occupancy(): Set<number> {
    const s = new Set<number>();
    for (const p of this.snake.segs) s.add(idx(this.board, p.x, p.y));
    return s;
  }

  drainEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  // ---------- уровни ----------

  /** Особенности процедурной карты по номеру уровня. */
  private procFeatures(n: number): ProcFeatures {
    return {
      walls: n >= 2 ? Math.min(10, 2 + n) : 0,
      ice: n >= 4 ? Math.min(4, n - 3) : 0,
      fog: n >= 6 ? Math.min(4, n - 5) : 0,
      portals: n >= 8 ? 1 : 0,
    };
  }

  private fieldSpec(): FieldSpec {
    const n = this.mode === 'marathon' || this.mode === 'hunt' ? this.field : this.level;
    const procRng = new Rng(mixSeed(this.runSeed, 0x9a9 + n));
    if (this.def) {
      const d = this.def;
      return {
        map: parseLayout(d.layout),
        mines: d.mines,
        tickMs: d.tickMs,
        diceSec: d.diceSec,
        meteors: d.meteors ?? Math.min(6, 3 + Math.floor(d.index / 2)),
        goal: d.goal,
        mineSeed: d.seeds?.length ? d.seeds[mixSeed(this.runSeed, 0x5eed) % d.seeds.length] : d.seed,
      };
    }
    switch (this.mode) {
      case 'zen':
        return {
          map: openMap(this.zenSize), mines: zenMines(this.zenSize), tickMs: config.modes.zen.tickMs!,
          diceSec: 999, meteors: 3, goal: { type: 'clear' }, mineSeed: mixSeed(this.runSeed, n),
        };
      case 'marathon': {
        const m = config.modes.marathon;
        return {
          map: openMap(m.size!), mines: Math.round(m.size! * m.size! * m.density!), tickMs: m.tickStartMs!,
          diceSec: m.diceSec!, meteors: levelParams(this.field).meteors, goal: { type: 'clear' }, mineSeed: mixSeed(this.runSeed, n),
        };
      }
      case 'hunt': {
        const m = config.modes.hunt;
        return {
          map: proceduralMap(m.size!, procRng, { walls: 8 }),
          mines: Math.round(m.size! * m.size! * m.density!), tickMs: m.tickMs!, diceSec: m.diceSec!,
          meteors: 4, goal: { type: 'clear' }, mineSeed: mixSeed(this.runSeed, n),
        };
      }
      default: {
        const p = levelParams(this.level);
        const map = this.endless ? proceduralMap(p.size, procRng, this.procFeatures(this.level)) : proceduralMap(p.size, procRng, this.procFeatures(Math.floor(this.level / 2)));
        return {
          map, mines: p.mines, tickMs: p.tickMs, diceSec: this.mode === 'chaos' ? config.modes.chaos.diceSec! : p.diceSec,
          meteors: p.meteors, goal: { type: 'clear' }, mineSeed: mixSeed(this.runSeed, n),
        };
      }
    }
  }

  private setupLevel(): void {
    this.trail.length = 0;
    const spec = this.fieldSpec();
    const { map } = spec;
    const size = map.base.size;
    this.levelSeed = spec.mineSeed;
    this.rng = new Rng(mixSeed(this.runSeed ^ spec.mineSeed, 0xe7e));
    this.baseTickMs = spec.tickMs;
    this.meteors = spec.meteors;
    this.goal = spec.goal;
    this.exit = map.exit;
    this.waypoints = new Set(map.waypoints);
    // Обучалки (mercy): фуги заданы картой, но скрыты — их выдаёт подсказка, а не подсветка.
    this.highlights = this.def?.mercy || this.def?.proto ? [] : map.fixedMines.slice();
    this.ocean = createOcean();
    this.introFace = this.def?.newEvent ?? null;
    this.introPending = new Set(this.def?.ocean ? (this.def.events ?? []) : []);
    this.history = [];
    this.growTo = 0;
    this.planktonQueue = [];
    if (this.def?.seqWaypoints && map.waypoints.length) {
      // Планктон по одному: ближние к старту — раньше, последний — у края.
      const [sx0, sy0] = xy(map.base, map.start);
      const d = (i: number) => Math.abs((i % size) - sx0) + Math.abs(Math.floor(i / size) - sy0);
      this.planktonQueue = map.waypoints.slice().sort((a, b2) => d(a) - d(b2) || a - b2);
      this.waypoints = new Set([this.planktonQueue.shift()!]);
    }

    // Змейка: голова на старте, тело влево, через край если нужно.
    const [sx, sy] = xy(map.base, map.start);
    const segs: Pt[] = [];
    const len = this.def?.startLength ?? config.snake.startLength;
    for (let k = 0; k < len; k++) segs.push({ x: wrap(sx - k, size), y: sy });
    this.snake = new Snake(segs, 'right', config.snake.inputQueue);

    const safe = new Set<number>(square(map.base, map.start, Math.floor(config.board.safeZone / 2)));
    for (const p of segs) safe.add(idx(map.base, p.x, p.y));
    // Прототипы: открытый карман 3×3, голова — в его правом столбце, тело внутри.
    const pocket: number[] = [];
    if (this.def?.proto) for (let dy = -1; dy <= 1; dy++) for (let dx = -2; dx <= 0; dx++) pocket.push(idx(map.base, sx + dx, sy + dy));
    for (const i of pocket) safe.add(i);
    if (map.exit >= 0) safe.add(map.exit);
    for (const w of map.waypoints) safe.add(w);
    this.applyClusterRules(map.base);
    const gen = generateBoard(
      { base: map.base, mines: spec.mines, safe, from: map.start, maxAttempts: config.board.maxGenAttempts, check: isPassable, fixedMines: map.fixedMines, once: this.probe },
      new Rng(spec.mineSeed),
    );
    this.board = gen.board;
    this.minesOnField = gen.mines;
    this.genAttempts = gen.attempts;
    this.minesWanted = spec.mines;
    if (this.def?.proto) {
      // Прототипы: ровно карман 3×3, без каскада — дальше копает игрок.
      for (const i of pocket) this.board.cells[i].open = true;
    } else {
      openCell(this.board, map.start);
      for (const p of segs) openCell(this.board, idx(this.board, p.x, p.y));
    }
    this.stalled = this.def?.proto === 'A';
    this.stallTarget = -1;
    this.stallMs = 0;
    this.stallRun = 0;
    this.stallMelt = 0;
    this.digArmed = false;
    this.dug = 0;
    // Обучение, шаг «Плыви»: всё поле — открытая вода.
    if (this.def?.seqWaypoints) for (const c of this.board.cells) if (!c.mine) c.open = true;
    this.prevSegs = this.snake.segs.map((p) => ({ ...p }));

    this.acc = 0;
    this.levelElapsedMs = 0;
    this.defusedThisLevel = 0;
    this.levelScoreStart = this.score;
    this.resetEffects();
    this.combo = 1;
    this.maxCombo = 1;
    this.sinceNewMs = 0;
    this.hungry = false;
    this.meltTimer = 0;
    this.meteorLost = 0;
    this.shieldsUsed = 0;
    this.mercyUsed = 0;
    this.mercyReadyAt = 0;
    this.mercyHold = 0;
    this.mercyForce = false;
    this.enemies = [];
    this.nextBugAt = this.clock + config.hunt.firstBugMs;
    this.nextMinerAt = this.clock + config.hunt.minerFirstMs;
    this.minerCarryAt = 0;
    this.state = 'ready';
    this.setupLight(map.torches);
    this.setupDice(spec);
  }

  /** Мир света: кампания и поле дня — по уровню, бесконечная кампания — Лава, остальные режимы — Цифровой. */
  get lightWorld(): LightWorld {
    const w = this.def?.lightWorld ?? this.def?.world ?? (this.endless ? 6 : 1);
    return (Math.min(6, Math.max(1, w)) as LightWorld);
  }

  private setupLight(torches: number[]): void {
    this.lightRng = new Rng(mixSeed(this.levelSeed, 0x119e7));
    this.light = createLight(this.lightWorld, this.board, torches, this.lightRng);
  }

  private resetEffects(): void {
    this.xrayOn = false;
    this.fogOn = false;
    this.eclipseOn = false;
    this.slowOn = false;
    this.fruit = -1;
    this.liars.clear();
  }

  private setupDice(spec: FieldSpec): void {
    const d = this.def;
    if (!this.modeCfg.dice || d?.noDice) {
      this.dice = null;
      return;
    }
    if (d?.ocean) {
      // Растущий кубик (16.4): только уже встреченные события; новое — первым броском через 8 с.
      const faces = (d.events ?? []) as Face[];
      if (!faces.length) {
        this.dice = null;
        return;
      }
      this.dice = new Dice(
        {
          intervalMs: config.ocean.diceSec * 1000,
          faces,
          rareChance: 0,
          rarePool: {},
          firstMs: d.newEvent ? config.ocean.firstRollMs : undefined,
          firstFace: d.newEvent,
        },
        new Rng(mixSeed(this.levelSeed ^ this.runSeed, 0xd1ce)),
      );
      return;
    }
    const chaos = this.modeCfg.chaos;
    let interval = spec.diceSec * 1000;
    // Выживание: кубик вдвое чаще.
    if (spec.goal.type === 'survive') interval /= 2;
    if (this.lightWorld === 6 && this.mode === 'campaign') interval /= 1.2;
    const liars = chaos || !!d?.liars;
    this.dice = new Dice(
      {
        intervalMs: interval,
        faces: d && this.mode === 'daily' && d.script ? (d.script as Face[]) : chaos ? config.dice.chaosFaces : config.dice.faces,
        rareChance: d?.tutorial ? 0 : chaos ? config.dice.chaosRareChance : config.dice.rareChance,
        rarePool: liars ? config.dice.rarePoolLiars : config.dice.rarePool,
        script: d && this.mode !== 'daily' ? d.script : undefined,
      },
      new Rng(mixSeed(this.levelSeed ^ this.runSeed, 0xd1ce)),
    );
  }

  /** Перейти к следующему уровню после экрана результатов (Хаос, бесконечная кампания). */
  nextLevel(): void {
    if (this.state !== 'levelComplete' || this.def || this.mode === 'zen') return;
    this.log.push({ t: this.tickCount, k: 'n' });
    this.level++;
    this.setupLevel();
  }

  /** Обучение: мгновенный перезапуск уровня после смерти. */
  restartLevel(): void {
    this.score = this.levelScoreStart;
    this.deathCause = null;
    this.deathCell = -1;
    this.setupLevel();
  }

  /** Марафон и охота: новое поле вокруг змейки, длина и позиция сохраняются. */
  private newField(): void {
    this.field++;
    const spec = this.fieldSpec();
    const size = spec.map.base.size;
    this.levelSeed = spec.mineSeed;
    const head = this.headIndex;
    const base = spec.map.base;
    // Рельеф не может стоять под змейкой и у головы.
    const safe = new Set<number>(square(base, head, Math.floor(config.board.safeZone / 2)));
    for (const p of this.snake.segs) safe.add(idx(base, p.x, p.y));
    for (const i of safe) if (isSolid(base.cells[i])) {
      base.cells[i].terrain = 'floor';
      base.cells[i].open = false;
      base.cells[i].pair = -1;
    }
    // Порталы с утерянной парой превращаются в пол.
    base.cells.forEach((c) => {
      if (c.terrain === 'portal' && (c.pair < 0 || base.cells[c.pair].terrain !== 'portal')) {
        c.terrain = 'floor';
        c.open = false;
        c.pair = -1;
      }
    });
    this.applyClusterRules(base);
    const gen = generateBoard(
      { base, mines: spec.mines, safe, from: head, maxAttempts: config.board.maxGenAttempts, check: isPassable },
      new Rng(spec.mineSeed),
    );
    this.board = gen.board;
    this.minesOnField = gen.mines;
    void size;
    for (const i of safe) this.board.cells[i].open = true;
    flood(this.board, [...safe]);
    this.levelElapsedMs = 0;
    this.defusedThisLevel = 0;
    this.levelScoreStart = this.score;
    this.enemies = [];
    this.fruit = -1;
    this.setupLight(spec.map.torches);
    this.emit({ type: 'fieldCleared', field: this.field });
  }

  // ---------- ввод ----------

  input(d: Dir): void {
    if (this.state !== 'ready' && this.state !== 'playing') return;
    this.trail.length = 0;
    if (this.def?.proto === 'A' && this.stalled) return this.protoPush(d);
    // Слишком позднее нажатие (голова уже почти у следующей клетки) уходит в следующий тик:
    // так видимое движение и логика совпадают. В лог — с номером следующего тика.
    if (this.state === 'playing' && this.acc >= this.tickMs * config.snake.lateInput) {
      this.log.push({ t: this.tickCount + 1, k: 'd', d });
      this.deferred.push(d);
      return;
    }
    this.log.push({ t: this.tickCount, k: 'd', d });
    if (this.state === 'ready') {
      this.state = 'playing';
      this.snake.enqueue(d);
      this.emit({ type: 'start' });
      return;
    }
    this.snake.enqueue(d);
  }

  /** A: свайп из упора — сразу шаг: в закрытую клетку голова копает, в открытую плывёт. */
  private protoPush(d: Dir): void {
    const b = this.board;
    const s = this.snake;
    const tgt = moveTarget(b, this.headIndex, d);
    const neck = s.segs[1];
    if (neck && idx(b, neck.x, neck.y) === tgt) return;
    this.log.push({ t: this.tickCount, k: 'd', d });
    if (this.state === 'ready') {
      this.state = 'playing';
      this.emit({ type: 'start' });
    }
    s.queue.length = 0;
    s.dir = d;
    this.digArmed = !b.cells[tgt].open;
    this.stalled = false;
    this.stallRun = 0;
    this.stallMelt = 0;
    this.acc = 0;
    this.tick();
  }

  /** A: тик в упоре — змейка ждёт; с голодом через 8 с хвост тает по сегменту в 2 с. */
  private stallTick(dt: number): void {
    this.stallMs += dt;
    this.stallRun += dt;
    if (!this.def?.protoHunger || this.stallRun <= 8000) return;
    this.stallMelt += dt;
    while (this.stallMelt >= 2000) {
      this.stallMelt -= 2000;
      if (this.snake.shrink(1, config.snake.minLength) > 0) {
        this.prevSegs = this.snake.segs.map((p) => ({ ...p }));
        this.emit({ type: 'melt' });
      }
    }
  }

  /** Начать уровень без нажатия стрелки (рисование трейла). */
  begin(): void {
    if (this.state !== 'ready') return;
    this.log.push({ t: this.tickCount, k: 'b' });
    this.state = 'playing';
    this.emit({ type: 'start' });
  }

  /** Шаг трейла: очередь ввода заменяется одним направлением (для реплея). */
  setDir(d: Dir): void {
    this.snake.queue.length = 0;
    this.snake.queue.push(d);
  }

  clearTrail(): void {
    this.trail.length = 0;
  }

  /** Перед тиком: следующий шаг трейла становится направлением. */
  private followTrail(): void {
    const t = this.trail;
    if (!t.length) return;
    const h = this.snake.head;
    while (t.length && t[0].x === h.x && t[0].y === h.y) t.shift();
    if (!t.length) return;
    // На льду поворот не срабатывает — трейл ждёт.
    if (this.board.cells[this.headIndex].terrain === 'ice') return;
    const s = this.board.size;
    const d = dirOf(wrapDelta(t[0].x - h.x, s), wrapDelta(t[0].y - h.y, s));
    if (!d || d === OPPOSITE[this.snake.dir]) {
      t.length = 0;
      return;
    }
    if (d !== this.snake.dir || this.snake.queue.length) {
      this.log.push({ t: this.tickCount, k: 's', d });
      this.setDir(d);
    }
    t.shift();
  }

  toggleFlag(x: number, y: number): boolean {
    if (this.state !== 'playing' && this.state !== 'ready') return false;
    const c = this.board.cells[idx(this.board, x, y)];
    if (c.open) return false;
    c.flag = !c.flag;
    return true;
  }

  pause(): void {
    if (this.state === 'playing') this.state = 'paused';
  }

  resume(): void {
    if (this.state === 'paused') this.state = 'playing';
  }

  /** Отладка: сразу показать событие. Такой забег помечается и не идёт в рейтинг. */
  debugFace(face: EventKind): void {
    if (!this.dice || (this.state !== 'playing' && this.state !== 'ready')) return;
    this.tainted = true;
    if (this.state === 'ready') {
      this.state = 'playing';
      this.emit({ type: 'start' });
    }
    // Текущий эффект досрочно завершается — одновременно действует одно событие.
    this.handleDice(this.dice.finish());
    this.handleDice(this.dice.force(face));
  }

  // ---------- время ----------

  /** Реальное время копится в аккумуляторе; логика идёт только целыми тиками. */
  update(dt: number): void {
    if (this.state !== 'playing') return;
    this.acc += Math.min(dt, 250);
    for (let guard = 0; guard < 4 && this.state === 'playing' && this.acc >= this.tickMs; guard++) {
      this.acc -= this.tickMs;
      this.tick();
    }
    if (this.state !== 'playing') this.acc = 0;
  }

  // ---------- тик ----------

  /** Нажатия, отложенные до следующего тика. */
  private deferred: Dir[] = [];

  /** Один логический тик строго в порядке 15.16; после него — отложенные нажатия. */
  tick(): void {
    this.tickInner();
    if (this.deferred.length) {
      const d = this.deferred;
      this.deferred = [];
      if (this.state === 'playing') for (const x of d) this.snake.enqueue(x);
    }
  }

  private tickInner(): void {
    if (this.state !== 'playing') return;
    // Шаг трейла записывается в лог до тика: реплей применяет его в той же точке.
    this.followTrail();
    this.tickCount++;
    const dt = this.tickMs;
    const snake = this.snake;
    this.prevSegs = snake.segs.map((p) => ({ ...p }));

    // 1. Игровые часы и таймеры.
    this.clock += dt;
    this.levelElapsedMs += dt;
    const slowK = this.slowOn ? 1 / config.dice.slowFactor : 1;
    if (this.def?.proto !== 'A') this.advanceHunger(dt * slowK);
    // 2. События кубика.
    if (this.dice) this.handleDice(this.dice.update(dt));
    if (this.state !== 'playing') return;
    if (this.checkGoal()) return;
    if (this.mode === 'hunt') this.spawnEnemies();

    // 3. Направление. На льду поворот ждёт в очереди.
    const b = this.board;
    const onIce = b.cells[this.headIndex].terrain === 'ice';
    const dir = onIce ? snake.dir : snake.takeDir();

    // 4. Целевая клетка с учётом краёв и порталов.
    const ni = moveTarget(b, this.headIndex, dir);
    const [nx, ny] = xy(b, ni);
    const cell = b.cells[ni];

    // 5. Стена или тело (кроме освобождающегося хвоста).
    const k = snake.indexAt(nx, ny);
    const bodyHit = cell.open && k >= 0 && k !== snake.length - 1;
    // Прототип A: стена, тело и песок не убивают — змейка упирается и ждёт свайпа.
    if (this.def?.proto === 'A') {
      if (this.stalled) return this.stallTick(dt);
      const wallHit = cell.terrain === 'wall' || cell.terrain === 'portal';
      if (wallHit || bodyHit || (!cell.open && !this.digArmed)) {
        const neck = snake.segs[1];
        const actual = neck ? dirBetween(b, idx(b, neck.x, neck.y), this.headIndex) : null;
        if (actual) snake.dir = actual;
        snake.queue.length = 0;
        this.stalled = true;
        this.stallTarget = ni;
        this.stallDir = dir;
        this.stallRun = 0;
        this.stallMelt = 0;
        this.emit({ type: 'press', i: ni, cause: wallHit ? 'wall' : bodyHit ? 'self' : 'sand' });
        return;
      }
      this.digArmed = false;
    }
    const tentacleWall = this.ocean.tentacleWall && this.ocean.tentacle.includes(ni);
    if (cell.terrain === 'wall' || cell.terrain === 'portal' || bodyHit || tentacleWall) {
      if (this.tryMercy(ni)) {
        this.afterMove(false);
        return;
      }
      return this.die(bodyHit ? 'self' : tentacleWall ? 'tentacle' : 'wall', ni);
    }
    this.mercyForce = false;
    this.mercyHold = 0;
    // Иглы раздутой фуги: как въезд в фугу (пузырь спасает).
    if (this.ocean.spikes.has(ni) && !this.hazard(ni, 'spikes')) return;

    let grow = false;
    if (!cell.open) {
      if (cell.mine && this.hasBubble) {
        // Пузырь лопается о фугу: фуга исчезает, клетка открывается, укорачивания нет.
        this.popBubble(ni);
        this.minesOnField--;
        this.emitChanged(removeMine(b, ni));
        this.emitOpened(floodAround(b, [ni]), 'cascade');
      } else if (cell.mine) {
        // 6. Мина: щит или смерть. Милосердие мины не прощает.
        if (this.shield > 0) {
          this.shield--;
          this.shieldsUsed++;
          this.minesOnField--;
          const changed = removeMine(b, ni);
          this.emit({ type: 'shieldUsed', i: ni });
          this.emitChanged(changed);
          this.emitOpened(floodAround(b, [ni]), 'cascade');
        } else {
          return this.die('mine', ni);
        }
      } else {
        // 7. Безопасная клетка: открыть, каскад, рост, очки, комбо, сброс голода.
        const opened = openCell(b, ni);
        this.onNewCell();
        this.emit({ type: 'cellOpened', i: ni, by: 'head', dist: 0 });
        this.addScore(config.score.headOpen * this.combo);
        this.emitOpened(opened.slice(1), 'cascade');
        this.dug++;
        if (this.def?.proto === 'A' || this.def?.proto === 'B') {
          if (++snake.growCounter >= 4) {
            grow = true;
            snake.growCounter -= 4;
          }
        } else if (!this.slowOn) {
          snake.growCounter += 1 + (opened.length - 1) * config.snake.cascadeGrowWeight;
          if (snake.growCounter >= config.snake.growEvery) {
            grow = true;
            snake.growCounter -= config.snake.growEvery;
          }
        }
      }
    }

    // 8. Фрукт.
    if (ni === this.fruit) this.eatFruit();
    // Обучение: планктон даёт +1 сегмент; змейка дорастает до growTo.
    const plankton = this.def?.seqWaypoints && this.waypoints.has(ni);
    if (plankton || (this.growTo > 0 && snake.length < this.growTo)) grow = true;

    // 9. Сдвиг.
    this.history.push(snake.segs.map((p) => ({ ...p })));
    if (this.history.length > 3) this.history.shift();
    snake.move({ x: nx, y: ny }, grow);
    if (grow) this.emit({ type: 'grow' });
    if (this.waypoints.delete(ni)) {
      if (plankton && this.planktonQueue.length) this.waypoints.add(this.planktonQueue.shift()!);
      const left = this.waypoints.size + this.planktonQueue.length;
      this.emit({ type: 'waypoint', i: ni, left });
      if (plankton) this.emit({ type: 'plankton', i: ni, left });
    }

    this.afterMove(true);
  }

  /** Шаги 10–13: враги, окружение, таяние, цель. */
  private afterMove(moved: boolean): void {
    const segs = this.snake.segs;
    const tail = segs[segs.length - 1];
    updateLight(this.light, this.board, this.headIndex, idx(this.board, tail.x, tail.y), this.clock, this.lightRng);
    if (this.mode === 'hunt' && this.state === 'playing') this.updateEnemies(moved);
    if (this.state !== 'playing') return;
    if (this.ocean.fry.length) this.moveFry();
    if (moved && this.senseOn) this.emit({ type: 'sense', i: this.headIndex });
    this.applySurround();
    this.applyMelt();
    this.checkGoal();
  }

  /** Милосердие (15.4): змейка замирает на тик. Не чаще раза в 3 с; после разворота — всегда. */
  private tryMercy(target: number): boolean {
    const hold = this.mercyHold > 0;
    if (!hold && !this.mercyForce && this.clock < this.mercyReadyAt) return false;
    if (hold) this.mercyHold--;
    else {
      this.mercyReadyAt = this.clock + config.mercy.cooldownMs;
      this.mercyHold = this.tutorial ? config.mercy.tutorialTicks - 1 : 0;
      this.mercyUsed++;
    }
    this.mercyForce = false;
    this.mercyTick = this.tickCount;
    this.prevSegs = this.snake.segs.map((p) => ({ ...p }));
    this.emit({ type: 'mercy', i: target });
    return true;
  }

  /** Новая клетка открыта головой или окружением: комбо растёт, голод сбрасывается. */
  private onNewCell(): void {
    if (this.sinceNewMs <= config.combo.windowMs && this.state === 'playing' && this.tickCount > 1) {
      const before = this.combo;
      this.combo = Math.min(config.combo.max, Math.round((this.combo + config.combo.step) * 10) / 10);
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      if (this.combo !== before) this.emit({ type: 'combo', mult: this.combo });
    }
    this.sinceNewMs = 0;
    this.meltTimer = 0;
    this.hungry = false;
  }

  /** Голод и сброс комбо: таймеры идут по игровому времени (в замедлении — вдвое медленнее). */
  private advanceHunger(dt: number): void {
    this.sinceNewMs += dt;
    if (this.combo > 1 && this.sinceNewMs > config.combo.windowMs) {
      this.combo = 1;
      this.emit({ type: 'comboLost' });
    }
    if (!this.hungry && this.sinceNewMs >= config.hunger.hungryMs) {
      this.hungry = true;
      this.emit({ type: 'hungry' });
    }
    if (this.sinceNewMs >= config.hunger.meltAfterMs) this.meltTimer += dt;
  }

  /** Таяние: через 10 с без новой клетки хвост теряет 1 сегмент каждые 2 с, до длины 3. */
  private applyMelt(): void {
    while (this.meltTimer >= config.hunger.meltEveryMs) {
      this.meltTimer -= config.hunger.meltEveryMs;
      if (this.snake.shrink(1, config.snake.minLength) > 0) {
        this.prevSegs.length = Math.min(this.prevSegs.length, this.snake.length + 1);
        this.emit({ type: 'melt' });
      }
    }
  }

  private applySurround(): void {
    const results = defuseAreas(this.board, this.occupancy());
    if (!results.length) return;
    let shrink = 0;
    for (const r of results) {
      const m = r.mines.length;
      this.minesOnField -= m;
      this.defusedThisLevel += m;
      this.defusedTotal += m;
      shrink += (this.def?.proto === 'A' || this.def?.proto === 'B' ? 2 : config.defuse.shrink) * m;
      const minePts = areaMinePoints(m, this.scoreLevel);
      const emptyPts = config.score.emptyDefuse * r.safe.length;
      this.addScore(minePts + emptyPts);
      if (r.safe.length) this.onNewCell();
      this.emit({ type: 'areaDefused', cells: r.cells, mines: r.mines, points: Math.floor((minePts + emptyPts) * this.modeCfg.scoreMult) });
      for (const i of r.cells) this.emit({ type: 'cellOpened', i, by: 'defuse', dist: 0 });
      this.emitChanged(r.changed);
      this.emitOpened(r.opened, 'cascade');
      // Минёр в отрезанной области пойман.
      for (const e of this.enemies.slice()) {
        if (e.kind === 'miner' && r.cells.includes(e.i)) this.killEnemy(e, 'area');
      }
    }
    if (shrink > 0) {
      const lost = this.snake.shrink(shrink, config.snake.minLength);
      if (lost > 0) this.emit({ type: 'shrink', n: lost });
    }
  }

  /** Шаг 13: проверка цели уровня. true — уровень завершён. */
  private checkGoal(): boolean {
    if (this.state !== 'playing') return false;
    let done = false;
    switch (this.goal.type) {
      case 'clear':
        done = closedSafeCount(this.board) === 0;
        break;
      case 'defuse':
        done = this.defusedThisLevel >= (this.goal.count ?? 1);
        break;
      case 'exit':
        done = this.headIndex === this.exit;
        if (done) this.emit({ type: 'exitReached' });
        break;
      case 'survive':
        done = this.levelElapsedMs >= (this.goal.count ?? 30) * 1000;
        break;
      case 'waypoints':
        done = this.waypoints.size === 0;
        break;
    }
    if (!done) return false;
    this.completeLevel();
    return true;
  }

  private parSec(): number {
    if (this.def?.stars.timeSec) return this.def.stars.timeSec;
    return safeCellCount(this.board) * config.score.parSecPerCell;
  }

  private completeLevel(): void {
    const parSec = this.parSec();
    const timeBonus = config.score.timeBonusPerSec * Math.max(0, Math.floor(parSec - this.levelElapsedMs / 1000));
    const clearBonus = config.score.levelClear * this.scoreLevel;
    this.addScore(clearBonus);
    this.addScore(timeBonus);
    const special = this.def?.stars.special;
    let third = true;
    switch (special) {
      case 'allMines':
        third = this.minesOnField === 0;
        break;
      case 'noMeteorLoss':
        third = this.meteorLost === 0;
        break;
      case 'noShield':
        third = this.shieldsUsed === 0;
        break;
      case 'noMercy':
        third = this.mercyUsed === 0;
        break;
      case 'combo':
        third = this.maxCombo >= 2;
        break;
      default:
        third = this.minesOnField === 0;
    }
    this.lastResult = {
      level: this.scoreLevel,
      levelScore: this.score - this.levelScoreStart,
      timeMs: this.levelElapsedMs,
      defused: this.defusedThisLevel,
      seed: this.levelSeed,
      clearBonus: Math.floor(clearBonus * this.modeCfg.scoreMult),
      timeBonus: Math.floor(timeBonus * this.modeCfg.scoreMult),
      stars: [true, this.levelElapsedMs / 1000 <= parSec, third],
    };
    if (this.mode === 'marathon' || this.mode === 'hunt') {
      this.newField();
      return;
    }
    this.state = 'levelComplete';
    this.prevSegs = this.snake.segs.map((p) => ({ ...p }));
    this.emit({ type: 'levelComplete' });
  }

  private die(cause: DeathCause, cell: number): void {
    if (this.def?.bounce) return this.bounce(cause, cell);
    if (this.def?.mercy) return this.halt(cause, cell);
    this.state = 'gameOver';
    this.deathCause = cause;
    this.deathCell = cell;
    this.prevSegs = this.snake.segs.map((p) => ({ ...p }));
    this.emit({ type: 'death', cause, i: cell });
  }

  // ---------- кубик и события ----------

  private handleDice(signals: DiceSignal[]): void {
    for (const s of signals) {
      if (this.state !== 'playing') return;
      switch (s.kind) {
        case 'roll':
          this.emit({ type: 'diceRoll', rare: s.rare });
          break;
        case 'face':
          this.emit({ type: 'diceFace', face: s.face });
          this.onFace(s.face);
          break;
        case 'apply':
          this.applyEvent(s.face, s.targets);
          break;
        case 'end':
          this.endEvent(s.face);
          break;
      }
    }
  }

  /** Грань показана: выбор целей до предупреждения. */
  private onFace(face: EventKind): void {
    // Знакомство: первое появление нового события уровня — ослабленное.
    this.ocean.weak = false;
    if (this.introFace && face === this.introFace) {
      this.ocean.weak = true;
      this.introFace = null;
      this.introPending.delete(face);
      this.emit({ type: 'eventIntro', face });
    } else if (this.introPending.has(face)) {
      // Все события сразу (с 1-3): первое появление каждого — знакомство; на уровне-обучалке — ослабленное.
      this.introPending.delete(face);
      this.ocean.weak = !!this.def?.softEvents;
      this.emit({ type: 'eventIntro', face });
    }
    const o = this.ocean;
    if (face === 'eel') {
      o.eel = pickEelLine(this.board, this.headIndex, this.rng);
      this.emit({ type: 'eelWarn', cells: o.eel });
      return;
    }
    if (face === 'puff') {
      o.puff = pickPuffMines(this.board, this.headIndex, o.weak ? 1 : config.ocean.puffMax);
      this.emit({ type: 'puffWarn', mines: o.puff });
      return;
    }
    if (face === 'tentacle') {
      o.tentacle = pickTentacle(this.board, this.headIndex, o.weak ? config.ocean.tentacleLen - 1 : config.ocean.tentacleLen, this.rng);
      o.tentacleWall = false;
      this.emit({ type: 'tentacleWarn', cells: o.tentacle });
      return;
    }
    if (face === 'fry') {
      this.emit({ type: 'fryWarn' });
      return;
    }
    if (face === 'meteor') {
      const targets = pickMeteorTargets(this.board, this.headIndex, this.meteors, config.dice.meteorNearRadius, this.rng);
      this.dice!.targets = targets;
      this.emit({ type: 'meteorTargets', targets });
    } else if (face === 'star') {
      const c = pickStarCenter(this.board, this.headIndex, config.dice.starMinDist, this.rng);
      this.dice!.targets = c >= 0 ? [c] : [];
      if (c >= 0) this.emit({ type: 'starTarget', center: c });
    }
  }

  private applyEvent(face: EventKind, targets: number[]): void {
    switch (face) {
      case 'meteor':
        this.applyMeteors(targets);
        break;
      case 'quake':
        this.applyQuake();
        break;
      case 'fog':
        this.fogOn = true;
        this.emit({ type: 'fog' });
        break;
      case 'mole':
        this.applyMole();
        break;
      case 'reverse':
        this.applyReverse();
        break;
      case 'slow':
        this.spawnFruit();
        break;
      case 'xray':
        this.xrayOn = true;
        this.emit({ type: 'xray' });
        break;
      case 'shield':
        this.gainShield();
        break;
      case 'star':
        this.applyStar(targets[0] ?? -1);
        break;
      case 'eclipse':
        this.eclipseOn = true;
        this.emit({ type: 'eclipse' });
        break;
      case 'liars':
        this.applyLiars();
        break;
      case 'bubble':
        this.gainBubble();
        break;
      case 'fry':
        this.spawnFry();
        break;
      case 'pilot':
        this.sendPilot();
        break;
      case 'eel':
        this.strikeEel();
        break;
      case 'puff':
        this.puffUp();
        break;
      case 'tentacle':
        this.strikeTentacle();
        break;
      default:
        break;
    }
    if (this.state === 'playing') this.checkGoal();
  }

  private endEvent(face: EventKind): void {
    switch (face) {
      case 'xray':
        this.xrayOn = false;
        break;
      case 'fog':
        this.fogOn = false;
        break;
      case 'eclipse':
        this.eclipseOn = false;
        this.emit({ type: 'eclipseEnd' });
        break;
      case 'liars':
        this.liars.clear();
        this.emit({ type: 'liarsEnd' });
        break;
      case 'puff': {
        const o = this.ocean;
        // Сдувшись, фуги прячутся, но их клетки навсегда отмечены кончиками игл.
        const still = o.puff.filter((i) => this.board.cells[i].mine);
        for (const i of still) o.marked.add(i);
        o.spikes.clear();
        this.emit({ type: 'puffDown', mines: still });
        o.puff = [];
        break;
      }
      case 'tentacle':
        this.ocean.tentacleWall = false;
        this.ocean.tentacle = [];
        this.emit({ type: 'tentacleGone' });
        break;
      case 'slow':
        if (this.slowOn) {
          this.slowOn = false;
          this.emit({ type: 'slowEnd' });
        } else if (this.fruit >= 0) {
          this.emit({ type: 'fruitGone', i: this.fruit });
        }
        this.fruit = -1;
        break;
      default:
        break;
    }
  }

  // ---------- океан (16.5) ----------

  get hasBubble(): boolean {
    return this.clock < this.ocean.bubbleUntil;
  }

  private popBubble(i: number): void {
    this.ocean.bubbleUntil = 0;
    this.bubblesPopped++;
    this.emit({ type: 'bubblePop', i });
  }

  /** Удар по голове (фуга, иглы, угорь, щупальце): пузырь лопается или смерть. true — выжили. */
  private hazard(i: number, cause: DeathCause): boolean {
    if (this.hasBubble) {
      this.popBubble(i);
      const c = this.board.cells[i];
      if (c.mine && !c.open) {
        this.minesOnField--;
        this.emitChanged(removeMine(this.board, i));
        this.emitOpened(floodAround(this.board, [i]), 'cascade');
      }
      return true;
    }
    this.die(cause, i);
    return false;
  }

  /** Отрезать хвост от сегмента k (k ≥ 1). */
  private cutTail(k: number): number {
    if (k < 1 || k >= this.snake.length) return 0;
    const lost = this.snake.cutAt(k);
    this.meteorLost += lost;
    this.prevSegs.length = Math.min(this.prevSegs.length, this.snake.length);
    this.history = [];
    if (lost) this.emit({ type: 'tailCut', at: k, lost });
    return lost;
  }

  /** Первый сегмент тела (не голова), стоящий на одной из клеток, или -1. */
  private firstBodyOn(cells: Set<number> | number[]): number {
    const set = cells instanceof Set ? cells : new Set(cells);
    const segs = this.snake.segs;
    for (let k = 1; k < segs.length; k++) if (set.has(idx(this.board, segs[k].x, segs[k].y))) return k;
    return -1;
  }

  private gainBubble(): void {
    const o = this.ocean;
    const refresh = this.hasBubble;
    if (refresh) this.addScore(config.ocean.bubbleBonus);
    o.bubbleUntil = this.clock + config.ocean.bubbleMs;
    this.emit({ type: 'bubbleGained', refresh });
  }

  /** Мальки: вперёд, влево и вправо от головы, по клетке за тик, до 3 клеток. */
  private spawnFry(): void {
    const h = this.snake.head;
    const d = this.snake.dir;
    this.ocean.fry = [d, LEFT[d], RIGHT[d]].map((dir) => ({ x: h.x, y: h.y, dir, left: config.ocean.fryRange }));
    this.emit({ type: 'fryOut', n: 3 });
  }

  private moveFry(): void {
    const b = this.board;
    const occ = this.occupancy();
    const opened: number[] = [];
    const alive = [];
    for (const f of this.ocean.fry) {
      const n = stepCell(b, f.y * b.size + f.x, f.dir);
      const c = b.cells[n];
      // Стена и тело змейки останавливают малька.
      if (isSolid(c) || occ.has(n)) continue;
      f.x = n % b.size;
      f.y = Math.floor(n / b.size);
      f.left--;
      if (!c.open) {
        if (c.mine) {
          // Малёк лопается вместе с фугой.
          this.minesOnField--;
          this.emitChanged(removeMine(b, n));
          this.ocean.marked.delete(n);
          this.emit({ type: 'fryPop', i: n });
          this.emitOpened(floodAround(b, [n]), 'event');
          continue;
        }
        // Закрытая безопасная клетка открывается без каскада.
        c.open = true;
        c.flag = false;
        opened.push(n);
        this.addScore(config.score.cascadeOpen);
      }
      if (f.left > 0) alive.push(f);
    }
    this.ocean.fry = alive;
    for (const i of opened) this.emit({ type: 'cellOpened', i, by: 'event', dist: 0 });
    if (opened.length) this.onNewCell();
  }

  private sendPilot(): void {
    const o = this.ocean;
    o.pilot = pilotPath(this.board, this.headIndex, this.snake.dir, this.occupancy(), config.ocean.pilotLen);
    o.pilotAt = this.clock;
    o.pilotUntil = this.clock + config.ocean.pilotSwimMs + config.ocean.pilotShowMs;
    this.emit({ type: 'pilotPath', cells: o.pilot });
  }

  /** Разряд угря по линии. Знакомство: только подсвечивает фуг. */
  private strikeEel(): void {
    const o = this.ocean;
    const line = o.eel;
    o.eel = [];
    let lost = 0;
    if (!o.weak) {
      if (line.includes(this.headIndex) && !this.hazard(this.headIndex, 'eel')) return;
      const k = this.firstBodyOn(line);
      if (k > 0) lost = this.cutTail(k);
    }
    const mines = line.filter((i) => this.board.cells[i].mine && !this.board.cells[i].open);
    o.reveal = mines;
    o.revealUntil = this.clock + config.ocean.eelRevealMs;
    this.emit({ type: 'eelStrike', cells: line, mines, lost });
  }

  /** Фуги раздуваются: клетка и 4 соседа заняты иглами на 5 с. */
  private puffUp(): void {
    const o = this.ocean;
    o.puff = o.puff.filter((i) => this.board.cells[i].mine && !this.board.cells[i].open);
    o.spikes = spikeCells(this.board, o.puff);
    if (o.spikes.has(this.headIndex) && !this.hazard(this.headIndex, 'spikes')) return;
    const k = this.firstBodyOn(o.spikes);
    const lost = k > 0 ? this.cutTail(k) : 0;
    this.emit({ type: 'puffUp', mines: o.puff, lost });
  }

  /** Щупальце бьёт полосой: тело — отрыв хвоста, голова — смерть или пузырь, песок раскапывается, фуги давятся. */
  private strikeTentacle(): void {
    const o = this.ocean;
    const band = o.tentacle;
    if (!band.length) return;
    const b = this.board;
    if (band.includes(this.headIndex) && !this.hazard(this.headIndex, 'tentacle')) return;
    let lost = 0;
    if (!o.weak) {
      const k = this.firstBodyOn(band);
      if (k > 0) lost = this.cutTail(k);
    }
    const crushed: number[] = [];
    for (const i of band) {
      const c = b.cells[i];
      if (c.open) continue;
      if (c.mine) {
        this.minesOnField--;
        this.emitChanged(removeMine(b, i));
        o.marked.delete(i);
        crushed.push(i);
      } else {
        this.emitOpened(openCell(b, i), 'event');
      }
    }
    if (crushed.length) this.emitOpened(floodAround(b, crushed), 'event');
    o.tentacleWall = true;
    this.emit({ type: 'tentacleStrike', cells: band, lost });
  }

  /** Обучение на практике: вместо смерти змейка замирает на месте (перед препятствием) и ждёт свайпа. */
  private halt(cause: DeathCause, cell: number): void {
    this.snake.queue.length = 0;
    this.deferred = [];
    if (cause === 'mine' && this.board.cells[cell]?.mine) this.ocean.exposed.add(cell);
    this.prevSegs = this.snake.segs.map((p) => ({ ...p }));
    this.acc = 0;
    this.state = 'ready';
    this.emit({ type: 'bump', i: cell, cause });
  }

  /** Обучение: вместо смерти — отскок на 2 клетки назад и ожидание свайпа. */
  private bounce(cause: DeathCause, cell: number): void {
    const back = this.history.length >= 2 ? this.history[this.history.length - 2] : this.history[0];
    if (back) {
      this.snake.segs = back.map((p) => ({ ...p }));
      const s = this.board.size;
      if (back.length > 1) {
        const dx = wrapDelta(back[0].x - back[1].x, s);
        const dy = wrapDelta(back[0].y - back[1].y, s);
        this.snake.dir = dx > 0 ? 'right' : dx < 0 ? 'left' : dy > 0 ? 'down' : 'up';
      }
    }
    this.history = [];
    this.snake.queue.length = 0;
    this.deferred = [];
    if (cause === 'mine' && this.board.cells[cell].mine) this.ocean.exposed.add(cell);
    this.prevSegs = this.snake.segs.map((p) => ({ ...p }));
    this.acc = 0;
    this.state = 'ready';
    this.emit({ type: 'bump', i: cell, cause });
  }

  /**
   * Обучение, шаг 2: поле растёт с 6×6 до 8×8. Старое поле становится столбцами 0–5 и строками 1–6,
   * новые клетки справа — закрытый песок, строки сверху и снизу — открытая вода. В (6,4) — фуга.
   */
  growTutorialField(fugu: Pt): void {
    const old = this.board;
    const S = 8;
    const nb: Board = { size: S, cells: [] };
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const inOld = x < old.size && y >= 1 && y - 1 < old.size;
        const src = inOld ? old.cells[(y - 1) * old.size + x] : null;
        const sand = x >= old.size;
        nb.cells.push({ mine: false, open: src ? src.open : !sand, flag: false, number: 0, terrain: 'floor', pair: -1 });
      }
    }
    nb.cells[fugu.y * S + fugu.x].mine = true;
    nb.cells[fugu.y * S + fugu.x].open = false;
    computeNumbers(nb);
    this.board = nb;
    this.minesOnField = 1;
    this.snake.segs = this.snake.segs.map((p) => ({ x: p.x, y: p.y + 1 }));
    this.prevSegs = this.snake.segs.map((p) => ({ ...p }));
    this.history = [];
    this.waypoints.clear();
    this.planktonQueue = [];
    this.goal = { type: 'defuse', count: 1 };
    this.acc = 0;
    this.state = 'ready';
    this.setupLight([]);
  }

  /** Обучение, шаг 4: фуга вылезает, цель — обвить её. */
  tutorialWrapPhase(fugu: number): void {
    this.ocean.exposed.add(fugu);
    this.highlights = [fugu];
    this.goal = { type: 'defuse', count: 1 };
    this.growTo = 7;
  }

  private gainShield(): void {
    if (this.shield >= config.dice.maxShield) {
      this.addScore(config.score.extraShield);
      this.emit({ type: 'shieldGained', bonus: true });
    } else {
      this.shield++;
      this.emit({ type: 'shieldGained', bonus: false });
    }
  }

  /** Все метеоры падают одновременно. */
  applyMeteors(targets: number[]): void {
    const b = this.board;
    const occ = new Map<number, number>();
    this.snake.segs.forEach((p, k) => occ.set(idx(b, p.x, p.y), k));
    let headHit = false;
    let bodyHit = Infinity;
    const exploded: number[] = [];
    for (const t of targets) {
      for (const e of this.enemies.slice()) if (e.i === t) this.killEnemy(e, 'meteor');
      const k = occ.get(t);
      if (k === 0) headHit = true;
      else if (k !== undefined) bodyHit = Math.min(bodyHit, k);
      else {
        const c = b.cells[t];
        if (isSolid(c)) continue;
        if (c.open) {
          c.open = false;
          c.flag = false;
          if (t === this.fruit) {
            this.emit({ type: 'fruitGone', i: t });
            this.fruit = -1;
          }
          this.emit({ type: 'cellClosed', i: t });
        } else if (c.mine) {
          this.minesOnField--;
          const changed = removeMine(b, t);
          exploded.push(t);
          this.emit({ type: 'mineExploded', i: t });
          this.emitChanged(changed);
        } else {
          c.flag = false;
        }
      }
    }
    if (exploded.length) this.emitOpened(floodAround(b, exploded), 'event');
    let lost = 0;
    if (headHit) {
      if (this.shield > 0) {
        this.shield--;
        this.shieldsUsed++;
        this.emit({ type: 'shieldUsed', i: this.headIndex });
      } else {
        this.emit({ type: 'meteorStrike', targets, lost: 0 });
        return this.die('meteor', this.headIndex);
      }
    }
    if (bodyHit !== Infinity) {
      lost = this.snake.cutAt(bodyHit);
      this.meteorLost += lost;
      this.prevSegs.length = Math.min(this.prevSegs.length, this.snake.length);
      this.addScore(config.score.meteorSegment * lost);
    }
    this.emit({ type: 'meteorStrike', targets, lost });
  }

  applyQuake(): void {
    const res = quake(this.board, this.headIndex, config.dice.quakeSafeRadius, config.dice.quakeAttempts, this.rng);
    this.emit({ type: 'quake', ok: res.ok });
    if (!res.ok) return;
    this.emitChanged(res.changed);
    for (const c of this.board.cells) c.flag = false;
    this.emit({ type: 'flagsCleared' });
    this.emitOpened(flood(this.board, res.changed), 'event');
  }

  applyMole(): void {
    const res = mole(this.board, this.headIndex, config.dice.moleSafeRadius, this.rng);
    this.emit({ type: 'mole', ok: res.ok, from: res.from, to: res.to });
    if (!res.ok) return;
    this.emitChanged(res.changed);
    this.emitOpened(flood(this.board, res.changed), 'event');
  }

  /** Разворот: хвост становится головой, первый тик защищён милосердием. */
  applyReverse(): void {
    this.snake.reverse(this.board.size);
    this.trail.length = 0;
    this.prevSegs = this.snake.segs.map((p) => ({ ...p }));
    this.mercyForce = true;
    this.emit({ type: 'reversed' });
  }

  private spawnFruit(): void {
    const i = pickFruitCell(this.board, this.headIndex, this.occupancy(), this.rng);
    if (i < 0) {
      // Некуда положить фрукт — событие заменяется щитом.
      this.handleDice(this.dice!.finish());
      this.gainShield();
      return;
    }
    this.fruit = i;
    this.emit({ type: 'fruitSpawn', i });
  }

  private eatFruit(): void {
    const i = this.fruit;
    this.fruit = -1;
    this.slowOn = true;
    this.dice?.extend(config.dice.slowMs);
    this.emit({ type: 'fruitEaten', i });
  }

  /** Падающая звезда: квадрат 3×3 вскрывается, мины удаляются без укорачивания. */
  private applyStar(center: number): void {
    if (center < 0) return;
    const b = this.board;
    const cells = square(b, center, 1);
    let mines = 0;
    let opened = 0;
    for (const i of cells) {
      const c = b.cells[i];
      for (const e of this.enemies.slice()) if (e.i === i && e.kind === 'miner') this.killEnemy(e, 'star');
      if (c.open) continue;
      if (c.mine) {
        c.mine = false;
        mines++;
      } else opened++;
      c.open = true;
      c.flag = false;
    }
    this.minesOnField -= mines;
    const changed = computeNumbers(b);
    this.addScore(config.score.starCell * opened + config.score.starMine * mines);
    this.emit({ type: 'starStrike', center, cells, mines });
    for (const i of cells) this.emit({ type: 'cellOpened', i, by: 'event', dist: chebyshev(b, i, center) });
    this.emitChanged(changed);
    this.emitOpened(flood(b, [...cells, ...changed]), 'event');
  }

  /** Лжецы: три открытые цифры показывают неверное значение (±1). */
  private applyLiars(): void {
    const b = this.board;
    const occ = this.occupancy();
    const cands: number[] = [];
    for (let i = 0; i < b.cells.length; i++) {
      const c = b.cells[i];
      if (c.open && !isSolid(c) && c.number > 0 && !occ.has(i)) cands.push(i);
    }
    this.rng.shuffle(cands);
    this.liars.clear();
    for (const i of cands.slice(0, config.dice.liarsCount)) {
      const n = b.cells[i].number;
      const fake = n >= 8 ? 7 : this.rng.next() < 0.5 && n > 1 ? n - 1 : n + 1;
      this.liars.set(i, fake);
    }
    this.emit({ type: 'liars', cells: [...this.liars.keys()] });
  }

  // ---------- охота ----------

  private spawnEnemies(): void {
    const h = config.hunt;
    const bugs = this.enemies.filter((e) => e.kind === 'bug').length;
    if (this.clock >= this.nextBugAt) {
      this.nextBugAt = this.clock + h.bugEveryMs;
      if (bugs < h.maxBugs) {
        const i = this.pickSpawn(true);
        if (i >= 0) {
          const e: Enemy = { id: this.enemyId++, kind: 'bug', i, prev: i };
          this.enemies.push(e);
          this.emit({ type: 'bugSpawn', id: e.id, i });
        }
      }
    }
    if (this.clock >= this.nextMinerAt && !this.enemies.some((e) => e.kind === 'miner')) {
      this.nextMinerAt = this.clock + h.minerRespawnMs;
      const i = this.pickSpawn(false);
      if (i >= 0) {
        const e: Enemy = { id: this.enemyId++, kind: 'miner', i, prev: i };
        this.enemies.push(e);
        this.minerCarryAt = this.clock + h.minerCarryMs;
        this.emit({ type: 'minerSpawn', id: e.id, i });
      }
    }
  }

  /** Клетка появления врага: не ближе 4 от головы; жук — на открытой свободной, минёр — под закрытой. */
  private pickSpawn(open: boolean): number {
    const b = this.board;
    const occ = this.occupancy();
    const cands: number[] = [];
    for (let i = 0; i < b.cells.length; i++) {
      const c = b.cells[i];
      if (isSolid(c) || occ.has(i) || chebyshev(b, i, this.headIndex) < config.hunt.spawnMinDist) continue;
      if (this.enemies.some((e) => e.i === i)) continue;
      if (open ? c.open : !c.open) cands.push(i);
    }
    return cands.length ? this.rng.pick(cands) : -1;
  }

  private killEnemy(e: Enemy, by: 'head' | 'meteor' | 'area' | 'star'): void {
    this.enemies = this.enemies.filter((x) => x !== e);
    const pts = by === 'meteor' ? config.score.enemyMeteor : e.kind === 'bug' ? config.score.bug : config.score.miner;
    this.addScore(pts);
    this.emit({ type: 'enemyKilled', id: e.id, kind: e.kind, i: e.i, by });
  }

  /** Шаг 10: голова съедает жука, затем враги ходят. */
  private updateEnemies(moved: boolean): void {
    const b = this.board;
    const head = this.headIndex;
    for (const e of this.enemies.slice()) e.prev = e.i;
    if (moved) {
      for (const e of this.enemies.slice()) {
        if (e.kind === 'bug' && e.i === head) {
          this.killEnemy(e, 'head');
          // +1 сегмент: хвост возвращается на прежнее место.
          const tail = this.prevSegs[this.prevSegs.length - 1];
          if (tail) this.snake.segs.push({ ...tail });
          this.emit({ type: 'grow' });
        }
      }
    }
    const h = config.hunt;
    const occIdx = new Map<number, number>();
    this.snake.segs.forEach((p, k) => occIdx.set(idx(b, p.x, p.y), k));
    for (const e of this.enemies.slice()) {
      if (e.kind === 'bug' && this.tickCount % h.bugStepTicks === 0) {
        const opts = neighbors4(b, e.i).filter((n) => {
          const c = b.cells[n];
          return c.open && !isSolid(c) && n !== head && !this.enemies.some((o) => o !== e && o.i === n);
        });
        if (!opts.length) continue;
        let to: number;
        if (this.rng.next() < h.bugChase) {
          opts.sort((a, c) => chebyshev(b, a, head) - chebyshev(b, c, head));
          to = opts[0];
        } else to = this.rng.pick(opts);
        e.i = to;
        const k = occIdx.get(to);
        if (k !== undefined && k > 0) {
          const lost = this.snake.cutAt(k);
          this.prevSegs.length = Math.min(this.prevSegs.length, this.snake.length);
          for (const [i, kk] of [...occIdx]) if (kk >= k) occIdx.delete(i);
          this.emit({ type: 'bugBite', id: e.id, i: to, lost });
        }
      } else if (e.kind === 'miner') {
        // Клетку минёра открыли — он переползает под соседнюю закрытую или исчезает.
        if (b.cells[e.i].open) {
          const n = neighbors4(b, e.i).find((x) => !b.cells[x].open);
          if (n === undefined) {
            this.enemies = this.enemies.filter((x) => x !== e);
            continue;
          }
          e.i = n;
        }
        if (this.tickCount % h.minerStepTicks === 0) {
          const opts = neighbors4(b, e.i).filter((n) => !b.cells[n].open && !isSolid(b.cells[n]));
          if (opts.length) e.i = this.rng.pick(opts);
        }
        if (this.clock >= this.minerCarryAt) {
          this.minerCarryAt = this.clock + h.minerCarryMs;
          this.minerCarry(e);
        }
      }
    }
  }

  /** Минёр переносит ближайшую мину на свою клетку, если поле остаётся проходимым. */
  private minerCarry(e: Enemy): void {
    const b = this.board;
    if (b.cells[e.i].mine || b.cells[e.i].open) return;
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < b.cells.length; i++) {
      if (!b.cells[i].mine || b.cells[i].open) continue;
      const d = chebyshev(b, i, e.i);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (best < 0) return;
    b.cells[best].mine = false;
    b.cells[e.i].mine = true;
    if (!isPassable(b, this.headIndex) || chebyshev(b, e.i, this.headIndex) <= 1) {
      b.cells[best].mine = true;
      b.cells[e.i].mine = false;
      return;
    }
    this.emitChanged(computeNumbers(b));
    this.emit({ type: 'minerCarry', from: best, to: e.i });
  }

  // ---------- очки и события ----------

  addScore(base: number): void {
    const v = Math.floor(base * this.modeCfg.scoreMult);
    this.score = Math.max(0, this.score + v);
    if (v !== 0) this.emit({ type: 'score', amount: v });
  }

  private emit(e: GameEvent): void {
    this.events.push(e);
  }

  private emitChanged(changed: number[]): void {
    for (const i of changed) if (this.board.cells[i].open) this.emit({ type: 'numberChanged', i });
  }

  private emitOpened(opened: Opened[], by: OpenBy): void {
    for (const o of opened) {
      this.emit({ type: 'cellOpened', i: o.i, by, dist: o.dist });
      if (by === 'cascade') this.addScore(config.score.cascadeOpen * this.combo);
    }
  }

  /** Число мин на поле (для тестов и отладки). */
  countMines(): number {
    return countMines(this.board);
  }

  /** Текущее событие кубика — редкое или нет. */
  get rareActive(): Rare | null {
    const f = this.dice?.face ?? null;
    return this.dice && this.dice.phase !== 'idle' && isRare(f) ? f : null;
  }
}
