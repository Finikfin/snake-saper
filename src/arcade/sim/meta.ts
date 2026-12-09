/**
 * Мета режимов (II.0, I.7): рекорды, ранг мастерства 1–10, награды в общий пул, Испытание дня.
 * Модуль чистый: хранилище и время приходят снаружи (Storage-подобный объект, дата-строка).
 * Режимы — пресеты ArenaRules (rules.ts); здесь только учёт результатов.
 */
import { dailySeed } from '../../core/daily';
import type { ArenaModeId } from './rules';

export const MASTERY_MAX = 10;
export const META_KEY = 'arcade.meta.v1';

/** Очки мастерства, нужные для ранга r (индекс r-1): ранг 1 — со старта. */
export const RANK_POINTS: readonly number[] = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200];

export type RewardKind = 'skin' | 'bonus';
export interface Reward {
  kind: RewardKind;
  id: string;
}

/** Награда за ранг (2–10): чередуются бонус и скин; id уникальны по режиму. */
export function rewardFor(mode: ArenaModeId, rank: number): Reward | null {
  if (rank < 2 || rank > MASTERY_MAX) return null;
  return { kind: rank % 2 === 0 ? 'bonus' : 'skin', id: `${mode}-r${rank}` };
}

export interface RunResult {
  /** Максимальная длина за попытку. */
  length: number;
  /** Сколько секунд прожили. */
  timeSec: number;
  /** Цель режима достигнута (классика). */
  won?: boolean;
}

export interface ModeRecord {
  bestLength: number;
  bestTimeSec: number;
  runs: number;
  points: number;
}

export interface DailyState {
  /** Даты (YYYY-MM-DD), в которые попытка уже засчитана, с результатом. */
  results: Record<string, RunResult>;
  streak: number;
  bestStreak: number;
  lastDate: string | null;
}

export interface MetaState {
  modes: Record<ArenaModeId, ModeRecord>;
  daily: DailyState;
  /** Общий пул наград (скины и бонусы), ключ `kind:id`. */
  pool: string[];
}

export interface RunOutcome {
  /** false — попытка Испытания дня не в зачёт (уже была). */
  counted: boolean;
  points: number;
  rank: number;
  rankUp: boolean;
  newRecord: { length: boolean; time: boolean };
  rewards: Reward[];
}

const MODE_IDS: ArenaModeId[] = ['classic', 'endless', 'blitz', 'daily'];

export function emptyMeta(): MetaState {
  const modes = {} as Record<ArenaModeId, ModeRecord>;
  for (const m of MODE_IDS) modes[m] = { bestLength: 0, bestTimeSec: 0, runs: 0, points: 0 };
  return { modes, daily: { results: {}, streak: 0, bestStreak: 0, lastDate: null }, pool: [] };
}

/** Ранг 1–10 по очкам. */
export function rankOf(points: number): number {
  let r = 1;
  for (let i = 1; i < RANK_POINTS.length; i++) if (points >= RANK_POINTS[i]) r = i + 1;
  return r;
}

/** Очки за попытку: длина главная, время — вторая по значимости, победа — бонус. */
export function runPoints(mode: ArenaModeId, res: RunResult): number {
  const len = Math.max(0, Math.floor(res.length));
  const time = Math.max(0, Math.floor(res.timeSec));
  const timePart = mode === 'blitz' ? 0 : Math.floor(time / 10); // блиц меряет только длину
  return len * 5 + timePart + (res.won ? 25 : 0);
}

/** Следующий день после YYYY-MM-DD. */
export function nextDate(key: string): string {
  let [y, m, d] = key.split('-').map(Number);
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  if (++d > dim) {
    d = 1;
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Сид Испытания дня: один на дату у всех (src/core/daily.ts). */
export function dailyChallengeSeed(date: string): number {
  return dailySeed(date);
}

/** Попытка дня уже в зачёте? */
export function dailyDone(meta: MetaState, date: string): boolean {
  return date in meta.daily.results;
}

/** Серия на дату `today`: оборвана, если ни вчера, ни сегодня попытки в зачёте нет. */
export function currentStreak(meta: MetaState, today: string): number {
  const d = meta.daily;
  if (d.lastDate === today) return d.streak;
  if (d.lastDate && nextDate(d.lastDate) === today) return d.streak;
  return 0;
}

/**
 * Учесть результат. Для 'daily' нужна дата; повторная попытка за ту же дату не в зачёт (counted:false).
 * Меняет meta на месте.
 */
export function recordRun(meta: MetaState, mode: ArenaModeId, res: RunResult, date?: string): RunOutcome {
  const rec = meta.modes[mode];
  if (mode === 'daily') {
    if (!date) throw new Error('daily: нужна дата');
    if (dailyDone(meta, date)) {
      return {
        counted: false, points: 0, rank: rankOf(rec.points), rankUp: false,
        newRecord: { length: false, time: false }, rewards: [],
      };
    }
    const d = meta.daily;
    d.streak = d.lastDate && nextDate(d.lastDate) === date ? d.streak + 1 : 1;
    d.bestStreak = Math.max(d.bestStreak, d.streak);
    d.lastDate = date;
    d.results[date] = { length: res.length, timeSec: res.timeSec, won: !!res.won };
  }
  const before = rankOf(rec.points);
  const pts = runPoints(mode, res);
  const newRecord = { length: res.length > rec.bestLength, time: mode !== 'blitz' && res.timeSec > rec.bestTimeSec };
  if (newRecord.length) rec.bestLength = res.length;
  if (newRecord.time) rec.bestTimeSec = res.timeSec;
  rec.runs++;
  rec.points += pts;
  const rank = rankOf(rec.points);
  const rewards: Reward[] = [];
  for (let r = before + 1; r <= rank; r++) {
    const rw = rewardFor(mode, r);
    if (rw && !meta.pool.includes(`${rw.kind}:${rw.id}`)) {
      meta.pool.push(`${rw.kind}:${rw.id}`);
      rewards.push(rw);
    }
  }
  return { counted: true, points: pts, rank, rankUp: rank > before, newRecord, rewards };
}

/** Минимальный интерфейс хранилища (localStorage подходит). */
export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

/** Читает сохранение; битые данные дают чистое состояние поля за полем. */
export function loadMeta(store: KV | null): MetaState {
  const m = emptyMeta();
  let raw: unknown = null;
  try {
    const s = store?.getItem(META_KEY);
    raw = s ? JSON.parse(s) : null;
  } catch {
    return m;
  }
  if (!raw || typeof raw !== 'object') return m;
  const o = raw as Partial<MetaState>;
  for (const id of MODE_IDS) {
    const r = o.modes?.[id];
    if (r) m.modes[id] = { bestLength: num(r.bestLength), bestTimeSec: num(r.bestTimeSec), runs: num(r.runs), points: num(r.points) };
  }
  const d = o.daily;
  if (d && typeof d === 'object') {
    for (const [k, v] of Object.entries(d.results ?? {})) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v) m.daily.results[k] = { length: num(v.length), timeSec: num(v.timeSec), won: !!v.won };
    }
    m.daily.streak = num(d.streak);
    m.daily.bestStreak = num(d.bestStreak);
    m.daily.lastDate = typeof d.lastDate === 'string' ? d.lastDate : null;
  }
  if (Array.isArray(o.pool)) m.pool = o.pool.filter((x): x is string => typeof x === 'string');
  return m;
}

export function saveMeta(store: KV | null, meta: MetaState): void {
  store?.setItem(META_KEY, JSON.stringify(meta));
}
