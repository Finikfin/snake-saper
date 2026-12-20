import { describe, expect, it } from 'vitest';
import { extendTrail } from '../src/core/trail';
import type { Pt } from '../src/core/types';
import { gameWith } from './helpers';

const open = (n: number) => '.'.repeat(n);
// Квадратное открытое поле с одной закрытой клеткой в углу, чтобы уровень не завершался.
const field = (n: number, _m = n) => Array.from({ length: n }, (_, y) => (y === n - 1 ? open(n - 1) + '+' : open(n)));

describe('трейл: рисование пути', () => {
  const head = { x: 2, y: 2 };
  const neck = { x: 1, y: 2 };

  it('дотягивает путь по сторонам до точки', () => {
    const t: Pt[] = [];
    extendTrail(t, head, neck, { x: 4, y: 3 }, 8);
    expect(t).toEqual([{ x: 3, y: 2 }, { x: 4, y: 2 }, { x: 4, y: 3 }]);
  });

  it('шаг назад по пути стирает клетки (отмена)', () => {
    const t: Pt[] = [];
    extendTrail(t, head, neck, { x: 5, y: 2 }, 8);
    expect(t.length).toBe(3);
    extendTrail(t, head, neck, { x: 3, y: 2 }, 8);
    expect(t).toEqual([{ x: 3, y: 2 }]);
    extendTrail(t, head, neck, head, 8);
    expect(t).toEqual([]);
  });

  it('первый шаг не идёт в шею', () => {
    const t: Pt[] = [];
    extendTrail(t, head, neck, { x: 0, y: 2 }, 8);
    expect(t).toEqual([]);
  });

  it('точка за краем прижимается к полю', () => {
    const t: Pt[] = [];
    extendTrail(t, head, neck, { x: 99, y: 2 }, 5);
    expect(t[t.length - 1]).toEqual({ x: 4, y: 2 });
  });
});

describe('трейл: змейка едет по пути', () => {
  const segs = [{ x: 2, y: 2 }, { x: 1, y: 2 }, { x: 0, y: 2 }];

  it('поворачивает по нарисованному пути и съедает его', () => {
    const g = gameWith(field(7), segs, 'right');
    extendTrail(g.trail, g.snake.head, g.snake.segs[1], { x: 3, y: 4 }, g.board.size);
    // Шаг по длинной оси, при равенстве — по горизонтали: вниз, вправо, вниз.
    g.tick();
    expect(g.snake.head).toEqual({ x: 2, y: 3 });
    g.tick();
    expect(g.snake.head).toEqual({ x: 3, y: 3 });
    g.tick();
    expect(g.snake.head).toEqual({ x: 3, y: 4 });
    expect(g.trail).toEqual([]);
    // Путь кончился — едет дальше прямо.
    g.tick();
    expect(g.snake.head).toEqual({ x: 3, y: 5 });
  });

  it('стрелка сбрасывает трейл', () => {
    const g = gameWith(field(7), segs, 'right');
    extendTrail(g.trail, g.snake.head, g.snake.segs[1], { x: 2, y: 5 }, g.board.size);
    g.input('up');
    expect(g.trail).toEqual([]);
    g.tick();
    expect(g.snake.head).toEqual({ x: 2, y: 1 });
  });

  it('оторванный от головы путь отбрасывается', () => {
    const g = gameWith(field(7), segs, 'right');
    g.trail.push({ x: 5, y: 5 });
    g.tick();
    expect(g.trail).toEqual([]);
    expect(g.snake.head).toEqual({ x: 3, y: 2 });
  });
});
