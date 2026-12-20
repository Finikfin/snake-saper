/**
 * Кривая открытий классики (I.1, I.2): на каждом из 30 уровней открывается ровно одно новое
 * (правило «одно новое на уровень», game-design принцип 5). Эпоха = 10 уровней.
 * Бонусы — существующие BonusKind из src/evo/run.ts. Модуль чистый.
 */
import { BONUS_TIER, type BonusKind } from '../../evo/run';

export type UnlockKind = 'bonus' | 'threat' | 'element' | 'skin';

export interface Unlock {
  level: number;
  kind: UnlockKind;
  id: string;
}

export const LEVELS_PER_EPOCH = 10;
export const MAX_LEVEL = 30;

const U = (level: number, kind: UnlockKind, id: string): Unlock => ({ level, kind, id });

/** Порядок: от простых ступеней бонусов к сильным; угрозы и элементы вплетены между ними. */
export const UNLOCKS: readonly Unlock[] = [
  // Эпоха 1: первое знакомство
  U(1, 'bonus', 'bubble'),
  U(2, 'bonus', 'slow'),
  U(3, 'threat', 'hunter'),
  U(4, 'bonus', 'diet'),
  U(5, 'element', 'valves'),
  U(6, 'bonus', 'fry'),
  U(7, 'skin', 'mint'),
  U(8, 'bonus', 'meteor'),
  U(9, 'threat', 'wave'),
  U(10, 'skin', 'amber'),
  // Эпоха 2: средние бонусы
  U(11, 'bonus', 'split'),
  U(12, 'bonus', 'scan'),
  U(13, 'threat', 'swarm'),
  U(14, 'bonus', 'pilot'),
  U(15, 'element', 'nest'),
  U(16, 'bonus', 'drill'),
  U(17, 'skin', 'coral'),
  U(18, 'bonus', 'zap'),
  U(19, 'threat', 'tide'),
  U(20, 'skin', 'violet'),
  // Эпоха 3: сильные бонусы
  U(21, 'bonus', 'wave'),
  U(22, 'element', 'blight'),
  U(23, 'bonus', 'golden'),
  U(24, 'threat', 'queen'),
  U(25, 'element', 'bush'),
  U(26, 'bonus', 'insight'),
  U(27, 'skin', 'gold'),
  U(28, 'threat', 'storm'),
  U(29, 'element', 'lava'),
  U(30, 'skin', 'crown'),
];

export function epochOf(level: number): number {
  return Math.floor((Math.max(1, level) - 1) / LEVELS_PER_EPOCH);
}

/** Что открывается именно на этом уровне. */
export function unlocksAt(level: number): Unlock[] {
  return UNLOCKS.filter((u) => u.level === level);
}

/** Всё, что открыто к уровню включительно, одного вида. */
export function unlockedIds(level: number, kind: UnlockKind): string[] {
  return UNLOCKS.filter((u) => u.level <= level && u.kind === kind).map((u) => u.id);
}

/** Бонусы только из реальных BonusKind. */
export function isBonusKind(id: string): id is BonusKind {
  return id in BONUS_TIER;
}
