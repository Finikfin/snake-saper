// События эпохи «Первичный океан» (16.5): выбор целей и состояние.
// Всё считается по игровым часам и сидируемому генератору — реплеи не ломаются (15.16).
import { config } from '../config';
import { chebyshev, idx, isSolid, neighbors4, type Board } from './board';
import type { Rng } from './rng';
import { DX, DY, type Dir } from './types';

export interface Fry {
  x: number;
  y: number;
  dir: Dir;
  left: number;
}

export interface OceanState {
  /** Пузырь-щит действует до этого момента игровых часов. */
  bubbleUntil: number;
  fry: Fry[];
  /** Путь рыбы-лоцмана и время его показа. */
  pilot: number[];
  pilotAt: number;
  pilotUntil: number;
  /** Линия угря (во время предупреждения). */
  eel: number[];
  /** Фуги, показанные вспышкой разряда, и до какого момента. */
  reveal: number[];
  revealUntil: number;
  /** Раздутые фуги и клетки их игл (активная фаза). */
  puff: number[];
  spikes: Set<number>;
  /** Клетки, навсегда отмеченные кончиками игл (бесплатная разведка). */
  marked: Set<number>;
  /** Обучение: фуга, в которую врезались, остаётся видна раздутой. */
  exposed: Set<number>;
  /** Полоса щупальца; wall — пока лежит как стена. */
  tentacle: number[];
  tentacleWall: boolean;
  /** Текущее событие — знакомство (ослабленная версия). */
  weak: boolean;
}

export function createOcean(): OceanState {
  return {
    bubbleUntil: 0, fry: [], pilot: [], pilotAt: 0, pilotUntil: 0, eel: [], reveal: [], revealUntil: 0,
    puff: [], spikes: new Set(), marked: new Set(), exposed: new Set(), tentacle: [], tentacleWall: false, weak: false,
  };
}

export const LEFT: Record<Dir, Dir> = { up: 'left', left: 'down', down: 'right', right: 'up' };
export const RIGHT: Record<Dir, Dir> = { up: 'right', right: 'down', down: 'left', left: 'up' };

const wrap = (v: number, s: number) => ((v % s) + s) % s;
/** Соседняя клетка по направлению через сквозной край. */
export const stepCell = (b: Board, i: number, d: Dir): number => {
  const s = b.size;
  return wrap(Math.floor(i / s) + DY[d], s) * s + wrap((i % s) + DX[d], s);
};

/** Угорь: ряд или столбец на расстоянии 1–3 от головы, не тот, где голова. */
export function pickEelLine(b: Board, head: number, rng: Rng): number[] {
  const S = b.size;
  const hx = head % S;
  const hy = Math.floor(head / S);
  const lines: { row: boolean; k: number }[] = [];
  for (let d = 1; d <= 3; d++) {
    for (const sg of [-1, 1]) {
      const r = wrap(hy + sg * d, S);
      const cc = wrap(hx + sg * d, S);
      if (r !== hy && !lines.some((l) => l.row && l.k === r)) lines.push({ row: true, k: r });
      if (cc !== hx && !lines.some((l) => !l.row && l.k === cc)) lines.push({ row: false, k: cc });
    }
  }
  const L = rng.pick(lines);
  const out: number[] = [];
  for (let t = 0; t < S; t++) {
    const i = L.row ? L.k * S + t : t * S + L.k;
    if (!isSolid(b.cells[i])) out.push(i);
  }
  return out;
}

/** Раздувающиеся фуги: спрятанные в квадрате 7×7 у головы (до 3), иначе две ближайшие. */
export function pickPuffMines(b: Board, head: number, max: number): number[] {
  const hidden: number[] = [];
  for (let i = 0; i < b.cells.length; i++) if (b.cells[i].mine && !b.cells[i].open) hidden.push(i);
  hidden.sort((a, c) => chebyshev(b, a, head) - chebyshev(b, c, head) || a - c);
  const near = hidden.filter((i) => chebyshev(b, i, head) <= config.ocean.puffRadius);
  return (near.length ? near : hidden).slice(0, near.length ? max : Math.min(2, max));
}

