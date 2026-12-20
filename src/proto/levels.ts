// Прототипы ядра: 5 микроуровней, одинаковых для вариантов A, B и C.
// Мины расставлены вручную (фиксированы), края — стены. Проходимость без угадываний
// проверяет tests/proto.test.ts решателем (правило одной цифры и подмножества) от стартового кармана.
import type { LevelDef, ProtoVariant } from '../core/level';
import type { Goal } from '../core/types';

export interface ProtoLevel {
  n: number;
  name: string;
  /** Сторона поля без стен. */
  size: number;
  goal: Goal;
  goalText: string;
  /** Голова змейки (x, y) внутри поля, с 0. Карман 3×3 — голова в его правом столбце. */
  start: [number, number];
  exit?: [number, number];
  mines: [number, number][];
}

export const PROTO_LEVELS: ProtoLevel[] = [
  // Раскладки подобраны scripts/gen-proto.ts и проверены решателем; координаты (x, y) — внутри поля без стен.
  { n: 1, name: 'Первая грядка', size: 6, goal: { type: 'clear' }, goalText: 'Раскопай всё безопасное', start: [2, 1], mines: [[4, 4], [4, 1]] },
  { n: 2, name: 'Четыре камня', size: 7, goal: { type: 'clear' }, goalText: 'Раскопай всё безопасное', start: [2, 1], mines: [[4, 0], [6, 0], [4, 3], [3, 5]] },
  { n: 3, name: 'Парочка', size: 7, goal: { type: 'defuse', count: 1 }, goalText: 'Обезвредь мину обвиванием', start: [2, 1], mines: [[1, 5], [4, 0], [4, 1], [5, 3], [4, 5]] },
  { n: 4, name: 'Поле пошире', size: 8, goal: { type: 'clear' }, goalText: 'Раскопай всё безопасное', start: [2, 1], mines: [[7, 1], [1, 5], [4, 0], [4, 3], [0, 5], [3, 6], [6, 6]] },
  { n: 5, name: 'К выходу', size: 9, goal: { type: 'exit' }, goalText: 'Доплыви до выхода', start: [2, 1], exit: [8, 8], mines: [[1, 8], [8, 6], [4, 0], [8, 2], [4, 5], [6, 8], [6, 7], [6, 2], [4, 3], [1, 4]] },
];

export const VARIANTS: { id: ProtoVariant; title: string; rule: string }[] = [
  { id: 'A', title: 'A · Упор', rule: 'Змейка плывёт сама, а в песок копает только туда, куда ты скажешь.' },
  { id: 'B', title: 'B · Горячо-холодно', rule: 'Чем краснее клетка, тем больше мин рядом.' },
  { id: 'C', title: 'C · Как сейчас', rule: 'Текущие правила: цифры показывают, сколько мин вокруг.' },
];

/** ASCII-карта уровня: стены по краю, S — голова, E — выход, M — мины. */
export function protoLayout(l: ProtoLevel): string[] {
  const W = l.size + 2;
  const rows: string[][] = Array.from({ length: W }, (_, y) => Array.from({ length: W }, (_, x) => (x === 0 || y === 0 || x === W - 1 || y === W - 1 ? '#' : '.')));
  for (const [x, y] of l.mines) rows[y + 1][x + 1] = 'M';
  rows[l.start[1] + 1][l.start[0] + 1] = 'S';
  if (l.exit) rows[l.exit[1] + 1][l.exit[0] + 1] = 'E';
  return rows.map((r) => r.join(''));
}

export interface ProtoOpts {
  hunger?: boolean;
  sense?: boolean;
}

export function protoDef(v: ProtoVariant, l: ProtoLevel, o: ProtoOpts = {}): LevelDef {
  return {
    id: `proto-${v}-${l.n}`,
    world: 0,
    index: l.n,
    name: l.name,
    goal: l.goal,
    mines: l.mines.length,
    tickMs: 450,
    diceSec: 999,
    seed: 1,
    stars: { special: 'allMines' },
    layout: protoLayout(l),
    noDice: true,
    startLength: 3,
    proto: v,
    protoHunger: v === 'A' && !!o.hunger,
    protoSense: v === 'B' && o.sense !== false,
  };
}
