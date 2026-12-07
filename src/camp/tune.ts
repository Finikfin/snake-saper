// Патч 2026-12-03: все новые механики и их ручки в одном месте.
// Раздел «Механики» вверху настроек генерации показывает каждую как галочку или шкалу,
// чтобы подбирать баланс прямо в игре. Хранится в localStorage; «По умолчанию» возвращает значения ниже.

export interface Tune {
  // --- кор-геймплей ---
  /** Хвост растёт и от раскопанных стен, не только от ягод. */
  digGrow: boolean;
  /** +1 к длине за столько стен, раскопанных головой. */
  digGrowEvery: number;
  // --- ягоды и бонусы ---
  /** Ягод до бонуса. */
  berriesPerBonus: number;
  /** Одна ягода за столько открытых клеток. */
  cellsPerBerry: number;
  /** Сила бонусов (1 — как было, 3 — в три раза сильнее). */
  bonusPower: number;
  /** Новые бонусы: радар, диета, золотой плод, бур, замедление, озарение. */
  newBonuses: boolean;
  /** Прогрессия бонусов: к концу игры и к концу уровня выпадают более сильные. */
  bonusTiers: boolean;
  /** Сколько клеток хвоста отваливается за обезвреженную мину. */
  defuseCost: number;
  /** Сколько делений полоски бонуса даёт обезвреженная мина. */
  defuseXp: number;
  // --- цели уровней ---
  /** Цель «Обвей мину» в расписании. */
  goalDefuse: boolean;
  /** Сундуки прячутся среди мин, далеко от старта и друг от друга. */
  chestsHard: boolean;
  /** Сундуков на уровне с сундуками. */
  chestCount: number;
  /** Портал — в самой дальней части поля. */
  portalFar: boolean;
  /** Портал за непробиваемыми стенами с одним проходом. */
  portalWalled: boolean;
  // --- сложность ---
  /** Множитель плотности мин (1 — новый базовый уровень, уже в 2 раза тяжелее прежнего). */
  difficulty: number;
  /** Сложность растёт через всю игру и не обнуляется в начале эпохи. */
  noEpochReset: boolean;
  /** Насколько сложность растёт внутри эпохи (0 — не растёт). */
  epochRamp: number;
  /** Уровней в эпохе (меняется после перезагрузки). */
  levelsPerEpoch: number;
  /** Доля «окон» с нулём: 1 — у каждой закрытой клетки (как было), 0 — только у старта, дальше по цифрам. */
  windows: number;
  /** Доля уровней строго по правилу окон (без тупиков, проход через нули); на остальных действует «windows». */
  windowLevels: number;
  /** Уровни-ловушки: старт заперт коркой, она лопается после N ягод. */
  traps: boolean;
  /** Ягод, чтобы прорвать корку. */
  trapBerries: number;
  /** Экспериментальные сущности на редких уровнях. */
  entities: boolean;
  /** Как часто уровень получает сущность (0–1). */
  entityRate: number;
  // --- графика и ощущения ---
  /** Пауза после смерти перед перезапуском, мс. */
  deathPauseMs: number;
  /** Насколько тусклые цифры (0 — как было, 1 — почти невидимые). */
  dimNumbers: number;
  /** Соседние стены склеиваются в сплошную землю. */
  mergeWalls: boolean;
  /** Опасные стены краснеют, темнеют и бурлят по степени риска. */
  riskPulse: boolean;
  /** Сундук, портал и обезвреживание срабатывают, только когда голова доехала до клетки. */
  arriveFull: boolean;
  /** Вспышка «уровень выше» у змейки, когда полоска бонуса заполнилась. */
  levelUpGlow: boolean;
  /** Схема скелета существа и эпоха в шапке уровня. */
  skeletonBadge: boolean;
  /** Стены «бульон» (сросшиеся подушки, цвет и волна опасности); иначе — «старые» с перемычками и трясущимися трещинами. */
  brothWalls: boolean;
  /** «Старые» стены: залить уголки, чтобы массив был сплошным. */
  fillCorners: boolean;
  /** Размер мин на поле, × клетки. */
  mineScale: number;
  /** Обвитые мины сжимаются и лопаются под нажимом тела. */
  chokeAnim: boolean;
  /** «Ягоды до бонуса»: зёрна в теле, оттенок, толщина или прежняя полоска. */
  bonusShow: 'pearls' | 'hue' | 'size' | 'bar';
  // --- патч 2 ---
  /** Ранние уровни без пиков: потолок плотности мин растёт постепенно первые две эпохи. */
  easyStart: boolean;
  /** У каждого уровня свой набор из 1–2 бонусов, у каждой эпохи — свой пул. */
  levelBonuses: boolean;
  /** Сундуки, порталы и сущности лежат на траве (клетка под ними открыта). */
  itemsOnGrass: boolean;
  /** Сущности на заданных уровнях и в осмысленных местах, а не случайно. */
  placedItems: boolean;
  /** Обучение про свободные (светлые) стены, а не про обход мин. */
  teachSafe: boolean;
}

