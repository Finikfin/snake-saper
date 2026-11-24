import type { Pt } from './types';

/** Максимальная длина нарисованного пути (клеток). */
export const TRAIL_MAX = 400;

const same = (a: Pt | undefined, b: Pt | undefined): boolean => !!a && !!b && a.x === b.x && a.y === b.y;

/**
 * Дотянуть путь до клетки target шагами по сторонам.
 * Путь начинается от головы (сама голова в путь не входит).
 * Шаг назад на предыдущую клетку пути стирает последнюю клетку — так рисунок «отматывается».
 * Первый шаг не может идти в шею (разворот на 180°).
 * Мутирует trail, возвращает true, если путь изменился.
 */
export function extendTrail(trail: Pt[], head: Pt, neck: Pt | undefined, target: Pt, size: number): boolean {
  const tx = Math.max(0, Math.min(size - 1, target.x));
  const ty = Math.max(0, Math.min(size - 1, target.y));
  let changed = false;
  for (let guard = 0; guard < size * 4; guard++) {
    const last = trail.length ? trail[trail.length - 1] : head;
    const dx = tx - last.x;
    const dy = ty - last.y;
    if (dx === 0 && dy === 0) break;
    const next: Pt =
      Math.abs(dx) >= Math.abs(dy)
        ? { x: last.x + Math.sign(dx), y: last.y }
        : { x: last.x, y: last.y + Math.sign(dy) };
    const prev = trail.length >= 2 ? trail[trail.length - 2] : trail.length === 1 ? head : undefined;
    if (same(next, prev)) {
      trail.pop();
      changed = true;
      continue;
    }
    if (!trail.length && same(next, neck)) break;
    if (trail.length >= TRAIL_MAX) break;
    trail.push(next);
    changed = true;
  }
  return changed;
}
