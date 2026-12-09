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
const BLIGHT = { spreadSec: 2, telegraphSec: 2, maxCells: 10 };
const BUSH = { count: 1 as const, growSec: 6, yield: 3 };

function play(rules: Rules, seed: number, skill: 0 | 1 | 2, ticks: number) {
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

const situations = (a: InstanceType<typeof Arena>, kinds: string[]) =>
  new Set(a.log.filter((e) => e.kind && kinds.includes(e.kind)).map((e) => `${e.type}|${e.kind}|${Math.floor(e.length / 5)}`)).size;

describe('уровни включают заразу и куст', () => {
  beforeEach(() => mem.clear());
  it('зараза с 22-го, куст с 25-го; раньше их нет', () => {
    expect(levelRules(21).blight).toBeNull();
    expect(levelRules(22).blight).not.toBeNull();
    expect(unlockedIds(22, 'element')).toContain('blight');
    expect(levelRules(24).bush).toBeNull();
    expect(levelRules(25).bush).not.toBeNull();
    expect(unlockedIds(25, 'element')).toContain('bush');
  });
});

describe('ползучая зараза', () => {
  beforeEach(() => mem.clear());

  it('наползает с одного края: первая клетка в столбце края, телеграф 2 с, потолок держится', () => {
    const a = new Arena(base({ blight: BLIGHT, regrowIntervalSec: 0 }), 3);
    const ring = ['right', 'down', 'down', 'left', 'left', 'up', 'up', 'right'] as const;
    let sawNext = false;
    let max = 0;
    for (let t = 0; t < 400 && a.outcome === 'playing'; t++) {
      a.input(ring[t % ring.length]);
      a.tick();
      if (a.blight.next && a.blight.ticksLeft > 0) sawNext = true;
      max = Math.max(max, a.blight.cells.length);
    }
    expect(sawNext).toBe(true);
    expect(max).toBeGreaterThanOrEqual(5);
    expect(max).toBeLessThanOrEqual(BLIGHT.maxCells);
    const threats = a.log.filter((e) => e.type === 'threat' && e.kind === 'blight');
    const spreads = a.log.filter((e) => e.type === 'regrow' && e.kind === 'blight');
    expect(threats.length).toBeGreaterThan(0);
    const tele = Math.round((BLIGHT.telegraphSec * 1000) / a.rules.tickMs);
    expect(spreads[0].tick - threats[0].tick).toBeGreaterThanOrEqual(tele);
    expect(spreads[0].cell.x).toBe(threats[0].cell.x);
  });

  it('заражённая клетка — стена, застреваний и смертей от заразы нет (20 раскладок × 3 навыка)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const skill of BOT_SKILLS) {
        const { arena, stalls } = play(base({ blight: BLIGHT }), hashSeed(`bl${seed}`), skill, 260);
        expect(stalls, `seed ${seed} skill ${skill}`).toBeLessThanOrEqual(5);
        for (const c of arena.blight.cells) expect(arena.run.world.isWall(c.x, c.y)).toBe(true);
        expect(arena.log.some((e) => e.type === 'death' && String(e.cause).includes('blight'))).toBe(false);
      }
    }
  });

  it('вынуждает двигаться: бот идёт другим маршрутом, событий в минуту и ситуаций больше', () => {
    let different = 0;
    let evWith = 0;
    let evWithout = 0;
    let uniqWith = 0;
    let uniqWithout = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = hashSeed(`bm${seed}`);
      const off = play(base(), s, 2, 220);
      const on = play(base({ blight: BLIGHT }), s, 2, 220);
      if (off.trail !== on.trail) different++;
      evWith += on.arena.metrics().eventsPerMin;
      evWithout += off.arena.metrics().eventsPerMin;
      uniqWith += on.arena.metrics().uniqueSituations;
      uniqWithout += off.arena.metrics().uniqueSituations;
      expect(situations(off.arena, ['blight'])).toBe(0);
    }
    expect(different).toBeGreaterThanOrEqual(10);
    expect(evWith).toBeGreaterThan(evWithout);
    expect(uniqWith).toBeGreaterThan(uniqWithout);
  });

  it('заражение срывается, если змейка заняла клетку (dodge)', () => {
    let dodged = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { arena } = play(base({ blight: BLIGHT }), hashSeed(`bd${seed}`), 1, 260);
      dodged += arena.log.filter((e) => e.type === 'dodge' && e.kind === 'blight').length;
    }
    expect(dodged).toBeGreaterThan(0);
  });

  it('детерминизм: тот же сид — тот же журнал', () => {
    const a = play(base({ blight: BLIGHT, bush: BUSH }), 77, 1, 200).arena.log;
    const b = play(base({ blight: BLIGHT, bush: BUSH }), 77, 1, 200).arena.log;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('ягодный куст', () => {
  beforeEach(() => mem.clear());

  it('куст — открытая клетка в опасной зоне: рядом ≥2 мин, на самом кусте мины нет', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const a = new Arena(base({ bush: BUSH }), seed);
      expect(a.bushes.length).toBe(1);
      const w = a.run.world as typeof a.run.world & { nbrs8(x: number, y: number): [number, number][] };
      const { x, y } = a.bushes[0].cell;
      expect(w.isMine(x, y)).toBe(false);
      expect(w.isOpen(x, y)).toBe(true);
      let mines = 0;
      for (const [nx, ny] of w.nbrs8(x, y)) if (w.isMine(nx, ny)) mines++;
      expect(mines).toBeGreaterThanOrEqual(2);
    }
  });

  it('куст растит ягоды через growSec и не плодит лишнего, пока их не съели', () => {
    const a = new Arena(base({ bush: BUSH, regrowIntervalSec: 0, mineDensity: 0.05 }), 4);
    const ring = ['right', 'down', 'down', 'left', 'left', 'up', 'up', 'right'] as const;
    const grow = Math.round((BUSH.growSec * 1000) / a.rules.tickMs);
    // Стартовую ягоду генератора убираем: смотрим именно урожай куста.
    const bk = a.run.world.k(a.bushes[0].cell.x, a.bushes[0].cell.y);
    let first = -1;
    for (let t = 0; t < grow * 3 && a.outcome === 'playing'; t++) {
      // Общий спавнер ягод Run может сам положить ягоду на куст: убираем её, пока не пришёл срок урожая.
      if (!a.log.some((e) => e.type === 'grow')) a.run.level!.alt!.berries.delete(bk);
      a.input(ring[t % ring.length]);
      a.tick();
      if (first < 0 && a.log.some((e) => e.type === 'grow')) first = a.tickCount;
    }
    expect(first).toBeGreaterThanOrEqual(grow - 1);
    expect(a.log.filter((e) => e.type === 'grow').length).toBeLessThanOrEqual(3);
  });

  it('риск/награда: куст даёт ягоды, бот идёт другим маршрутом, ситуаций больше', () => {
    let grown = 0;
    let uniqWith = 0;
    let uniqWithout = 0;
    let different = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = hashSeed(`bu${seed}`);
      const off = play(base(), s, 1, 260);
      const on = play(base({ bush: BUSH }), s, 1, 260);
      grown += on.arena.log.filter((e) => e.type === 'grow').length;
      uniqWith += on.arena.metrics().uniqueSituations;
      uniqWithout += off.arena.metrics().uniqueSituations;
      if (off.trail !== on.trail) different++;
    }
    expect(grown).toBeGreaterThan(12);
    expect(uniqWith).toBeGreaterThan(uniqWithout);
    expect(different).toBeGreaterThanOrEqual(10);
  });

  it('уровни 22, 25, 30 играются целиком без зависаний (зараза + куст + клапаны + гнездо)', () => {
    for (const lvl of [22, 25, 30]) {
      for (const skill of BOT_SKILLS) {
        const { stalls } = play(levelRules(lvl), hashSeed(`L${lvl}`), skill, 300);
        expect(stalls).toBeLessThanOrEqual(8);
      }
    }
  });
});
