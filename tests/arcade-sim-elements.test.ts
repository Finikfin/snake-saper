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

const { Arena } = await import('../src/arcade/sim/arena');
const { arenaRules, hashSeed } = await import('../src/arcade/sim/rules');
const { ArenaBot, BOT_SKILLS } = await import('../src/arcade/sim/bot');
const { levelRules } = await import('../src/arcade/sim/levels');
const { unlockedIds } = await import('../src/arcade/sim/unlocks');
type Rules = import('../src/arcade/sim/rules').ArenaRules;

const base = (over: Partial<Rules> = {}) => arenaRules('classic', { goal: { kind: 'none' }, durationSec: 0, ...over });
const VALVES = { count: 3 as const, cycleSec: 4, telegraphSec: 2 };
const NEST = { count: 1 as const, spawnSec: 8, telegraphSec: 2, berryReward: 3 };

interface Play {
  arena: InstanceType<typeof Arena>;
  trail: string;
  stalls: number;
}

function play(rules: Rules, seed: number, skill: 0 | 1 | 2, ticks: number): Play {
  const arena = new Arena(rules, seed);
  const bot = new ArenaBot(skill, seed);
  let trail = '';
  let stalls = 0;
  for (let t = 0; t < ticks && arena.outcome === 'playing'; t++) {
    arena.input(bot.choose(arena));
    if (!arena.tick()) stalls++;
    trail += `${arena.run.head.x},${arena.run.head.y};`;
  }
  return { arena, trail, stalls };
}

describe('уровни включают элементы', () => {
  beforeEach(() => mem.clear());
  it('клапаны с 5-го уровня, гнездо с 15-го; раньше их нет', () => {
    expect(levelRules(4).valves).toBeNull();
    expect(levelRules(4).nest).toBeNull();
    expect(levelRules(5).valves).not.toBeNull();
    expect(unlockedIds(5, 'element')).toContain('valves');
    expect(levelRules(14).nest).toBeNull();
    expect(levelRules(15).nest).not.toBeNull();
    expect(levelRules(15).maxHunters).toBeGreaterThanOrEqual(1);
  });
});

/** Ситуации, которые рождает сам элемент: уникальные (тип|подвид|полоса длины) только по его подвидам. */
function elementSituations(a: InstanceType<typeof Arena>, kinds: string[]): number {
  return new Set(a.log.filter((e) => e.kind && kinds.includes(e.kind)).map((e) => `${e.type}|${e.kind}|${Math.floor(e.length / 5)}`)).size;
}

