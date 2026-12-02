import type { Face, ModeId, Rare } from './core/types';

export interface LevelParams {
  size: number;
  mines: number;
  tickMs: number;
  diceSec: number;
  meteors: number;
}

/** Версия правил: забеги из другой версии сервер не принимает. */
export const GAME_VERSION = 'v3.0';

export const config = {
  snake: {
    startLength: 5,
    minLength: 3,
    /** Сколько «очков расчистки» нужно на +1 сегмент. Клетка, открытая головой, = 1. */
    growEvery: 3,
    /** Вес клетки, открытой каскадом от хода головы. */
    cascadeGrowWeight: 0.25,
    inputQueue: 2,
    /**
     * Голова рисуется на полклетки впереди логики, поэтому поворот, нажатый до этой доли тика,
     * успевает в ближайшую клетку. Нажатие позже уходит в следующий тик (в лог — с его номером).
     */
    lateInput: 0.8,
  },
  board: {
    /** Стартовая зона без мин (сторона квадрата). */
    safeZone: 3,
    maxGenAttempts: 100,
    /** Насколько шагов от точки входа расходится каскад. */
    cascadeDepth: 2,
    /** Наибольшая кучка мин (касаются хоть по диагонали), влезает в 2×2 (15.6). */
    maxMineGroup: 3,
    /** Наибольшая закрытая область, которую можно окружить (15.2). */
    maxArea: 12,
    /**
     * Соседи для цифр, каскада и окружения через край. false — как в классическом сапёре:
     * змейка проходит сквозь край, но цифры считают только мины внутри поля, а край — граница при окружении.
     */
    wrapNeighbors: false,
  },
  /** Обезвреживание не укорачивает змейку (решение клиента 2026-11-25): только очки. */
  defuse: { shrink: 0 },
  mercy: { cooldownMs: 3000, tutorialTicks: 2 },
  /** Эпоха «Первичный океан» (16.4–16.5). */
  ocean: {
    diceSec: 20,
    /** На уровне с новым событием первый бросок — через 8 с и именно это событие. */
    firstRollMs: 8000,
    bubbleMs: 20000,
    bubbleBlinkMs: 5000,
    bubbleBonus: 150,
    fryWarnMs: 1500,
    fryRange: 3,
    pilotLen: 6,
    pilotSwimMs: 1000,
    pilotShowMs: 6000,
    eelWarnMs: 2000,
    eelRevealMs: 2000,
    puffWarnMs: 2000,
    puffMs: 5000,
    puffRadius: 3,
    puffMax: 3,
    tentacleWarnMs: 2000,
    tentacleLen: 4,
    tentacleMs: 4000,
    /** Знакомство с событием: замедление в introSlow раз на introMs реального времени. */
    introMs: 1500,
    introSlow: 5,
  },
  combo: { windowMs: 1500, step: 0.1, max: 3 },
  hunger: { hungryMs: 6000, meltAfterMs: 10000, meltEveryMs: 2000 },
  dice: {
    rollAnimMs: 1000,
    warningMs: 2000,
    pulseBeforeMs: 3000,
    xrayMs: 5000,
    xrayRadius: 2,
    fogMs: 5000,
    quakeSafeRadius: 2,
    quakeAttempts: 50,
    moleSafeRadius: 2,
    meteorNearRadius: 3,
    fruitLifeMs: 10000,
    fruitBlinkMs: 3000,
    fruitMinDist: 3,
    fruitMaxDist: 8,
    slowMs: 8000,
    slowFactor: 2,
    faces: ['meteor', 'quake', 'reverse', 'slow', 'xray', 'shield'] as Face[],
    chaosFaces: ['meteor', 'quake', 'fog', 'mole', 'xray', 'shield'] as Face[],
    maxShield: 1,
    rareChance: 0.15,
    chaosRareChance: 0.3,
    /** Пул редких событий: вес каждого. Лжецы — только в 5-м мире и «Хаосе». */
    rarePool: { star: 60, eclipse: 40 } as Partial<Record<Rare, number>>,
    rarePoolLiars: { star: 50, eclipse: 30, liars: 20 } as Partial<Record<Rare, number>>,
    starWarnMs: 2000,
    starMinDist: 3,
    eclipseInMs: 1000,
    eclipseMs: 6000,
    eclipseOutMs: 500,
    eclipseRadius: 3,
    liarsMs: 15000,
    liarsCount: 3,
  },
  score: {
    headOpen: 10,
    cascadeOpen: 2,
    emptyDefuse: 20,
    mineDefuse: 150,
    levelClear: 500,
    timeBonusPerSec: 5,
    extraShield: 100,
    meteorSegment: -15,
    parSecPerCell: 1.2,
    starCell: 2,
    starMine: 50,
    bug: 200,
    miner: 500,
    enemyMeteor: 100,
  },
  /** Параметры поля для «Хаоса» и бесконечного режима (процедурные поля). */
  levels: [
    { size: 10, mines: 9, tickMs: 400, diceSec: 25, meteors: 3 },
    { size: 12, mines: 14, tickMs: 380, diceSec: 25, meteors: 3 },
    { size: 12, mines: 16, tickMs: 360, diceSec: 22, meteors: 4 },
    { size: 14, mines: 21, tickMs: 340, diceSec: 22, meteors: 4 },
    { size: 14, mines: 24, tickMs: 320, diceSec: 20, meteors: 4 },
    { size: 16, mines: 30, tickMs: 300, diceSec: 20, meteors: 5 },
    { size: 16, mines: 33, tickMs: 280, diceSec: 18, meteors: 5 },
    { size: 18, mines: 40, tickMs: 260, diceSec: 18, meteors: 5 },
    { size: 18, mines: 42, tickMs: 240, diceSec: 16, meteors: 6 },
    { size: 20, mines: 52, tickMs: 220, diceSec: 15, meteors: 6 },
  ] as LevelParams[],
  endless: { size: 20, minesPerLevel: 3, tickStepMs: 5, minTickMs: 180, maxDensity: 0.14 },
  modes: {
    campaign: { title: 'Кампания', dice: true, chaos: false, scoreMult: 1, records: true },
    marathon: {
      title: 'Марафон', dice: true, chaos: false, scoreMult: 1, records: true,
      size: 16, density: 0.12, tickStartMs: 380, tickStepMs: 10, tickEveryMs: 30000, tickMinMs: 180, diceSec: 20,
    },
    chaos: { title: 'Хаос', dice: true, chaos: true, scoreMult: 1.5, records: true, diceSec: 10 },
    zen: { title: 'Дзен', dice: false, chaos: false, scoreMult: 1, records: false, tickMs: 450, sizes: [10, 14, 18] },
    daily: { title: 'Поле дня', dice: true, chaos: false, scoreMult: 1, records: true },
    hunt: {
      title: 'Охота', dice: true, chaos: false, scoreMult: 1, records: true,
      size: 16, density: 0.11, tickMs: 300, diceSec: 22,
    },
  } as Record<ModeId, ModeCfg>,
  hunt: {
    firstBugMs: 10000,
    bugEveryMs: 15000,
    maxBugs: 3,
    minerFirstMs: 20000,
    minerRespawnMs: 20000,
    bugStepTicks: 2,
    bugChase: 0.5,
    minerStepTicks: 3,
    minerCarryMs: 12000,
    spawnMinDist: 4,
  },
  stars: { worldUnlock: 12 },
  anim: {
    openMs: 80,
    cascadeStepMs: 30,
    defuseMs: 400,
    meteorImpactMs: 250,
    quakeFlipMs: 300,
    deathMs: 800,
    winRevealMs: 1500,
    boardIntroMs: 400,
  },
};

