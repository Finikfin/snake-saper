/**
 * T-214: застревание в элементах карты — баг (farm/DESIGN_DECISIONS.md §6, I.9).
 * 200 сидов (4 режима × 50) × 2000 тиков случайного бота (рестарт попытки на сид+1, когда змейка погибла или победила).
 * На каждом тике, где попытка погибла в пределах 3 тиков, повтором с сида проверяем: был ли ход
 * (вверх/вправо/вниз/влево, включая разворот; курс держим или меняем на каждом из 3 тиков), который не убивает 3 тика. Такого хода нет — застревание.
 * Правила: без лимита времени, цели нет — играем, пока не умрём.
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
type Rules = ReturnType<typeof arenaRules>;
type Dir = Parameters<ArenaT['input']>[0];
type LW = import('../src/camp/level-world').LevelWorld;

const SEEDS_PER_MODE = 50;
const TICKS_PER_SEED = 2000;
const LOOKAHEAD = 3;
const DIRS: Dir[] = ['up', 'right', 'down', 'left'];
const DELTA: Record<Dir, [number, number]> = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };

function rngOf(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Случайный бот: чаще держит курс, иногда крутит; каждый второй сид — «злой» (ищет мины и охотников). */
function pick(a: ArenaT, evil: boolean, rnd: () => number, dir: Dir): Dir {
  if (!evil) return rnd() < 0.3 ? DIRS[Math.floor(rnd() * 4)] : dir;
  if (rnd() < 0.1) return DIRS[Math.floor(rnd() * 4)];
  const w = a.run.world as LW;
  const { w: W, h: H } = a.layout;
  const h = a.run.head;
  const targets: { x: number; y: number }[] = a.hunters.map((u) => u.cell);
  for (const m of a.layout.mines) if (w.isMine(m % W, Math.floor(m / W))) targets.push({ x: m % W, y: Math.floor(m / W) });
  let best = dir;
  let bd = Infinity;
  for (const d of DIRS) {
    const nx = (((h.x + DELTA[d][0]) % W) + W) % W;
    const ny = (((h.y + DELTA[d][1]) % H) + H) % H;
    for (const t of targets) {
      const dx = Math.min(Math.abs(t.x - nx), W - Math.abs(t.x - nx));
      const dy = Math.min(Math.abs(t.y - ny), H - Math.abs(t.y - ny));
      if (dx + dy < bd) {
        bd = dx + dy;
        best = d;
      }
    }
  }
  return best;
}

const longRules = (mode: (typeof ARENA_MODES)[number]): Rules => arenaRules(mode, { durationSec: 0, goal: { kind: 'none' } });

/** Повтор попытки с сида: префикс ходов, затем план из ходов (по одному на тик). true — за LOOKAHEAD тиков не убило. */
function survives(rules: Rules, seed: number, prefix: (Dir | null)[], plan: Dir[]): boolean {
  const a = new Arena(rules, seed);
  for (const m of prefix) {
    if (m) a.input(m);
    a.tick();
  }
  for (let i = 0; i < LOOKAHEAD; i++) {
    a.input(plan[i] ?? plan[plan.length - 1]);
    a.tick();
    if ((a.outcome as string) === 'dead') return false;
  }
  return true;
}

/** Есть ли ход: сначала дешёвый (держим курс 3 тика), потом любой план из LOOKAHEAD ходов (4^3 = 64). */
function hasSafeMove(rules: Rules, seed: number, prefix: (Dir | null)[]): boolean {
  if (DIRS.some((d) => survives(rules, seed, prefix, [d]))) return true;
  for (const d1 of DIRS) for (const d2 of DIRS) for (const d3 of DIRS) if (survives(rules, seed, prefix, [d1, d2, d3])) return true;
  return false;
}

interface Stuck {
  id: string;
  tick: number;
  length: number;
  head: string;
}

function fuzz(mode: (typeof ARENA_MODES)[number], seed: number, evil: boolean): { stuck: Stuck[]; ticks: number } {
  const rules = longRules(mode);
  const rnd = rngOf(seed * 7919 + 13);
  const stuck: Stuck[] = [];
  let ticks = 0;
  for (let attempt = 0; ticks < TICKS_PER_SEED; attempt++) {
    const aSeed = seed + attempt;
    const a = new Arena(rules, aSeed);
    const inputs: (Dir | null)[] = [];
    let dir: Dir = 'right';
    let deathAt = -1;
    while (a.outcome === 'playing' && ticks < TICKS_PER_SEED) {
      const d = pick(a, evil, rnd, dir);
      const moved = d !== dir;
      dir = d;
      inputs.push(moved || inputs.length === 0 ? d : null);
      const first = inputs[inputs.length - 1];
      if (first) a.input(first);
      const ticked = a.tick();
      if (ticked) ticks++;
      if (!ticked && a.outcome === 'playing') break; // змейка стоит без ввода
      if ((a.outcome as string) === 'dead') deathAt = inputs.length;
    }
    if (deathAt < 0) continue;
    // Тики t (состояние перед ходом t), после которых попытка погибла в пределах LOOKAHEAD.
    for (let t = Math.max(0, deathAt - LOOKAHEAD); t < deathAt; t++) {
      const prefix = inputs.slice(0, t);
      if (hasSafeMove(rules, aSeed, prefix)) continue;
      const b = new Arena(rules, aSeed);
      for (const m of prefix) {
        if (m) b.input(m);
        b.tick();
      }
      stuck.push({ id: `${mode}#${aSeed}/${evil ? 'evil' : 'random'}`, tick: t, length: b.length, head: `${b.run.head.x},${b.run.head.y}` });
    }
  }
  return { stuck, ticks };
}

describe('T-214: нет застреваний (I.9)', () => {
  it(`${SEEDS_PER_MODE * ARENA_MODES.length} сидов × ${TICKS_PER_SEED} тиков: всегда есть ход, не убивающий ${LOOKAHEAD} тика`, () => {
    const found: Stuck[] = [];
    let runs = 0;
    let total = 0;
    for (const mode of ARENA_MODES) {
      for (let s = 0; s < SEEDS_PER_MODE; s++) {
        const r = fuzz(mode, 1000 + s * 37, s % 2 === 1);
        runs++;
        total += r.ticks;
        found.push(...r.stuck);
      }
    }
    console.log(`stuck-fuzz: сидов ${runs}, тиков ${total}, застреваний ${found.length}`);
    for (const f of found) console.log(`  застряла ${f.id} тик ${f.tick}, длина ${f.length}, голова ${f.head}`);
    expect(runs).toBeGreaterThanOrEqual(200);
    expect(total).toBeGreaterThanOrEqual(200 * TICKS_PER_SEED);
    expect(found).toEqual([]);
  });
});
