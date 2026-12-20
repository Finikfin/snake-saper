import { describe, expect, it } from 'vitest';
import { computeLevelMetrics, type ArenaEvent, type ArenaEventType } from '../src/arcade/sim/metrics';

const meta = { tickMs: 1000, startLength: 10, closedCells: 100, durationTicks: 60 };
const ev = (tick: number, type: ArenaEventType, length = 10, extra: Partial<ArenaEvent> = {}): ArenaEvent => ({
  tick, type, cell: { x: 0, y: 0 }, length, ...extra,
});

describe('arcade metrics', () => {
  it('1 время до первого бонуса', () => {
    expect(computeLevelMetrics([ev(5, 'dig'), ev(12, 'bonus'), ev(20, 'bonus')], meta).timeToFirstBonusSec).toBe(12);
    expect(computeLevelMetrics([ev(5, 'dig')], meta).timeToFirstBonusSec).toBeNull();
  });
  it('2 событий в минуту (шаги не считаются)', () => {
    const m = computeLevelMetrics([ev(1, 'dig'), ev(2, 'berry'), ev(3, 'move'), ev(4, 'move')], meta);
    expect(m.eventsPerMin).toBe(2);
  });
  it('3 самая долгая пауза, включая начало и конец', () => {
    expect(computeLevelMetrics([ev(10, 'dig'), ev(15, 'dig')], meta).longestQuietSec).toBe(45);
    expect(computeLevelMetrics([ev(30, 'dig')], { ...meta, durationTicks: 40 }).longestQuietSec).toBe(30);
    expect(computeLevelMetrics([], { ...meta, durationTicks: 0 }).longestQuietSec).toBe(0);
  });
  it('4 угроз в минуту и увернулся', () => {
    const m = computeLevelMetrics([ev(1, 'threat'), ev(2, 'threat'), ev(3, 'threat'), ev(4, 'threat'), ev(5, 'dodge'), ev(6, 'dodge'), ev(7, 'dodge')], meta);
    expect(m.threatsPerMin).toBe(4);
    expect(m.threatsDodged).toBe(3);
    expect(m.dodgeRatio).toBe(0.75);
  });
  it('5 «на волосок» в минуту', () => {
    expect(computeLevelMetrics([ev(1, 'near_miss'), ev(2, 'near_miss'), ev(3, 'near_miss')], meta).nearMissPerMin).toBe(3);
  });
  it('6 урон по длине считается только по hit; ягоды не маскируют', () => {
    const m = computeLevelMetrics([ev(1, 'hit', 5), ev(2, 'berry', 6), ev(3, 'hit', 3)], meta);
    expect(m.lengthDamage).toBe(5 + 3);
  });
  it('7 причины смертей', () => {
    const m = computeLevelMetrics([ev(1, 'death', 2, { cause: 'mine' }), ev(2, 'death', 2, { cause: 'mine' }), ev(3, 'death', 2, { cause: 'hunter' }), ev(4, 'death', 2)], meta);
    expect(m.deathCauses).toEqual({ mine: 2, hunter: 1, unknown: 1 });
  });
  it('8 уникальные ситуации', () => {
    const m = computeLevelMetrics([ev(1, 'dig'), ev(2, 'dig'), ev(3, 'threat', 10, { kind: 'hunter' }), ev(4, 'threat', 10, { kind: 'mine' }), ev(5, 'dig', 20)], meta);
    expect(m.uniqueSituations).toBe(4);
  });
  it('9 нового контента за уровень', () => {
    const m = computeLevelMetrics([ev(1, 'unlock', 10, { kind: 'skin1' }), ev(2, 'unlock', 10, { kind: 'skin1' }), ev(3, 'unlock', 10, { kind: 'hunter' })], meta);
    expect(m.newContent).toBe(2);
  });
  it('10 выживаемость бота при трёх уровнях навыка', () => {
    const runs = [
      { skill: 1, survived: false }, { skill: 1, survived: true },
      { skill: 2, survived: true }, { skill: 2, survived: true },
      { skill: 3, survived: true }, { skill: 3, survived: true }, { skill: 3, survived: true }, { skill: 3, survived: false },
    ];
    expect(computeLevelMetrics([], meta, runs).botSurvival).toEqual({ 1: 0.5, 2: 1, 3: 0.75 });
  });
  it('11 доля времени без движения к цели', () => {
    const m = computeLevelMetrics([ev(1, 'move', 10, { toward: true }), ev(2, 'move', 10, { toward: false }), ev(3, 'move', 10), ev(4, 'move', 10, { toward: true })], meta);
    expect(m.idleShare).toBe(0.5);
    expect(computeLevelMetrics([], meta).idleShare).toBe(0);
  });
  it('12 доля разрушенного бонусами', () => {
    const m = computeLevelMetrics([ev(1, 'bonus_break', 10, { count: 6 }), ev(2, 'bonus_break', 10, { count: 4 })], meta);
    expect(m.bonusDestroyedShare).toBe(0.1);
  });
  it('чистота: порядок журнала не важен, вход не мутируется', () => {
    const log = [ev(9, 'dig'), ev(1, 'bonus')];
    const copy = JSON.stringify(log);
    expect(computeLevelMetrics(log, meta).timeToFirstBonusSec).toBe(1);
    expect(JSON.stringify(log)).toBe(copy);
  });
});

describe('арена пишет near_miss', () => {
  it('бот у охотников и зарастания даёт near_miss > 0, не больше одного на угрозу', async () => {
    const mem = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: (i: number) => [...mem.keys()][i] ?? null,
      get length() { return mem.size; },
    };
    const { Arena } = await import('../src/arcade/sim/arena');
    const { ARENA_MODES, arenaRules } = await import('../src/arcade/sim/rules');
    const { ArenaBot, BOT_SKILLS } = await import('../src/arcade/sim/bot');
    let total = 0;
    for (const mode of ARENA_MODES) {
      for (let seed = 1; seed <= 3; seed++) {
        const a = new Arena(arenaRules(mode), seed);
        const bot = new ArenaBot(BOT_SKILLS[1], seed);
        for (let t = 0; t < 900 && a.outcome === 'playing'; t++) { a.input(bot.choose(a)); a.tick(); }
        const nm = a.log.filter((e) => e.type === 'near_miss');
        total += nm.length;
        expect(nm.length).toBeLessThanOrEqual(a.log.filter((e) => e.type === 'threat').length);
      }
    }
    expect(total).toBeGreaterThan(0);
  });
});

