// Простой решатель для подсказок (16.3): правило одной цифры и правило подмножества.
// Только для отрисовки помощи — на логику и реплеи не влияет.
import { isSolid, neighbors8, type Board } from './board';

export interface Solved {
  /** Закрытые клетки, которые точно без фуги. */
  safe: Set<number>;
  /** Закрытые клетки, где фуга точно есть. */
  mines: Set<number>;
}

export function solve(b: Board, maxRounds = 6): Solved {
  const safe = new Set<number>();
  const mines = new Set<number>();
  // Открытые цифры с закрытыми соседями.
  const nums: { i: number; n: number; cells: number[] }[] = [];
  for (let i = 0; i < b.cells.length; i++) {
    const c = b.cells[i];
    if (!c.open || isSolid(c)) continue;
    const cells = neighbors8(b, i).filter((j) => !b.cells[j].open && !isSolid(b.cells[j]));
    if (cells.length) nums.push({ i, n: c.number, cells });
  }
  const unknownOf = (q: { n: number; cells: number[] }) => {
    const u = q.cells.filter((j) => !safe.has(j) && !mines.has(j));
    const left = q.n - q.cells.filter((j) => mines.has(j)).length;
    return { u, left };
  };
  for (let round = 0; round < maxRounds; round++) {
    let changed = false;
    // Правило одной цифры.
    for (const q of nums) {
      const { u, left } = unknownOf(q);
      if (!u.length) continue;
      if (left === 0) for (const j of u) { safe.add(j); changed = true; }
      else if (left === u.length) for (const j of u) { mines.add(j); changed = true; }
    }
    // Правило подмножества: неизвестные A ⊆ неизвестных B.
    for (const a of nums) {
      const A = unknownOf(a);
      if (!A.u.length) continue;
      const setA = new Set(A.u);
      for (const bq of nums) {
        if (bq === a) continue;
        const B = unknownOf(bq);
        if (B.u.length <= A.u.length || !A.u.every((j) => B.u.includes(j))) continue;
        const rest = B.u.filter((j) => !setA.has(j));
        const diff = B.left - A.left;
        if (diff === 0) for (const j of rest) { safe.add(j); changed = true; }
        else if (diff === rest.length) for (const j of rest) { mines.add(j); changed = true; }
      }
    }
    if (!changed) break;
  }
  return { safe, mines };
}
