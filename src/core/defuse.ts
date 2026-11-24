import { config } from '../config';
import { computeNumbers, flood, isConnected, isSolid, neighbors4, neighbors8, recomputeAround, type Board, type Opened } from './board';

/** Закрытая область: связная по сторонам группа закрытых клеток (15.2). */
export interface Area {
  cells: number[];
  /** Соседи области по сторонам снаружи неё. */
  border: number[];
  /** Сколько клеток границы не занято телом и не стена. */
  missing: number;
  /** Сколько клеток границы занято змейкой. */
  bySnake: number;
}

/**
 * Все закрытые области до maxSize клеток с состоянием их границы.
 * Граница засчитывается, если в ней тело змейки, стена или портал.
 */
export function closedAreas(b: Board, occ: Set<number>, maxSize = config.board.maxArea): Area[] {
  const n = b.cells.length;
  const seen = new Uint8Array(n);
  const out: Area[] = [];
  for (let i = 0; i < n; i++) {
    if (seen[i] || b.cells[i].open) continue;
    // Компонента закрытых клеток.
    const cells: number[] = [i];
    seen[i] = 1;
    for (let q = 0; q < cells.length; q++) {
      for (const nb of neighbors4(b, cells[q])) {
        if (!seen[nb] && !b.cells[nb].open) {
          seen[nb] = 1;
          cells.push(nb);
        }
      }
    }
    if (cells.length > maxSize) continue;
    const inArea = new Set(cells);
    const border: number[] = [];
    for (const c of cells) for (const nb of neighbors4(b, c)) if (!inArea.has(nb) && !border.includes(nb)) border.push(nb);
    let missing = 0;
    let bySnake = 0;
    for (const nb of border) {
      if (occ.has(nb)) bySnake++;
      else if (!isSolid(b.cells[nb])) missing++;
    }
    cells.sort((a, c) => a - c);
    out.push({ cells, border, missing, bySnake });
  }
  return out;
}

export interface AreaResult {
  cells: number[];
  mines: number[];
  /** Безопасные клетки, вскрытые окружением. */
  safe: number[];
  /** Клетки, открытые следом каскадом. */
  opened: Opened[];
  /** Клетки, у которых изменилась цифра. */
  changed: number[];
}

/**
 * Вскрыть все окружённые области (сверху вниз и слева направо по первой клетке):
 * мины удаляются, клетки открываются, цифры пересчитываются, от нулей идёт каскад.
 * Укорачивание и очки применяет вызывающий код.
 */
export function defuseAreas(b: Board, occ: Set<number>): AreaResult[] {
  const areas = closedAreas(b, occ).filter((a) => a.missing === 0 && a.bySnake > 0);
  areas.sort((a, c) => a.cells[0] - c.cells[0]);
  const results: AreaResult[] = [];
  for (const a of areas) {
    const mines: number[] = [];
    const safe: number[] = [];
    const changed = new Set<number>();
    for (const i of a.cells) {
      const c = b.cells[i];
      if (c.mine) {
        c.mine = false;
        mines.push(i);
      } else safe.push(i);
      c.open = true;
      c.flag = false;
    }
    for (const m of mines) for (const ch of recomputeAround(b, m)) changed.add(ch);
    const opened = flood(b, [...a.cells, ...changed]);
    results.push({ cells: a.cells, mines, safe, opened, changed: [...changed] });
  }
  return results;
}

/** Очки за мины в области: 150 × уровень × m × (1 + 0,5 × (m − 1)). */
export function areaMinePoints(mines: number, level: number): number {
  if (mines <= 0) return 0;
  return config.score.mineDefuse * level * mines * (1 + 0.5 * (mines - 1));
}

/** Убрать мину: mine = false, open = true, пересчитать цифры вокруг. */
export function removeMine(b: Board, i: number): number[] {
  const c = b.cells[i];
  c.mine = false;
  c.open = true;
  c.flag = false;
  return recomputeAround(b, i);
}

/** Связные по сторонам группы мин. */
export function mineGroups(b: Board): number[][] {
  const n = b.cells.length;
  const seen = new Uint8Array(n);
  const groups: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (seen[i] || !b.cells[i].mine) continue;
    const g = [i];
    seen[i] = 1;
    for (let q = 0; q < g.length; q++) {
      for (const nb of neighbors4(b, g[q])) {
        if (!seen[nb] && b.cells[nb].mine) {
          seen[nb] = 1;
          g.push(nb);
        }
      }
    }
    groups.push(g);
  }
  return groups;
}

/** Кучки мин: связные в том числе по диагонали (через диагональную мину телом не проехать). */
export function mineClusters(b: Board): number[][] {
  const n = b.cells.length;
  const seen = new Uint8Array(n);
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (seen[i] || !b.cells[i].mine) continue;
    const g = [i];
    seen[i] = 1;
    for (let q = 0; q < g.length; q++) {
      for (const nb of neighbors8(b, g[q])) {
        if (!seen[nb] && b.cells[nb].mine) {
          seen[nb] = 1;
          g.push(nb);
        }
      }
    }
    out.push(g);
  }
  return out;
}

/**
 * Проходимость поля (15.6, усиленная):
 * 1) все безопасные клетки достижимы от стартовой с учётом краёв и рельефа;
 * 2) мины, касающиеся хоть по диагонали, — одна кучка: не больше maxMineGroup мин и влезает в квадрат 2×2;
 * 3) все 8 соседей кучки свободны (не мина и не портал; стены и край поля — сами граница),
 *    значит, вокруг кучки всегда есть замкнутое кольцо для тела, и оно короткое (≤ 12 клеток);
 * 4) хотя бы на одну клетку кольца можно встать.
 * Порталы ведут в достижимые клетки — это покрывает проверка связности.
 */
export function isPassable(b: Board, from: number): boolean {
  if (!isConnected(b, from)) return false;
  const S = b.size;
  for (const g of mineClusters(b)) {
    if (g.length > (b.maxCluster ?? config.board.maxMineGroup)) return false;
    const xs = g.map((i) => i % S);
    const ys = g.map((i) => Math.floor(i / S));
    if (Math.max(...xs) - Math.min(...xs) > 1 || Math.max(...ys) - Math.min(...ys) > 1) return false;
    const inG = new Set(g);
    // Для новичков кучка должна быть связна по сторонам: никаких мин, касающихся только углом.
    if (b.noDiagonal && g.length > 1) {
      const seen = new Set([g[0]]);
      for (const q of seen) for (const nb of neighbors4(b, q)) if (inG.has(nb)) seen.add(nb);
      if (seen.size !== g.length) return false;
    }
    let standable = 0;
    for (const m of g) {
      for (const nb of neighbors8(b, m)) {
        if (inG.has(nb)) continue;
        const c = b.cells[nb];
        if (c.mine || c.terrain === 'portal') return false;
        if (!isSolid(c)) standable++;
      }
    }
    if (standable === 0) return false;
  }
  return true;
}

/** Пересчёт всех цифр (после событий, меняющих мины). */
export function recomputeAll(b: Board): number[] {
  return computeNumbers(b);
}
