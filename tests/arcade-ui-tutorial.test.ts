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
const { ArenaBot } = await import('../src/arcade/sim/bot');
const T = await import('../src/arcade/ui/tutorial');

function play(skill: 0 | 1 | 2, seed: number) {
  const { rules, layout } = T.tutorialLevel();
  const a = new Arena(rules, seed, layout);
  for (const p of a.run.snake) a.run.world.open(p.x, p.y, 1, 0);
  const bot = new ArenaBot(skill, seed);
  const tut = new T.Tutorial(rules.tickMs);
  let now = 0;
  const frames: ReturnType<typeof tut.update>[] = [];
  let doneAtSec = -1;
  while (a.outcome === 'playing' && doneAtSec < 0) {
    a.input(bot.choose(a));
    a.tick();
    now += rules.tickMs;
    const f = tut.update(a, now);
    frames.push(f);
    if (f.done) doneAtSec = now / 1000;
  }
  return { a, tut, frames, doneAtSec, rules };
}

describe('аркада: обучение «Первая минута»', () => {
  it('облачка: ≤4 слов, без повторов про мины и без «избегай»', () => {
    const all = [...T.STEPS, T.REACT].map((s) => s.text);
    for (const t of all) {
      expect(T.wordCount(t)).toBeLessThanOrEqual(4);
      expect(t.toLowerCase()).not.toContain('избега');
    }
    expect(all.filter((t) => /мин/i.test(t)).length).toBeLessThanOrEqual(2);
    expect(new Set(all).size).toBe(all.length);
    expect(T.STEPS[0].text.toLowerCase()).not.toContain('трав');
    expect(T.STEPS[0].text.toLowerCase()).toContain('голуб');
  });

  it('первый шаг — копать; шаг открывается только после факта', () => {
    const { rules, layout } = T.tutorialLevel();
    const a = new Arena(rules, 1, layout);
    const tut = new T.Tutorial(rules.tickMs);
    let f = tut.update(a, 0);
    expect(f.text).toBe(T.STEPS[0].text);
    f = tut.update(a, 5000); // время прошло, действий нет
    expect(tut.step).toBe(0);
    expect(f.text).toBe(T.STEPS[0].text);
    expect(tut.learned.has('dig0')).toBe(false);
  });

  it('медленный момент: замедление при новом шаге, потом нормальная скорость', () => {
    const { rules, layout } = T.tutorialLevel();
    const a = new Arena(rules, 1, layout);
    const tut = new T.Tutorial(rules.tickMs);
    expect(tut.update(a, 0).timeScale).toBe(T.SLOW_FACTOR);
    expect(tut.update(a, T.SLOW_MS - 1).timeScale).toBe(T.SLOW_FACTOR);
    expect(tut.update(a, T.SLOW_MS + 1).timeScale).toBe(1);
    expect(T.SLOW_MS).toBeGreaterThanOrEqual(1000);
    expect(T.SLOW_MS).toBeLessThanOrEqual(2000);
  });

  it('уровень ручной и укладывается в 60 с', () => {
    const { rules, layout } = T.tutorialLevel();
    expect(rules.durationSec).toBeLessThanOrEqual(60);
    expect(layout.mines.length).toBeGreaterThan(0);
  });

  it('новичок-бот проходит обучение ≤ 60 с (навык 1), без смерти', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = play(1, seed);
      expect(r.a.outcome, `seed ${seed}`).toBe('playing');
      expect(r.doneAtSec, `seed ${seed}`).toBeGreaterThan(0);
      expect(r.doneAtSec, `seed ${seed}`).toBeLessThanOrEqual(60);
    }
  });
});
