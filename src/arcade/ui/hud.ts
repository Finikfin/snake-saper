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

/** Цель обучающего уровня по длине: старт 5 + ягода + ягоды из лопнувшей мины. */
export const TUTORIAL_TARGET = 8;

export function lengthBar(arena: Arena, targetOverride = 0): LengthBar {
  const g = arena.rules.goal;
  const length = arena.length;
  const target = g.kind === 'length' ? g.target : targetOverride;
  const fill = target > 0 ? Math.max(0, Math.min(1, length / target)) : Math.min(1, length / 30);
  const danger = length - Math.max(1, Math.floor(length / 2)) < arena.rules.minLength;
  return { length, target, fill, danger };
}

/** Отдать приёмнику новые события журнала с позиции `from`; вернуть новую позицию. */
export function drainArenaEvents(arena: Arena, from: number, sink: (e: ArenaEvent) => void): number {
  for (let i = from; i < arena.log.length; i++) sink(arena.log[i]);
  return arena.log.length;
}

/** Сколько секунд осталось до конца (округлено вверх); null — лимита времени нет. */
export function timeLeftSec(arena: Arena): number | null {
  const d = arena.rules.durationSec;
  if (d <= 0) return null;
  const left = d - (arena.tickCount * arena.rules.tickMs) / 1000;
  return Math.max(0, Math.ceil(left));
}

/** «1:30» из секунд. */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const CAUSE_TEXT: Record<string, string> = {
  mine: 'Подорвался на мине',
  self: 'Укусил себя',
  hunter: 'Поймал охотник',
  time: 'Время вышло',
};

export interface EndInfo {
  title: string;
  /** Длина ровно та, что показывал HUD в последнем кадре. */
  length: number;
  /** Максимум за забег, если он больше итоговой длины; иначе null. */
  best: number | null;
  /** Причина проигрыша; null — не проигрыш. */
  reason: string | null;
  /** Сколько длины не хватило до цели (по лучшей длине забега); null — не проигрыш или цели нет. */
  missing: number | null;
}

export function endInfo(arena: Arena): EndInfo {
  const length = arena.length;
  const best = arena.maxLength > length ? arena.maxLength : null;
  if (arena.outcome === 'won') return { title: 'Победа!', length, best, reason: null, missing: null };
  if (arena.outcome === 'timeout' && arena.rules.goal.kind === 'maxLength') return { title: 'Время вышло', length, best, reason: null, missing: null };
  let cause = 'time';
  if (arena.outcome === 'dead') {
    const d = [...arena.log].reverse().find((e) => e.type === 'death');
    cause = d?.cause ?? arena.run.deathCause ?? 'mine';
  }
  const g = arena.rules.goal;
  const missing = g.kind === 'length' ? Math.max(1, g.target - Math.max(arena.maxLength, length)) : null;
  return { title: 'Конец', length, best, reason: CAUSE_TEXT[cause] ?? 'Змейка погибла', missing };
}

/** Итог обучения «Первая минута»: при простое по таймеру — нейтральный заголовок и «Время вышло». */
export function tutorialEndInfo(arena: Arena, timedOut: boolean): EndInfo {
  const length = arena.length;
  if (timedOut) return { title: 'Конец', length, best: null, reason: CAUSE_TEXT.time, missing: null };
  return { title: 'Готово!', length, best: null, reason: null, missing: null };
}

/** Пробел/Enter на итоге забега берут первую кнопку, только когда плашка видна и прошла защита от случайного нажатия на бегу. */
export const CONFIRM_GUARD_MS = 450;
export function confirmKeyOk(modalShown: boolean, ageMs: number): boolean {
  return modalShown && ageMs > CONFIRM_GUARD_MS;
}
