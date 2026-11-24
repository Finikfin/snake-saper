import { describe, expect, it } from 'vitest';
import {
  chebyshev,
  countMines,
  createBoard,
  flood,
  generateBoard,
  isConnected,
  moveTarget,
  neighbors4,
  neighbors8,
  openCell,
  square,
} from '../src/core/board';
import { closedAreas, defuseAreas, isPassable, mineGroups } from '../src/core/defuse';
import { Rng } from '../src/core/rng';
import { config, levelParams } from '../src/config';
import { boardFrom } from './helpers';

describe('rng', () => {
  it('детерминирован по сиду', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });
});

describe('сквозные края (15.3)', () => {
  it('змейка проходит сквозь край, но цифры считают только мины внутри поля', () => {
    const b = boardFrom(['....*', '.....', '.....', '.....', '.....']);
    expect(neighbors8(b, 0).length).toBe(3);
    expect(neighbors8(b, 0)).not.toContain(4);
    expect(b.cells[0].number).toBe(0); // мина в (4,0) по ту сторону края не считается
    expect(neighbors4(b, 0)).toEqual(expect.arrayContaining([1, 5]));
    expect(neighbors4(b, 0).length).toBe(2);
    // Движение через край работает.
    expect(moveTarget(b, 0, 'left')).toBe(4);
    expect(chebyshev(b, 0, 4)).toBe(1);
  });
});

describe('генерация (15.6)', () => {
  it('10 000 полей: стартовая зона без мин, все поля проходимы', () => {
    let gens = 0;
    for (let seed = 1; gens < 10000; seed++) {
      const level = 1 + (seed % 6);
      const p = levelParams(level);
      const base = createBoard(p.size);
      const c = Math.floor(p.size / 2);
      const center = c * p.size + c;
      const safe = new Set(square(base, center, 1));
      const g = generateBoard({ base, mines: p.mines, safe, from: center, maxAttempts: 100, check: isPassable }, new Rng(seed));
      gens++;
      for (const i of safe) expect(g.board.cells[i].mine).toBe(false);
      expect(countMines(g.board)).toBe(g.mines);
      if (!isPassable(g.board, center)) throw new Error('непроходимое поле, сид ' + seed);
      for (const grp of mineGroups(g.board)) expect(grp.length).toBeLessThanOrEqual(config.board.maxMineGroup);
    }
  }, 60000);

  it('кучка мин: не больше 3 и в квадрате 2×2, иначе поле непроходимо', () => {
    const row3 = boardFrom(['........', '.***....', '........', '........', '........', '........', '........', '........']);
    expect(isPassable(row3, 4 * 8 + 4)).toBe(false);
    const l3 = boardFrom(['........', '.**.....', '.*......', '........', '........', '........', '........', '........']);
    expect(isPassable(l3, 4 * 8 + 4)).toBe(true);
    const four = boardFrom(['........', '.**.....', '.**.....', '........', '........', '........', '........', '........']);
    expect(isPassable(four, 4 * 8 + 4)).toBe(false);
  });

  it('мины по диагонали — одна кучка; вокруг кучки нужно свободное кольцо', () => {
    // Мина с соседками по двум диагоналям: окружить её в одиночку нельзя — раньше такое пропускалось.
    const cross = boardFrom(['........', '...*....', '..*.....', '.*......', '........', '........', '........', '........']);
    expect(isPassable(cross, 6 * 8 + 6)).toBe(false);
    // Диагональная пара — одна кучка 2×2 со свободным кольцом: проходимо.
    const pair = boardFrom(['........', '.*......', '..*.....', '........', '........', '........', '........', '........']);
    expect(isPassable(pair, 6 * 8 + 6)).toBe(true);
    // Новички: пара бок о бок можно, касание только углом — нельзя.
    const side = boardFrom(['........', '.**.....', '........', '........', '........', '........', '........', '........']);
    side.noDiagonal = true;
    pair.noDiagonal = true;
    expect(isPassable(side, 6 * 8 + 6)).toBe(true);
    expect(isPassable(pair, 6 * 8 + 6)).toBe(false);
    // Две мины через клетку по диагонали — разные кучки, общая клетка колец свободна: проходимо.
    const near = boardFrom(['........', '.*......', '........', '...*....', '........', '........', '........', '........']);
    expect(isPassable(near, 6 * 8 + 6)).toBe(true);
  });

  it('стены разрывают связность, порталы её восстанавливают', () => {
    const rows = ['..#..', '..#..', '..#..', '..#..', '..#..'];
    // Тор: через край слева-справа поле всё равно связно.
    expect(isConnected(boardFrom(rows), 0)).toBe(true);
    const closed = ['.#.#.', '.#.#.', '.#.#.', '.#.#.', '.#.#.'];
    expect(isConnected(boardFrom(closed), 0)).toBe(false);
    const withPortal = ['A#a#.', '.#.#.', '.#.#.', '.#.#.', '.#.#.'];
    const b = boardFrom(withPortal);
    // Портал из колонки 0 выводит в колонку 2, колонка 4 соседняя с 0 через край.
    expect(isConnected(b, 5)).toBe(true);
    // Из (0,1) вверх в портал A (0,0) → выход из a (2,0) вверх → (2,4) через край.
    expect(moveTarget(b, 5, 'up')).toBe(22);
  });
});

describe('каскад', () => {
  it('ограничен глубиной и не проходит сквозь стены', () => {
    const b = createBoard(12);
    const opened = openCell(b, 6 * 12 + 6);
    const depth = config.board.cascadeDepth;
    expect(opened.length).toBe((2 * depth + 1) ** 2);
    const w = boardFrom(['++++++', '++++++', '######', '++++++', '++++++', '++++++']);
    // Ряд стен отделяет верх от низа: каскад не проходит ни сквозь стены, ни через край.
    w.cells[4 * 6 + 2].open = true;
    flood(w, [4 * 6 + 2], 99);
    expect(w.cells[3 * 6].open).toBe(true);
    expect(w.cells[0].open).toBe(false);
    expect(w.cells[12].terrain).toBe('wall');
  });
});

describe('окружение областей (15.2)', () => {
  it('область из двух мин окружается целиком, стены считаются границей', () => {
    const rows = ['######', '.**...', '......', '......', '......', '......'];
    const b = boardFrom(rows);
    // Тело: слева, снизу и справа от пары.
    const occ = new Set([6 * 1 + 0, 6 * 2 + 1, 6 * 2 + 2, 6 * 1 + 3]);
    const res = defuseAreas(b, occ);
    expect(res.length).toBe(1);
    expect(res[0].mines.length).toBe(2);
    expect(b.cells[7].open && b.cells[8].open).toBe(true);
    expect(countMines(b)).toBe(0);
  });

  it('незамкнутая граница не срабатывает; область больше 12 не проверяется', () => {
    const b = boardFrom(['######', '.**...', '......', '......', '......', '......']);
    expect(defuseAreas(b, new Set([6, 13, 14])).length).toBe(0);
    const big = boardFrom(['++++++', '++++++', '++++++', '......', '......', '......']);
    // Край поля — граница: мина в углу окружается двумя клетками тела.
    const corner = boardFrom(['*.....', '......', '......', '......', '......', '......']);
    expect(defuseAreas(corner, new Set([1, 6])).length).toBe(1);
    expect(closedAreas(big, new Set()).length).toBe(0);
  });
});
