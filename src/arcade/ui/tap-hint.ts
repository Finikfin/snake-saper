import type { Dir } from '../../evo/run';
import type { Arena } from '../sim/arena';

export const IDLE_HINT_MS = 5000;
export const TAP_REJECT_MS = 750;
export const TAP_HINT_MS = 2400;

export type TapResult =
  | { kind: 'move'; dir: Dir }
  | { kind: 'blocked'; cell: { x: number; y: number }; reason: 'wall' | 'body' | 'far' };

export interface SoftSuggestion {
  x: number;
  y: number;
  text: string;
}

const OPP: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const DELTA: Record<Dir, readonly [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

function isBodyCell(arena: Arena, x: number, y: number): boolean {
  const snake = arena.run.snake;
  // Хвост освободится на следующем шаге, если змейка не растёт; но для безопасности считаем тело кроме последнего сегмента.
  for (let i = 0; i < snake.length - 1; i++) {
    if (snake[i].x === x && snake[i].y === y) return true;
  }
  return false;
}

/** Определяет реакцию на тап по клетке (gx, gy): ход в соседнюю доступную клетку или отказ на недоступной. */
export function resolveCellTap(arena: Arena, gx: number, gy: number): TapResult {
  const { width: w, height: h } = arena.rules;
  const world = arena.run.world;
  if (gx < 0 || gx >= w || gy < 0 || gy >= h) {
    return { kind: 'blocked', cell: { x: gx, y: gy }, reason: 'wall' };
  }
  const head = arena.run.head;
  const dx = gx - head.x;
  const dy = gy - head.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) {
    return { kind: 'blocked', cell: { x: gx, y: gy }, reason: world.isWall(gx, gy) ? 'wall' : 'far' };
  }
  const dir: Dir = dx === 1 ? 'right' : dx === -1 ? 'left' : dy === 1 ? 'down' : 'up';
  if (world.isWall(gx, gy)) {
    return { kind: 'blocked', cell: { x: gx, y: gy }, reason: 'wall' };
  }
  if (dir === OPP[arena.run.dir] && arena.run.snake.length > 1) {
    if (arena.run.stuck()) return { kind: 'move', dir };
    return { kind: 'blocked', cell: { x: gx, y: gy }, reason: 'body' };
  }
  if (isBodyCell(arena, gx, gy)) {
    return { kind: 'blocked', cell: { x: gx, y: gy }, reason: 'body' };
  }
  return { kind: 'move', dir };
}

/** Подбирает мягкую подсказку и соседнюю доступную клетку после простоя или тапа по стене. */
export function suggestCell(arena: Arena): SoftSuggestion | null {
  const { width: w, height: h, scroll } = arena.rules;
  const run = arena.run;
  const head = run.head;
  const mod = (v: number, n: number) => ((v % n) + n) % n;

  if (run.stuck() && run.snake.length > 1) {
    const [dx, dy] = DELTA[OPP[run.dir]];
    const nx = scroll ? head.x + dx : mod(head.x + dx, w);
    const ny = scroll ? head.y + dy : mod(head.y + dy, h);
    return { x: nx, y: ny, text: 'Свайп назад — разворот' };
  }

  const order: Dir[] = [run.dir, 'right', 'down', 'up', 'left'];
  const seen = new Set<Dir>();
  const berries = run.level?.alt?.berries;
  let fallback: { x: number; y: number } | null = null;

  for (const d of order) {
    if (seen.has(d)) continue;
    seen.add(d);
    if (d === OPP[run.dir] && run.snake.length > 1) continue;
    const [dx, dy] = DELTA[d];
    const nx = head.x + dx;
    const ny = head.y + dy;
    if (scroll && (nx < 0 || nx >= w || ny < 0 || ny >= h)) continue;
    const cx = mod(nx, w);
    const cy = mod(ny, h);
    if (run.world.isWall(cx, cy) || isBodyCell(arena, cx, cy)) continue;
    if (berries?.has(run.world.k(cx, cy))) {
      return { x: cx, y: cy, text: 'Свайп или тап рядом' };
    }
    if (!fallback) fallback = { x: cx, y: cy };
  }

  return fallback ? { x: fallback.x, y: fallback.y, text: 'Свайп или тап рядом' } : null;
}
