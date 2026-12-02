import { describe, expect, it } from 'vitest';
import { idx } from '../src/core/board';
import { Game } from '../src/core/game';
import type { ProtoVariant } from '../src/core/level';
import type { GameEvent } from '../src/core/types';
import { checkLevel } from '../src/proto/check';
import { PROTO_LEVELS, protoDef } from '../src/proto/levels';
import { addAttempt, attempts, clearStats, levelOpen, markPassed, rateSession, summary } from '../src/proto/stats';

// localStorage для node: простая память.
if (typeof globalThis.localStorage === 'undefined') {
  const m = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

const game = (v: ProtoVariant, n = 1, o: { hunger?: boolean; sense?: boolean } = {}) =>
  new Game({ mode: 'campaign', seed: 7, level: protoDef(v, PROTO_LEVELS[n - 1], o) });

/** Один тик 450 мс (update режет кадр до 250 мс). */
function tick(g: Game, n = 1): GameEvent[] {
  const out: GameEvent[] = [];
  for (let k = 0; k < n; k++) {
    g.update(250);
    g.update(200);
    out.push(...g.drainEvents());
  }
  return out;
}

describe('прототипы: микроуровни', () => {
  for (const l of PROTO_LEVELS) {
    it(`уровень ${l.n} «${l.name}» проходится без угадываний`, () => {
      const r = checkLevel(l);
      expect(r.ok).toBe(true);
      // В B красный — это «3 и больше»: безопасных клеток с 4+ быть не должно.
      expect(r.maxNumber).toBeLessThanOrEqual(3);
    });
    for (const v of ['A', 'B', 'C'] as ProtoVariant[]) {
      it(`уровень ${l.n} · ${v}: то же поле, все мины на месте, змейка 3 в открытом кармане 3×3`, () => {
        const g = game(v, l.n);
        expect(g.minesOnField).toBe(l.mines.length);
        expect(g.snake.length).toBe(3);
        const b = g.board;
        const [sx, sy] = [l.start[0] + 1, l.start[1] + 1];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -2; dx <= 0; dx++) expect(b.cells[idx(b, sx + dx, sy + dy)].open).toBe(true);
        for (const [x, y] of l.mines) expect(b.cells[idx(b, x + 1, y + 1)].mine).toBe(true);
        // Края — стены.
        for (let k = 0; k < b.size; k++) expect(b.cells[idx(b, k, 0)].terrain).toBe('wall');
      });
    }
  }
  it('уровень 3 — две мины рядом, уровень 5 — выход в противоположном углу', () => {
    const m = PROTO_LEVELS[2].mines;
    const pairs = m.filter((a) => m.some((b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1));
    expect(pairs.length).toBe(2);
    const l5 = PROTO_LEVELS[4];
    expect(l5.exit).toEqual([l5.size - 1, l5.size - 1]);
    expect(l5.start[0] < 3 && l5.start[1] < 3).toBe(true);
  });
});

describe('прототип A · Упор', () => {
  // Уровень 1: голова (3,2), справа (4,2) — безопасная «1», за ней (5,2) — мина.
  it('на старте стоит в упоре и ждёт сколько угодно', () => {
    const g = game('A');
    expect(g.stalled).toBe(true);
    g.begin();
    tick(g, 40);
    expect(g.state).toBe('playing');
    expect(g.snake.head).toEqual({ x: 3, y: 2 });
  });

  it('свайп в закрытую клетку раскапывает её сразу, следующий песок снова останавливает — не убивает', () => {
    const g = game('A');
    g.input('right');
    expect(g.snake.head).toEqual({ x: 4, y: 2 });
    expect(g.board.cells[idx(g.board, 4, 2)].open).toBe(true);
    expect(g.dug).toBe(1);
    const ev = tick(g);
    expect(g.state).toBe('playing');
    expect(g.stalled).toBe(true);
    expect(g.stallTarget).toBe(idx(g.board, 5, 2));
    expect(ev.some((e) => e.type === 'press' && e.cause === 'sand')).toBe(true);
    tick(g, 20);
    expect(g.snake.head).toEqual({ x: 4, y: 2 });
    expect(g.stallMs).toBeGreaterThan(8000);
  });

  it('по открытым клеткам плывёт сама, у стены останавливается', () => {
    const g = game('A');
    g.input('up'); // (3,1) — открыта (карман)
    expect(g.snake.head).toEqual({ x: 3, y: 1 });
    expect(g.stalled).toBe(false);
    const ev = tick(g); // выше — стена
    expect(g.state).toBe('playing');
    expect(g.stalled).toBe(true);
    expect(ev.some((e) => e.type === 'press' && e.cause === 'wall')).toBe(true);
    g.input('left'); // по карману влево — открытые клетки, змейка поплыла сама
    tick(g);
    expect(g.snake.head).toEqual({ x: 1, y: 1 });
    tick(g);
    expect(g.stalled).toBe(true); // левая стена
  });

  it('раскопал мину — смерть', () => {
    const g = game('A');
    g.input('right');
    tick(g);
    g.input('right');
    expect(g.state).toBe('gameOver');
    expect(g.deathCause).toBe('mine');
  });

  it('свайп в шею игнорируется', () => {
    const g = game('A');
    g.input('left');
    expect(g.snake.head).toEqual({ x: 3, y: 2 });
    expect(g.stalled).toBe(true);
  });

  it('врезание в тело не убивает — упор', () => {
    const g = game('A');
    // Змейка длиннее: голова (3,2), тело по карману кольцом.
    g.snake.segs = [{ x: 3, y: 2 }, { x: 3, y: 3 }, { x: 2, y: 3 }, { x: 2, y: 2 }, { x: 2, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 2 }];
    g.input('up'); // (3,1) открыта
    expect(g.snake.head).toEqual({ x: 3, y: 1 });
    g.input('left'); // (2,1) — тело
    tick(g);
    expect(g.snake.head).toEqual({ x: 3, y: 1 });
    expect(g.state).toBe('playing');
    expect(g.stalled).toBe(true);
  });

  it('+1 сегмент за 4 клетки, раскопанные головой', () => {
    const g = game('A', 4);
    // Уровень 4: голова (3,2); вниз (3,3) открыта, дальше вниз — песок без мин.
    const len = g.snake.length;
    let dug = 0;
    g.input('down');
    for (let k = 0; k < 12 && dug < 4; k++) {
      if (g.stalled) {
        const before = g.dug;
        g.input('down');
        if (g.dug > before) dug++;
      } else tick(g);
      if (g.state !== 'playing') break;
    }
    expect(g.state).toBe('playing');
    expect(dug).toBe(4);
    expect(g.snake.length).toBe(len + 1);
  });

  it('голод (настройка): после 8 с в упоре хвост тает по сегменту в 2 с, не короче 3', () => {
    const off = game('A');
    off.snake.segs.push({ x: 1, y: 3 }, { x: 1, y: 2 });
    off.begin();
    tick(off, 40);
    expect(off.snake.length).toBe(5);
    const on = game('A', 1, { hunger: true });
    on.snake.segs = [{ x: 3, y: 2 }, { x: 2, y: 2 }, { x: 1, y: 2 }, { x: 1, y: 3 }, { x: 2, y: 3 }];
    on.begin();
    tick(on, 18); // 8,1 с — ещё целая
    expect(on.snake.length).toBe(5);
    tick(on, 5); // ~10,3 с — минус один
    expect(on.snake.length).toBe(4);
    tick(on, 40);
    expect(on.snake.length).toBe(3);
  });
});

describe('прототип B · Горячо-холодно', () => {
  it('голова-сенсор: рядом с миной — событие sense, выключается настройкой', () => {
    const g = game('B');
    g.input('right');
    const ev = tick(g); // голова (4,2), справа мина
    expect(g.snake.head).toEqual({ x: 4, y: 2 });
    expect(g.senseOn).toBe(true);
    expect(ev.some((e) => e.type === 'sense')).toBe(true);
    const off = game('B', 1, { sense: false });
    off.input('right');
    expect(tick(off).some((e) => e.type === 'sense')).toBe(false);
    expect(off.senseOn).toBe(false);
  });

  it('движется непрерывно, мина — смерть', () => {
    const g = game('B');
    g.input('right');
    tick(g, 2);
    expect(g.state).toBe('gameOver');
    expect(g.deathCause).toBe('mine');
  });
});

describe('прототипы: статистика', () => {
  it('попытки, оценки, прогресс и средние', () => {
    clearStats();
    addAttempt({ session: 's1', variant: 'A', level: 1, at: 1, timeMs: 5000, result: 'mine', dug: 3, swipes: 4, stallMs: 1000 });
    addAttempt({ session: 's1', variant: 'A', level: 1, at: 2, timeMs: 9000, result: 'win', dug: 20, swipes: 9, stallMs: 3000 });
    rateSession('s1', 'fun', 4);
    rateSession('s1', 'clear', 5);
    addAttempt({ session: 's2', variant: 'A', level: 1, at: 3, timeMs: 2000, result: 'wall', dug: 1, swipes: 2, stallMs: 0 });
    const all = attempts();
    expect(all).toHaveLength(3);
    expect(all[1].fun).toBe(4);
    const [row] = summary();
    expect(row.sessions).toBe(2);
    expect(row.passRate).toBe(0.5);
    expect(row.avgWinMs).toBe(9000);
    expect(row.avgFun).toBe(4);
    expect(row.avgClear).toBe(5);
    expect(levelOpen('A', 2)).toBe(false);
    markPassed('A', 1);
    expect(levelOpen('A', 2)).toBe(true);
    expect(levelOpen('B', 2)).toBe(false);
  });
});
