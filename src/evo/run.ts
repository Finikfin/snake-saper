// Забег режима «Эволюция»: змейка на бесконечной карте, опыт, поляны, мутации, кубик, эволюция.
import { at, type EvoConfig } from './config';
import { defaultSkin } from './skins';
import { EPOCHS } from './epochs';
import { hash, kx, ky, World, type Glade } from './world';

export type Dir = 'up' | 'down' | 'left' | 'right';
export interface Pt {
  x: number;
  y: number;
}
const DX: Record<Dir, number> = { up: 0, down: 0, left: -1, right: 1 };
const DY: Record<Dir, number> = { up: -1, down: 1, left: 0, right: 0 };
const OPP: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const LEFT: Record<Dir, Dir> = { up: 'left', left: 'down', down: 'right', right: 'up' };
const RIGHT: Record<Dir, Dir> = { up: 'right', right: 'down', down: 'left', left: 'up' };

export const MUTATIONS = [
  { id: 'eye', name: 'Зоркий глаз', desc: '«Зоркость» перезаряжается вдвое быстрее' },
  { id: 'nose', name: 'Нюх на сокровища', desc: 'Радиус обнаружения полян ×1,5' },
  { id: 'bubble', name: 'Долгий пузырь', desc: 'Пузырь-щит держится вдвое дольше' },
  { id: 'tail', name: 'Лёгкий хвост', desc: 'Рост раз в 6 открытых клеток вместо 4' },
  { id: 'sniff', name: 'Чуткий нос', desc: 'Над точно вычисленными минами торчит метка' },
  { id: 'second', name: 'Второй шанс', desc: 'Одна смерть за забег отменяется' },
  { id: 'dice', name: 'Добрый кубик', desc: 'Хорошие события выпадают в 1,5 раза чаще' },
  { id: 'greed', name: 'Жадность', desc: '+50% опыта' },
] as const;
export type MutationId = (typeof MUTATIONS)[number]['id'];

export type EvoEventKind = 'bubble' | 'fry' | 'eel' | 'puff' | 'split' | 'virus' | 'pilot' | 'tentacle';
export type FxEvent =
  | { t: 'open'; keys: number[]; head: boolean }
  | { t: 'defuse'; keys: number[]; mines: number[]; xp: number }
  | { t: 'glade'; glade: Glade; text: string }
  | { t: 'bump' }
  | { t: 'note'; text: string }
  | { t: 'berrySpawn'; keys: number[] }
  | { t: 'berry'; at: number; xp: number; need: number }
  | { t: 'xpFull' }
  | { t: 'found'; at: number }
  | { t: 'shrink'; cells: number[] }
  | { t: 'death'; cause: string }
  | { t: 'mercy'; cause: string; at: number }
  | { t: 'bubblePop' }
  | { t: 'dice'; kind: EvoEventKind }
  | { t: 'eelStrike'; cells: number[] }
  | { t: 'splitPop'; x: number; y: number }
  | { t: 'infect' }
  | { t: 'reverse' }
  | { t: 'virusMiss'; at: number }
  | { t: 'save' }
  | { t: 'win' }
  | { t: 'xp'; n: number; x: number; y: number }
  /** Бонус за полную полоску ягод (tier 1–3 — для силы вспышки). */
  | { t: 'bonus'; kind: BonusKind; tier: number }
  /** Хвост вырос от раскопанных стен. */
  | { t: 'digGrow' }
  /** Корка ловушки лопнула. */
  | { t: 'crust'; cells: number[] }
  | { t: 'golden'; at: number }
  | { t: 'goldenEat'; at: number; keys: number[] }
  /** Бур спас от мины. */
  | { t: 'drill'; at: number; left: number }
  /** Радар показал мины. */
  | { t: 'scan'; mines: number[]; at?: number; radius?: number }
  | { t: 'darts'; from: number; lines: { from: number; to: number }[] }
  | { t: 'meteor'; cells: number[]; gap: number }
  | { t: 'zap'; from: number; cells: number[] }
  | { t: 'wave'; at: number; radius: number; cells: number[] }
  /** Сработала экспериментальная сущность. */
  | { t: 'item'; kind: string; at: number };

export type LevelGoal = { type: 'clear' } | { type: 'defuse'; n: number } | { type: 'exit' } | { type: 'chests'; n: number };

/** Что Run нужно знать об уровне кампании (полное описание уровня — в src/camp/levels.ts). */
export interface LevelRunSpec {
  goals: LevelGoal[];
  /** Интервал кубика, с; 0 — кубика нет. */
  diceSec: number;
  /** События, которые могут выпасть на этом уровне. */
  events: EvoEventKind[];
  /** Событие, впервые появляющееся на этом уровне: первый бросок — оно. */
  newEvent?: EvoEventKind;
  tickMs: number;
  /** Режим «Альтернативный»: ягоды и полоска XP вместо таймера кубика. */
  alt?: AltRules;
  /** Стартовая змейка (голова первая). */
  snake: Pt[];
}

export interface AltRules {
  xpNeed: number;
  cellsPerBerry: number;
  maxBerries: number;
  eventDelayMs: number;
  defuseCost: number;
  minLength: number;
  /** +1 к длине за столько клеток, раскопанных головой (0 — хвост растёт только от ягод). */
  digGrowEvery?: number;
  /** Делений полоски бонуса за обезвреженную мину. */
  defuseXp?: number;
  /** Сила бонусов (1 — базовая). */
  bonusPower?: number;
  /** Пул бонусов уровня (src/camp/bonuses.ts). */
  bonuses?: BonusKind[];
  /** Сильные бонусы выпадают чаще к концу игры (progress) и к концу уровня. */
  bonusTiers?: boolean;
  /** Прогресс по игре 0…1 — для прогрессии бонусов. */
  progress?: number;
  /** Ягод, чтобы прорвать корку ловушки. */
  trapBerries?: number;
}

/** Бонусы за полную полоску ягод. */
export type BonusKind = 'split' | 'bubble' | 'fry' | 'pilot' | 'scan' | 'diet' | 'golden' | 'drill' | 'slow' | 'insight' | 'meteor' | 'zap' | 'wave';

/** Ступень бонуса: 1 — простой, 2 — средний, 3 — сильный (прогрессия бонусов). */
export const BONUS_TIER: Record<BonusKind, number> = { diet: 1, slow: 1, bubble: 1, fry: 1, split: 2, pilot: 2, scan: 2, drill: 2, golden: 3, insight: 3, meteor: 1, zap: 2, wave: 2 };

/** Состояние режима «Альтернативный» на уровне. */
export interface AltState {
  rules: AltRules;
  /** Ягоды на поле (ключи клеток). */
  berries: Set<number>;
  /** Полоска XP: 0…xpNeed − 1 (полная сразу обнуляется). */
  xp: number;
  eaten: number;
  /** Сколько ягод ещё должно появиться (копится от открытых клеток). */
  debt: number;
  /** Клетки, открытые головой в этом ходу: на них ягоды в этот ход не появляются. */
  fresh: number[];
  /** События, заработанные полоской, и когда можно запустить следующее. */
  events: number;
  eventAt: number;
  /** Мины, из которых вылез моб: вокруг всё расчищено или змейка их почти обвила. */
  found: Set<number>;
  /** Сколько клеток голова раскопала на уровне (для роста хвоста от стен). */
  dug?: number;
  /** Сколько бонусов уже выпало на уровне (для прогрессии). */
  given?: number;
  /** Золотой плод на поле (ключ клетки) или -1. */
  golden?: number;
  /** Бур: столько раз раскопать мину головой без вреда. */
  drill?: number;
  /** Замедление до этого момента. */
  slowUntil?: number;
  /** Метеориты в полёте: куда и когда ударят. */
  strikes?: { k: number; at: number }[];
}
/** Сколько метеорит летит до удара, мс. */
export const METEOR_MS = 650;

/** I.8: один бонус разрушает не больше этой доли закрытых клеток уровня за срабатывание. */
export const BONUS_CAP = 0.15;

export interface LevelState {
  spec: LevelRunSpec;
  dug: number;
  /** Сколько клеток открыто всего (голова + каскад) — от них растёт змейка на уровне. */
  cells: number;
  /** Подсказка «змейка растёт» уже показана. */
  growNote: boolean;
  defused: number;
  chests: number;
  exitReached: boolean;
  won: boolean;
  timeMs: number;
  rolls: number;
  forced?: EvoEventKind;
  alt?: AltState;
}

export interface Records {
  bestEpoch: number;
  bestScore: number;
  totalGlades: number;
}

const REC_KEY = 'snake-sweeper:evoRecords';
const RUN_KEY = 'snake-sweeper:evoRun';

export function loadRecords(): Records {
  try {
    return { bestEpoch: 0, bestScore: 0, totalGlades: 0, ...JSON.parse(localStorage.getItem(REC_KEY) ?? '{}') };
  } catch {
    return { bestEpoch: 0, bestScore: 0, totalGlades: 0 };
  }
}
function saveRecords(r: Records): void {
  try {
    localStorage.setItem(REC_KEY, JSON.stringify(r));
  } catch {
    /* ignore */
  }
}

/** Стартовая змейка (голова первая). */
export const START_SNAKE: Pt[] = [
  { x: 0, y: 0 },
  { x: -1, y: 0 },
  { x: -2, y: 0 },
  { x: -3, y: 0 },
  { x: -3, y: 1 },
  { x: -2, y: 1 },
  { x: -1, y: 1 },
];

