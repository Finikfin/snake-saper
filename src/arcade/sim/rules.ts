/**
 * Правила арены (II.0): всё, что отличает уровень или режим, — поля одного объекта.
 * Новые режимы — пресеты, а не новые сущности (farm/DESIGN_DECISIONS.md §2).
 * Модуль чистый: без игры, без DOM, без Math.random.
 */
import { ALT } from '../../camp/config';

export type ArenaModeId = 'classic' | 'endless' | 'blitz' | 'daily' | 'puzzle';

/** Политика сида (§3): каждая попытка новая, либо один сид на дату. */
export type SeedPolicy = 'perAttempt' | 'perDay' | 'perLevel';

/** Единицы времени мира: тики (секунды, Классика) или ходы игрока («Пазл»). */
export type ArenaClock = 'ticks' | 'moves';

export type ArenaGoal =
  | { kind: 'length'; target: number } // дорасти до длины
  | { kind: 'none' } // цели нет, живём пока можем
  | { kind: 'maxLength' } // очки — максимальная длина за время
  | { kind: 'depth' }; // «Выживание»: рекорд — глубина (сколько рядов ушло вниз), docs/mechanics/mode-survival.md

/** Клапаны (T-215): стенки-створки по 2 клетки, меняются в противофазе; закрываясь на теле, режут хвост. */
export interface ValveRules {
  /** Сколько створок на поле. */
  count: 2 | 3;
  /** Через сколько секунд створки меняют состояние (открытая закрывается, закрытая открывается). */
  cycleSec: number;
  /** За сколько секунд створка предупреждает о смене (правило 3 game-design). */
  telegraphSec: number;
}

/** Гнездо (T-215): кластер мин, который выпускает охотника каждые spawnSec, пока его не обвили. */
export interface NestRules {
  /** Сколько гнёзд на поле. */
  count: 1 | 2;
  /** Пауза между выходами охотника, с. */
  spawnSec: number;
  /** За сколько секунд кокон трескается перед выходом охотника. */
  telegraphSec: number;
  /** Сколько ягод сыплется, когда гнездо обвили. */
  berryReward: number;
}

/** Зараза (T-216): ползёт от края арены, клетки заражения — стены; двигаться приходится, стоять нельзя. */
export interface BlightRules {
  /** Пауза между новыми заражёнными клетками, с. */
  spreadSec: number;
  /** За сколько секунд клетка предупреждает о заражении (правило 3 game-design). */
  telegraphSec: number;
  /** Потолок заражённых клеток: сверх него старейшая клетка очищается (фронт ползёт червём). */
  maxCells: number;
}

/** Ягодный куст (T-216): открытая клетка в опасной зоне (≥2 мин вокруг), растит ягоды: риск/награда. */
export interface BushRules {
  /** Сколько кустов на поле. */
  count: 1 | 2;
  /** Через сколько секунд куст снова даёт ягоды, с. */
  growSec: number;
  /** Сколько ягод даёт куст за раз (на клетке куста и открытых клетках вокруг). */
  yield: number;
}

/**
 * «Выживание» (T-656): поле едет вниз. Каждые everyTicks тиков нижний ряд уходит за край (хвост в нём отрезается,
 * голова в нём — смерть), сверху въезжает новый ряд закрытых клеток. Меняет одну систему — заменяет зарастание.
 */
export interface ScrollRules {
  /** Через сколько тиков поле сдвигается на ряд (меняется по таблице глубины). */
  everyTicks: number;
  /** За сколько секунд нижний ряд краснеет перед сдвигом. */
  warnSec: number;
  /** Глубины-вехи: золотая вспышка и ягода-награда. */
  milestones: number[];
  /** Первые столько въезжающих рядов без мин (обучение первой партии). */
  safeRows: number;
}

