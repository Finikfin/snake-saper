import { createBoard, idx, isSolid, setTerrain, type Board } from './board';
import type { Rng } from './rng';
import type { EventKind, Goal } from './types';

export type ProtoVariant = 'A' | 'B' | 'C';

/** Условие третьей звезды. */
export type Special = 'allMines' | 'noMeteorLoss' | 'noShield' | 'noMercy' | 'combo';

export const SPECIAL_TEXT: Record<Special, string> = {
  allMines: 'Обезвредить все мины',
  noMeteorLoss: 'Не потерять ни одного сегмента от событий',
  noShield: 'Не тратить щит',
  noMercy: 'Обойтись без милосердия',
  combo: 'Разогнать комбо до ×2',
};

/** Уровень кампании (15.9): ручная карта, цель, звёзды. */
export interface LevelDef {
  id: string;
  /** 0 — обучение, 1–5 — миры. */
  world: number;
  /** Номер уровня в мире, с 1. */
  index: number;
  name: string;
  goal: Goal;
  mines: number;
  tickMs: number;
  diceSec: number;
  /** Сид раскладки мин; проверяется командой npm run bake. */
  seed: number;
  /** Пул проверенных сидов: каждая попытка берёт случайный (от сида забега), чтобы поле было разным. */
  seeds?: number[];
  stars: { timeSec?: number; special: Special };
  /** Рельеф ASCII: . пол, # стена, t стена с факелом, ~ течение/лёд, ? туман, A/a B/b порталы, S старт, E выход, o точка, M мина. */
  layout: string[];
  /** Одноразовая подсказка не длиннее 6 слов. */
  hint?: string;
  /** Обучение: смерть перезапускает уровень, милосердие 2 тика, очки не в рейтинг. */
  tutorial?: boolean;
  /** Кубик выключен. */
  noDice?: boolean;
  /** Заданная последовательность событий кубика. */
  script?: EventKind[];
  /** Лжецы в пуле редких событий (5-й мир). */
  liars?: boolean;
  meteors?: number;
  /** Подсвечивать безопасную клетку, если 4 с нет нажатий (обучение «Цифры»). */
  idleHint?: boolean;
  /** Показывать призрачную змейку, объезжающую подсвеченную мину. */
  ghost?: boolean;
  /** Стартовая длина змейки, если отличается от обычной (уроки). */
  startLength?: number;
  /** Мир света (15.18), если отличается от world (поле дня). */
  lightWorld?: number;
  /** Эпоха 1 «Первичный океан»: фуги, события океана, палитра песка и воды. */
  ocean?: boolean;
  /** События кубика океана на этом уровне (растущий кубик). */
  events?: EventKind[];
  /** Новое событие уровня: первый бросок через 8 с, при знакомстве — ослабленное. */
  newEvent?: EventKind;
  /** Помощь (16.3): бирюзовые кольца безопасных клеток и иглы над точной фугой. */
  help?: 'always' | 'idle' | 'off';
  /** Обучение 16.8: смерти нет — отскок назад и ожидание свайпа. */
  bounce?: boolean;
  /** Обучение на практике: при ударе змейка останавливается, мигает и ждёт свайпа (вместо смерти). */
  mercy?: boolean;
  /** Первое появление каждого события на уровне — ослабленное (учим на практике). */
  softEvents?: boolean;
  /** Обучение: огоньки-планктон появляются по одному, каждый даёт +1 сегмент. */
  seqWaypoints?: boolean;
  /** Прототип ядра: A — упор у песка, B — горячо-холодно без цифр, C — текущее ядро. */
  proto?: ProtoVariant;
  /** Прототип A: голод — после 8 с в упоре хвост тает. */
  protoHunger?: boolean;
  /** Прототип B: голова-сенсор пульсирует рядом с миной. */
  protoSense?: boolean;
}

/** Разобранная карта. */
export interface MapSpec {
  base: Board;
  start: number;
  exit: number;
  waypoints: number[];
  fixedMines: number[];
  /** Стены с факелами (мир «Средневековье»). */
  torches: number[];
}