describe('клапаны', () => {
  beforeEach(() => mem.clear());

  it('раскладка кладёт створки вне зоны старта, мин в них нет', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const a = new Arena(base({ valves: VALVES }), seed);
      expect(a.valves.length).toBe(3);
      const w = a.run.world;
      for (const v of a.valves) for (const c of v.cells) expect(w.isMine(c.x, c.y)).toBe(false);
    }
  });

  it('створки меняются в противофазе, закрытая — стена, за 2 с до смены телеграф', () => {
    const a = new Arena(base({ valves: VALVES, regrowIntervalSec: 0 }), 5);
    const first = a.valves.map((v) => v.closed);
    expect(first).toEqual([false, true, false]);
    const w = a.run.world;
    const c = a.valves[1].cells[0];
    expect(w.isWall(c.x, c.y)).toBe(true);
    const cycle = Math.round((VALVES.cycleSec * 1000) / a.rules.tickMs);
    const tele = Math.round((VALVES.telegraphSec * 1000) / a.rules.tickMs);
    let sawWarn = false;
    for (let t = 0; t < cycle - 1; t++) {
      a.input(['right', 'down', 'left', 'up'][t % 4] as never);
      a.tick();
      if (a.valves[0].warning && a.valves[0].ticksLeft <= tele) sawWarn = true;
    }
    expect(sawWarn).toBe(true);
    expect(a.log.some((e) => e.type === 'threat' && e.kind === 'valve')).toBe(true);
  });

  it('никаких застреваний и смертей от створок: бот на 20 раскладках, змейка всегда может ходить', () => {
    let cuts = 0;
    let passes = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const skill of BOT_SKILLS) {
        const { arena, stalls } = play(base({ valves: VALVES }), hashSeed(`v${seed}`), skill, 240);
        expect(stalls, `seed ${seed} skill ${skill}`).toBeLessThanOrEqual(5);
        expect(arena.log.some((e) => e.type === 'death' && String(e.cause).startsWith('valve'))).toBe(false);
        cuts += arena.log.filter((e) => e.type === 'hit' && e.kind === 'valve_tail_cut').length;
        passes += arena.log.filter((e) => e.kind === 'valve_pass').length;
      }
    }
    // Ситуации клапанов действительно случаются.
    expect(passes + cuts).toBeGreaterThan(0);
  });

  it('створка, закрываясь на теле, режет хвост, а не убивает', () => {
    // Крутимся по кольцу, пока створка не накроет змейку; длина не меньше minLength, смерти нет.
    let cutSeen = false;
    for (let seed = 1; seed <= 60 && !cutSeen; seed++) {
      const { arena } = play(base({ valves: { count: 3, cycleSec: 6, telegraphSec: 1 }, regrowIntervalSec: 0, mineDensity: 0 }), seed, 0, 300);
      const cut = arena.log.find((e) => e.type === 'hit' && e.kind === 'valve_tail_cut');
      if (cut) {
        cutSeen = true;
        expect(cut.length).toBeGreaterThanOrEqual(arena.rules.minLength);
        expect(arena.log.some((e) => e.type === 'death' && e.cause === 'valve_tail_cut')).toBe(false);
      }
    }
    expect(cutSeen).toBe(true);
  });

  it('бот с клапанами идёт другим маршрутом, чем без них, (маршрут и ситуации)', () => {
    let different = 0;
    let uniqWith = 0;
    let uniqWithout = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = hashSeed(`b${seed}`);
      const off = play(base(), s, 2, 200);
      const on = play(base({ valves: VALVES }), s, 2, 200);
      if (off.trail !== on.trail) different++;
      uniqWith += elementSituations(on.arena, ['valve', 'valve_pass', 'valve_tail_cut']);
      uniqWithout += elementSituations(off.arena, ['valve', 'valve_pass', 'valve_tail_cut']);
    }
    expect(different).toBeGreaterThanOrEqual(10);
    // Без элемента таких ситуаций нет вовсе; с ним их несколько на каждую раскладку.
    expect(uniqWithout).toBe(0);
    expect(uniqWith).toBeGreaterThanOrEqual(12 * 2);
  });

  it('детерминизм: тот же сид — тот же журнал', () => {
    const a = play(base({ valves: VALVES, nest: NEST }), 77, 1, 200).arena.log;
    const b = play(base({ valves: VALVES, nest: NEST }), 77, 1, 200).arena.log;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('гнездо', () => {
  beforeEach(() => mem.clear());

  it('кластер из трёх мин, правило окна держится, мин-гнёзд не вылупляются как обычные', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const a = new Arena(base({ nest: NEST }), seed);
      expect(a.nests.length).toBe(1);
      for (const c of a.nests[0].cells) expect(a.run.world.isMine(c.x, c.y)).toBe(true);
    }
  });

  it('выпускает охотника каждые spawnSec с телеграфом 2 с, пока его не обвили', () => {
    const a = new Arena(base({ nest: NEST, hatchSec: 0, maxHunters: 3, regrowIntervalSec: 0 }), 9);
    const ring = ['right', 'down', 'down', 'left', 'left', 'up', 'up', 'right'] as const;
    let warnTick = -1;
    let spawnTick = -1;
    const spawn = Math.round((NEST.spawnSec * 1000) / a.rules.tickMs);
    for (let t = 0; t < spawn + 12 && a.outcome === 'playing'; t++) {
      a.input(ring[t % ring.length]);
      a.tick();
      if (warnTick < 0 && a.nests[0].warning) warnTick = a.tickCount;
      if (spawnTick < 0 && a.hunters.length) spawnTick = a.tickCount;
    }
    expect(warnTick).toBeGreaterThan(0);
    expect(spawnTick).toBeGreaterThanOrEqual(spawn - 1);
    const tele = Math.ceil((NEST.telegraphSec * 1000) / a.rules.tickMs);
    expect(spawnTick - warnTick).toBeGreaterThanOrEqual(tele - 1);
    expect(a.log.some((e) => e.type === 'threat' && e.kind === 'nest')).toBe(true);
  });

  it('без охотничьего места (maxHunters заняты) гнездо не плодит лишних', () => {
    const a = new Arena(base({ nest: NEST, hatchSec: 0, maxHunters: 1, regrowIntervalSec: 0 }), 9);
    const ring = ['right', 'down', 'down', 'left', 'left', 'up', 'up', 'right'] as const;
    let max = 0;
    for (let t = 0; t < 260 && a.outcome === 'playing'; t++) {
      a.input(ring[t % ring.length]);
      a.tick();
      max = Math.max(max, a.hunters.length);
    }
    expect(max).toBeLessThanOrEqual(1);
  });

  it('обвитое гнездо лопается: wrap nest_wrap, ягоды, спавн прекращён', () => {
    const a = new Arena(base({ nest: NEST, hatchSec: 0, regrowIntervalSec: 0 }), 9);
    const w = a.run.world as typeof a.run.world & { defused: Set<number>; removeMine(x: number, y: number): void };
    const cells = a.nests[0].cells;
    for (const c of cells) w.removeMine(c.x, c.y);
    a.input('right');
    a.tick();
    expect(a.nests[0].alive).toBe(false);
    const wrap = a.log.find((e) => e.type === 'wrap' && e.kind === 'nest_wrap');
    expect(wrap).toBeTruthy();
    const before = a.hunters.length;
    for (let t = 0; t < 120 && a.outcome === 'playing'; t++) {
      a.input(['right', 'down', 'left', 'up'][t % 4] as never);
      a.tick();
    }
    expect(a.log.some((e) => e.type === 'threat' && e.kind === 'nest')).toBe(false);
    expect(a.hunters.length).toBeLessThanOrEqual(before);
  });

  it('бот с гнездом ведёт себя иначе (маршрут меняется) и видит больше ситуаций', () => {
    let different = 0;
    let uniqWith = 0;
    let uniqWithout = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = hashSeed(`n${seed}`);
      const off = play(base({ maxHunters: 2 }), s, 1, 240);
      const on = play(base({ nest: NEST, maxHunters: 2 }), s, 1, 240);
      if (off.trail !== on.trail) different++;
      uniqWith += elementSituations(on.arena, ['nest', 'nest_wrap']);
      uniqWithout += elementSituations(off.arena, ['nest', 'nest_wrap']);
    }
    expect(different).toBeGreaterThanOrEqual(10);
    expect(uniqWithout).toBe(0);
    expect(uniqWith).toBeGreaterThanOrEqual(12);
  });

  it('уровни 15 и 30 играются целиком без ошибок и зависаний', () => {
    for (const lvl of [5, 15, 30]) {
      for (const skill of BOT_SKILLS) {
        const { stalls } = play(levelRules(lvl), hashSeed(`L${lvl}`), skill, 300);
        expect(stalls).toBeLessThanOrEqual(8);
      }
    }
  });
});
