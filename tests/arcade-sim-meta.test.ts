import { describe, expect, it } from 'vitest';
import { dailySeed } from '../src/core/daily';
import {
  RANK_POINTS, currentStreak, dailyChallengeSeed, dailyDone, emptyMeta, loadMeta, nextDate, rankOf,
  recordRun, rewardFor, saveMeta, META_KEY, type KV,
} from '../src/arcade/sim/meta';

const mem = (): KV & { d: Record<string, string> } => {
  const d: Record<string, string> = {};
  return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => void (d[k] = v) };
};

describe('arcade meta', () => {
  it('ранг 1–10 по очкам', () => {
    expect(rankOf(0)).toBe(1);
    expect(rankOf(RANK_POINTS[9])).toBe(10);
    expect(rankOf(1e9)).toBe(10);
    expect(rankOf(RANK_POINTS[4] - 1)).toBe(4);
  });
  it('рекорды по режиму независимы', () => {
    const m = emptyMeta();
    recordRun(m, 'endless', { length: 12, timeSec: 80 });
    const o = recordRun(m, 'endless', { length: 9, timeSec: 120 });
    expect(m.modes.endless.bestLength).toBe(12);
    expect(m.modes.endless.bestTimeSec).toBe(120);
    expect(o.newRecord).toEqual({ length: false, time: true });
    expect(m.modes.blitz.runs).toBe(0);
  });
  it('блиц: время не рекорд и не очки', () => {
    const m = emptyMeta();
    const o = recordRun(m, 'blitz', { length: 10, timeSec: 90 });
    expect(m.modes.blitz.bestTimeSec).toBe(0);
    expect(o.points).toBe(50);
  });
  it('ранг растёт, награды падают в общий пул один раз', () => {
    const m = emptyMeta();
    const o = recordRun(m, 'endless', { length: 30, timeSec: 200, won: false });
    expect(o.rankUp).toBe(true);
    expect(o.rewards.length).toBe(o.rank - 1);
    expect(m.pool.length).toBe(o.rewards.length);
    const before = m.pool.length;
    recordRun(m, 'endless', { length: 1, timeSec: 1 });
    expect(m.pool.length).toBe(before);
    expect(rewardFor('endless', 1)).toBeNull();
    expect(rewardFor('endless', 2)?.kind).toBe('bonus');
    expect(rewardFor('endless', 3)?.kind).toBe('skin');
  });
  it('сид дня: один на дату, через core/daily', () => {
    expect(dailyChallengeSeed('2026-12-09')).toBe(dailySeed('2026-12-09'));
    expect(dailyChallengeSeed('2026-12-09')).not.toBe(dailyChallengeSeed('2026-12-10'));
  });
  it('испытание дня: одна попытка в зачёт', () => {
    const m = emptyMeta();
    const a = recordRun(m, 'daily', { length: 8, timeSec: 50 }, '2026-12-09');
    const b = recordRun(m, 'daily', { length: 20, timeSec: 80 }, '2026-12-09');
    expect(a.counted).toBe(true);
    expect(b.counted).toBe(false);
    expect(m.modes.daily.runs).toBe(1);
    expect(m.daily.results['2026-12-09'].length).toBe(8);
    expect(dailyDone(m, '2026-12-09')).toBe(true);
    expect(() => recordRun(m, 'daily', { length: 1, timeSec: 1 })).toThrow();
  });
  it('серия дней: растёт подряд, рвётся при пропуске, переход месяца', () => {
    const m = emptyMeta();
    for (const d of ['2026-12-30', '2026-12-31', '2027-01-01']) recordRun(m, 'daily', { length: 5, timeSec: 30 }, d);
    expect(m.daily.streak).toBe(3);
    expect(currentStreak(m, '2027-01-02')).toBe(3);
    expect(currentStreak(m, '2027-01-04')).toBe(0);
    recordRun(m, 'daily', { length: 5, timeSec: 30 }, '2027-01-05');
    expect(m.daily.streak).toBe(1);
    expect(m.daily.bestStreak).toBe(3);
    expect(nextDate('2028-02-28')).toBe('2028-02-29');
  });
  it('сохранение: круг туда-обратно и битые данные', () => {
    const s = mem();
    const m = emptyMeta();
    recordRun(m, 'endless', { length: 14, timeSec: 70 });
    recordRun(m, 'daily', { length: 6, timeSec: 40 }, '2026-12-09');
    saveMeta(s, m);
    expect(loadMeta(s)).toEqual(m);
    s.d[META_KEY] = '{oops';
    expect(loadMeta(s)).toEqual(emptyMeta());
    s.d[META_KEY] = JSON.stringify({ modes: { endless: { bestLength: -5, runs: 'x' } }, pool: [1, 'a'] });
    const l = loadMeta(s);
    expect(l.modes.endless.bestLength).toBe(0);
    expect(l.pool).toEqual(['a']);
    expect(loadMeta(null)).toEqual(emptyMeta());
  });
});
