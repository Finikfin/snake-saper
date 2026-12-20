// Проверка микроуровня: проходится ли без угадываний от стартового кармана.
// Решатель (правило одной цифры и подмножества) раз за разом находит безопасные клетки;
// голова может войти только в клетку, соседнюю по стороне с открытой.
import { closedSafeCount, isSolid, neighbors4, neighbors8, openCell, type Board } from '../core/board';
import { Game } from '../core/game';
import { solve } from '../core/solver';
import { protoDef, type ProtoLevel } from './levels';

export interface CheckResult {
  ok: boolean;
  /** Открыто кармана и каскада на старте. */
  startOpen: number;
  /** Раундов вывода до конца. */
  rounds: number;
  /** Наибольшая цифра среди безопасных клеток (для B: 3+ — одна краснота, значит нужно ≤ 3). */
  maxNumber: number;
  board: Board;
  game: Game;
}

export function checkLevel(l: ProtoLevel): CheckResult {
  const game = new Game({ mode: 'campaign', seed: 1, level: protoDef('C', l) });
  const b = game.board;
  let maxNumber = 0;
  for (const c of b.cells) if (!c.mine && !isSolid(c)) maxNumber = Math.max(maxNumber, c.number);
  const startOpen = b.cells.filter((c) => c.open && !isSolid(c)).length;
  const done = () => (l.goal.type === 'exit' ? b.cells[game.exit].open : closedSafeCount(b) === 0);
  let rounds = 0;
  while (!done() && rounds < 200) {
    rounds++;
    const { safe } = solve(b, 30);
    let progress = false;
    for (const j of safe) {
      if (b.cells[j].open) continue;
      if (!neighbors4(b, j).some((n) => b.cells[n].open && !isSolid(b.cells[n]))) continue;
      openCell(b, j);
      progress = true;
    }
    if (!progress) break;
  }
  // Для обвивания: у каждой мины есть открытые соседи, где может встать тело.
  const ok = done() && game.minesOnField === l.mines.length && b.cells.every((c, i) => !c.mine || neighbors8(b, i).some((n) => !isSolid(b.cells[n])));
  return { ok, startOpen, rounds, maxNumber, board: b, game };
}