/** Клетки игл: сама фуга и её соседи по сторонам. */
export function spikeCells(b: Board, mines: number[]): Set<number> {
  const s = new Set<number>();
  for (const m of mines) {
    s.add(m);
    for (const n of neighbors4(b, m)) if (!isSolid(b.cells[n])) s.add(n);
  }
  return s;
}

/** Щупальце: полоса длиной len от случайного края вглубь, голова не ближе 3 клеток к полосе. */
export function pickTentacle(b: Board, head: number, len: number, rng: Rng): number[] {
  const S = b.size;
  const bands: number[][] = [];
  for (let k = 0; k < S; k++) {
    const variants = [
      Array.from({ length: len }, (_, t) => idx(b, k, t)), // сверху
      Array.from({ length: len }, (_, t) => idx(b, k, S - 1 - t)), // снизу
      Array.from({ length: len }, (_, t) => idx(b, t, k)), // слева
      Array.from({ length: len }, (_, t) => idx(b, S - 1 - t, k)), // справа
    ];
    for (const v of variants) {
      if (v.some((i) => isSolid(b.cells[i]))) continue;
      if (v.some((i) => chebyshev(b, i, head) < 3)) continue;
      bands.push(v);
    }
  }
  return bands.length ? rng.pick(bands) : [];
}

/**
 * Путь рыбы-лоцмана: до len клеток по сторонам через закрытые безопасные клетки, начиная
 * с направления головы. Фуги обходит, путь честный. Если рядом закрытых безопасных нет —
 * сначала ведёт к ближайшей такой по открытым клеткам.
 */
export function pilotPath(b: Board, head: number, dir: Dir, occ: Set<number>, len: number): number[] {
  const safeClosed = (i: number) => !b.cells[i].open && !b.cells[i].mine && !isSolid(b.cells[i]);
  const path: number[] = [];
  let cur = head;
  let d = dir;
  const used = new Set<number>([head]);
  const hasClosedNb = (i: number) => (['up', 'right', 'down', 'left'] as Dir[]).some((dd) => safeClosed(stepCell(b, i, dd)));
  if (!hasClosedNb(head)) {
    // Поиск в ширину по открытым клеткам к ближайшей, у которой есть закрытая безопасная соседка.
    const prev = new Map<number, number>();
    const q = [head];
    prev.set(head, -1);
    let goal = -1;
    for (let k = 0; k < q.length && goal < 0; k++) {
      for (const nd of [d, LEFT[d], RIGHT[d], LEFT[LEFT[d]]] as Dir[]) {
        const n = stepCell(b, q[k], nd);
        if (prev.has(n) || !b.cells[n].open || isSolid(b.cells[n]) || occ.has(n)) continue;
        prev.set(n, q[k]);
        if (hasClosedNb(n)) {
          goal = n;
          break;
        }
        q.push(n);
      }
    }
    if (goal < 0) return [];
    const back: number[] = [];
    for (let i = goal; i !== head && i >= 0; i = prev.get(i)!) back.push(i);
    back.reverse();
    for (const i of back) {
      path.push(i);
      used.add(i);
    }
    cur = goal;
    if (back.length >= 2) {
      const a = back[back.length - 2];
      for (const nd of ['up', 'right', 'down', 'left'] as Dir[]) if (stepCell(b, a, nd) === goal) d = nd;
    }
  }
  for (let step = 0; step < len; step++) {
    let moved = false;
    for (const nd of [d, LEFT[d], RIGHT[d]] as Dir[]) {
      const n = stepCell(b, cur, nd);
      if (used.has(n) || !safeClosed(n)) continue;
      path.push(n);
      used.add(n);
      cur = n;
      d = nd;
      moved = true;
      break;
    }
    if (!moved) break;
  }
  return path;
}