export interface ModeCfg {
  title: string;
  dice: boolean;
  chaos: boolean;
  scoreMult: number;
  records: boolean;
  size?: number;
  density?: number;
  tickStartMs?: number;
  tickStepMs?: number;
  tickEveryMs?: number;
  tickMinMs?: number;
  diceSec?: number;
  tickMs?: number;
  sizes?: number[];
}

/** Параметры процедурного уровня (Хаос, бесконечная кампания). */
export function levelParams(level: number): LevelParams {
  const meteors = Math.min(6, 3 + Math.floor(level / 3));
  if (level <= config.levels.length) {
    return { ...config.levels[level - 1], meteors };
  }
  const last = config.levels[config.levels.length - 1];
  const extra = level - config.levels.length;
  const size = config.endless.size;
  const maxMines = Math.floor(size * size * config.endless.maxDensity);
  return {
    size,
    mines: Math.min(maxMines, last.mines + config.endless.minesPerLevel * extra),
    tickMs: Math.max(config.endless.minTickMs, last.tickMs - config.endless.tickStepMs * extra),
    diceSec: last.diceSec,
    meteors,
  };
}

/** Мины для «Дзена» берутся из строки таблицы с тем же размером поля. */
export function zenMines(size: number): number {
  const row = config.levels.find((l) => l.size === size);
  return row ? row.mines : Math.round(size * size * 0.1);
}

export const MODE_IDS: ModeId[] = ['campaign', 'daily', 'marathon', 'chaos', 'hunt', 'zen'];
