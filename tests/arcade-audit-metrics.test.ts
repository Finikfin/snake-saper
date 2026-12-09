/**
 * T-268: аудит метрик аркады (§5, src/arcade/sim/metrics.ts) на синтетических журналах.
 * Дополняет arcade-sim-metrics.test.ts: граничные случаи, масштаб tickMs, пустой журнал, смерть на 1-м тике.
 */
import { describe, expect, it } from 'vitest';
import { computeLevelMetrics, type ArenaEvent, type ArenaEventType } from '../src/arcade/sim/metrics';

const meta = { tickMs: 1000, startLength: 10, closedCells: 100, durationTicks: 60 };
const ev = (tick: number, type: ArenaEventType, length = 10, extra: Partial<ArenaEvent> = {}): ArenaEvent => ({
  tick, type, cell: { x: 0, y: 0 }, length, ...extra,
});

describe('аудит метрик: пустой журнал', () => {
  it('без длительности: все нули, без NaN/Infinity', () => {
    const m = computeLevelMetrics([], { ...meta, durationTicks: undefined });
    expect(m.timeToFirstBonusSec).toBeNull();
    expect(m.eventsPerMin).toBe(0);
    expect(m.longestQuietSec).toBe(0);
    expect(m.threatsPerMin).toBe(0);
    expect(m.threatsDodged).toBe(0);
    expect(m.dodgeRatio).toBe(0);
    expect(m.nearMissPerMin).toBe(0);
    expect(m.lengthDamage).toBe(0);
    expect(m.deathCauses).toEqual({});
    expect(m.uniqueSituations).toBe(0);
    expect(m.newContent).toBe(0);
    expect(m.botSurvival).toEqual({});
    expect(m.idleShare).toBe(0);
    expect(m.bonusDestroyedShare).toBe(0);
    for (const v of Object.values(m)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
  });
  it('с длительностью: пауза = весь уровень, частоты 0', () => {
    const m = computeLevelMetrics([], meta);
    expect(m.longestQuietSec).toBe(60);
    expect(m.eventsPerMin).toBe(0);
    expect(m.threatsPerMin).toBe(0);
  });
});

describe('аудит метрик: пауза без событий', () => {
  it('одни шаги move — это тишина на весь уровень', () => {
    const log = [ev(10, 'move', 10, { toward: true }), ev(30, 'move', 10, { toward: true })];
    const m = computeLevelMetrics(log, meta);
    expect(m.longestQuietSec).toBe(60);
    expect(m.eventsPerMin).toBe(0);
  });
  it('шаги не разрывают паузу между событиями', () => {
    const m = computeLevelMetrics([ev(5, 'dig'), ev(20, 'move'), ev(40, 'move'), ev(50, 'dig')], meta);
    expect(m.longestQuietSec).toBe(45); // 5→50
  });
  it('пауза масштабируется tickMs', () => {
    const m = computeLevelMetrics([ev(10, 'dig')], { ...meta, tickMs: 200, durationTicks: 50 });
    expect(m.longestQuietSec).toBe(8); // (50-10) тиков * 0.2 с
  });
  it('без durationTicks хвост после последнего события не считается', () => {
    const m = computeLevelMetrics([ev(10, 'dig'), ev(15, 'dig')], { ...meta, durationTicks: undefined });
    expect(m.longestQuietSec).toBe(10);
  });
});

describe('аудит метрик: событий в минуту', () => {
  it('масштаб времени: 30 событий за 30 с = 60/мин', () => {
    const log = Array.from({ length: 30 }, (_, i) => ev(i + 1, 'dig'));
    expect(computeLevelMetrics(log, { ...meta, durationTicks: 30 }).eventsPerMin).toBe(60);
  });
  it('tickMs учитывается: те же 6 событий на 600 тиках по 100 мс = 6/мин', () => {
    const log = Array.from({ length: 6 }, (_, i) => ev(i + 1, 'dig'));
    expect(computeLevelMetrics(log, { ...meta, tickMs: 100, durationTicks: 600 }).eventsPerMin).toBe(6);
  });
  it('все типы кроме move считаются событиями', () => {
    const types: ArenaEventType[] = ['dig', 'berry', 'bonus', 'bonus_break', 'threat', 'dodge', 'hit', 'near_miss', 'wrap', 'regrow', 'unlock', 'death'];
    const log = [...types.map((t, i) => ev(i + 1, t)), ev(20, 'move')];
    expect(computeLevelMetrics(log, meta).eventsPerMin).toBe(types.length);
  });
});

describe('аудит метрик: урон по длине', () => {
  it('первый hit считается от стартовой длины', () => {
    expect(computeLevelMetrics([ev(1, 'hit', 7)], meta).lengthDamage).toBe(3);
  });
  it('рост длины на hit урона не даёт', () => {
    expect(computeLevelMetrics([ev(1, 'hit', 12)], meta).lengthDamage).toBe(0);
  });
  it('длина, упавшая вне hit, потом hit: считается от последней известной', () => {
    // berry поднимает до 14, hit роняет до 9 → 5
    expect(computeLevelMetrics([ev(1, 'berry', 14), ev(2, 'hit', 9)], meta).lengthDamage).toBe(5);
  });
  it('смерть урон не добавляет, неотсортированный журнал сортируется', () => {
    const m = computeLevelMetrics([ev(3, 'death', 1, { cause: 'mine' }), ev(2, 'hit', 4), ev(1, 'hit', 8)], meta);
    expect(m.lengthDamage).toBe(2 + 4);
  });
});

describe('аудит метрик: причины смерти', () => {
  it('без смертей — пустой объект', () => {
    expect(computeLevelMetrics([ev(1, 'hit', 5)], meta).deathCauses).toEqual({});
  });
  it('смерть без cause попадает в unknown', () => {
    expect(computeLevelMetrics([ev(1, 'death', 0)], meta).deathCauses).toEqual({ unknown: 1 });
  });
  it('разные причины считаются раздельно', () => {
    const m = computeLevelMetrics([ev(1, 'death', 0, { cause: 'mine' }), ev(2, 'death', 0, { cause: 'wall' }), ev(3, 'death', 0, { cause: 'mine' })], meta);
    expect(m.deathCauses).toEqual({ mine: 2, wall: 1 });
  });
});

describe('аудит метрик: доля разрушенного бонусами', () => {
  it('нет closedCells — 0, без деления на ноль', () => {
    expect(computeLevelMetrics([ev(1, 'bonus_break', 10, { count: 5 })], { ...meta, closedCells: 0 }).bonusDestroyedShare).toBe(0);
  });
  it('bonus_break без count считается как 0', () => {
    expect(computeLevelMetrics([ev(1, 'bonus_break')], meta).bonusDestroyedShare).toBe(0);
  });
  it('считает только bonus_break, а не bonus', () => {
    expect(computeLevelMetrics([ev(1, 'bonus', 10, { count: 50 }), ev(2, 'bonus_break', 10, { count: 25 })], meta).bonusDestroyedShare).toBe(0.25);
  });
  it('можно разрушить всё: доля 1', () => {
    expect(computeLevelMetrics([ev(1, 'bonus_break', 10, { count: 100 })], meta).bonusDestroyedShare).toBe(1);
  });
});

describe('аудит метрик: смерть на 1-м тике', () => {
  const log = [ev(1, 'death', 2, { cause: 'mine' })];
  it('без durationTicks: уровень длится 1 тик, все числа конечны', () => {
    const m = computeLevelMetrics(log, { ...meta, durationTicks: undefined });
    expect(m.deathCauses).toEqual({ mine: 1 });
    expect(m.longestQuietSec).toBe(1);
    expect(m.eventsPerMin).toBe(60); // 1 событие за 1 с
    expect(m.lengthDamage).toBe(0);
    expect(m.timeToFirstBonusSec).toBeNull();
    for (const v of Object.values(m)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
  });
  it('с durationTicks: пауза — хвост после смерти', () => {
    const m = computeLevelMetrics(log, meta);
    expect(m.longestQuietSec).toBe(59);
    expect(m.eventsPerMin).toBe(1);
  });
  it('смерть на тике 0 при durationTicks=0 не ломает частоты', () => {
    const m = computeLevelMetrics([ev(0, 'death', 0, { cause: 'mine' })], { ...meta, durationTicks: 0 });
    expect(m.eventsPerMin).toBe(0);
    expect(m.longestQuietSec).toBe(0);
    expect(m.deathCauses).toEqual({ mine: 1 });
  });
});
