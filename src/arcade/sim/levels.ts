/**
 * Уровни классики 1–30: эпоха = 10 уровней, у каждого уровня свои ArenaRules и ≥1 открытие.
 * Правила — пресет «classic» с точечными правками (farm/DESIGN_DECISIONS.md §2).
 */
import { arenaRules, type ArenaRules, type BlightRules, type BushRules, type NestRules, type ValveRules } from './rules';
import { epochOf, LEVELS_PER_EPOCH, MAX_LEVEL, unlockedIds, unlocksAt, type Unlock } from './unlocks';

export { epochOf, LEVELS_PER_EPOCH, MAX_LEVEL };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Ягод до бонуса: на 1-м уровне 2 (бонус в первую минуту), к 4-му уровню — 5, как в базе. */
export function xpNeedFor(level: number): number {
  return clamp(1 + level, 2, 5);
}

/**
 * Цель уровня (T-317). Раньше 12 → 21 и росла: бот навыка 2 брал ур.1–3 за 12 с, а с 13-го уровня навык 1 не дотягивал
 * (его потолок длины ≈ 12–13 за 90 с, исход «time»). Теперь кривая плавная: 1–4 высокая цель (угроз ещё нет, змейка растёт быстро,
 * уровень 40–60 с), дальше угрозы и зарастание замедляют рост, и цель падает до 13 и держится на 13.
 */
const GOAL_TABLE = [11, 12, 12, 15, 14, 13, 12, 12, 12, 12];
/**
 * Лестница ур.1–5 (T-320). После T-317 цель 18 и плотность мин 0,10–0,116 дали средний бот 6% побед, новичок 0% на ур.1.
 * Теперь плотность мин растёт 0 → 0,06, а цель 13–15: ур.1 — почти без мин (знакомство с ягодами, новичок 55%, средний 100%),
 * дальше победа среднего бота плавно падает 1,0 → 0,8 → 0,8 → 0,6 → 0,55, и ур.5 не проще ур.30 (0,55).
 */
const EARLY_MINES = [0, 0.02, 0.05, 0.04, 0.06, 0.07, 0.08, 0.09, 0.1, 0.11];
export function goalTarget(n: number): number {
  if (n <= GOAL_TABLE.length) return GOAL_TABLE[n - 1];
  return n <= 14 ? 12 : 13; // T-420: после смены эпохи (поле больше) цель 13 не достигается за 60 с, 11–14 держат 12
}

/**
 * Сдвиг ручки на открытии (T-318). Раньше скины (ур.7,10,17,20,27,30) и часть бонусов ничего не меняли в ArenaRules, и
 * соседние уровни (8/9, 16–20, 22–24, 26–29) по метрикам были близнецами. Теперь каждое открытие в этих группах
 * сдвигает одну-две ручки — игрок чувствует новый темп, а не только пополнение списка. Значения — готовые поля ArenaRules.
 * Угроза/мин: hatchSec, hatchGapSec, hunterLifeSec, mineDensity, regrowMineChance; темп: tickMs, regrowIntervalSec; мягкость: mineGraceSec, hunterBerryDrop.
 */
