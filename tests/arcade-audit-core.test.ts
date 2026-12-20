/**
 * T-266: аудит ядра аркады «длина — это жизнь» (farm/DESIGN_DECISIONS.md §1, правила 1–2).
 * Только читаем src/arcade/sim; проверяем инварианты по таблицам граничных длин 3–4–5.
 */
import { beforeEach, describe, expect, it } from 'vitest';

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

const { Arena, hitLoss } = await import('../src/arcade/sim/arena');
const { arenaRules } = await import('../src/arcade/sim/rules');
type Layout = import('../src/camp/level-world').LevelLayout;
type ArenaT = InstanceType<typeof Arena>;

const W = 14;
const cell = (x: number, y: number) => y * W + x;
/** Голова (8,6) смотрит вправо; тело тянется влево. */
const layoutWith = (mines: number[] = []): Layout => ({ w: W, h: W, wrap: true, walls: [], start: cell(8, 6), exit: -1, chests: [], mines });
const make = (startLength: number, mines: number[] = [], over: Parameters<typeof arenaRules>[1] = {}) =>
  new Arena(arenaRules('classic', { startLength, ...over }), 11, layoutWith(mines));
const go = (a: ArenaT, n: number) => {
  for (let i = 0; i < n; i++) a.tick();
};
const MIN = 3;

describe('аудит: удар мины по граничным длинам', () => {
  beforeEach(() => mem.clear());
  // длина → [формульная потеря hitLoss, остаток, жива ли]. Милость: выше порога удар не режет глубже minLength.
  const table: [number, number, number, boolean][] = [
    [3, 1, 2, false],
    [4, 2, 3, true],
    [5, 2, 3, true],
    [6, 3, 3, true],
    [7, 3, 4, true],
    [9, 4, 5, true],
  ];
  for (const [len, loss, left, alive] of table) {
    it(`длина ${len}: минус ${len - left}, остаток ${left}, ${alive ? 'жива' : 'смерть'}`, () => {
      const a = make(len, [cell(9, 6)]);
      a.input('right');
      go(a, 1);
      expect(hitLoss(len)).toBe(loss);
      expect(a.damageTaken).toBe(len - left);
      expect(a.outcome).toBe(alive ? 'playing' : 'dead');
      if (alive) expect(a.length).toBe(left);
      const hit = a.log.find((e) => e.type === 'hit')!;
      expect(hit.length).toBe(left);
      expect(hit.kind).toBe('mine');
      // инвариант: смерть ровно тогда, когда остаток меньше 3
      expect(left < MIN).toBe(!alive);
    });
  }
});

describe('аудит: укус моба (hurt) по граничным длинам', () => {
  beforeEach(() => mem.clear());
  const table: [number, number, boolean][] = [
    [3, 2, false],
    [4, 3, true],
    [5, 3, true],
    [6, 3, true],
  ];
  for (const [len, left, alive] of table) {
    it(`длина ${len} → ${left}, ${alive ? 'жива' : 'смерть'}`, () => {
      const a = make(len);
      expect(a.hurt('hunter')).toBe(alive);
      expect(a.outcome).toBe(alive ? 'playing' : 'dead');
      if (alive) expect(a.length).toBe(left);
      expect(a.log[a.log.length - 1].type).toBe(alive ? 'hit' : 'death');
    });
  }
  it('после смерти удары игнорируются: урон и журнал не растут', () => {
    const a = make(3);
    expect(a.hurt('hunter')).toBe(false);
    const dmg = a.damageTaken;
    const n = a.log.length;
    expect(a.hurt('hunter')).toBe(false);
    expect(a.damageTaken).toBe(dmg);
    expect(a.log.length).toBe(n);
  });
  it('удары подряд: 8 → 4 → 3 → смерть (милость не добивает выше порога)', () => {
    const a = make(8);
    expect(a.hurt('hunter')).toBe(true);
    expect(a.length).toBe(4);
    expect(a.hurt('hunter')).toBe(true);
    expect(a.length).toBe(3);
    expect(a.hurt('hunter')).toBe(false);
  });
});

describe('аудит: укус себя режет хвост', () => {
  beforeEach(() => mem.clear());
  const table: [number, boolean][] = [
    [2, false],
    [3, true],
    [4, true],
    [5, true],
  ];
  for (const [keep, alive] of table) {
    it(`остаётся ${keep}: ${alive ? 'жива, хвост срезан' : 'смерть'}`, () => {
      const a = make(7);
      expect(a.selfBite(keep, cell(1, 1))).toBe(alive);
      expect(a.outcome).toBe(alive ? 'playing' : 'dead');
      if (alive) {
        expect(a.run.snake.length).toBe(keep);
        expect(a.damageTaken).toBe(7 - keep);
        expect(a.log.find((e) => e.type === 'hit')!.kind).toBe('self');
      } else {
        expect(a.log.find((e) => e.type === 'death')!.cause).toBe('self');
      }
    });
  }
  it('срезается именно хвост: голова и ближние сегменты на месте', () => {
    const a = make(7);
    const before = a.run.snake.map((p) => ({ ...p }));
    a.selfBite(4, 0);
    expect(a.run.snake).toEqual(before.slice(0, 4));
  });
  it('укус «в хвост без потерь» (keep ≥ длины) — ничего не меняет', () => {
    const a = make(5);
    expect(a.selfBite(5, 0)).toBe(true);
    expect(a.length).toBe(5);
    expect(a.damageTaken).toBe(0);
  });
});

describe('аудит: ягода +1', () => {
  beforeEach(() => mem.clear());
  for (const len of [3, 4, 5, 8]) {
    it(`длина ${len} → ${len + 1}`, () => {
      const a = make(len);
      a.run.level!.alt!.berries.add(a.run.world.k(9, 6));
      a.input('right');
      go(a, 2);
      expect(a.length).toBe(len + 1);
      expect(a.maxLength).toBe(len + 1);
      expect(a.log.filter((e) => e.type === 'berry').length).toBe(1);
    });
  }
  it('ягода на длине 5 после мины: 5 → 3 → 4', () => {
    const a = make(5, [cell(9, 6)]);
    a.run.level!.alt!.berries.add(a.run.world.k(10, 6));
    a.input('right');
    go(a, 4);
    expect(a.outcome).toBe('playing');
    expect(a.length).toBe(4);
  });
});

describe('аудит: детерминизм по сиду', () => {
  beforeEach(() => mem.clear());
  const play = (seed: number) => {
    const a = new Arena(arenaRules('classic'), seed);
    a.input('right');
    const dirs = ['right', 'down', 'right', 'down', 'left', 'up', 'left', 'up'] as const;
    for (let i = 0; i < 60 && a.outcome === 'playing'; i++) {
      if (i % 5 === 0) a.input(dirs[(i / 5) % dirs.length]);
      a.tick();
    }
    return JSON.stringify({ log: a.log, len: a.length, dmg: a.damageTaken, out: a.outcome });
  };
  it('тот же сид и ввод — тот же журнал, длина и урон', () => {
    for (const seed of [1, 42, 9001]) expect(play(seed)).toBe(play(seed));
  });
  it('раскладка (мины) зависит от сида', () => {
    const mines = (s: number) => new Arena(arenaRules('classic'), s).layout.mines.join(',');
    expect(mines(5)).toBe(mines(5));
    expect(mines(5)).not.toBe(mines(6));
  });
});
