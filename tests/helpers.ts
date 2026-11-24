import { computeNumbers, createBoard, isSolid, setTerrain, type Board } from '../src/core/board';
import { Game } from '../src/core/game';
import { Snake } from '../src/core/snake';
import type { Dir, Pt } from '../src/core/types';

/**
 * Поле из строк: '*' — закрытая мина, '+' — закрытая пустая, '.' — открытая пустая,
 * '#' — стена, '~' — лёд (открытый), '?' — туман (открытый), A/a, B/b — порталы.
 */
export function boardFrom(rows: string[]): Board {
  const size = rows.length;
  const b = createBoard(size);
  const portals: Record<string, number> = {};
  rows.forEach((row, y) => {
    for (let x = 0; x < size; x++) {
      const ch = row[x];
      const i = y * size + x;
      const c = b.cells[i];
      c.mine = ch === '*';
      c.open = ch === '.' || ch === '~' || ch === '?';
      if (ch === '#') setTerrain(b, i, 'wall');
      if (ch === '~') c.terrain = 'ice';
      if (ch === '?') c.terrain = 'fog';
      if (/[AaBb]/.test(ch)) portals[ch] = i;
    }
  });
  for (const k of ['A', 'B']) {
    const a = portals[k];
    const z = portals[k.toLowerCase()];
    if (a !== undefined && z !== undefined) {
      setTerrain(b, a, 'portal', z);
      setTerrain(b, z, 'portal', a);
    }
  }
  computeNumbers(b);
  return b;
}

/** Игра с заданным полем и змейкой, сразу в состоянии playing, без кубика. */
export function gameWith(rows: string[], segs: Pt[], dir: Dir, mode: 'campaign' | 'zen' | 'chaos' = 'zen'): Game {
  const g = new Game({ mode, seed: 1 });
  g.board = boardFrom(rows);
  g.minesOnField = g.board.cells.filter((c) => c.mine).length;
  g.snake = new Snake(segs, dir);
  g.prevSegs = segs.map((p) => ({ ...p }));
  g.state = 'playing';
  g.goal = { type: 'clear' };
  g.dice = null;
  g.acc = 0;
  g.drainEvents();
  return g;
}

export function checkInvariants(g: Game): void {
  const b = g.board;
  for (let i = 0; i < b.cells.length; i++) {
    const c = b.cells[i];
    if (c.open && c.mine) throw new Error(`open mine at ${i}`);
    if (isSolid(c) && c.mine) throw new Error(`mine in wall at ${i}`);
  }
  for (const p of g.snake.segs) {
    const c = b.cells[p.y * b.size + p.x];
    if (!c.open) throw new Error(`segment on closed cell ${p.x},${p.y}`);
    if (isSolid(c)) throw new Error(`segment in wall ${p.x},${p.y}`);
  }
  const copy = b.cells.map((c) => c.number);
  computeNumbers(b);
  b.cells.forEach((c, i) => {
    if (c.open && c.number !== copy[i]) throw new Error(`wrong number at ${i}`);
  });
}

/** Продвинуть игру на ms реального времени кадрами по 50 мс. */
export function advance(g: Game, ms: number): void {
  for (let t = 0; t < ms; t += 50) g.update(Math.min(50, ms - t));
}