/** Карта из ASCII. Поле квадратное: короткие строки дополняются полом. */
export function parseLayout(layout: string[]): MapSpec {
  const size = Math.max(layout.length, ...layout.map((r) => r.length));
  const b = createBoard(size);
  let start = -1;
  let exit = -1;
  const waypoints: number[] = [];
  const fixedMines: number[] = [];
  const torches: number[] = [];
  const portals: Record<string, number> = {};
  for (let y = 0; y < size; y++) {
    const row = layout[y] ?? '';
    for (let x = 0; x < size; x++) {
      const ch = row[x] ?? '.';
      const i = idx(b, x, y);
      switch (ch) {
        case '#':
          setTerrain(b, i, 'wall');
          break;
        case 't':
          setTerrain(b, i, 'wall');
          torches.push(i);
          break;
        case '~':
          setTerrain(b, i, 'ice');
          break;
        case '?':
          setTerrain(b, i, 'fog');
          break;
        case 'S':
          start = i;
          break;
        case 'E':
          exit = i;
          break;
        case 'o':
          waypoints.push(i);
          break;
        case 'M':
          fixedMines.push(i);
          break;
        default:
          if (/[A-Za-z]/.test(ch)) portals[ch] = i;
      }
    }
  }
  for (const [k, i] of Object.entries(portals)) {
    if (k !== k.toUpperCase()) continue;
    const j = portals[k.toLowerCase()];
    if (j === undefined) continue;
    setTerrain(b, i, 'portal', j);
    setTerrain(b, j, 'portal', i);
  }
  if (start < 0) start = idx(b, size >> 1, size >> 1);
  return { base: b, start, exit, waypoints, fixedMines, torches };
}

export interface ProcFeatures {
  walls?: number;
  /** Сколько стен получат факелы. */
  torches?: number;
  ice?: number;
  fog?: number;
  portals?: number;
}

/**
 * Процедурная карта: короткие стены-отрезки, пятна льда и тумана, пары порталов.
 * Старт — центр, вокруг него и слева (под телом) рельефа нет.
 */
export function proceduralMap(size: number, rng: Rng, f: ProcFeatures, startLength = 5): MapSpec {
  const b = createBoard(size);
  const c = size >> 1;
  const start = idx(b, c, c);
  const keep = new Set<number>();
  for (let y = c - 2; y <= c + 2; y++) for (let x = c - startLength - 1; x <= c + 2; x++) keep.add(idx(b, x, y));
  const free = (i: number) => !keep.has(i) && b.cells[i].terrain === 'floor';
  for (let w = 0; w < (f.walls ?? 0); w++) {
    const len = 2 + rng.int(4);
    const horiz = rng.next() < 0.5;
    let x = rng.int(size);
    let y = rng.int(size);
    for (let k = 0; k < len; k++) {
      const i = idx(b, x, y);
      if (free(i)) setTerrain(b, i, 'wall');
      if (horiz) x++;
      else y++;
    }
  }
  const blob = (t: 'ice' | 'fog', n: number) => {
    for (let k = 0; k < n; k++) {
      const x0 = rng.int(size);
      const y0 = rng.int(size);
      const r = 1 + rng.int(2);
      for (let y = y0 - r; y <= y0 + r; y++)
        for (let x = x0 - r; x <= x0 + r; x++) {
          const i = idx(b, x, y);
          if (free(i) && rng.next() < 0.75) setTerrain(b, i, t);
        }
    }
  };
  blob('ice', f.ice ?? 0);
  blob('fog', f.fog ?? 0);
  for (let p = 0; p < (f.portals ?? 0); p++) {
    const pick = () => {
      for (let g = 0; g < 200; g++) {
        const i = rng.int(size * size);
        if (free(i) && !isSolid(b.cells[i])) return i;
      }
      return -1;
    };
    const a = pick();
    const z = pick();
    if (a >= 0 && z >= 0 && a !== z) {
      setTerrain(b, a, 'portal', z);
      setTerrain(b, z, 'portal', a);
    }
  }
  const torches: number[] = [];
  if (f.torches) {
    const walls: number[] = [];
    for (let i = 0; i < b.cells.length; i++) if (b.cells[i].terrain === 'wall') walls.push(i);
    rng.shuffle(walls);
    torches.push(...walls.slice(0, f.torches));
  }
  return { base: b, start, exit: -1, waypoints: [], fixedMines: [], torches };
}

/** Пустая карта без рельефа. */
export function openMap(size: number): MapSpec {
  const b = createBoard(size);
  return { base: b, start: idx(b, size >> 1, size >> 1), exit: -1, waypoints: [], fixedMines: [], torches: [] };
}