export const TUNE_DEFAULTS: Tune = {
  digGrow: true,
  digGrowEvery: 5,
  berriesPerBonus: 3,
  cellsPerBerry: 4,
  bonusPower: 3,
  newBonuses: true,
  bonusTiers: true,
  defuseCost: 3,
  defuseXp: 2,
  goalDefuse: false,
  chestsHard: true,
  chestCount: 3,
  portalFar: true,
  portalWalled: true,
  difficulty: 1,
  noEpochReset: true,
  epochRamp: 0.35,
  levelsPerEpoch: 12,
  windows: 0.45,
  windowLevels: 0.9,
  traps: true,
  trapBerries: 3,
  entities: true,
  entityRate: 0.2,
  deathPauseMs: 1400,
  dimNumbers: 0.55,
  mergeWalls: false,
  riskPulse: false,
  arriveFull: true,
  levelUpGlow: true,
  skeletonBadge: true,
  brothWalls: true,
  fillCorners: true,
  mineScale: 1.3,
  chokeAnim: true,
  bonusShow: 'pearls',
  easyStart: true,
  levelBonuses: true,
  itemsOnGrass: true,
  placedItems: true,
  teachSafe: true,
};

/** Как было до патча 2026-12-03 (для тестов старых правил и сравнения). */
export const LEGACY_TUNE: Tune = {
  ...TUNE_DEFAULTS,
  digGrow: false,
  berriesPerBonus: 5,
  cellsPerBerry: 4,
  bonusPower: 1,
  newBonuses: false,
  bonusTiers: false,
  defuseCost: 2,
  defuseXp: 0,
  goalDefuse: true,
  chestsHard: false,
  chestCount: 2,
  portalFar: false,
  portalWalled: false,
  difficulty: 1,
  noEpochReset: false,
  epochRamp: 0,
  levelsPerEpoch: 20,
  windows: 1,
  traps: false,
  entities: false,
  entityRate: 0,
  deathPauseMs: 700,
  dimNumbers: 0,
  mergeWalls: false,
  riskPulse: false,
  arriveFull: false,
  levelUpGlow: false,
  skeletonBadge: false,
  fillCorners: false,
  mineScale: 1,
  chokeAnim: false,
  bonusShow: 'bar',
  easyStart: false,
  levelBonuses: false,
  itemsOnGrass: false,
  placedItems: false,
  teachSafe: false,
};

/** Описание ручек для панели настроек: группа, подпись и тип. */
export type TuneField =
  | { k: keyof Tune; label: string; kind: 'bool' }
  | { k: keyof Tune; label: string; kind: 'range'; min: number; max: number; step: number }
  | { k: keyof Tune; label: string; kind: 'select'; options: [string, string][] };

