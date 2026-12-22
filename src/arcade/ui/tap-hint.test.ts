import { describe, expect, it } from 'vitest';
import { Arena } from '../sim/arena';
import { arenaRules } from '../sim/rules';
import { IDLE_HINT_MS, resolveCellTap, suggestCell } from './tap-hint';
import { wordCount } from './tutorial';

describe('аркада: тап по клетке и мягкая подсказка при простое', () => {
  it('тап по соседней доступной клетке задаёт направление хода', () => {
    const a = new Arena(arenaRules('classic'), 1);
    const h = a.run.head;
    expect(resolveCellTap(a, h.x + 1, h.y)).toEqual({ kind: 'move', dir: 'right' });
    expect(resolveCellTap(a, h.x, h.y - 1)).toEqual({ kind: 'move', dir: 'up' });
    expect(resolveCellTap(a, h.x, h.y + 1)).toEqual({ kind: 'move', dir: 'down' });
  });

  it('тап по недоступной клетке (дальняя, тело, стена, край) даёт blocked', () => {
    const a = new Arena(arenaRules('classic'), 1);
    const h = a.run.head;
    expect(resolveCellTap(a, h.x, 0)).toEqual({ kind: 'blocked', cell: { x: h.x, y: 0 }, reason: 'far' });
    expect(resolveCellTap(a, h.x - 1, h.y)).toEqual({ kind: 'blocked', cell: { x: h.x - 1, y: h.y }, reason: 'body' });
    expect(resolveCellTap(a, -1, h.y)).toEqual({ kind: 'blocked', cell: { x: -1, y: h.y }, reason: 'wall' });

    // Ставим стену справа от головы через layout
    const base = arenaRules('classic');
    const wallCell = h.y * base.width + (h.x + 1);
    const withWall = new Arena(base, 1, {
      w: base.width,
      h: base.height,
      wrap: true,
      walls: [wallCell],
      start: h.y * base.width + h.x,
      exit: -1,
      chests: [],
      mines: [],
    });
    const hw = withWall.run.head;
    expect(resolveCellTap(withWall, hw.x + 1, hw.y)).toEqual({
      kind: 'blocked',
      cell: { x: hw.x + 1, y: hw.y },
      reason: 'wall',
    });
  });

  it('suggestCell возвращает доступную клетку и облачко ≤4 слов; порог простоя ~5 с', () => {
    expect(IDLE_HINT_MS).toBe(5000);
    const a = new Arena(arenaRules('classic'), 1);
    const s = suggestCell(a);
    expect(s).not.toBeNull();
    expect(wordCount(s!.text)).toBeLessThanOrEqual(4);
    expect(resolveCellTap(a, s!.x, s!.y).kind).toBe('move');
  });
});
