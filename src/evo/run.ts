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
  | { t: 'xp'; n: number; x: number; y: number };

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
}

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
}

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

export class Run {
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
    if (spec.alt) r.level.alt = { rules: spec.alt, berries: new Set(), xp: 0, eaten: 0, debt: 0, fresh: [], events: 0, eventAt: 0, found: new Set() };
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
    return this.level ? this.level.spec.tickMs : at(this.cfg.tickMs, this.epoch);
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
    if (d === last || d === OPP[last]) return;
    if (this.queue.length < 2) this.queue.push(d);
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
    return this.state === 'playing' ? Math.min(1, this.acc / this.tickMs) : 0;
  }

  private step(): void {
    const w = this.world;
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
    if (body.some((p) => w.k(p.x, p.y) === nk)) return this.hit('себя');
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
        if (this.level && blind) {
          // Учебный уровень кампании: мина, которую нельзя вычислить по цифрам, исчезает — угадывать не нужно.
          w.removeMine(nx, ny);
        } else if (!this.level && fair && (blind || (this.cfg.noGuess && !safeExists))) {
          w.relocate(nx, ny, h.x, h.y, this.rnd);
        } else if (this.popBubble()) {
          w.defused.add(nk);
        } else {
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
          if (this.level.alt) this.level.alt.fresh = opened;
          else this.grow += Math.floor(this.level.cells / 4) - before;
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

  private hit(cause: string, at = -1): void {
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
      this.altMove();
      this.levelGlade(g);
      this.checkGoals();
      return;
    }
    if (g && g.type !== 'start') this.visitGlade(g);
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
      A.xp++;
      this.fx.push({ t: 'berry', at: hk, xp: A.xp, need: A.rules.xpNeed });
      if (A.xp >= A.rules.xpNeed) {
        A.xp = 0;
        if (!A.events) A.eventAt = this.clock + A.rules.eventDelayMs;
        A.events++;
        this.fx.push({ t: 'xpFull' });
      }
    }
    if (A.fresh.length) {
      A.debt += A.fresh.length / A.rules.cellsPerBerry;
      this.spawnBerries(A);
      A.fresh = [];
    }
    this.findMines(A);
  }

  /** Обвивание стоит длины: с хвоста лопаются defuseCost клеток за каждую мину. */
  private payForDefuse(mines: number): void {
    const A = this.level?.alt;
    if (!A || !mines) return;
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
      if (busy.has(k)) return false;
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
    if (!A || !A.events || this.clock < A.eventAt) return;
    if (this.diceWarn || this.virusJump || this.daughter || this.spikes.size) return;
    A.events--;
    A.eventAt = this.clock + A.rules.eventDelayMs;
    this.fireDice();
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
  private startSplit(): void {
    const n = this.snake.length;
    const tail = this.snake[n - 1];
    const prev = this.snake[n - 2] ?? { x: tail.x + DX[this.dir], y: tail.y + DY[this.dir] };
    const dir: Dir = tail.x > prev.x ? 'right' : tail.x < prev.x ? 'left' : tail.y > prev.y ? 'down' : 'up';
    const cut = Math.min(2, Math.max(0, n - 3));
    this.snake = this.snake.slice(0, n - cut);
    this.daughter = { x: tail.x, y: tail.y, dir, left: 4, acc: 0 };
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
  private sendPilot(): void {
    const w = this.world;
    const cells: number[] = [];
    const body = this.occupancy();
    let { x, y } = this.head;
    let dir = this.dir;
    for (let s = 0; s < 6; s++) {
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
    this.pilot = { cells, until: this.clock + 6000 };
    this.fx.push({ t: 'dice', kind: 'pilot' });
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
