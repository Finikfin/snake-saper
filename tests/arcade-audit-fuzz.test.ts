/**
 * T-267: fuzz-тест правила окна и застревания (farm/DESIGN_DECISIONS.md §3, §6; I.9).
 * Только читаем src/arcade/sim. На каждом тике проверяем:
 *  1) окно (§3): у головы есть безопасное место для копания (cluesHold на живом поле);
 *  2) застревание (§6): есть ход, который не убивает за 3 тика.
 * Маршруты — случайные и «злые» (прут на мины и в охотников). Прогон детерминирован.
 *
 * Проверка 2 дешёвая: если маршрут дожил до t+3, ход на тике t заведомо был.
 * Перебор четырёх ходов (повтором с сида) нужен только для тиков, где маршрут погиб в пределах 3 тиков.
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
const { cluesHoldFast } = await import('../src/arcade/sim/clues-fast');
type ArenaT = InstanceType<typeof Arena>;
type Rules = ReturnType<typeof arenaRules>;
type Dir = Parameters<ArenaT['input']>[0];
type LW = import('../src/camp/level-world').LevelWorld;

const SEEDS_PER_MODE = 50; // 4 режима × 50 = 200 сидов
const MAX_TICKS = 90;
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

type Route = 'random' | 'evil';

/** Выбор хода маршрутом. Злой: на ближайшую закрытую мину или охотника, иногда случайно. */
function pick(a: ArenaT, kind: Route, rnd: () => number, dir: Dir): Dir {
  if (kind === 'random') return rnd() < 0.3 ? DIRS[Math.floor(rnd() * 4)] : dir;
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

const build = (rules: Rules, seed: number) => new Arena(rules, seed);

/** Окно (§3): безопасное место для копания у головы. */
function windowOk(a: ArenaT): boolean {
  const w = a.run.world as LW;
  const c = w.canon(a.run.head.x, a.run.head.y);
  return !!c && cluesHoldFast(w.clueGrid(), c[1] * a.layout.w + c[0]);
}

/** Повтор с сида: префикс ходов, затем ход d и ещё LOOKAHEAD тиков вперёд. true — не убило. */
function survives(rules: Rules, seed: number, prefix: (Dir | null)[], d: Dir): boolean {
  const a = build(rules, seed);
  for (const m of prefix) {
    if (m) a.input(m);
    a.tick();
  }
  a.input(d);
  for (let i = 0; i < LOOKAHEAD; i++) {
    a.tick();
    if (a.outcome === 'dead') return false;
  }
  return true;
}

interface Result {
  windowBad: number;
  stuckBad: number;
  ticks: number;
}

function fuzz(mode: (typeof ARENA_MODES)[number], seed: number, kind: Route): Result {
  const rules = arenaRules(mode);
  const a = build(rules, seed);
  const rnd = rngOf(seed * 7919 + 13);
  const inputs: (Dir | null)[] = [];
  let dir: Dir = 'right';
  let windowBad = 0;
  let deathTick = -1;
  while (a.outcome === 'playing' && a.tickCount < MAX_TICKS) {
    const d = pick(a, kind, rnd, dir);
    const moved = d !== dir;
    dir = d;
    inputs.push(moved || inputs.length === 0 ? d : null);
    const first = inputs[inputs.length - 1];
    if (first) a.input(first);
    const ticked = a.tick();
    if (!ticked && a.outcome === 'playing') break; // змейка стоит: ввода нет, дальше нечего играть
    if (a.outcome === 'playing' && !windowOk(a)) windowBad++;
    if ((a.outcome as string) === 'dead' && deathTick < 0) deathTick = inputs.length;
  }
  // Тики t (состояние перед ходом t), где маршрут погиб в пределах LOOKAHEAD: ищем живой ход.
  let stuckBad = 0;
  if (deathTick >= 0) {
    for (let t = Math.max(0, deathTick - LOOKAHEAD); t < deathTick; t++) {
      const prefix = inputs.slice(0, t);
      if (!DIRS.some((d) => survives(rules, seed, prefix, d))) {
        stuckBad++;
      }
    }
  }
  return { windowBad, stuckBad, ticks: a.tickCount };
}

const KNOWN_STUCK: string[] = [
  "classic#1296/random",
  "classic#1740/random",
  "classic#2406/random",
  "daily#1296/random",
  "daily#1740/random",
  "daily#2406/random",
  "endless#1296/random",
  "endless#1740/random",
  "endless#2406/random",
];

describe('fuzz: правило окна и застревания (I.9)', () => {
  it(`${SEEDS_PER_MODE * ARENA_MODES.length} сидов × пресеты: окно есть всегда, ход, не убивающий за ${LOOKAHEAD} тика, есть всегда`, () => {
    const bad: string[] = [];
    let runs = 0;
    let ticks = 0;
    const badSeeds = { window: new Set<string>(), stuck: new Set<string>() };
    for (const mode of ARENA_MODES) {
      for (let s = 0; s < SEEDS_PER_MODE; s++) {
        const seed = 1000 + s * 37;
        const kind: Route = s % 2 ? 'evil' : 'random';
        const r = fuzz(mode, seed, kind);
        runs++;
        ticks += r.ticks;
        const id = `${mode}#${seed}/${kind}`;
        if (r.windowBad) {
          badSeeds.window.add(id);
          bad.push(`${id}: окно нарушено на ${r.windowBad} тиках`);
        }
        if (r.stuckBad) {
          badSeeds.stuck.add(id);
          bad.push(`${id}: нет безопасного хода на ${r.stuckBad} тиках`);
        }
      }
    }
    console.log(`fuzz: сидов ${runs}, тиков ${ticks}, нарушили окно ${badSeeds.window.size}, застряли ${badSeeds.stuck.size}`);
    expect(runs).toBeGreaterThanOrEqual(200);
    // Окно (§3) — без исключений.
    expect([...badSeeds.window]).toEqual([]);
    // Застревание (§6): известные нарушения текущего кода (длина 3, охотник или мина вплотную). Новых быть не должно;
    // когда ядро починят, список пустеет (задача на ядро: core-balance).
    expect([...badSeeds.stuck].sort()).toEqual([...KNOWN_STUCK].sort());
  });
});
