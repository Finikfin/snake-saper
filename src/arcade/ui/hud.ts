/** Чистые помощники вида аркады (без DOM): полоса «длина → цель» и выгрузка событий. */
import type { Arena } from '../sim/arena';
import type { ArenaEvent } from '../sim/metrics';

export interface LengthBar {
  length: number;
  /** Цель по длине; 0 — цели нет (бесконечный, блиц). */
  target: number;
  /** Заполнение полосы 0…1. */
  fill: number;
  /** Длина на грани смерти (следующий удар убьёт). */
  danger: boolean;
}

export function lengthBar(arena: Arena): LengthBar {
  const g = arena.rules.goal;
  const length = arena.length;
  const target = g.kind === 'length' ? g.target : 0;
  const fill = target > 0 ? Math.max(0, Math.min(1, length / target)) : Math.min(1, length / 30);
  const danger = length - Math.max(1, Math.floor(length / 2)) < arena.rules.minLength;
  return { length, target, fill, danger };
}

/** Отдать приёмнику новые события журнала с позиции `from`; вернуть новую позицию. */
export function drainArenaEvents(arena: Arena, from: number, sink: (e: ArenaEvent) => void): number {
  for (let i = from; i < arena.log.length; i++) sink(arena.log[i]);
  return arena.log.length;
}