/**
 * Аркада (src/arcade/sim/arena.ts): хуки за флагом `Run.arena`. Без флага (null) Run ведёт себя как раньше.
 * Длина — это жизнь: мина, укус и угрозы режут длину, а не убивают.
 */
export interface ArenaHooks {
  /** Начало хода змейки. */
  onStep(): void;
  /** Голова наступила на мину (она уже обезврежена). false — змейка погибла, ход не делается. */
  mine(cell: number): boolean;
  /** Голова укусила своё тело в сегменте idx. false — змейка погибла, ход не делается. */
  selfBite(idx: number, cell: number): boolean;
  /** Любая другая угроза (угорь, иглы, щупальце). Всегда перехватывает удар. */
  damage(cause: string, cell: number): void;
}

export class Run {
  /** Правила аркады; null — старые режимы без изменений. */
  arena: ArenaHooks | null = null;
  world: World;
  snake: Pt[] = [];
  dir: Dir = 'right';
  queue: Dir[] = [];
  state: 'ready' | 'playing' | 'paused' | 'dead' | 'choice' | 'evolving' | 'won' = 'ready';
  epoch = 0;
  baseSeed: number;
  xp = 0;
  score = 0;
  pearls = 0;
  keys = 0;
  mutations: MutationId[] = [];
  secondUsed = false;
  gladesOpened = 0;
  clock = 0;
  private acc = 0;
  private headOpened = 0;
  private grow = 0;
  private history: Pt[][] = [];
  private rngState = 1;
  bubbleUntil = 0;
  zoomUntil = 0;
  zoomReadyAt = 0;
  beaconUntil = 0;
  /** Варианты на алтаре. */
  choices: MutationId[] = [];
  /** Кубик. */
  diceAt = 0;
  diceWarn: { kind: EvoEventKind; until: number; cells: number[] } | null = null;
  spikes = new Set<number>();
  spikesUntil = 0;
  puffMines: number[] = [];
  /** Эпоха 0, «Деление»: дочерняя клетка ползёт от хвоста. */
  daughter: { x: number; y: number; dir: Dir; left: number; acc: number } | null = null;
  /** Эпоха 0, «Заражение»: вирус целится (1,5 с), потом прыгает. */
  virusJump: { from: number; to: number; until: number } | null = null;
  /** Полёт вируса (для анимации): с какой клетки, куда и когда приземлился. */
  virusFlight: { from: number; to: number; at: number } | null = null;
  /** До какого момента змейка заражена (видно только радиус 2). */
  infectUntil = 0;
  deathCause = '';
  fx: FxEvent[] = [];
  /** Лоцман (событие океана): светящаяся тропа безопасных клеток впереди. */
  pilot: { cells: number[]; until: number } | null = null;
  /** Щупальца: клетки-стенки после удара, пока не уйдут. */
  tentacle: { cells: number[]; from: number; until: number } | null = null;
  /** Кампания по уровням: конечное поле, цели, свой кубик. null — бесконечный режим. */
  level: LevelState | null = null;
  /** Сквозное поле: змейку переносят на другую сторону, когда голова уходит за край (для вида — номер и сдвиг). */
  shiftSeq = 0;
  lastShift = { x: 0, y: 0 };
  /** Без смерти: обучение или вся эпоха 0 (молекулярный мир — вводный, там умереть нельзя). */
  get safe(): boolean {
    return this.mercy || (this.epoch === 0 && !this.level);
  }

  /** Сколько закрытых клеток подряд пройдено по прямой (детектор фарма вслепую). */
  blindStreak = 0;
  /** Время начала текущей эпохи (первые 60 с эпохи 0 — без кубика). */
  epochStart = 0;
  private lastMoveDir: Dir | null = null;
  /** Облик героя текущей эпохи (id из skins.ts). */
  skin = defaultSkin(0);
  /** Обучение: вместо смерти змейка останавливается (как на уровнях-обучалках кампании). */
  mercy = false;

  constructor(
    public cfg: EvoConfig,
    baseSeed?: number,
  ) {
    this.baseSeed = baseSeed ?? (cfg.seedMode === 'fixed' ? cfg.seed : (Math.random() * 2 ** 31) | 0);
    this.rngState = this.baseSeed || 1;
    this.world = new World(cfg, 0, this.epochSeed(0));
    this.resetSnake();
    this.diceAt = this.diceInterval();
  }

  /** Кампания: забег на одном уровне — конечный мир, змейка длиной 3 в стартовом кармане. */
  static forLevel(cfg: EvoConfig, epoch: number, world: World, spec: LevelRunSpec, skin: string, seed: number): Run {
    const r = new Run(cfg, seed);
    r.epoch = epoch;
    r.world = world;
    r.skin = skin;
    r.level = { spec, dug: 0, cells: 0, growNote: false, defused: 0, chests: 0, exitReached: false, won: false, timeMs: 0, rolls: 0, forced: spec.newEvent };
    if (spec.alt) r.level.alt = { rules: spec.alt, berries: new Set(), xp: 0, eaten: 0, debt: 0, fresh: [], events: 0, eventAt: 0, found: new Set(), dug: 0, given: 0, golden: -1, drill: 0, slowUntil: 0 };
    r.snake = spec.snake.map((p) => ({ ...p }));
    r.dir = 'right';
    r.queue = [];
    r.state = 'ready';
    r.diceAt = r.diceInterval();
    return r;
  }

  epochSeed(e: number): number {
    return (this.baseSeed + e * 7919 * 104729) | 0;
  }

  rnd = (): number => {
    this.rngState = (this.rngState + 0x6d2b79f5) | 0;
    return hash(this.rngState, 17, 29, 3);
  };

  has(m: MutationId): boolean {
    return this.mutations.includes(m);
  }

  get head(): Pt {
    return this.snake[0];
  }
  get tickMs(): number {
    if (!this.level) return at(this.cfg.tickMs, this.epoch);
    const A = this.level.alt;
    // Бонус «Замедление»: змейка ползёт в 1,6 раза медленнее.
    return A?.slowUntil && this.clock < A.slowUntil ? this.level.spec.tickMs * 1.6 : this.level.spec.tickMs;
  }
  get epochName(): string {
    return EPOCHS[Math.min(this.epoch, EPOCHS.length - 1)].name;
  }
  get xpNeed(): number {
    return this.epoch >= EPOCHS.length - 1 ? Infinity : at(this.cfg.xp, this.epoch);
  }
  get keysNeed(): number {
    return this.epoch >= this.cfg.keysFrom ? this.cfg.keysBase + (this.epoch - this.cfg.keysFrom) : 0;
  }
  get canEvolve(): boolean {
    return this.xp >= this.xpNeed && this.keys >= this.keysNeed && this.epoch < EPOCHS.length - 1;
  }
  get hasBubble(): boolean {
    return this.clock < this.bubbleUntil;
  }
  get detectRadius(): number {
    return this.cfg.beaconRadius * (this.has('nose') ? 1.5 : 1);
  }
  get zoomCooldown(): number {
    return this.cfg.zoomCooldownMs / (this.has('eye') ? 2 : 1);
  }

  private resetSnake(): void {
    // Длина 7 — ровно столько нужно, чтобы обвить одну мину (4 стороны + углы). Хвост загнут внутри стартовой поляны.
    this.snake = START_SNAKE.map((p) => ({ ...p }));
    this.dir = 'right';
    this.queue = [];
    this.history = [];
    this.grow = 0;
    this.headOpened = 0;
    this.state = 'ready';
  }

  occupancy(): Set<number> {
    return new Set(this.snake.map((p) => this.world.k(p.x, p.y)));
  }

  input(d: Dir): void {
    if (this.state === 'ready') {
      if (d === OPP[this.dir] && this.snake.length > 1) {
        // Обучение: свайп назад разворачивает змейку (голова — на месте хвоста), чтобы выбраться из тупика.
        // Только в тупике: если вперёд или вбок можно ползти, свайп назад ничего не делает.
        if (!this.safe || !this.stuck()) return;
        this.reverse();
        return;
      }
      this.state = 'playing';
      this.queue = [d];
      return;
    }
    if (this.state !== 'playing') return;
    const last = this.queue[this.queue.length - 1] ?? this.dir;
    // Аркада (I.9): в тупике свайп назад разворачивает змейку, иначе она застревает (только за флагом arena).
    if (this.arena && d === OPP[last] && this.queue.length === 0 && this.snake.length > 1 && this.stuck()) {
      this.reverse();
      return;
    }
    if (d === last || d === OPP[last]) return;
    if (this.queue.length < 2) this.queue.push(d);
    // Очередь полна: важнее последнее намерение игрока — заменяем второй поворот.
    else if (d !== this.queue[0] && d !== OPP[this.queue[0]]) this.queue[1] = d;
  }

  /** Новый забег сразу с эпохи e (после смерти — продолжить с достигнутой эпохи). */
  jumpToEpoch(e: number): void {
    this.epoch = Math.max(0, Math.min(EPOCHS.length - 1, e));
    this.world = new World(this.cfg, this.epoch, this.epochSeed(this.epoch));
    this.resetSnake();
    this.skin = defaultSkin(this.epoch);
    this.diceAt = this.diceInterval();
  }

