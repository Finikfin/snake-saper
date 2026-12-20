/**
 * T-269: аудит детерминизма аркады под серверную проверку реплеев.
 *  1) два прогона одного сида и одного ввода дают одинаковое состояние на КАЖДОМ тике;
 *  2) в src/arcade/sim (код, не комментарии) нет Math.random, Date.now, performance.now, new Date, crypto.
 * Только читаем src/arcade/sim.
 */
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
const { ARENA_MODES, arenaRules } = await import('../src/arcade/sim/rules');
type ArenaT = InstanceType<typeof Arena>;
type Dir = Parameters<ArenaT['input']>[0];

const DIRS: Dir[] = ['up', 'right', 'down', 'left'];
const SEEDS = [1, 7, 42, 1234, 99991, 2147483000];
const MAX_TICKS = 150;

function rngOf(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ввод заранее: на каждом тике ход или null. Не зависит от состояния арены. */
function script(seed: number): (Dir | null)[] {
  const r = rngOf(seed * 31 + 5);
  return Array.from({ length: MAX_TICKS }, (_, i) => (i === 0 || r() < 0.35 ? DIRS[Math.floor(r() * 4)] : null));
}

const sorted = (s: Iterable<number> | undefined): number[] => (s ? [...s].sort((a, b) => a - b) : []);

/** Всё наблюдаемое состояние арены строкой; побитовое равенство строк = равенство состояний. */
function snapshot(a: ArenaT): string {
  const r = a.run as unknown as Record<string, unknown>;
  const w = a.run.world as unknown as Record<string, Iterable<number> | undefined>;
  const lvl = a.run.level as unknown as { alt?: { berries: Set<number>; found: Set<number> } & Record<string, unknown> } | null;
  const alt = lvl?.alt;
  return JSON.stringify({
    tick: a.tickCount,
    outcome: a.outcome,
    damage: a.damageTaken,
    maxLength: a.maxLength,
    snake: a.run.snake,
    dir: a.run.dir,
    queue: a.run.queue,
    state: a.run.state,
    score: a.run.score,
    xp: a.run.xp,
    clock: a.run.clock,
    rng: r.rngState,
    pendingGrow: (r as { pendingGrow?: number }).pendingGrow,
    deathCause: a.run.deathCause,
    hunters: a.hunters,
    hatch: a.hatchWarnings,
    regrow: a.regrowWarnings,
    log: a.log,
    berries: sorted(alt?.berries),
    found: sorted(alt?.found),
    altNum: alt ? { xp: alt.xp, eaten: alt.eaten, debt: alt.debt, events: alt.events, eventAt: alt.eventAt } : null,
    opened: sorted(w.opened),
    defused: sorted(w.defused),
    added: sorted(w.added),
  });
}

function play(mode: (typeof ARENA_MODES)[number], seed: number, inputs: (Dir | null)[]): string[] {
  const a = new Arena(arenaRules(mode), seed);
  const out = [snapshot(a)];
  for (const m of inputs) {
    if (m) a.input(m);
    a.tick();
    out.push(snapshot(a));
    if (a.outcome !== 'playing') break;
  }
  return out;
}

describe('T-269: детерминизм аркады', () => {
  for (const mode of ARENA_MODES) {
    it(`${mode}: два прогона одного сида и ввода совпадают на каждом тике`, () => {
      let total = 0;
      for (const seed of SEEDS) {
        const inputs = script(seed);
        const a = play(mode, seed, inputs);
        const b = play(mode, seed, inputs);
        expect(b.length).toBe(a.length);
        for (let t = 0; t < a.length; t++) {
          if (a[t] !== b[t]) throw new Error(`${mode} seed ${seed}: расхождение на тике ${t}`);
        }
        total += a.length;
      }
      expect(total).toBeGreaterThan(SEEDS.length * 3);
    });
  }

  it('разные сиды дают разные состояния (снимок не пустой)', () => {
    const inputs = script(1);
    expect(play('classic', 1, inputs).join('|')).not.toBe(play('classic', 2, inputs).join('|'));
  });

  it('прогон не зависит от Math.random и часов: подменённые источники не меняют результат', () => {
    const inputs = script(42);
    const base = play('endless', 42, inputs);
    const rnd = Math.random;
    const now = Date.now;
    try {
      Math.random = () => 0.123456;
      Date.now = () => 1;
      const alt = play('endless', 42, inputs);
      expect(alt).toEqual(base);
      Math.random = () => 0.987654;
      Date.now = () => 9e12;
      expect(play('endless', 42, inputs)).toEqual(base);
    } finally {
      Math.random = rnd;
      Date.now = now;
    }
  });

  it('src/arcade/sim: в коде нет Math.random, Date.now, performance.now, new Date, crypto', () => {
    const sources = import.meta.glob('../src/arcade/sim/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const files = Object.keys(sources);
    expect(files.length).toBeGreaterThan(3);
    const bad = /Math\s*\.\s*random|Date\s*\.\s*now|performance\s*\.\s*now|new\s+Date\b|\bcrypto\b/;
    for (const f of files) {
      const code = sources[f]
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
      expect({ f, hit: bad.exec(code)?.[0] ?? null }).toEqual({ f, hit: null });
    }
  });
});
