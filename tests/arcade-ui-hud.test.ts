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
const { lengthBar, drainArenaEvents } = await import('../src/arcade/ui/hud');
const { onArenaEvent } = await import('../src/arcade/fx');

describe('аркада: вид', () => {
  it('полоса длины: старт ниже цели, не в опасности', () => {
    const a = new Arena(arenaRules('classic'), 1);
    const b = lengthBar(a);
    expect(b.length).toBe(a.rules.startLength);
    expect(b.target).toBe(15);
    expect(b.fill).toBeGreaterThan(0);
    expect(b.fill).toBeLessThan(1);
  });

  it('у режима без цели полоса не делится на ноль', () => {
    const b = lengthBar(new Arena(arenaRules('endless'), 1));
    expect(b.target).toBe(0);
    expect(Number.isFinite(b.fill)).toBe(true);
  });

  it('каждое событие журнала уходит в fx ровно один раз', () => {
    const a = new Arena(arenaRules('classic'), 7);
    const seen: string[] = [];
    let at = 0;
    const dirs = ['right', 'down', 'left', 'up'] as const;
    for (let i = 0; i < 40 && a.outcome === 'playing'; i++) {
      a.input(dirs[Math.floor(i / 3) % 4]);
      a.tick();
      at = drainArenaEvents(a, at, (e) => seen.push(e.type));
    }
    expect(at).toBe(a.log.length);
    expect(seen).toEqual(a.log.map((e) => e.type));
    expect(drainArenaEvents(a, at, () => seen.push('лишнее'))).toBe(at);
    expect(seen).not.toContain('лишнее');
  });

  it('заглушка fx принимает событие без ошибок', () => {
    expect(() => onArenaEvent({ tick: 0, type: 'move', cell: { x: 0, y: 0 }, length: 5 })).not.toThrow();
  });
});