  /** Тупик: вперёд и в обе стороны — стена, своё тело или известная мина. */
  stuck(): boolean {
    const w = this.world;
    const h = this.head;
    const body = new Set(this.snake.slice(0, -1).map((p) => w.k(p.x, p.y)));
    const known = w.solveLocal(h.x, h.y, 8).mines;
    return (['up', 'down', 'left', 'right'] as Dir[])
      .filter((d) => d !== OPP[this.dir])
      .every((d) => {
        const x = h.x + DX[d];
        const y = h.y + DY[d];
        const k = w.k(x, y);
        return w.isWall(x, y) || body.has(k) || known.has(k) || (!!this.tentacle && this.clock < this.tentacle.until && this.tentacle.cells.includes(k));
      });
  }

  /** Развернуть змейку: хвост становится головой, едет туда, куда смотрел хвост. */
  reverse(): void {
    this.snake.reverse();
    const h = this.snake[0];
    const n = this.snake[1];
    this.dir = h.x > n.x ? 'right' : h.x < n.x ? 'left' : h.y > n.y ? 'down' : 'up';
    this.queue = [];
    this.history = [];
    this.fx.push({ t: 'reverse' });
  }

  zoom(): boolean {
    if (this.clock < this.zoomReadyAt || this.state !== 'playing') return false;
    this.zoomUntil = this.clock + this.cfg.zoomMs;
    this.zoomReadyAt = this.clock + this.zoomCooldown;
    return true;
  }

  private addXp(n: number, x: number, y: number): void {
    const v = n * (this.has('greed') ? 1.5 : 1) * this.world.biomeXp(this.world.biomeAt(x, y));
    this.xp += v;
    this.score += Math.round(v * 10);
  }

  private diceInterval(): number {
    const L = this.level;
    if (L) {
      if (!L.spec.diceSec || !L.spec.events.length) return Infinity;
      // На уровне с новым событием первый бросок раньше (8 с) и даёт именно его.
      if (L.forced && L.rolls === 0) return this.clock + 8000;
      return this.clock + L.spec.diceSec * 1000;
    }
    // Эпоха 0: первые 60 с кубика нет, потом монетка раз в 25 с.
    if (this.epoch === 0) return Math.max(this.clock + (at(this.cfg.diceSec, 0) || 25) * 1000, this.epochStart + 60000);
    const s = at(this.cfg.diceSec, this.epoch);
    return s > 0 ? this.clock + s * 1000 : Infinity;
  }

  get infected(): boolean {
    return this.clock < this.infectUntil;
  }

  update(dt: number): void {
    // Победа или смерть: змейка доезжает текущий ход до конца (без рывка назад), дальше стоит.
    if ((this.state === 'won' || this.state === 'dead') && this.level) {
      this.acc = Math.min(this.tickMs, this.acc + Math.min(dt, 250));
      return;
    }
    if (this.state !== 'playing') return;
    dt = Math.min(dt, 250);
    this.clock += dt;
    const inGlade = !!this.world.gladeAt(this.head.x, this.head.y);
    // На поляне таймер кубика стоит.
    if (inGlade && !this.level && Number.isFinite(this.diceAt)) this.diceAt += dt;
    if (this.level) this.level.timeMs += dt;
    this.updateDice();
    this.updateAltEvents();
    this.updateDaughter(dt);
    if (this.spikes.size && this.clock > this.spikesUntil) this.spikes.clear();
    this.acc += dt;
    while (this.acc >= this.tickMs && this.state === 'playing') {
      this.acc -= this.tickMs;
      this.step();
    }
  }

  get tickProgress(): number {
    const moving = this.state === 'playing' || (!!this.level && (this.state === 'won' || this.state === 'dead'));
    return moving ? Math.min(1, this.acc / this.tickMs) : 0;
  }

  /** Клетка, где змейка погибла (мина, свой хвост) или -1. */
  deathCell = -1;

  private step(): void {
    const w = this.world;
    this.arena?.onStep();
    if (this.queue.length) this.dir = this.queue.shift()!;
    const h = this.head;
    const nx = h.x + DX[this.dir];
    const ny = h.y + DY[this.dir];
    const nk = w.k(nx, ny);
    // Стена (и щупальца): змейка упирается и ждёт свайпа.
    if (w.isWall(nx, ny) || (this.tentacle && this.clock < this.tentacle.until && this.tentacle.cells.includes(nk))) {
      this.state = 'ready';
      this.queue = [];
      this.fx.push({ t: 'bump' });
      return;
    }
    const willGrow = this.grow > 0;
    const body = this.snake.slice(0, willGrow ? this.snake.length : this.snake.length - 1);
    const biteAt = body.findIndex((p) => w.k(p.x, p.y) === nk);
    if (biteAt >= 0) {
      if (!this.arena) return this.hit('себя', nk);
      if (!this.arena.selfBite(biteAt, nk)) return;
    }
    if (this.spikes.has(nk)) {
      if (!this.popBubble()) return this.hit('иглы');
    }
    // Слепая прямая: сколько закрытых клеток подряд змейка проехала, не сворачивая.
    // Защита «без угадываний» действует только первые 3 — иначе по прямой можно фармить опыт без риска.
    if (w.isOpen(nx, ny)) this.blindStreak = 0;
    else this.blindStreak = this.dir === this.lastMoveDir ? this.blindStreak + 1 : 1;
    this.lastMoveDir = this.dir;
    if (!w.isOpen(nx, ny)) {
      if (w.isMine(nx, ny)) {
        const fair = this.blindStreak <= 3;
        const safeExists = this.cfg.noGuess ? w.solveLocal(h.x, h.y, 10).safe.size > 0 : true;
        // Обучение: мину, которую нельзя вычислить по цифрам, убираем — угадывать не нужно.
        const blind = this.mercy && !w.solveLocal(h.x, h.y, 8).mines.has(nk);
        if (!this.level && fair && (blind || (this.cfg.noGuess && !safeExists))) {
          w.relocate(nx, ny, h.x, h.y, this.rnd);
        } else if (this.level?.alt?.drill) {
          // Бонус «Бур»: мина под головой обезвреживается.
          this.level.alt.drill--;
          w.defused.add(nk);
          this.fx.push({ t: 'drill', at: nk, left: this.level.alt.drill });
        } else if (this.popBubble()) {
          w.defused.add(nk);
        } else if (this.arena) {
          // Аркада: мина взрывается и отнимает длину.
          w.defused.add(nk);
          if (!this.arena.mine(nk)) return;
        } else {
          // Учебный уровень кампании: смерти нет, мина остаётся на месте и становится видна — мины не пропадают сами.
          if (this.level && this.mercy) {
            if (this.level.alt) this.mark(this.level.alt, nk);
            else w.exposed.add(nk);
          }
          return this.hit(EPOCHS[Math.min(this.epoch, EPOCHS.length - 1)].mineName, nk);
        }
      }
      const opened = w.open(nx, ny);
      if (opened.length) {
        this.addXp(1, nx, ny);
        for (let i = 1; i < opened.length; i++) this.addXp(0.2, kx(opened[i]), ky(opened[i]));
        this.fx.push({ t: 'open', keys: opened, head: true });
        this.headOpened++;
        if (this.level) {
          // Уровень: растём от всех открытых клеток (и каскада) — иначе на маленьком поле каскад
          // открывает почти всё, змейка остаётся короткой и не может обвить мину.
          this.level.dug++;
          // «Альтернативный»: длину дают только ягоды, поэтому от клеток змейка не растёт.
          const before = Math.floor(this.level.cells / 4);
          this.level.cells += opened.length;
          const A = this.level.alt;
          if (A) {
            A.fresh = opened;
            // Хвост растёт и от раскопанных стен: каждые digGrowEvery клеток, вскрытых головой.
            A.dug = (A.dug ?? 0) + 1;
            const every = A.rules.digGrowEvery ?? 0;
            if (every > 0 && A.dug % every === 0) {
              this.grow++;
              this.fx.push({ t: 'digGrow' });
            }
          } else this.grow += Math.floor(this.level.cells / 4) - before;
        } else if (this.headOpened % (this.has('tail') ? 6 : 4) === 0) this.grow++;
      }
    }
    this.history.push(this.snake.map((p) => ({ ...p })));
    if (this.history.length > 3) this.history.shift();
    this.snake.unshift({ x: nx, y: ny });
    if (this.grow > 0) this.grow--;
    else this.snake.pop();
    this.wrapBack();
    this.afterMove();
  }

  /** Сквозное поле уровня: голова вышла за край — вся змейка переносится на период поля назад. */
  private wrapBack(): void {
    const P = this.level ? this.world.period : null;
    if (!P) return;
    const h = this.head;
    const sx = h.x < 0 ? P.w : h.x >= P.w ? -P.w : 0;
    const sy = h.y < 0 ? P.h : h.y >= P.h ? -P.h : 0;
    if (!sx && !sy) return;
    for (const p of this.snake) {
      p.x += sx;
      p.y += sy;
    }
    for (const hs of this.history) for (const p of hs) {
      p.x += sx;
      p.y += sy;
    }
    if (this.daughter) {
      this.daughter.x += sx;
      this.daughter.y += sy;
    }
    this.lastShift = { x: sx, y: sy };
    this.shiftSeq++;
  }

  private popBubble(): boolean {
    if (!this.hasBubble) return false;
    this.bubbleUntil = 0;
    this.fx.push({ t: 'bubblePop' });
    return true;
  }

  /** Сколько клеток хвост ещё должен вырасти (ягоды, раскопанные стены). */
  get pendingGrow(): number {
    return this.grow;
  }

