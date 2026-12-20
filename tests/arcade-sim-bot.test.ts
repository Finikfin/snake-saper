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
const { ArenaBot, BOT_SKILLS } = await import('../src/arcade/sim/bot');

function play(skill: 0 | 1 | 2, seed: number) {
  const a = new Arena(arenaRules('classic'), seed);
  const bot = new ArenaBot(skill, seed);
  let stalled = 0;
  for (let t = 0; t < 400 && a.outcome === 'playing'; t++) {
    a.input(bot.choose(a));
    stalled = a.tick() ? 0 : stalled + 1;
    if (stalled > 50) break;
  }
  return { outcome: a.outcome, ticks: a.tickCount, maxLength: a.maxLength, log: a.log.length, stalled };
}

describe('бот аркады', () => {
  it('детерминирован по сиду', () => {
    for (const s of BOT_SKILLS) expect(play(s, 11)).toEqual(play(s, 11));
  });
  it('каждый уровень навыка доигрывает партию без зависания', () => {
    for (const s of BOT_SKILLS) for (let seed = 1; seed <= 4; seed++) {
      const r = play(s, seed);
      expect(r.stalled).toBeLessThanOrEqual(50);
      expect(r.ticks).toBeGreaterThan(0);
      expect(r.outcome).not.toBe('playing');
    }
  });
  it('мастер вырастает не короче новичка', () => {
    let novice = 0;
    let master = 0;
    for (let seed = 1; seed <= 8; seed++) {
      novice += play(0, seed).maxLength;
      master += play(2, seed).maxLength;
    }
    expect(master).toBeGreaterThan(novice);
  });
});