export const TUNE_GROUPS: { title: string; fields: TuneField[] }[] = [
  {
    title: 'Кор-геймплей',
    fields: [
      { k: 'digGrow', label: 'Хвост растёт от раскопанных стен', kind: 'bool' },
      { k: 'digGrowEvery', label: '+1 к хвосту за N стен', kind: 'range', min: 2, max: 12, step: 1 },
    ],
  },
  {
    title: 'Ягоды и бонусы',
    fields: [
      { k: 'berriesPerBonus', label: 'Ягод до бонуса', kind: 'range', min: 1, max: 8, step: 1 },
      { k: 'cellsPerBerry', label: 'Клеток на одну ягоду', kind: 'range', min: 2, max: 10, step: 1 },
      { k: 'bonusPower', label: 'Сила бонусов, ×', kind: 'range', min: 1, max: 5, step: 0.5 },
      { k: 'newBonuses', label: 'Новые бонусы', kind: 'bool' },
      { k: 'levelBonuses', label: 'Свой набор бонусов у уровня', kind: 'bool' },
      { k: 'bonusTiers', label: 'Бонусы крепчают к концу игры', kind: 'bool' },
      { k: 'defuseCost', label: 'Хвост за обезвреженную мину, клеток', kind: 'range', min: 0, max: 8, step: 1 },
      { k: 'defuseXp', label: 'Полоска бонуса за мину, делений', kind: 'range', min: 0, max: 5, step: 1 },
    ],
  },
  {
    title: 'Цели уровней',
    fields: [
      { k: 'goalDefuse', label: 'Цель «Обвей мину»', kind: 'bool' },
      { k: 'chestsHard', label: 'Сундуки прячутся среди мин', kind: 'bool' },
      { k: 'chestCount', label: 'Сундуков на уровне', kind: 'range', min: 1, max: 6, step: 1 },
      { k: 'portalFar', label: 'Портал в дальнем углу', kind: 'bool' },
      { k: 'portalWalled', label: 'Портал за непробиваемыми стенами', kind: 'bool' },
    ],
  },
  {
    title: 'Сложность',
    fields: [
      { k: 'difficulty', label: 'Плотность мин, ×', kind: 'range', min: 0.5, max: 2, step: 0.05 },
      { k: 'easyStart', label: 'Мягкие ранние уровни', kind: 'bool' },
      { k: 'itemsOnGrass', label: 'Сундуки, портал и предметы на траве', kind: 'bool' },
      { k: 'placedItems', label: 'Предметы расставлены по уровням вручную', kind: 'bool' },
      { k: 'teachSafe', label: 'Обучение про свободные стены', kind: 'bool' },
      { k: 'noEpochReset', label: 'Не сбрасывать сложность в новой эпохе', kind: 'bool' },
      { k: 'epochRamp', label: 'Рост сложности внутри эпохи', kind: 'range', min: 0, max: 1, step: 0.05 },
      { k: 'levelsPerEpoch', label: 'Уровней в эпохе', kind: 'range', min: 6, max: 20, step: 1 },
      { k: 'windowLevels', label: 'Доля уровней без тупиков (окна с нулём везде)', kind: 'range', min: 0, max: 1, step: 0.05 },
      { k: 'windows', label: 'Окна на остальных уровнях (1 — везде)', kind: 'range', min: 0, max: 1, step: 0.05 },
      { k: 'traps', label: 'Уровни-ловушки', kind: 'bool' },
      { k: 'trapBerries', label: 'Ягод, чтобы прорвать корку', kind: 'range', min: 1, max: 6, step: 1 },
      { k: 'entities', label: 'Новые сущности на редких уровнях', kind: 'bool' },
      { k: 'entityRate', label: 'Доля уровней с сущностью', kind: 'range', min: 0, max: 1, step: 0.05 },
    ],
  },
  {
    title: 'Графика и ощущения',
    fields: [
      { k: 'deathPauseMs', label: 'Пауза после смерти, мс', kind: 'range', min: 0, max: 3000, step: 100 },
      { k: 'dimNumbers', label: 'Тусклость цифр', kind: 'range', min: 0, max: 1, step: 0.05 },
      { k: 'arriveFull', label: 'Срабатывать, когда голова доехала', kind: 'bool' },
      { k: 'levelUpGlow', label: 'Вспышка «уровень выше» за бонус', kind: 'bool' },
      { k: 'skeletonBadge', label: 'Скелет существа в шапке', kind: 'bool' },
      { k: 'brothWalls', label: 'Стены «бульон» (иначе «старые»)', kind: 'bool' },
      { k: 'fillCorners', label: '«Старые» стены: залить уголки', kind: 'bool' },
      { k: 'mineScale', label: 'Размер мин, ×', kind: 'range', min: 1, max: 1.6, step: 0.05 },
      { k: 'chokeAnim', label: 'Тело душит обвитые мины', kind: 'bool' },
      { k: 'bonusShow', label: 'Ягоды до бонуса', kind: 'select', options: [['pearls', 'Зёрна в теле'], ['hue', 'Оттенок тела'], ['size', 'Толщина тела'], ['bar', 'Полоска сверху']] },
    ],
  },
];

const KEY = 'snake-sweeper:tune';

let cached: Tune | null = null;

export function loadTune(): Tune {
  if (cached) return cached;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<Tune> | null;
    cached = { ...TUNE_DEFAULTS, ...(raw ?? {}) };
    // Ссылка для сравнения стен: ?walls=broth или ?walls=old.
    const q = typeof location !== 'undefined' ? /[?&]walls=(broth|old)/.exec(location.search) : null;
    if (q) cached.brothWalls = q[1] === 'broth';
  } catch {
    cached = { ...TUNE_DEFAULTS };
  }
  return cached;
}

const listeners: (() => void)[] = [];

/** Подписка на изменение ручек (уровни пересчитывают число уровней в эпохе). */
export function onTuneChange(fn: () => void): void {
  listeners.push(fn);
}

export function saveTune(t: Tune): void {
  cached = { ...t };
  for (const fn of listeners) fn();
  try {
    localStorage.setItem(KEY, JSON.stringify(t));
  } catch {
    /* приватный режим */
  }
}

/** Подпись ручек, от которых зависят раскладки (для кеша уровней). */
export function tuneSig(t: Tune = loadTune()): string {
  return JSON.stringify([t.goalDefuse, t.chestsHard, t.chestCount, t.portalFar, t.portalWalled, t.difficulty, t.noEpochReset, t.epochRamp, t.levelsPerEpoch, t.windows, t.windowLevels, t.traps, t.entities, t.entityRate, t.easyStart, t.itemsOnGrass, t.placedItems]);
}