  /** Аркада: срезать хвост, оставив keep первых клеток. */
  arenaCut(keep: number): void {
    if (keep >= this.snake.length) return;
    const lost = this.snake.splice(keep);
    // Старые позиции длиннее змейки: откат к ним вернул бы потерянную длину.
    this.history = [];
    this.fx.push({ t: 'shrink', cells: lost.reverse().map((p) => this.world.k(p.x, p.y)) });
  }

  /** Аркада: длина стала меньше порога. */
  arenaDie(cause: string, at = -1): void {
    this.deathCell = at >= 0 ? at : this.world.k(this.head.x, this.head.y);
    this.state = 'dead';
    this.deathCause = cause;
    this.fx.push({ t: 'death', cause });
  }

  /** Аркада: цель по длине достигнута. */
  arenaWin(): void {
    if (this.state !== 'playing') return;
    if (this.level) this.level.won = true;
    this.state = 'won';
    this.fx.push({ t: 'win' });
  }

  private hit(cause: string, at = -1): void {
    if (this.arena) return this.arena.damage(cause, at >= 0 ? at : this.world.k(this.head.x, this.head.y));
    this.deathCell = at >= 0 ? at : this.world.k(this.head.x, this.head.y);
    if (this.level && !this.mercy) {
      // Кампания: смерть — мгновенный рестарт уровня (его делает приложение).
      // На первых уровнях (mercy) смерти нет: змейка останавливается, как в обучении.
      this.state = 'dead';
      this.deathCause = cause;
      this.fx.push({ t: 'death', cause });
      return;
    }
    if (this.safe) {
      this.queue = [];
      this.state = 'ready';
      this.fx.push({ t: 'bump' });
      this.fx.push({ t: 'mercy', cause, at });
      return;
    }
    if (this.has('second') && !this.secondUsed) {
      this.secondUsed = true;
      const back = this.history.length >= 2 ? this.history[this.history.length - 2] : this.history[0];
      if (back) this.snake = back.map((p) => ({ ...p }));
      this.history = [];
      this.queue = [];
      this.state = 'ready';
      this.fx.push({ t: 'bump' });
      this.fx.push({ t: 'glade', glade: this.world.startGlade, text: 'Второй шанс!' });
      return;
    }
    this.state = 'dead';
    this.deathCause = cause;
    this.fx.push({ t: 'death', cause });
    const r = loadRecords();
    r.bestEpoch = Math.max(r.bestEpoch, this.epoch);
    r.bestScore = Math.max(r.bestScore, this.score);
    saveRecords(r);
    // Забег не стирается: «Ещё раз»/«Продолжить» начнут эту же эпоху заново.
    saveRun(this);
  }

  /** После смерти: та же эпоха с начала на новой карте. Опыт обнуляется, мутации остаются. */
  restartEpoch(): void {
    if (this.cfg.seedMode !== 'fixed') this.baseSeed = (Math.random() * 2 ** 31) | 0;
    this.world = new World(this.cfg, this.epoch, this.epochSeed(this.epoch));
    this.resetSnake();
    this.xp = 0;
    this.keys = 0;
    this.secondUsed = false;
    this.bubbleUntil = 0;
    this.spikes.clear();
    this.diceWarn = null;
    this.daughter = null;
    this.virusJump = null;
    this.infectUntil = 0;
    this.blindStreak = 0;
    this.choices = [];
    this.deathCause = '';
    this.epochStart = this.clock;
    this.diceAt = this.diceInterval();
  }

  private afterMove(): void {
    const w = this.world;
    // Обвивание: окружённые телом закрытые области открываются, мины в них обезврежены.
    for (const area of w.enclosed(this.occupancy(), this.snake)) {
      for (const k of area.mines) w.defused.add(k);
      for (const k of area.cells) w.opened.add(k);
      const xp = area.mines.length * 10;
      if (xp) this.addXp(xp, kx(area.cells[0]), ky(area.cells[0]));
      if (this.level) this.level.defused += area.mines.length;
      this.fx.push({ t: 'defuse', keys: area.cells, mines: area.mines, xp });
      this.payForDefuse(area.mines.length);
    }
    // Страховка уровня: копать больше нечего, а мину ещё нужно обвить — змейка растёт с каждым ходом,
    // пока не хватит на мину в середине поля (7 клеток).
    const L = this.level;
    if (L) {
      const def = L.spec.goals.find((q) => q.type === 'defuse');
      if (def && this.goalLeft(def) > 0 && w.closedSafeLeft() === 0 && this.snake.length + this.grow < 7) {
        this.grow++;
        if (!L.growNote) {
          L.growNote = true;
          this.fx.push({ t: 'note', text: 'Змейка растёт — окружи мину' });
        }
      }
    }
    const h = this.head;
    const g = w.gladeAt(h.x, h.y);
    if (this.level) {
      this.itemMove();
      this.altMove();
      this.levelGlade(g);
      this.checkGoals();
      return;
    }
    if (g && g.type !== 'start') this.visitGlade(g);
  }

  // ---------- экспериментальные сущности (src/camp/entities.ts) ----------