export interface ArenaRules {
  width: number;
  height: number;
  /** Тик змейки, мс; 0 — змейка шагает только по свайпу («Пазл»). */
  tickMs: number;
  /** Единицы часов мира: 'ticks' — секунды/тики (по умолчанию), 'moves' — ходы игрока («Пазл», docs/mechanics/mode-puzzle.md). */
  clock: ArenaClock;
  /** «Пазл»: лимит ходов (0 — без лимита). Заменяет durationSec. */
  moveLimit: number;
  /** «Пазл»: эталонный результат в ходах (считает решатель уровня); от него звёзды. 0 — не задан. */
  par: number;
  /** «Пазл»: поправка к сиду уровня (подобрана так, чтобы поле решалось без угадываний). */
  levelSalt: number;
  /** «Пазл»: зарастание — одна клетка раз в N ходов; 0 — выкл. */
  regrowEveryMoves: number;
  /** «Пазл»: нетронутая мина вылупляется через N ходов; 0 — не вылупляется. */
  hatchMoves: number;
  /** «Пазл»: пауза между двумя вылуплениями, ходов. */
  hatchGapMoves: number;
  /** «Пазл»: охотник делает шаг раз в N ходов игрока. */
  hunterStepEvery: number;
  /** «Пазл»: передышка охотников после укуса, ходов. */
  hunterBiteCooldownMoves: number;
  /** «Пазл»: сколько ходов охотник гонится, прежде чем выдохнуться; 0 — гонится вечно. */
  hunterLifeMoves: number;
  /** «Пазл»: створки клапанов меняют фазу раз в N ходов. */
  valveMoves: number;
  /** «Пазл»: ходов неуязвимости к минам после удара. */
  mineGraceMoves: number;
  /** «Пазл»: за сколько ходов мир предупреждает о событии (мигание, трещина, красная зона). */
  warnMoves: number;
  /** Доля закрытых клеток с минами (0–1). */
  mineDensity: number;
  /** Во сколько раз быстрее зарастает трава (1 — база). */
  regrowSpeed: number;
  /** Базовый интервал между зарастаниями, с (при regrowSpeed 1); 0 — трава не зарастает. Рабочий: interval / regrowSpeed. */
  regrowIntervalSec: number;
  /** Шанс, что в зарастающей клетке зреет мина (0–1). */
  regrowMineChance: number;
  /** Пока открытых (раскопанных) клеток не больше этого — не зарастает. */
  regrowMinOpen: number;
  /** За сколько секунд клетка предупреждает, что зарастёт (правило 3 game-design). */
  regrowWarnSec: number;
  /** Через сколько секунд нетронутая мина вылупляется в охотника; 0 — не вылупляется. */
  hatchSec: number;
  /** Сколько охотников живёт на поле одновременно. */
  maxHunters: number;
  /** Охотник делает шаг раз в столько тиков змейки (3 — втрое медленнее игрока). */
  hunterStepTicks: number;
  /** Сколько ягод сыплется, когда охотника обвили. */
  hunterBerryDrop: number;
  /** Сколько секунд охотник гонится за хвостом, прежде чем выдохнуться (уйти от погони = уворот); 0 — гонится вечно. */
  hunterLifeSec: number;
  /**
   * «Рассыпанная длина» (T-322): >0 — при ударе (мина, укус, створка, укус себя) потерянная длина падает ягодами
   * рядом с местом удара и тает через столько секунд; 0 — выкл. (по умолчанию, режимы не меняются).
   * Двигает: долю побед (+) и выбор «вернуться за ягодами или уйти»; чем больше секунд, тем дешевле удар.
   */
  scatterLoss: number;
  /** За сколько секунд трескающаяся мина предупреждает о вылуплении. */
  hatchWarnSec: number;
  /** Пауза между двумя вылуплениями (чтобы охотники не лезли пачкой), с. */
  hatchGapSec: number;
  /** После укуса охотники замирают на столько секунд: два укуса подряд не добивают змейку. */
  biteGraceSec: number;
  /** После любого удара мины столько секунд не жалят (новичок успевает съесть ягоду и выровнять длину). */
  mineGraceSec: number;
  /** Волны угроз растут со временем (бесконечный). */
  waves: boolean;
  /** Наборы: id угроз, бонусов, элементов арены. */
  threats: string[];
  bonuses: string[];
  elements: string[];
  /** Элемент «клапаны»; null — нет. */
  valves: ValveRules | null;
  /** Элемент «гнездо»; null — нет. */
  nest: NestRules | null;
  /** Элемент «зараза»; null — нет. */
  blight: BlightRules | null;
  /** Элемент «ягодный куст»; null — нет. */
  bush: BushRules | null;
  goal: ArenaGoal;
  /** «Выживание»: бегущее вниз поле; null — поле стоит (все остальные режимы). */
  scroll: ScrollRules | null;
  /** Длительность, с; 0 — без лимита. */
  durationSec: number;
  seedPolicy: SeedPolicy;
  /** Модификатор дня (только у испытания дня); null — нет. */
  modifier: string | null;
  /** Ягод до бонуса (полоска XP); на 1-м уровне мало — бонус на первой минуте. */
  xpNeed: number;
  /** Длина старта и порог смерти (из ALT.minLength). */
  startLength: number;
  minLength: number;
}

