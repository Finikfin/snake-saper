// Кампания «Эволюция по уровням»: все настраиваемые значения в одном конфиге (раздел «Генерация уровней»).
// Хранится в localStorage; кнопка «Сбросить кеш уровней» стирает найденные раскладки мин.

export interface CampConfig {
  /** Сторона поля на 1-м уровне эпохи: [эпоха 0, эпоха 1, эпохи 2+]. Каждые sizeEvery уровней +1. */
  sizeFrom: number[];
  sizeEvery: number;
  /** Плотность мин на 1-м и 20-м уровне: эпоха 0, эпоха 1; для 2+ — formula ниже. */
  density: [number, number][];
  /** Эпохи 2+: 13% + номер эпохи %, но не больше densityCap; к концу эпохи + densityRise. */
  densityBase: number;
  densityCap: number;
  densityRise: number;
  /** Тик на 1-м и 20-м уровне: эпоха 0, эпоха 1; для 2+ — 420 − 10×эпоха и ещё −60 к концу. */
  tick: [number, number][];
  tickBase: number;
  tickPerEpoch: number;
  tickDrop: number;
  /** Кубик: с какого уровня эпохи, интервал, интервал в спокойных биомах («Цитоплазма», «Отмель»). */
  diceFrom: number;
  diceSec: number;
  diceSecCalm: number;
  /** Доля стен в биомах с лабиринтом (0–1). */
  wallShare: number;
  /** Радиус обзора во «Тёмной впадине», клеток. */
  darkRadius: number;
  /** Сколько честных раскладок мин искать на уровень. */
  layouts: number;
  /** Края поля. */
  edges: 'wrap' | 'walls';
  /** Норматив времени для 2-й звезды, с на безопасную клетку. */
  parPerCell: number;
  /** Испытание (20-й уровень эпохи): поле больше на столько клеток. */
  challengeExtra: number;
}

export const CAMP_DEFAULTS: CampConfig = {
  sizeFrom: [6, 7, 8],
  sizeEvery: 5,
  density: [
    [0.1, 0.15],
    [0.12, 0.17],
  ],
  densityBase: 0.13,
  densityCap: 0.22,
  densityRise: 0.05,
  tick: [
    [460, 400],
    [440, 380],
  ],
  tickBase: 420,
  tickPerEpoch: 10,
  tickDrop: 60,
  diceFrom: 5,
  diceSec: 20,
  diceSecCalm: 25,
  wallShare: 0.5,
  darkRadius: 3,
  layouts: 5,
  edges: 'wrap',
  parPerCell: 1.6,
  challengeExtra: 2,
};

/** Режим уровней: обычная кампания или «Альтернативный» (окна с нулём, ягоды, раскраска стен). */
export type CampMode = 'camp' | 'alt';

/** Настройки режима «Альтернативный». */
export const ALT = {
  /** Ягод до события (полоска XP). */
  xpNeed: 5,
  /** Одна ягода за столько открытых клеток. */
  cellsPerBerry: 4,
  /** Сколько ягод может лежать одновременно. */
  maxBerries: 6,
  /** На сколько клеток змейка укорачивается за каждую обвитую мину (но не короче minLength). */
  defuseCost: 2,
  minLength: 3,
  /** Пауза между полной полоской и событием, мс. */
  eventDelayMs: 600,
  /** Самая большая группа соседних мин: эпоха 0, эпоха 1, эпохи 2+. */
  groupCap: [3, 4, 5],
  /** Сколько раскладок перебирать, чтобы набрать нужную плотность. */
  tries: 24,
};

/** Флаги разделов. Бесконечный режим «Эволюция» убран из меню, код живёт за флагом. */
export const features = {
  evoEndless: false,
  /** Старая карта уровней (заменена кампанией по уровням). */
  oldMap: false,
  /** Классическая кампания (до патча 2026-12-03 — переключатель на главном экране). Основной режим — «Альтернативный». */
  classic: false,
};

const KEY = 'snake-sweeper:campConfig';

const clone = (c: CampConfig): CampConfig => JSON.parse(JSON.stringify(c)) as CampConfig;

export function loadCampConfig(): CampConfig {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<CampConfig> | null;
    return { ...clone(CAMP_DEFAULTS), ...(raw ?? {}) };
  } catch {
    return clone(CAMP_DEFAULTS);
  }
}

export function saveCampConfig(c: CampConfig): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* приватный режим */
  }
}

/** Подпись конфига для кеша раскладок: изменили генерацию — старые раскладки не годятся. */
export function configSig(c: CampConfig): string {
  // v2: край сквозного поля — граница для цифр и обвивания (раскладки v1 могли стать нечестными).
  const s = JSON.stringify(['v3', c.sizeFrom, c.sizeEvery, c.density, c.densityBase, c.densityCap, c.densityRise, c.wallShare, c.layouts, c.edges, c.challengeExtra]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
