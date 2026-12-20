import { chebyshev, isSolid, neighbors4, type Board } from './board';
import type { Rng } from './rng';

/**
 * Свет миров (15.18). Свет только рисуется и не влияет на правила, но его состояние
 * (погашенные факелы, разлетевшиеся светлячки) считается здесь — по игровому времени
 * и отдельному сидируемому генератору, поэтому реплеи совпадают.
 */

/** 1 Цифровой, 2 Средневековье, 3 Лес светлячков, 4 Подводный, 5 Космос, 6 Лава. */
export type LightWorld = 1 | 2 | 3 | 4 | 5 | 6;

export interface Torch {
  /** Клетка стены с факелом. */
  wall: number;
  /** До какого момента игровых часов факел погашен. */
  outUntil: number;
}

export interface Firefly {
  /** Клетка, где светлячок сидит. */
  home: number;
  /** Откуда летит (для анимации перелёта). */
  from: number;
  /** Когда вспугнут (игровые часы); сядет через scatterMs. */
  scatterAt: number;
}

export interface LightState {
  world: LightWorld;
  torches: Torch[];
  fireflies: Firefly[];
  /** Трещины лавы — рёбра между клетками: клетка * 2 + (0 — правое ребро, 1 — нижнее). */
  lava: number[];
  /** Клетки, которых касается лава (мины в них подсвечены). */
  lavaCells: Set<number>;
  /** Параметры медуз: траектории — функции времени, состояние не нужно. */
  jelly: { ax: number; ay: number; fx: number; fy: number; px: number; py: number }[];
}

export const LIGHT = {
  torchOutMs: 10000,
  scatterMs: 3000,
  scatterRadius: 2,
  starPeriodMs: 40000,
};

export function createLight(world: LightWorld, b: Board, torches: number[], rng: Rng): LightState {
  const st: LightState = { world, torches: torches.map((wall) => ({ wall, outUntil: 0 })), fireflies: [], lava: [], lavaCells: new Set(), jelly: [] };
  const S = b.size;
  if (world === 4) {
    const n = 2 + rng.int(3);
    for (let k = 0; k < n; k++) {
      st.jelly.push({
        ax: S * (0.25 + rng.next() * 0.2),
        ay: S * (0.25 + rng.next() * 0.2),
        fx: 0.00009 + rng.next() * 0.00012,
        fy: 0.00007 + rng.next() * 0.00012,
        px: rng.next() * Math.PI * 2,
        py: rng.next() * Math.PI * 2,
      });
    }
  }
  if (world === 6) {
    // Короткие цепочки трещин между клетками пола.
    const chains = Math.round(S * 0.9);
    for (let c = 0; c < chains; c++) {
      let i = rng.int(S * S);
      for (let k = 0; k < 2 + rng.int(4); k++) {
        const x = i % S;
        const y = Math.floor(i / S);
        const horiz = rng.next() < 0.5;
        const j = horiz ? (x < S - 1 ? i + 1 : -1) : y < S - 1 ? i + S : -1;
        if (j >= 0 && !isSolid(b.cells[i]) && !isSolid(b.cells[j])) {
          const e = i * 2 + (horiz ? 0 : 1);
          if (!st.lava.includes(e)) st.lava.push(e);
          st.lavaCells.add(i);
          st.lavaCells.add(j);
        }
        i = j >= 0 ? j : rng.int(S * S);
      }
    }
  }
  return st;
}

/** Сколько светлячков на поле: чем больше открыто, тем больше и тем светлее. */
function fireflyTarget(b: Board): number {
  let open = 0;
  for (const c of b.cells) if (c.open && !isSolid(c)) open++;
  return Math.min(26, 2 + Math.floor(open / 9));
}

function randomOpen(b: Board, rng: Rng, away: number, minDist: number, maxDist = Infinity): number {
  const cands: number[] = [];
  const far: number[] = [];
  for (let i = 0; i < b.cells.length; i++) {
    const c = b.cells[i];
    if (!c.open || isSolid(c)) continue;
    const d = chebyshev(b, i, away);
    if (d <= minDist) continue;
    if (d <= maxDist) cands.push(i);
    else far.push(i);
  }
  if (cands.length) return rng.pick(cands);
  return far.length ? rng.pick(far) : -1;
}

/** Шаг света после хода змейки (по игровым часам). */
export function updateLight(st: LightState, b: Board, head: number, tail: number, clock: number, rng: Rng): void {
  if (st.world === 2) {
    // Хвост, прошедший у факела, гасит его на 10 с.
    for (const t of st.torches) {
      if (clock >= t.outUntil && neighbors4(b, t.wall).includes(tail)) t.outUntil = clock + LIGHT.torchOutMs;
    }
  }
  if (st.world === 3) {
    const want = fireflyTarget(b);
    while (st.fireflies.length < want) {
      const i = randomOpen(b, rng, head, 2);
      if (i < 0) break;
      st.fireflies.push({ home: i, from: i, scatterAt: -1e9 });
    }
    for (const f of st.fireflies) {
      const sitting = clock - f.scatterAt >= LIGHT.scatterMs;
      // Клетку под светлячком закрыл метеор — перелетает.
      const bad = !b.cells[f.home].open;
      if ((sitting && chebyshev(b, f.home, head) <= LIGHT.scatterRadius) || bad) {
        // Садится неподалёку, чтобы свет не уходил от игрока далеко.
        const to = randomOpen(b, rng, head, LIGHT.scatterRadius + 1, 6);
        if (to >= 0) {
          f.from = f.home;
          f.home = to;
          f.scatterAt = clock;
        }
      }
    }
  }
}

/** Положение медузы в клетках (непрерывное, по игровому времени). */
export function jellyPos(st: LightState, k: number, t: number, S: number): { x: number; y: number } {
  const j = st.jelly[k];
  return {
    x: S / 2 - 0.5 + j.ax * Math.sin(t * j.fx * Math.PI * 2 + j.px),
    y: S / 2 - 0.5 + j.ay * Math.sin(t * j.fy * Math.PI * 2 + j.py),
  };
}

/** Звезда Космоса обходит поле по кругу за 40 с (за краем поля). */
export function starPos(t: number, S: number): { x: number; y: number } {
  const a = (t / LIGHT.starPeriodMs) * Math.PI * 2;
  return { x: S / 2 - 0.5 + Math.cos(a) * S * 0.78, y: S / 2 - 0.5 + Math.sin(a) * S * 0.78 };
}