const FEEL_SHIFT: Readonly<Record<number, (r: ArenaRules) => Partial<ArenaRules>>> = {
  7: () => ({ regrowIntervalSec: 2.0, mineGraceSec: 6 }), // мятный: трава дышит быстрее, пощада короче
  8: (r) => ({ hatchSec: r.hatchSec - 6, hunterBerryDrop: 3, tickMs: r.tickMs - 20 }), // метеор: охотники раньше, но щедрее
  9: (r) => ({ hatchSec: r.hatchSec - 10, hatchGapSec: 4, hunterLifeSec: 14, tickMs: r.tickMs - 40 }), // волна: охотники идут чаще и гонятся дольше
  10: (r) => ({ tickMs: r.tickMs - 40, mineGraceSec: 11, mineDensity: 0.08, regrowMineChance: 0.12 }), // янтарный: бодрый темп, мягче мины и пощада в финале эпохи
  16: (r) => ({ mineDensity: r.mineDensity + 0.015 }), // бур: мин больше — есть что бурить
  17: (r) => ({ tickMs: r.tickMs + 14, regrowIntervalSec: 2.0 }), // коралловый: ход спокойнее, трава быстрее
  18: () => ({ regrowMineChance: 0.3 }), // молния: зарастающие клетки чаще с миной
  19: (r) => ({ hatchSec: r.hatchSec - 18, hatchGapSec: 3, hunterLifeSec: 7, mineDensity: r.mineDensity - 0.025 }), // прилив: охотники часто, но недолго
  20: (r) => ({ tickMs: r.tickMs - 30, regrowIntervalSec: 3.2, hunterBerryDrop: 3 }), // фиолетовый: ход быстрее, охотник щедрее
  23: (r) => ({ regrowMineChance: 0.14, mineGraceSec: 10, mineDensity: r.mineDensity - 0.02, tickMs: r.tickMs + 18, regrowIntervalSec: 2.4 }), // золотой бонус: безопаснее зарастание
  24: (r) => ({ hatchSec: r.hatchSec - 6, hatchGapSec: 4 }), // королева: охотники раньше и гуще
  26: (r) => ({ mineDensity: r.mineDensity - 0.02 }), // озарение: меньше мин — видно больше
  27: (r) => ({ tickMs: r.tickMs + 16, regrowIntervalSec: 1.8 }), // золотой скин: ход спокойнее, но трава бодрее
  28: (r) => ({ hunterLifeSec: 14, hatchGapSec: 3, hatchSec: r.hatchSec - 8, mineDensity: r.mineDensity + 0.03, tickMs: r.tickMs - 12 }), // шторм: охотники гонятся долго
  29: (r) => ({ regrowMineChance: 0.3, mineGraceSec: 6, mineDensity: r.mineDensity - 0.02, tickMs: r.tickMs + 10 }), // лава: зарастание злее
  30: (r) => ({ tickMs: r.tickMs - 22, hunterBerryDrop: 3 }), // корона: финальный темп
};

export function levelRules(level: number): ArenaRules {
  const n = clamp(Math.round(level), 1, MAX_LEVEL);
  const epoch = epochOf(n);
  const step = n - 1;
  const hunters = unlockedIds(n, 'threat').includes('hunter');
  const threats = ['mine', ...unlockedIds(n, 'threat')];
  const valves: ValveRules | null =
    n >= 5 ? { count: 2, cycleSec: n >= 20 ? 9 : 10, telegraphSec: 2 } : null;
  // Гнездо: охотник уже есть на поле (≥1), иначе гнезду нечем выпускать.
  const nest: NestRules | null =
    n >= 15 ? { count: n >= 25 ? 2 : 1, spawnSec: n >= 25 ? 26 : 22, telegraphSec: 2, berryReward: n >= 25 ? 4 : 3 } : null;
  // Зараза с 22-го: ползёт быстрее с ростом уровня; потолок — около 12% поля, чтобы не давила насмерть.
  const cells = (8 + epoch) * (8 + epoch);
  const blight: BlightRules | null =
    n >= 22 ? { spreadSec: n >= 28 ? 3.5 : 5, telegraphSec: 2, maxCells: Math.round(cells * 0.12) } : null;
  // Куст с 25-го: награда в опасной зоне; со 2-го куста на 28+ — второй.
  const bush: BushRules | null = n >= 25 ? { count: n >= 28 ? 2 : 1, growSec: 14, yield: 3 } : null;
  const base = arenaRules('classic', {
    width: 8 + epoch,
    height: 8 + epoch,
    // Цель растёт плавно: 12 → 21; уровень 60–90 с.
    goal: { kind: 'length', target: goalTarget(n) },
    mineDensity: n <= EARLY_MINES.length ? EARLY_MINES[n - 1] : Math.round((0.1 + 0.004 * step) * 1000) / 1000,
    regrowSpeed: 1 + 0.03 * step,
    tickMs: Math.max(300, 420 - 4 * step),
    hatchSec: hunters ? 30 : 0,
    maxHunters: hunters ? 1 + epoch : 0,
    threats,
    bonuses: unlockedIds(n, 'bonus'),
    elements: ['wall', ...unlockedIds(n, 'element').filter((e) => e !== 'wall')],
    valves,
    nest,
    blight,
    bush,
    xpNeed: xpNeedFor(n),
    // T-321: попытка 60 с вместо 90 — меньше пустого ожидания проигрыша.
    durationSec: 60,
  });
  const shift = FEEL_SHIFT[n];
  return shift ? { ...base, ...shift(base) } : base;
}

export interface ArcadeLevel {
  level: number;
  epoch: number;
  rules: ArenaRules;
  unlocks: Unlock[];
}

export function arcadeLevel(level: number): ArcadeLevel {
  const n = clamp(Math.round(level), 1, MAX_LEVEL);
  return { level: n, epoch: epochOf(n), rules: levelRules(n), unlocks: unlocksAt(n) };
}
