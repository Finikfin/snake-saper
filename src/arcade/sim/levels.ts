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
  if (level >= 8 && level <= 10) return 3; // T-470: первый бонус новичку раньше (было ~8 с, цель ≤ 7 с)
  return clamp(1 + level, 2, 5);
}

/**
 * Цель уровня (T-317, T-430). Раньше 12 → 21, затем пик 15→14→13 на ур. 4–6 давал провал побед и таймауты новичка
 * одновременно с вводом створок (ур. 5). Теперь кривая ровная: ур. 1 — 11, ур. 2–14 — 12, с 15 — 13.
 */
const GOAL_TABLE = [11, 11, 12, 11, 11, 10, 10, 10, 10, 10]; // T-449: ур. 4–5 — 11; T-460: ур. 6–7 — 10; T-470: ур. 8–10 цель 10; T-499: ур. 2 цель 11
/**
 * Лестница ур.1–10 (T-320, T-430, T-438). На ур. 3 сглажен скачок мин 0.02 → 0.05 (до 0.03),
 * на ур. 5 вместе со створками плотность мин сглажена (0.05 → 0.06 на ур. 6).
 */
const EARLY_MINES = [0, 0.01, 0.025, 0.04, 0.05, 0.06, 0.08, 0.09, 0.1, 0.11];
export function goalTarget(n: number): number {
  if (n <= GOAL_TABLE.length) return GOAL_TABLE[n - 1];
  return n <= 19 ? 12 : 13; // T-420: после смены эпохи цель 13 не достигается за 60 с; T-456: ур. 15–19 тоже 12 (skill 0 тянул 10 из 13 → таймауты)
}

/**
 * Сдвиг ручки на открытии (T-318). Раньше скины (ур.7,10,17,20,27,30) и часть бонусов ничего не меняли в ArenaRules, и
 * соседние уровни (8/9, 16–20, 22–24, 26–29) по метрикам были близнецами. Теперь каждое открытие в этих группах
 * сдвигает одну-две ручки — игрок чувствует новый темп, а не только пополнение списка. Значения — готовые поля ArenaRules.
 * Угроза/мин: hatchSec, hatchGapSec, hunterLifeSec, mineDensity, regrowMineChance; темп: tickMs, regrowIntervalSec; мягкость: mineGraceSec, hunterBerryDrop.
 */
