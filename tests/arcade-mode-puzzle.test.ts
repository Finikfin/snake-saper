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
const { ARENA_PRESETS, arenaRules, seedFor } = await import('../src/arcade/sim/rules');
const { puzzleLevel, puzzleArena, playPuzzle, PUZZLE_LEVELS } = await import('../src/arcade/sim/puzzle');

describe('«Пазл»: правила', () => {
  it('пресет: часы в ходах, змейку двигает свайп, секундомера нет', () => {
    const r = ARENA_PRESETS.puzzle;
    expect(r.clock).toBe('moves');
    expect(r.tickMs).toBe(0);
    expect(r.durationSec).toBe(0);
    expect(r.seedPolicy).toBe('perLevel');
    expect(r.moveLimit).toBeGreaterThan(0);
  });
  it('Классика не изменилась: часы в тиках, без лимита ходов', () => {
    const r = arenaRules('classic');
    expect(r.clock).toBe('ticks');
    expect(r.moveLimit).toBe(0);
    expect(r.tickMs).toBe(420);
  });
  it('сид зависит от уровня и соли, а не от попытки', () => {
    const r = arenaRules('puzzle');
    const a = seedFor(r, { date: '', levelId: 3, entropy: 1 });
    expect(seedFor(r, { date: '', levelId: 3, entropy: 999 })).toBe(a);
    expect(seedFor(r, { date: '', levelId: 4, entropy: 1 })).not.toBe(a);
    expect(seedFor({ ...r, levelSalt: 1 }, { date: '', levelId: 3, entropy: 1 })).not.toBe(a);
  });
  it('сущности вводятся по одной: охотник с 6-го, створки с 7-го', () => {
    const L = (n: number) => puzzleLevel(n).rules;
    expect(L(1).threats).toEqual([]);
    expect(L(3).threats).toEqual(['mine']);
    expect(L(5).maxHunters).toBe(0);
    expect(L(6).threats).toContain('hunter');
    expect(L(6).valves).toBeNull();
    expect(L(7).valves).not.toBeNull();
    for (let n = 1; n <= PUZZLE_LEVELS; n++) expect(L(n).maxHunters).toBeLessThanOrEqual(1);
  });
});

describe('«Пазл»: мир ходит только вместе с игроком', () => {
  it('пока игрок не свайпнул, ничего не меняется; свайп = ровно один ход', () => {
    const a = puzzleArena(5);
    const head0 = { ...a.run.head };
    for (let i = 0; i < 50; i++) a.run.update(50);
    expect(a.tickCount).toBe(0);
    expect({ ...a.run.head }).toEqual(head0);
    expect(a.move('up')).toBe(true);
    expect(a.tickCount).toBe(1);
  });
  it('зарастание считает ходы: первая клетка предупреждает не раньше regrowEveryMoves', () => {
    const L = puzzleLevel(5);
    const a = new Arena(L.rules, L.seed);
    const dirs = ['up', 'right', 'down', 'left'] as const;
    let warnedAt = -1;
    for (let i = 0; i < 40 && a.outcome === 'playing' && warnedAt < 0; i++) {
      a.move(dirs[Math.floor(i / 2) % 4]);
      if (a.regrowWarnings.length) warnedAt = a.tickCount;
    }
    if (warnedAt >= 0) expect(warnedAt).toBeGreaterThanOrEqual(L.rules.regrowEveryMoves);
  });
  it('ходы кончились без цели: попытка проиграна, поле то же при повторе', () => {
    const L = puzzleLevel(2);
    const rules = { ...L.rules, moveLimit: 3 };
    const a = new Arena(rules, L.seed);
    expect(a.movesLeft).toBe(3);
    const dirs = ['up', 'up', 'up'] as const;
    for (const d of dirs) a.move(d);
    if (a.outcome !== 'won') expect(['timeout', 'dead']).toContain(a.outcome);
    expect(a.movesLeft).toBe(0);
    expect(a.stars).toBe(a.outcome === 'won' ? a.stars : 0);
    const b = new Arena(rules, L.seed);
    expect(b.layout.mines).toEqual(a.layout.mines);
  });
  it('звёзды: цель, par, без потерь', () => {
    const L = puzzleLevel(1);
    const r = playPuzzle(L.rules, L.seed, 2);
    expect(r.outcome).toBe('won');
    expect(r.moves).toBeLessThanOrEqual(L.par);
    expect(r.damage).toBe(0);
    expect(r.stars).toBe(3);
  });
});

describe('«Пазл»: решаемость и метрики бота (docs/mechanics/mode-puzzle.md §8)', () => {
  it('каждый уровень 1–10 решается без угадываний, без урона и с запасом хода', () => {
    for (let n = 1; n <= PUZZLE_LEVELS; n++) {
      const L = puzzleLevel(n);
      const r = playPuzzle(L.rules, L.seed, 2);
      expect(r.outcome, `уровень ${n}`).toBe('won');
      expect(r.guesses, `уровень ${n}`).toBe(0);
      expect(r.damage, `уровень ${n}`).toBe(0);
      expect(L.rules.moveLimit, `уровень ${n}`).toBeGreaterThan(L.par);
    }
  });
  it('уровень и прохождение детерминированы', () => {
    for (const n of [1, 4, 6]) {
      const L = puzzleLevel(n);
      expect(playPuzzle(L.rules, L.seed, 1, 7)).toEqual(playPuzzle(L.rules, L.seed, 1, 7));
    }
  });
  it('первая ягода — не позже 4-го хода у осторожного бота', () => {
    for (let n = 1; n <= 6; n++) {
      const L = puzzleLevel(n);
      const r = playPuzzle(L.rules, L.seed, 1);
      expect(r.firstBerryMove, `уровень ${n}`).toBeGreaterThan(0);
      expect(r.firstBerryMove, `уровень ${n}`).toBeLessThanOrEqual(4);
    }
  });
  it('решения имеют вес: осторожный бот проходит заметно чаще новичка (≥ 40 п.п. на уровнях 3–6)', () => {
    const N = 20;
    let careful = 0;
    let greedy = 0;
    for (let n = 3; n <= 6; n++) {
      const L = puzzleLevel(n);
      for (let i = 1; i <= N; i++) {
        if (playPuzzle(L.rules, L.seed, 1, i).outcome === 'won') careful++;
        if (playPuzzle(L.rules, L.seed, 0, i).outcome === 'won') greedy++;
      }
    }
    const gap = (careful - greedy) / (4 * N);
    expect(gap).toBeGreaterThanOrEqual(0.4);
  });
  it('за ≤ 5 попыток осторожный бот проходит ≥ 90% запусков по уровням 1–10 и не меньше 75% на каждом', () => {
    const N = 10;
    let total = 0;
    for (let n = 1; n <= PUZZLE_LEVELS; n++) {
      const L = puzzleLevel(n);
      let ok = 0;
      for (let i = 1; i <= N; i++) {
        for (let t = 0; t < 5; t++) {
          if (playPuzzle(L.rules, L.seed, 1, i * 7 + t * 1000).outcome === 'won') {
            ok++;
            break;
          }
        }
      }
      expect(ok / N, `уровень ${n}`).toBeGreaterThanOrEqual(0.75);
      total += ok;
    }
    expect(total / (N * PUZZLE_LEVELS)).toBeGreaterThanOrEqual(0.9);
  });
});
