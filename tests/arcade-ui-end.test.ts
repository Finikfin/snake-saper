import { describe, expect, it } from 'vitest';

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
};

const { Arena } = await import('../src/arcade/sim/arena');
const { arenaRules } = await import('../src/arcade/sim/rules');
const { endInfo, timeLeftSec, formatClock } = await import('../src/arcade/ui/hud');

describe('аркада: конец и таймер', () => {
  it('отсчёт стартует с 90 с и убывает с тиками', () => {
    const a = new Arena(arenaRules('classic'), 1);
    expect(timeLeftSec(a)).toBe(90);
    expect(formatClock(90)).toBe('1:30');
    a.tickCount = 100;
    expect(timeLeftSec(a)).toBe(Math.ceil(90 - (100 * a.rules.tickMs) / 1000));
  });

  it('у режима без лимита таймера нет', () => {
    expect(timeLeftSec(new Arena(arenaRules('endless'), 1))).toBeNull();
  });

  it('длина на экране конца = длина HUD, максимум отдельно', () => {
    const a = new Arena(arenaRules('classic'), 1);
    a.maxLength = a.length + 2;
    const e = endInfo(a);
    expect(e.length).toBe(a.length);
    expect(e.best).toBe(a.length + 2);
  });

  it('причина смерти: мина, укус себя, время', () => {
    const mine = new Arena(arenaRules('classic'), 1);
    mine.mine(mine.run.world.k(mine.run.head.x, mine.run.head.y));
    mine.mine(mine.run.world.k(mine.run.head.x, mine.run.head.y));
    mine.mine(mine.run.world.k(mine.run.head.x, mine.run.head.y));
    expect(mine.outcome).toBe('dead');
    expect(endInfo(mine).reason).toBe('Подорвался на мине');

    const self = new Arena(arenaRules('classic'), 1);
    self.selfBite(0, 0);
    expect(self.outcome).toBe('dead');
    expect(endInfo(self).reason).toBe('Укусил себя');

    const t = new Arena(arenaRules('classic'), 1);
    t.input('right');
    t.input('down');
    t.tickCount = 90 * 1000;
    t.tick();
    expect(t.outcome).toBe('timeout');
    expect(endInfo(t).reason).toBe('Время вышло');
  });

  it('проигрыш показывает, сколько не хватило до цели', () => {
    const a = new Arena(arenaRules('classic'), 1);
    const target = (a.rules.goal as { target: number }).target;
    a.maxLength = target - 3;
    a.outcome = 'dead';
    expect(endInfo(a).missing).toBe(3);
    a.maxLength = target + 5;
    expect(endInfo(a).missing).toBe(1);
  });

  it('победа и режим без цели — без «не хватило»', () => {
    const w = new Arena(arenaRules('classic'), 1);
    w.outcome = 'won';
    expect(endInfo(w).missing).toBeNull();
    const e = new Arena(arenaRules('endless'), 1);
    e.outcome = 'dead';
    expect(endInfo(e).missing).toBeNull();
  });
});
