/**
 * Режим «Выживание» (T-656, docs/mechanics/mode-survival.md): поле едет вниз, стоять нельзя.
 * Пресет не входит в ARENA_MODES (там четыре режима и тесты на них): собирается через survivalRules().
 * Модуль чистый: без игры, без DOM, без Math.random.
 */
import { arenaRules, type ArenaRules } from './rules';

/** Значения давления на данной глубине (ГДД §4). */
export interface DepthRow {
  /** Тиков между сдвигами. */
  everyTicks: number;
  tickMs: number;
  /** Плотность мин в новом ряду. */
  mineDensity: number;
  hatchSec: number;
  /** Сколько охотников живёт одновременно: 0 — охотников нет (угроза только мина). */
  maxHunters: number;
  /** Угрозы режима на этой глубине (id из docs/mechanics/threats.md; lineSweep и mineChain в симе не реализованы). */
  threats: string[];
}

const T0: Omit<DepthRow, 'threats' | 'maxHunters'> = { everyTicks: 12, tickMs: 400, mineDensity: 0.12, hatchSec: 18 };

/** Давление по глубине: 0–9, 10–29, 30–59, 60–99, 100+ (за каждые 20 рядов: −1 к сдвигу, −10 мс, +0,01 мин). */
export function depthRow(depth: number): DepthRow {
  if (depth < 10) return { ...T0, maxHunters: 0, threats: ['mine'] };
  if (depth < 30) return { everyTicks: 10, tickMs: 380, mineDensity: 0.14, hatchSec: 14, maxHunters: 1, threats: ['mine', 'hunter'] };
  if (depth < 60) return { everyTicks: 8, tickMs: 350, mineDensity: 0.17, hatchSec: 11, maxHunters: 2, threats: ['mine', 'hunter', 'lineSweep'] };
  if (depth < 100) return { everyTicks: 7, tickMs: 320, mineDensity: 0.2, hatchSec: 9, maxHunters: 2, threats: ['mine', 'hunter', 'lineSweep', 'mineChain'] };
  const steps = Math.floor((depth - 100) / 20);
  return {
    everyTicks: Math.max(5, 6 - steps),
    tickMs: Math.max(280, 320 - 10 * steps),
    mineDensity: Math.min(0.26, 0.2 + 0.01 * (steps + 1)),
    hatchSec: 8,
    maxHunters: 3,
    threats: ['mine', 'hunter', 'lineSweep', 'mineChain'],
  };
}

/** Записать давление глубины в правила (правила партии — её собственная копия, см. Arena). */
export function applyDepth(r: ArenaRules, depth: number): void {
  const row = depthRow(depth);
  r.tickMs = row.tickMs;
  r.mineDensity = row.mineDensity;
  r.hatchSec = row.hatchSec;
  r.maxHunters = row.maxHunters;
  r.threats = [...row.threats];
  if (r.scroll) r.scroll.everyTicks = r.scroll.safeRows > 0 && depth < 10 ? 14 : row.everyTicks;
}

export interface SurvivalOptions {
  /** Первая партия (обучение): сдвиг реже (14 тиков), первые 3 въезжающих ряда без мин. */
  tutorial?: boolean;
}

/** Правила «Выживания»: Классика + бегущее поле. Зарастания нет, таймера нет, цель — глубина. */
export function survivalRules(opts: SurvivalOptions = {}): ArenaRules {
  const row = depthRow(0);
  const r = arenaRules('classic', {
    tickMs: row.tickMs,
    mineDensity: row.mineDensity,
    regrowSpeed: 0,
    regrowIntervalSec: 0,
    hatchSec: row.hatchSec,
    maxHunters: row.maxHunters,
    waves: false,
    threats: [...row.threats],
    elements: ['wall'],
    goal: { kind: 'depth' },
    durationSec: 0,
    seedPolicy: 'perAttempt',
    scroll: { everyTicks: opts.tutorial ? 14 : row.everyTicks, warnSec: 2, milestones: [20, 50, 100], safeRows: opts.tutorial ? 3 : 0 },
  });
  return r;
}