const FEEL_SHIFT: Readonly<Record<number, (r: ArenaRules) => Partial<ArenaRules>>> = {
  2: () => ({ regrowMineChance: 0.05, mineGraceSec: 12, xpNeed: 2 }), // T-499: меньше минных наростов, длиннее пощада и бонус как на ур. 1
  3: () => ({ regrowMineChance: 0.05, hunterLifeSec: 7, hunterBerryDrop: 3, mineGraceSec: 12, hatchSec: 35 }), // T-438: первый охотник мягче (меньше минных наростов, короче погоня, щедрее дроп)
  4: () => ({ regrowMineChance: 0.05, mineGraceSec: 12, mineDensity: 0.03, xpNeed: 4 }), // T-449: обрыв 65% → 35%: мин и наростов меньше, пощада дольше, бонус раньше
  5: () => ({ regrowMineChance: 0.08, mineGraceSec: 12, xpNeed: 4, mineDensity: 0.04 }), // T-449: створки + мины одновременно — мины и пощада мягче, бонус раньше
  6: () => ({ xpNeed: 4, mineGraceSec: 12, regrowMineChance: 0.06, mineDensity: 0.05, hunterLifeSec: 7, hunterBerryDrop: 3, hatchSec: 36, valves: { count: 2, cycleSec: 14, telegraphSec: 2 } }), // T-460: бонус быстрее (≤8 с), зарастание и пощада мягче
  7: () => ({ xpNeed: 4, regrowIntervalSec: 2.6, mineGraceSec: 12, regrowMineChance: 0.06, mineDensity: 0.06, hunterLifeSec: 7, hunterBerryDrop: 3, hatchSec: 36, valves: { count: 2, cycleSec: 14, telegraphSec: 2 } }), // мятный: трава дышит чуть бодрее; T-460: пощада длиннее, угроз/мин ниже
  8: (r) => ({ hatchSec: r.hatchSec, hunterBerryDrop: 3, hunterLifeSec: 7, mineGraceSec: 13, mineDensity: r.mineDensity - 0.045, regrowMineChance: 0.05, tickMs: r.tickMs - 15, valves: { count: 2, cycleSec: 14, telegraphSec: 2 } }), // метеор: охотники щедрее, мины и пощада мягче (T-439, T-675)
  9: (r) => ({ hatchSec: r.hatchSec - 2, hatchGapSec: 5, hunterLifeSec: 7, hunterBerryDrop: 3, mineGraceSec: 13, mineDensity: r.mineDensity - 0.055, regrowMineChance: 0.04, regrowIntervalSec: 2.8, tickMs: r.tickMs - 20, valves: { count: 2, cycleSec: 12, telegraphSec: 2 } }), // волна: охотники чаще, но мины, пощада и зарастание мягче (T-439, T-675)
  10: (r) => ({ tickMs: r.tickMs - 40, mineGraceSec: 11, mineDensity: 0.08, regrowMineChance: 0.12 }), // янтарный: бодрый темп, мягче мины и пощада в финале эпохи
  11: (r) => ({ mineDensity: r.mineDensity - 0.04, regrowMineChance: 0.12, mineGraceSec: 11, hunterLifeSec: 8, hunterBerryDrop: 3, tickMs: r.tickMs - 20 }), // T-596: смена эпохи (поле 9×9, мины 0.08→0.14, 2 охотника) обрывала выживаемость навыка 1 с 100% до 40% — мягче мины и погоня, как на ур. 8–10
  15: (r) => ({ nest: r.nest && { ...r.nest, spawnSec: 30, berryReward: 4 }, mineDensity: r.mineDensity - 0.03, mineGraceSec: 12, hunterLifeSec: 8, hunterBerryDrop: 3, regrowMineChance: 0.1 }), // T-622: гнездо вводится мягко — новичок выживал 5% (skill 1 — 50%): реже выводки, щедрее награда, мягче мины
  16: (r) => ({ mineDensity: r.mineDensity + 0.015 }), // бур: мин больше — есть что бурить
  17: (r) => ({ tickMs: r.tickMs + 14, regrowIntervalSec: 2.0 }), // коралловый: ход спокойнее, трава быстрее
  18: () => ({ regrowMineChance: 0.3 }), // молния: зарастающие клетки чаще с миной
  19: (r) => ({ hatchSec: r.hatchSec - 10, hatchGapSec: 5, hunterLifeSec: 7, hunterBerryDrop: 3, mineGraceSec: 11, mineDensity: r.mineDensity - 0.045, regrowMineChance: 0.12 }), // прилив: охотники часто, но недолго; T-529: реже (интервал 5 с, старт 20 с), щедрый дроп, мягче мины — skill 2 был 75%
  20: (r) => ({ tickMs: r.tickMs - 30, regrowIntervalSec: 3.2, hunterBerryDrop: 3 }), // фиолетовый: ход быстрее, охотник щедрее
  23: (r) => ({ regrowMineChance: 0.06, mineGraceSec: 12, mineDensity: r.mineDensity - 0.058, tickMs: r.tickMs + 18, regrowIntervalSec: 3.0, hunterLifeSec: 8, hunterBerryDrop: 3, xpNeed: 3 }), // T-493: золотой бонус — безопаснее зарастание, мягче мины и таймауты
  24: (r) => ({ hatchSec: r.hatchSec - 4, hatchGapSec: 5, hunterLifeSec: 7, hunterBerryDrop: 3, mineDensity: r.mineDensity - 0.054, regrowMineChance: 0.08, mineGraceSec: 12, tickMs: r.tickMs + 14, regrowIntervalSec: 2.8, xpNeed: 3 }), // T-493: королева — охотники чаще, но короче погоня и щедрее дроп, без минного скачка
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