/** Общая база: значения по умолчанию из ALT (минимальная длина) и CAMP_DEFAULTS (эпоха 0, середина). */
const BASE: ArenaRules = {
  width: 8,
  height: 8,
  tickMs: 420,
  clock: 'ticks',
  moveLimit: 0,
  par: 0,
  levelSalt: 0,
  regrowEveryMoves: 0,
  hatchMoves: 0,
  hatchGapMoves: 4,
  hunterStepEvery: 2,
  hunterBiteCooldownMoves: 3,
  hunterLifeMoves: 20,
  valveMoves: 8,
  mineGraceMoves: 4,
  warnMoves: 2,
  mineDensity: 0.09, // T-305: было 0.14; меньше мин — classic навык 1 доживает до цели 15 (победа 0.1 → 0.4), longestQuiet не растёт
  regrowSpeed: 1,
  regrowIntervalSec: 2.5,
  regrowMineChance: 0.2,
  regrowMinOpen: 6,
  regrowWarnSec: 2,
  hatchSec: 10, // T-312: было 30; мастер брал classic за 32 с, daily за 17.6 с — охотники давят раньше (правило 7: 60–90 с)
  maxHunters: 1,
  hunterStepTicks: 3,
  hunterBerryDrop: 2,
  scatterLoss: 0, // T-322: выкл., прототип за флагом
  hunterLifeSec: 10, // T-313: не было (вечная погоня); охотник, не догнавший хвост за 10 с, выдыхается — это уворот, а не висящая угроза
  hatchWarnSec: 2,
  hatchGapSec: 6, // T-312: было 12
  biteGraceSec: 2, // T-312: было 3
  mineGraceSec: 8, // T-305: было 5; новичок успевает выровнять длину после удара
  waves: false,
  threats: ['mine', 'hunter'],
  bonuses: ['bubble', 'slow'], // T-311: были 'bomb'/'magnet' — нет в BONUS_TIER, бонусы не выпадали
  elements: ['wall'],
  valves: null,
  nest: null,
  blight: null,
  bush: null,
  goal: { kind: 'length', target: 15 },
  scroll: null,
  durationSec: 90,
  seedPolicy: 'perAttempt',
  modifier: null,
  xpNeed: ALT.xpNeed,
  startLength: ALT.minLength + 2,
  minLength: ALT.minLength,
};

/** Четыре режима: различаются только значениями полей. */
export const ARENA_PRESETS: Readonly<Record<ArenaModeId, ArenaRules>> = {
  classic: { ...BASE },
  endless: { ...BASE, goal: { kind: 'none' }, waves: true, durationSec: 0 },
  blitz: {
    ...BASE,
    tickMs: 300,
    regrowSpeed: BASE.regrowSpeed * 2,
    goal: { kind: 'maxLength' },
    durationSec: 90,
  },
  daily: { ...BASE, seedPolicy: 'perDay', modifier: 'daily' },
  /**
   * «Пазл» (docs/mechanics/mode-puzzle.md): мир ходит только вместе с игроком, цель — длина за лимит ходов,
   * поле одно на уровень. Часы мира — в ходах (поля *Moves); секундные поля Классики тут не читаются.
   */
  puzzle: {
    ...BASE,
    tickMs: 0,
    clock: 'moves',
    durationSec: 0,
    moveLimit: 30,
    seedPolicy: 'perLevel',
    goal: { kind: 'length', target: 8 },
    regrowEveryMoves: 6,
    hatchMoves: 14,
    maxHunters: 1,
    threats: ['mine', 'hunter'],
    bonuses: ['bubble', 'slow'],
    elements: ['wall', 'regrow', 'valves'],
  },
};

export const ARENA_MODES = ['classic', 'endless', 'blitz', 'daily'] as const;

/** Копия пресета с точечными правками полей (уровни эпох). */
export function arenaRules(mode: ArenaModeId, over: Partial<ArenaRules> = {}): ArenaRules {
  const p = ARENA_PRESETS[mode];
  return {
    ...p,
    threats: [...p.threats],
    bonuses: [...p.bonuses],
    elements: [...p.elements],
    valves: p.valves ? { ...p.valves } : null,
    nest: p.nest ? { ...p.nest } : null,
    blight: p.blight ? { ...p.blight } : null,
    bush: p.bush ? { ...p.bush } : null,
    goal: { ...p.goal } as ArenaGoal,
    scroll: p.scroll ? { ...p.scroll, milestones: [...p.scroll.milestones] } : null,
    ...over,
  };
}

export interface SeedContext {
  /** Дата YYYY-MM-DD для испытания дня. */
  date: string;
  /** Номер уровня («Пазл»: поле одно на уровень). */
  levelId?: number;
  /** Случайное число попытки, 32 бита (даёт вызывающий: Date.now, crypto). */
  entropy: number;
}

/** FNV-1a: строка → 32-битный сид. */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** §3: perDay — один сид на дату (и модификатор), perAttempt — свежий сид на каждую попытку. */
export function seedFor(rules: ArenaRules, ctx: SeedContext): number {
  if (rules.seedPolicy === 'perLevel') return hashSeed(`puzzle:${ctx.levelId ?? 1}:${rules.levelSalt}`);
  return rules.seedPolicy === 'perDay' ? hashSeed(`arena:${ctx.date}`) : ctx.entropy >>> 0;
}