  /** Голова зашла в клетку с сущностью — срабатывает. */
  private itemMove(): void {
    const A = this.level?.alt;
    const w = this.world as World & {
      itemAt?: (x: number, y: number) => { at: number; kind: string; to?: number } | undefined;
      itemMap?: Map<number, unknown>;
      keyOf?: (i: number) => number;
      unlockDoors?: () => number[];
    };
    if (!A || !w.itemAt || !w.itemMap || !w.keyOf) return;
    const h = this.head;
    const it = w.itemAt(h.x, h.y);
    if (!it) return;
    const at = w.k(h.x, h.y);
    const once = !['whirl', 'current', 'slime'].includes(it.kind);
    if (once) w.itemMap.delete(it.at);
    this.fx.push({ t: 'item', kind: it.kind, at });
    switch (it.kind) {
      case 'cache':
        A.debt += 4;
        this.spawnBerries(A);
        break;
      case 'shell':
        this.bubbleUntil = this.clock + 30000;
        break;
      case 'spore': {
        const mines: number[] = [];
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const k = w.k(h.x + dx, h.y + dy);
          if (!w.isOpen(h.x + dx, h.y + dy) && w.isMine(h.x + dx, h.y + dy) && !mines.includes(k)) mines.push(k);
        }
        for (const k of mines) this.mark(A, k);
        this.fx.push({ t: 'scan', mines });
        break;
      }
      case 'vinegar': {
        const cut = Math.min(3, this.snake.length - A.rules.minLength);
        if (cut > 0) {
          const lost = this.snake.splice(this.snake.length - cut);
          this.history = [];
          this.fx.push({ t: 'shrink', cells: lost.reverse().map((p) => w.k(p.x, p.y)) });
        }
        break;
      }
      case 'whirl': {
        // Вынырнуть из парной воронки: тело собирается в точке выхода и разворачивается следом.
        if (it.to === undefined) break;
        const q = w.near(w.keyOf(it.to), h.x, h.y);
        this.snake = this.snake.map(() => ({ x: q.x, y: q.y }));
        this.history = [];
        break;
      }
      case 'current': {
        const dirs: Dir[] = ['up', 'right', 'down', 'left'];
        this.dir = dirs[(it.to ?? 0) % 4];
        this.queue = [];
        break;
      }
      case 'slime':
        A.slowUntil = this.clock + 4000;
        break;
      case 'magnet':
        for (const k of [...A.berries]) {
          A.berries.delete(k);
          this.grow++;
          A.eaten++;
          this.addBar(A, 1);
        }
        this.crustCheck(A);
        break;
      case 'key':
        w.unlockDoors?.();
        break;
      case 'egg':
        this.fireBonus(A, 'golden');
        break;
    }
  }

  // ---------- режим «Альтернативный» ----------

  /** После хода: съесть ягоду под головой, вырастить новые на старой траве, показать вычисленные мины. */
  private altMove(): void {
    const A = this.level?.alt;
    if (!A) return;
    const hk = this.world.k(this.head.x, this.head.y);
    if (A.berries.delete(hk)) {
      this.grow++;
      A.eaten++;
      this.fx.push({ t: 'berry', at: hk, xp: Math.min(A.rules.xpNeed, A.xp + 1), need: A.rules.xpNeed });
      this.addBar(A, 1);
      this.crustCheck(A);
    }
    // Золотой плод от бонуса: съел — сильная награда.
    if (A.golden !== undefined && A.golden >= 0 && A.golden === hk) {
      A.golden = -1;
      this.eatGolden();
    }
    if (A.fresh.length) {
      A.debt += A.fresh.length / A.rules.cellsPerBerry;
      this.spawnBerries(A);
      A.fresh = [];
    }
    this.findMines(A);
  }

  /** Полоска бонуса: +n делений; полная — бонус (несколько полных подряд — несколько бонусов). */
  private addBar(A: AltState, n: number): void {
    A.xp += n;
    while (A.xp >= A.rules.xpNeed) {
      A.xp -= A.rules.xpNeed;
      if (!A.events) A.eventAt = this.clock + A.rules.eventDelayMs;
      A.events++;
      this.fx.push({ t: 'xpFull' });
    }
  }

  /** Ловушка: корка лопается, когда съедено нужное число ягод. */
  private crustCheck(A: AltState): void {
    const w = this.world as World & { hasCrust?: boolean; crustLocked?: boolean; unlockCrust?: () => number[] };
    if (!w.hasCrust || !w.crustLocked || !w.unlockCrust) return;
    if (A.eaten < (A.rules.trapBerries ?? 3)) return;
    this.fx.push({ t: 'crust', cells: w.unlockCrust() });
  }

  /** Обвивание стоит длины: с хвоста лопаются defuseCost клеток за каждую мину. */
  private payForDefuse(mines: number): void {
    const A = this.level?.alt;
    if (!A || !mines) return;
    if (A.rules.defuseXp) this.addBar(A, A.rules.defuseXp * mines);
    const cut = Math.min(mines * A.rules.defuseCost, this.snake.length - A.rules.minLength);
    if (cut <= 0) return;
    const lost = this.snake.splice(this.snake.length - cut);
    // Старые позиции длиннее змейки: откат к ним вернул бы потраченную длину.
    this.history = [];
    this.fx.push({ t: 'shrink', cells: lost.reverse().map((p) => this.world.k(p.x, p.y)) });
  }

  /**
   * Насколько мину обвили: 0 — ещё нет, 1 — осталась одна свободная сторона (или ни одной).
   * Край поля и стены обвивать не нужно. Меньше двух занятых сторон — ещё не обвивание:
   * змейка могла просто проползти мимо, и мину нельзя выдавать.
   */
  wrapOf(k: number): number {
    const body = this.occupancy();
    const sides = this.world.sidesOf(kx(k), ky(k));
    const taken = sides.filter((s) => body.has(s)).length;
    return taken < 2 ? 0 : Math.min(1, taken / (sides.length - 1));
  }

  /** Ягоды растут на ранее открытой траве, до которой можно доползти: не под змейкой и не вплотную к голове. */
  private spawnBerries(A: AltState): void {
    const w = this.world;
    const h = this.head;
    const busy = new Set([...A.fresh, ...A.berries, ...this.occupancy()]);
    const free = w.gladeCells(h.x, h.y).filter((k) => {
      if (busy.has(k) || (w as World & { itemAt?: (x: number, y: number) => unknown }).itemAt?.(kx(k), ky(k))) return false;
      const g = w.gladeAt(kx(k), ky(k));
      if (g && g.type !== 'start' && !w.claimed.has(g.id)) return false;
      const q = w.near(k, h.x, h.y);
      return Math.abs(q.x - h.x) + Math.abs(q.y - h.y) >= 2;
    });
    const born: number[] = [];
    while (A.debt >= 1 && free.length && A.berries.size < A.rules.maxBerries) {
      const k = free.splice(Math.floor(this.rnd() * free.length), 1)[0];
      A.berries.add(k);
      born.push(k);
      A.debt--;
    }
    // Что не влезло, не копится бесконечно: иначе после большого каскада ягоды сыпались бы весь уровень.
    A.debt = Math.min(A.debt, A.rules.maxBerries);
    if (born.length) this.fx.push({ t: 'berrySpawn', keys: born });
  }

  /**
   * Из мины вылезает моб, чтобы было видно: она точно здесь и её надо обвить. Два случая:
   * 1. Мины следуют из цифр, и вокруг нет других закрытых клеток (группа соседних мин показывается целиком).
   * 2. Змейка почти обвила мину — осталась одна сторона.
   */
  private findMines(A: AltState): void {
    const w = this.world;
    for (const k of [...A.found]) if (!w.isMine(kx(k), ky(k))) A.found.delete(k);
    const known = w.solveLocal(this.head.x, this.head.y, 12).mines;
    const show = (k: number) => {
      if (A.found.has(k)) return;
      A.found.add(k);
      w.exposed.add(k);
      this.fx.push({ t: 'found', at: k });
    };
    for (const p of this.snake) {
      for (const k of w.sidesOf(p.x, p.y)) {
        if (!w.isOpen(kx(k), ky(k)) && w.isMine(kx(k), ky(k)) && this.wrapOf(k) >= 1) show(k);
      }
    }
    const seen = new Set<number>();
    for (const start of known) {
      if (seen.has(start)) continue;
      const group = new Set([start]);
      for (const k of group) for (const j of w.closedAround(kx(k), ky(k))) group.add(j);
      for (const k of group) seen.add(k);
      if (![...group].every((k) => known.has(k) && w.isMine(kx(k), ky(k)))) continue;
      for (const k of group) show(k);
    }
  }

  /** Событие за полную полоску XP: запускается, когда закончилось предыдущее. */
  private updateAltEvents(): void {
    const A = this.level?.alt;
    if (A) this.landMeteors(A);
    if (!A || !A.events || this.clock < A.eventAt) return;
    if (this.diceWarn || this.virusJump || this.daughter || this.spikes.size) return;
    A.events--;
    A.eventAt = this.clock + A.rules.eventDelayMs;
    if (A.rules.bonuses) this.fireBonus(A);
    else this.fireDice();
  }

  // ---------- бонусы за ягоды ----------

  /** Какой бонус выпадет: сильные чаще к концу игры и к концу уровня (если включена прогрессия). */
  private pickBonus(A: AltState): BonusKind {
    const pool = A.rules.bonuses!;
    const p = A.rules.bonusTiers ? Math.min(1, (A.rules.progress ?? 0) * 0.75 + (A.given ?? 0) * 0.08) : 0.5;
    const weight = (k: BonusKind) => [0, 1.4 - p, 0.9, 0.15 + 0.9 * p][BONUS_TIER[k]];
    const last = this.lastBonus;
    const ws = pool.map((k) => (k === last && pool.length > 1 ? 0 : weight(k)));
    let v = this.rnd() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) {
      v -= ws[i];
      if (v < 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  private lastBonus: BonusKind | null = null;

  /** Бонус за полную полоску ягод. Сила — ручка «Сила бонусов» (P). */
  fireBonus(A: AltState, forced?: BonusKind): void {
    const w = this.world;
    const P = A.rules.bonusPower ?? 1;
    const kind = forced ?? this.pickBonus(A);
    this.lastBonus = kind;
    A.given = (A.given ?? 0) + 1;
    this.fx.push({ t: 'bonus', kind, tier: BONUS_TIER[kind] });
    const h = this.head;
    this.bonusBudget = this.capBudget();
    const openAt = (x: number, y: number): number[] => this.bonusOpen(A, x, y);
    switch (kind) {
      case 'split':
        this.startSplit(Math.round(4 * P));
        break;
      case 'bubble':
        this.bubbleUntil = this.clock + 20000 * P;
        break;
      case 'fry': {
        // Прокол всегда бьёт по закрытым клеткам: три иглы в ближайшие стены в разных сторонах,
        // дальше — прямо вглубь; мину на пути подсвечивают и останавливаются.
        const used: { x: number; y: number }[] = [];
        const lines: { from: number; to: number }[] = [];
        for (let dart = 0; dart < 3; dart++) {
          const targets = this.shutAround(12).filter((c) => this.shut(c.x, c.y) && !w.exposed.has(c.k));
          const t = targets.find((c) => used.every((u) => Math.abs(u.x - c.x) + Math.abs(u.y - c.y) >= 3)) ?? targets[0];
          if (!t) break;
          used.push(t);
          const dx = t.x - h.x;
          const dy = t.y - h.y;
          const [sx, sy] = Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy)];
          let end = t.k;
          for (let s = 0; s < Math.round(3 * P); s++) {
            const x = t.x + sx * s;
            const y = t.y + sy * s;
            if (w.isWall(x, y)) break;
            end = w.k(x, y);
            if (w.isOpen(x, y)) continue;
            if (w.isMine(x, y)) {
              this.mark(A, end);
              break;
            }
            openAt(x, y);
          }
          lines.push({ from: t.k, to: end });
        }
        this.fx.push({ t: 'darts', from: w.k(h.x, h.y), lines });
        break;
      }
      case 'meteor': {
        // Метеориты летят в самые глухие закрытые участки (много закрытых вокруг), не дальше 9 клеток.
        const all = this.shutAround(9);
        const weight = (c: { x: number; y: number; d: number }) => {
          let n = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.shut(c.x + dx, c.y + dy) && !w.exposed.has(w.k(c.x + dx, c.y + dy))) n++;
          return n - c.d * 0.15;
        };
        const ranked = all.map((c) => ({ c, v: weight(c) + this.rnd() })).sort((a, b) => b.v - a.v);
        const hits: { x: number; y: number; k: number }[] = [];
        for (const { c } of ranked) {
          if (hits.length >= Math.max(1, Math.round(P * 0.7))) break;
          if (hits.every((o) => Math.max(Math.abs(o.x - c.x), Math.abs(o.y - c.y)) >= 3)) hits.push(c);
        }
        A.strikes = [...(A.strikes ?? []), ...hits.map((c, n) => ({ k: c.k, at: this.clock + METEOR_MS + n * 220 }))];
        this.fx.push({ t: 'meteor', cells: hits.map((c) => c.k), gap: 220 });
        break;
      }
      case 'zap': {
        // Разряд: ближайшие мины сгорают насовсем.
        const mines = this.shutAround(12).filter((c) => w.isMine(c.x, c.y)).slice(0, Math.max(1, Math.round(P)));
        for (const m of mines) {
          w.defused.add(m.k);
          A.found.delete(m.k);
          w.exposed.delete(m.k);
          // Клетка открывается: удар виден, а не уходит в пустоту.
          openAt(m.x, m.y);
        }
        this.fx.push({ t: 'zap', from: w.k(h.x, h.y), cells: mines.map((m) => m.k) });
        break;
      }
      case 'wave': {
        // Волна смывает край стен вокруг всей травы рядом: один слой безопасных клеток; мины на краю помечает.
        const edge = this.shutAround(3 + Math.round(P)).filter((c) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => w.isOpen(c.x + dx, c.y + dy) && !w.isWall(c.x + dx, c.y + dy)));
        for (const c of edge) {
          if (w.isMine(c.x, c.y)) this.mark(A, c.k);
          else openAt(c.x, c.y);
        }
        this.fx.push({ t: 'wave', at: w.k(h.x, h.y), radius: 3 + Math.round(P), cells: edge.map((c) => c.k) });
        break;
      }
      case 'pilot':
        this.sendPilot(Math.round(6 * P), 6000 * Math.min(P, 2));
        break;
      case 'scan': {
        // Радар: все мины в радиусе 1 + P становятся видны.
        const r = 1 + Math.round(P);
        const mines: number[] = [];
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          const x = h.x + dx;
          const y = h.y + dy;
          const k = w.k(x, y);
          if (!w.isOpen(x, y) && w.isMine(x, y) && !mines.includes(k)) mines.push(k);
        }
        for (const k of mines) this.mark(A, k);
        this.fx.push({ t: 'scan', mines, at: w.k(h.x, h.y), radius: r });
        break;
      }
      case 'diet': {
        const cut = Math.min(Math.round(2 * P), this.snake.length - A.rules.minLength);
        this.grow = 0;
        if (cut > 0) {
          const lost = this.snake.splice(this.snake.length - cut);
          this.history = [];
          this.fx.push({ t: 'shrink', cells: lost.reverse().map((p) => w.k(p.x, p.y)) });
        }
        break;
      }
      case 'golden': {
        // Золотой плод — на открытой траве подальше от головы.
        const cells = w.gladeCells(h.x, h.y).filter((k) => {
          const q = w.near(k, h.x, h.y);
          return Math.abs(q.x - h.x) + Math.abs(q.y - h.y) >= 4 && !A.berries.has(k) && !this.occupancy().has(k);
        });
        const pool = cells.length ? cells : w.gladeCells(h.x, h.y).filter((k) => !this.occupancy().has(k));
        if (!pool.length) return this.eatGolden();
        A.golden = pool[Math.floor(this.rnd() * pool.length)];
        this.fx.push({ t: 'golden', at: A.golden });
        break;
      }
      case 'drill':
        A.drill = (A.drill ?? 0) + Math.max(1, Math.round(P));
        break;
      case 'slow':
        A.slowUntil = this.clock + 5000 * P;
        break;
      case 'insight': {
        // Озарение: всё, что следует из цифр рядом с головой, раскапывается само.
        const r = 3 + Math.round(P);
        for (let round = 0; round < 3; round++) {
          const { safe } = w.solveLocal(h.x, h.y, r);
          let any = false;
          for (const k of safe) {
            const q = w.near(k, h.x, h.y);
            if (Math.max(Math.abs(q.x - h.x), Math.abs(q.y - h.y)) > r) continue;
            if (openAt(q.x, q.y).length) any = true;
          }
          if (!any) break;
        }
        break;
      }
    }
    this.afterBonus(A);
  }

  /** Закрытая клетка (не стена) — цель для бонусов. */
  private shut(x: number, y: number): boolean {
    return !this.world.isOpen(x, y) && !this.world.isWall(x, y);
  }

  /** Все закрытые клетки поля в радиусе R от головы: ключ и координаты рядом с головой. */
  private shutAround(R: number): { k: number; x: number; y: number; d: number }[] {
    const w = this.world;
    const h = this.head;
    const seen = new Set<number>();
    const out: { k: number; x: number; y: number; d: number }[] = [];
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const x = h.x + dx;
      const y = h.y + dy;
      const k = w.k(x, y);
      if (seen.has(k) || !this.shut(x, y)) continue;
      seen.add(k);
      out.push({ k, x, y, d: Math.abs(dx) + Math.abs(dy) });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  /** Сколько клеток может разрушить одно срабатывание бонуса: BONUS_CAP от закрытых (минимум 1). */
  private bonusBudget = Infinity;
  private capBudget(): number {
    return Math.max(1, Math.floor(this.shutAround(40).length * BONUS_CAP));
  }

  /** Открыть клетку бонусом (мины не трогает); открытое идёт в счёт травы для ягод. Не больше бюджета потолка. */
  private bonusOpen(A: AltState, x: number, y: number): number[] {
    const w = this.world;
    if (w.isOpen(x, y) || w.isWall(x, y) || w.isMine(x, y)) return [];
    if (this.bonusBudget <= 0) return [];
    const op = w.open(x, y, Math.min(60, this.bonusBudget));
    // Каскад мог перескочить лимит: лишние клетки возвращаем закрытыми.
    while (op.length > this.bonusBudget) w.opened.delete(op.pop()!);
    this.bonusBudget -= op.length;
    if (op.length) {
      this.fx.push({ t: 'open', keys: op, head: false });
      if (this.level) this.level.cells += op.length;
      A.fresh.push(...op);
    }
    return op;
  }

  /** Метка на мине: видно, что она здесь. */
  private mark(A: AltState, k: number): void {
    this.world.exposed.add(k);
    if (!A.found.has(k)) this.fx.push({ t: 'found', at: k });
    A.found.add(k);
  }

  /** Метеорит долетел: клетки 3×3 вокруг удара раскрываются, мины в них помечаются. */
  private landMeteors(A: AltState): void {
    const due = A.strikes?.filter((s) => s.at <= this.clock);
    if (!due?.length) return;
    A.strikes = A.strikes!.filter((s) => s.at > this.clock);
    const w = this.world;
    this.bonusBudget = this.capBudget();
    for (const s of due) {
      const c = w.near(s.k, this.head.x, this.head.y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = c.x + dx;
        const y = c.y + dy;
        if (!this.shut(x, y)) continue;
        if (w.isMine(x, y)) this.mark(A, w.k(x, y));
        else this.bonusOpen(A, x, y);
      }
    }
    this.afterBonus(A);
    this.findMines(A);
    this.checkGoals();
  }

  private afterBonus(A: AltState): void {
    if (!A.fresh.length) return;
    A.debt += A.fresh.length / A.rules.cellsPerBerry;
    this.spawnBerries(A);
    A.fresh = [];
  }

  /** Золотой плод съеден: раскапывается всё, что следует из цифр на поле, и +2 к полоске. */
  private eatGolden(): void {
    const w = this.world;
    const A = this.level?.alt;
    const h = this.head;
    const keys: number[] = [];
    for (let round = 0; round < 4; round++) {
      const { safe } = w.solveLocal(h.x, h.y, 40);
      let any = false;
      for (const k of safe) {
        const q = w.near(k, h.x, h.y);
        if (w.isOpen(q.x, q.y) || w.isWall(q.x, q.y) || w.isMine(q.x, q.y)) continue;
        const op = w.open(q.x, q.y, 60);
        if (op.length) {
          any = true;
          keys.push(...op);
          if (this.level) this.level.cells += op.length;
        }
      }
      if (!any) break;
    }
    if (keys.length) this.fx.push({ t: 'open', keys, head: false });
    this.fx.push({ t: 'goldenEat', at: w.k(h.x, h.y), keys });
    if (A) {
      A.fresh.push(...keys);
      this.addBar(A, 2);
    }
  }

  /** Останется ли правило окна в силе, если поменять мины (change); поле возвращается как было (undo). */
  private cluesAfter(change: () => void, undo: () => void): boolean {
    change();
    const ok = this.world.cluesHold(this.head.x, this.head.y);
    undo();
    return ok;
  }

  /** Кампания: сундук забирается заходом в его карман, выход — заходом на клетку выхода. */
  private levelGlade(g: Glade | null): void {
    const L = this.level!;
    if (!g || g.type === 'start') return;
    const w = this.world;
    if (g.type === 'exit') {
      if (w.k(this.head.x, this.head.y) === w.k(g.x, g.y)) L.exitReached = true;
      return;
    }
    if (g.type === 'chest' && !w.claimed.has(g.id)) {
      w.claimed.add(g.id);
      L.chests++;
      const need = L.spec.goals.find((q) => q.type === 'chests');
      this.fx.push({ t: 'glade', glade: g, text: need && need.type === 'chests' ? `Сундук ${Math.min(L.chests, need.n)}/${need.n}` : 'Сундук!' });
    }
  }

  /** Сколько осталось по цели уровня (0 — выполнена). */
  goalLeft(goal: LevelGoal): number {
    const L = this.level!;
    switch (goal.type) {
      case 'clear':
        return this.world.closedSafeLeft();
      case 'defuse':
        // Мину могли убрать (учебный уровень) — тогда цель не больше, чем мин осталось.
        return Math.max(0, Math.min(goal.n - L.defused, this.world.minesLeft()));
      case 'exit':
        return L.exitReached ? 0 : 1;
      case 'chests':
        return Math.max(0, goal.n - L.chests);
    }
  }

  private checkGoals(): void {
    const L = this.level!;
    if (L.won || this.state !== 'playing') return;
    if (L.spec.goals.every((q) => this.goalLeft(q) === 0)) {
      L.won = true;
      this.state = 'won';
      this.fx.push({ t: 'win' });
    }
  }

  private visitGlade(g: Glade): void {
    const w = this.world;
    const first = !w.visited.has(g.id);
    if (first) {
      w.visited.add(g.id);
      this.gladesOpened++;
      const r = loadRecords();
      r.totalGlades++;
      saveRecords(r);
    }
    if (w.claimed.has(g.id)) return;
    const gx = this.has('greed') ? 1.5 : 1;
    switch (g.type) {
      case 'altar': {
        const left = MUTATIONS.map((m) => m.id).filter((id) => !this.has(id));
        if (!left.length) {
          this.reward(g, 30, 5, 'Алтарь пуст: +30 опыта');
          return;
        }
        const pool = left.slice();
        this.choices = [];
        while (this.choices.length < 3 && pool.length) this.choices.push(pool.splice(Math.floor(this.rnd() * pool.length), 1)[0]);
        w.claimed.add(g.id);
        this.state = 'choice';
        break;
      }
      case 'chest':
        this.reward(g, 30, 5 + Math.floor(this.rnd() * 6), `Сундук: +${Math.round(30 * gx)} опыта`);
        break;
      case 'nest': {
        // Награда в центре — только когда все мины кольца обезврежены.
        const done = g.nest.every((k) => w.defused.has(k));
        if (done && this.head.x === g.x && this.head.y === g.y) this.reward(g, 80, 15, `Гнездо: +${Math.round(80 * gx)} опыта`);
        else if (first) this.fx.push({ t: 'glade', glade: g, text: 'Обвей мины, чтобы открыть гнездо' });
        return;
      }
      case 'spring':
        this.snake = this.snake.slice(0, 3);
        this.grow = 0;
        this.bubbleUntil = this.clock + 20000 * (this.has('bubble') ? 2 : 1);
        w.claimed.add(g.id);
        this.fx.push({ t: 'glade', glade: g, text: 'Источник: линька и пузырь' });
        break;
      case 'beacon':
        this.beaconUntil = this.clock + 10000;
        w.claimed.add(g.id);
        this.fx.push({ t: 'glade', glade: g, text: 'Маяк: обзор 40 клеток' });
        break;
      case 'key':
        this.keys++;
        w.claimed.add(g.id);
        this.fx.push({ t: 'glade', glade: g, text: 'Ключ!' });
        break;
    }
    this.fx.push({ t: 'save' });
  }

  private reward(g: Glade, xp: number, pearls: number, text: string): void {
    this.world.claimed.add(g.id);
    this.addXp(xp, g.x, g.y);
    this.pearls += pearls;
    this.fx.push({ t: 'glade', glade: g, text });
    this.fx.push({ t: 'save' });
  }

  choose(id: MutationId): void {
    if (this.state !== 'choice') return;
    if (!this.has(id)) this.mutations.push(id);
    this.choices = [];
    this.state = 'playing';
    this.fx.push({ t: 'save' });
  }

  /** Эволюция: новая карта следующей эпохи; мутации, жемчуг и счёт сохраняются, длина — 3. */
  evolve(): void {
    if (!this.canEvolve) return;
    this.keys -= this.keysNeed;
    this.epoch++;
    this.xp = 0;
    this.world = new World(this.cfg, this.epoch, this.epochSeed(this.epoch));
    this.resetSnake();
    this.skin = defaultSkin(this.epoch);
    this.epochStart = this.clock;
    this.bubbleUntil = 0;
    this.spikes.clear();
    this.diceWarn = null;
    this.daughter = null;
    this.virusJump = null;
    this.infectUntil = 0;
    this.diceAt = this.diceInterval();
    const r = loadRecords();
    r.bestEpoch = Math.max(r.bestEpoch, this.epoch);
    saveRecords(r);
    this.fx.push({ t: 'save' });
  }

  /** Перегенерировать мир текущей эпохи с новыми настройками. */
  regenerate(cfg: EvoConfig): void {
    this.cfg = cfg;
    if (cfg.seedMode === 'fixed') this.baseSeed = cfg.seed;
    else this.baseSeed = (Math.random() * 2 ** 31) | 0;
    this.world = new World(cfg, this.epoch, this.epochSeed(this.epoch));
    this.resetSnake();
    this.diceAt = this.diceInterval();
  }

  // ---------- кубик ----------

  private updateDaughter(dt: number): void {
    const d = this.daughter;
    if (!d) return;
    const w = this.world;
    d.acc += dt;
    while (d.acc >= 160 && this.daughter) {
      d.acc -= 160;
      const nx = d.x + DX[d.dir];
      const ny = d.y + DY[d.dir];
      if (w.isWall(nx, ny) || this.snake.some((p) => p.x === nx && p.y === ny)) {
        this.daughter = null;
        this.fx.push({ t: 'splitPop', x: d.x, y: d.y });
        break;
      }
      d.x = nx;
      d.y = ny;
      d.left--;
      if (!w.isOpen(nx, ny)) {
        const virus = w.isMine(nx, ny);
        if (virus) w.removeMine(nx, ny);
        const op = w.open(nx, ny);
        for (const k of op) this.addXp(0.2, kx(k), ky(k));
        if (op.length) this.fx.push({ t: 'open', keys: op, head: false });
        if (virus) {
          this.addXp(10, nx, ny);
          this.daughter = null;
          this.fx.push({ t: 'splitPop', x: nx, y: ny });
          break;
        }
      }
      if (d.left <= 0) {
        this.daughter = null;
        this.fx.push({ t: 'splitPop', x: nx, y: ny });
      }
    }
  }

  /** «Деление»: 2 последних сегмента уходят дочерней клеткой по направлению хвоста. */
  private startSplit(len = 4): void {
    const n = this.snake.length;
    const tail = this.snake[n - 1];
    const prev = this.snake[n - 2] ?? { x: tail.x + DX[this.dir], y: tail.y + DY[this.dir] };
    const dir: Dir = tail.x > prev.x ? 'right' : tail.x < prev.x ? 'left' : tail.y > prev.y ? 'down' : 'up';
    const cut = Math.min(2, Math.max(0, n - 3));
    this.snake = this.snake.slice(0, n - cut);
    this.daughter = { x: tail.x, y: tail.y, dir, left: len, acc: 0 };
  }

  /** «Заражение»: спрятанный вирус в 3–6 клетках целится туда, где голова будет через 3 тика. */
  private startVirus(): boolean {
    const w = this.world;
    const h = this.head;
    const list: number[] = [];
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      const d = Math.hypot(dx, dy);
      if (d < 3 || d > 6) continue;
      const x = h.x + dx;
      const y = h.y + dy;
      const k = w.k(x, y);
      if (w.isOpen(x, y) || !w.isMine(x, y) || w.exposed.has(k) || list.includes(k)) continue;
      // «Альтернативный»: прыгнуть может только вирус, без которого правило окна останется в силе.
      if (this.level?.alt && !this.cluesAfter(() => w.removeMine(x, y), () => w.addMine(x, y))) continue;
      list.push(k);
    }
    if (!list.length) return false;
    const from = list[Math.floor(this.rnd() * list.length)];
    const to = w.k(h.x + DX[this.dir] * 3, h.y + DY[this.dir] * 3);
    this.virusJump = { from, to, until: this.clock + 1500 };
    return true;
  }

  private landVirus(): void {
    const v = this.virusJump!;
    this.virusJump = null;
    const w = this.world;
    const fx = kx(v.from);
    const fy = ky(v.from);
    // Пока вирус целился, его могли обезвредить или игрок раскопал рядом — тогда прыжок срывается.
    if (this.level?.alt && (!w.isMine(fx, fy) || !this.cluesAfter(() => w.removeMine(fx, fy), () => w.addMine(fx, fy)))) return;
    w.removeMine(kx(v.from), ky(v.from));
    this.virusFlight = { from: v.from, to: v.to, at: this.clock };
    const h = this.head;
    if (w.k(h.x, h.y) === v.to) {
      this.infectUntil = this.clock + 5000;
      this.fx.push({ t: 'infect' });
      return;
    }
    // Промах: зарывается в цель, если она закрыта, иначе в ближайшую закрытую клетку не ближе 2 к голове.
    const { x: tx, y: ty } = w.near(v.to, h.x, h.y);
    const body = this.occupancy();
    const ok = (x: number, y: number) =>
      !w.isOpen(x, y) && !w.isWall(x, y) && !w.isMine(x, y) && !body.has(w.k(x, y)) && Math.max(Math.abs(x - h.x), Math.abs(y - h.y)) >= 2;
    for (let r = 0; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !ok(tx + dx, ty + dy)) continue;
        if (this.level?.alt && !this.cluesAfter(() => w.addMine(tx + dx, ty + dy), () => w.removeMine(tx + dx, ty + dy))) continue;
        w.addMine(tx + dx, ty + dy);
        this.virusFlight.to = w.k(tx + dx, ty + dy);
        this.fx.push({ t: 'virusMiss', at: w.k(tx + dx, ty + dy) });
        return;
      }
    }
    this.fx.push({ t: 'virusMiss', at: -1 });
  }

  private updateDice(): void {
    if (this.virusJump && this.clock >= this.virusJump.until) this.landVirus();
    if (this.diceWarn && this.clock >= this.diceWarn.until) {
      const d = this.diceWarn;
      this.diceWarn = null;
      if (d.kind === 'eel') this.strikeEel(d.cells);
      if (d.kind === 'tentacle') this.strikeTentacle(d.cells);
      if (d.kind === 'puff') {
        this.spikes = new Set(d.cells);
        this.spikesUntil = this.clock + 5000;
      }
    }
    if (this.clock < this.diceAt) return;
    this.diceAt = this.diceInterval();
    this.fireDice();
  }

  /** Событие кубика: случайное или заданное (обучение показывает каждое по разу). */
  fireDice(forced?: EvoEventKind): void {
    const w = this.world;
    const L = this.level;
    if (L && !forced) {
      // Кампания: события уровня; на уровне с новым событием первый бросок — именно оно.
      const pool = L.spec.events;
      if (!pool.length) return;
      forced = L.forced && L.rolls === 0 ? L.forced : pool[Math.floor(this.rnd() * pool.length)];
      L.rolls++;
    }
    if (forced === 'pilot') return this.sendPilot();
    if (forced === 'tentacle') return this.warnTentacle();
    if ((this.epoch === 0 && !L) || forced === 'split' || forced === 'virus') {
      // Молекулярный мир: монетка «Деление» (хорошо) / «Заражение» (плохо).
      const good = this.has('dice') ? 0.6 : 0.5;
      let k: EvoEventKind = forced ?? (this.rnd() < good ? 'split' : 'virus');
      if (k === 'virus' && !this.startVirus()) k = 'split';
      if (k === 'split') this.startSplit();
      this.fx.push({ t: 'dice', kind: k });
      return;
    }
    const good = this.has('dice') ? 1.5 : 1;
    const ws: [EvoEventKind, number][] = [['bubble', good], ['fry', good], ['eel', 1], ['puff', 1]];
    const total = ws.reduce((a, b) => a + b[1], 0);
    let v = this.rnd() * total;
    let kind: EvoEventKind = forced ?? 'bubble';
    if (!forced) for (const [k, wt] of ws) {
      v -= wt;
      if (v < 0) {
        kind = k;
        break;
      }
    }
    this.fx.push({ t: 'dice', kind });
    const h = this.head;
    if (kind === 'bubble') this.bubbleUntil = this.clock + 20000 * (this.has('bubble') ? 2 : 1);
    if (kind === 'fry') {
      for (const d of [this.dir, LEFT[this.dir], RIGHT[this.dir]]) {
        let x = h.x;
        let y = h.y;
        for (let s = 0; s < 3; s++) {
          x += DX[d];
          y += DY[d];
          if (w.isWall(x, y)) break;
          if (w.isOpen(x, y)) continue;
          if (w.isMine(x, y)) {
            w.exposed.add(w.k(x, y));
            break;
          }
          const op = w.open(x, y, 60);
          for (const k of op) this.addXp(0.2, kx(k), ky(k));
          if (op.length) this.fx.push({ t: 'open', keys: op, head: false });
        }
      }
    }
    if (kind === 'eel') {
      const horiz = this.rnd() < 0.5;
      const off = Math.round((this.rnd() - 0.5) * 6);
      const cells: number[] = [];
      for (let t = -12; t <= 12; t++) {
        const ck = horiz ? w.k(h.x + t, h.y + off) : w.k(h.x + off, h.y + t);
        if (!cells.includes(ck)) cells.push(ck);
      }
      this.diceWarn = { kind, until: this.clock + 2000, cells };
    }
    if (kind === 'puff') {
      const cells: number[] = [];
      const mines: number[] = [];
      for (let r = 1; r <= 5 && mines.length < 3; r++) {
        for (let y = h.y - r; y <= h.y + r; y++) {
          for (let x = h.x - r; x <= h.x + r; x++) {
            if (Math.max(Math.abs(x - h.x), Math.abs(y - h.y)) !== r || mines.length >= 3) continue;
            if (!w.isOpen(x, y) && w.isMine(x, y) && !mines.includes(w.k(x, y))) mines.push(w.k(x, y));
          }
        }
      }
      for (const m of mines) {
        const { x, y } = w.near(m, h.x, h.y);
        for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (!w.isWall(x + dx, y + dy)) cells.push(w.k(x + dx, y + dy));
      }
      this.puffMines = mines;
      if (cells.length) this.diceWarn = { kind, until: this.clock + 2000, cells };
    }
  }

  private strikeEel(cells: number[]): void {
    const w = this.world;
    const set = new Set(cells);
    this.fx.push({ t: 'eelStrike', cells });
    if (set.has(w.k(this.head.x, this.head.y)) && !this.popBubble()) return this.hit('угорь');
    const cut = this.snake.findIndex((p, i) => i > 0 && set.has(w.k(p.x, p.y)));
    if (cut > 0) this.snake = this.snake.slice(0, Math.max(3, cut));
  }

  /** «Лоцман» (хорошо): 6 клеток безопасной тропы впереди светятся 6 с. */
  private sendPilot(len = 6, ms = 6000): void {
    const w = this.world;
    const cells: number[] = [];
    const body = this.occupancy();
    let { x, y } = this.head;
    let dir = this.dir;
    for (let s = 0; s < len; s++) {
      // Прямо, если можно; иначе поворот. Только клетки без мины и стены, не тело, без повторов.
      let moved = false;
      for (const d of [dir, LEFT[dir], RIGHT[dir]]) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        const k = w.k(nx, ny);
        if (w.isWall(nx, ny) || w.isMine(nx, ny) || body.has(k) || cells.includes(k)) continue;
        cells.push(k);
        x = nx;
        y = ny;
        dir = d;
        moved = true;
        break;
      }
      if (!moved) break;
    }
    this.pilot = { cells, until: this.clock + ms };
    if (!this.level?.alt?.rules.bonuses) this.fx.push({ t: 'dice', kind: 'pilot' });
  }

  /** «Щупальца» (плохо): 2 с предупреждения на 4 клетках поперёк пути, потом удар и стенка на 4 с. */
  private warnTentacle(): void {
    const w = this.world;
    const h = this.head;
    const ax = h.x + DX[this.dir] * 2;
    const ay = h.y + DY[this.dir] * 2;
    const side = LEFT[this.dir];
    const shift = Math.floor(this.rnd() * 4);
    const cells: number[] = [];
    for (let t = 0; t < 4; t++) {
      const x = ax + DX[side] * (t - shift);
      const y = ay + DY[side] * (t - shift);
      if (w.isWall(x, y)) continue;
      const k = w.k(x, y);
      if (!cells.includes(k)) cells.push(k);
    }
    this.fx.push({ t: 'dice', kind: 'tentacle' });
    if (cells.length) this.diceWarn = { kind: 'tentacle', until: this.clock + 2000, cells };
  }

  private strikeTentacle(cells: number[]): void {
    const w = this.world;
    const set = new Set(cells);
    this.tentacle = { cells, from: this.clock, until: this.clock + 4000 };
    if (set.has(w.k(this.head.x, this.head.y)) && !this.popBubble()) return this.hit('щупальце');
    const cut = this.snake.findIndex((p, i) => i > 0 && set.has(w.k(p.x, p.y)));
    if (cut > 0) this.snake = this.snake.slice(0, Math.max(3, cut));
  }

  // ---------- сохранение ----------

  toJSON(): unknown {
    const w = this.world;
    return {
      v: 1,
      cfgSeed: this.baseSeed,
      epoch: this.epoch,
      snake: this.snake,
      dir: this.dir,
      xp: this.xp,
      score: this.score,
      pearls: this.pearls,
      keys: this.keys,
      mutations: this.mutations,
      secondUsed: this.secondUsed,
      gladesOpened: this.gladesOpened,
      headOpened: this.headOpened,
      clock: this.clock,
      opened: [...w.opened],
      defused: [...w.defused],
      removed: [...w.removed],
      added: [...w.added],
      claimed: [...w.claimed],
      visited: [...w.visited],
      exposed: [...w.exposed],
      choices: this.choices,
      skin: this.skin,
      wasChoice: this.state === 'choice',
      dead: this.state === 'dead',
      epochStart: this.epochStart,
    };
  }

  static fromJSON(cfg: EvoConfig, d: any): Run {
    const r = new Run(cfg, d.cfgSeed);
    r.epoch = d.epoch;
    r.skin = d.skin ?? defaultSkin(d.epoch);
    r.world = new World(cfg, r.epoch, r.epochSeed(r.epoch));
    r.snake = d.snake;
    r.dir = d.dir;
    r.xp = d.xp;
    r.score = d.score;
    r.pearls = d.pearls;
    r.keys = d.keys;
    r.mutations = d.mutations;
    r.secondUsed = d.secondUsed;
    r.gladesOpened = d.gladesOpened;
    r.headOpened = d.headOpened ?? 0;
    r.clock = d.clock ?? 0;
    const w = r.world;
    for (const k of d.opened) w.opened.add(k);
    for (const k of d.defused) w.defused.add(k);
    for (const k of d.removed) w.removed.add(k);
    for (const k of d.added) w.added.add(k);
    for (const k of d.claimed) w.claimed.add(k);
    for (const k of d.visited) w.visited.add(k);
    for (const k of d.exposed ?? []) w.exposed.add(k);
    r.diceAt = r.diceInterval();
    r.choices = d.choices ?? [];
    r.state = d.wasChoice && r.choices.length ? 'choice' : 'ready';
    r.epochStart = d.epochStart ?? 0;
    if (d.dead) r.state = 'dead';
    return r;
  }
}

export function saveRun(r: Run): void {
  if (r.state === 'dead') return;
  try {
    localStorage.setItem(RUN_KEY, JSON.stringify(r.toJSON()));
  } catch {
    /* ignore */
  }
}
export function loadRunData(): unknown | null {
  try {
    const s = localStorage.getItem(RUN_KEY);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}
export function clearRun(): void {
  try {
    localStorage.removeItem(RUN_KEY);
  } catch {
    /* ignore */
  }
}
