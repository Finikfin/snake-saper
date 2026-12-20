// Статистика прототипов ядра: каждая попытка (жизнь) уровня — одна запись в localStorage.
// Сессия — заход на уровень до победы или 3-й смерти; оценки опроса пишутся в её последнюю попытку.
import type { ProtoVariant } from '../core/level';

export type ProtoResult = 'win' | 'mine' | 'self' | 'wall';

export interface ProtoAttempt {
  session: string;
  variant: ProtoVariant;
  level: number;
  /** Когда закончилась попытка, мс с 1970. */
  at: number;
  timeMs: number;
  result: ProtoResult;
  dug: number;
  swipes: number;
  /** Только A: сколько змейка простояла в упоре. */
  stallMs?: number;
  /** Опрос «Было интересно?» 1–5. */
  fun?: number;
  /** Опрос «Было понятно, что делать?» 1–5. */
  clear?: number;
}

export interface ProtoSettings {
  /** A: голод в упоре. */
  hunger: boolean;
  /** B: голова-сенсор. */
  sense: boolean;
}

const K_ATT = 'snake-sweeper:protoAttempts';
const K_PROG = 'snake-sweeper:protoProgress';
const K_SET = 'snake-sweeper:protoSettings';

function read<T>(key: string, def: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : def;
  } catch {
    return def;
  }
}

function write(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* приватный режим или нет места */
  }
}

export function attempts(): ProtoAttempt[] {
  const a = read<ProtoAttempt[]>(K_ATT, []);
  return Array.isArray(a) ? a : [];
}

export function addAttempt(a: ProtoAttempt): void {
  const all = attempts();
  all.push(a);
  write(K_ATT, all);
}

/** Оценка опроса — в последнюю попытку сессии. */
export function rateSession(session: string, key: 'fun' | 'clear', value: number): void {
  const all = attempts();
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].session !== session) continue;
    all[i][key] = value;
    write(K_ATT, all);
    return;
  }
}

export function clearStats(): void {
  write(K_ATT, []);
}

/** Пройденные уровни по вариантам. */
export function passedLevels(v: ProtoVariant): number[] {
  const p = read<Partial<Record<ProtoVariant, number[]>>>(K_PROG, {});
  return Array.isArray(p[v]) ? p[v]! : [];
}

export function markPassed(v: ProtoVariant, level: number): void {
  const p = read<Partial<Record<ProtoVariant, number[]>>>(K_PROG, {});
  const list = new Set(Array.isArray(p[v]) ? p[v] : []);
  list.add(level);
  p[v] = [...list].sort((a, b) => a - b);
  write(K_PROG, p);
}

export function levelOpen(v: ProtoVariant, level: number): boolean {
  return level === 1 || passedLevels(v).includes(level - 1);
}

export function protoSettings(): ProtoSettings {
  const s = read<Partial<ProtoSettings>>(K_SET, {});
  return { hunger: s.hunger === true, sense: s.sense !== false };
}

export function saveProtoSettings(s: ProtoSettings): void {
  write(K_SET, s);
}

export interface ProtoRow {
  variant: ProtoVariant;
  level: number;
  sessions: number;
  attempts: number;
  /** Доля сессий с победой, 0–1. */
  passRate: number;
  /** Среднее время победной попытки, мс (null — побед нет). */
  avgWinMs: number | null;
  avgDeaths: number;
  avgFun: number | null;
  avgClear: number | null;
  avgStallMs: number | null;
}

const avg = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Средние по варианту и уровню. */
export function summary(list: ProtoAttempt[] = attempts()): ProtoRow[] {
  const groups = new Map<string, ProtoAttempt[]>();
  for (const a of list) {
    const k = `${a.variant}|${a.level}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(a);
  }
  const rows: ProtoRow[] = [];
  for (const [k, g] of groups) {
    const [variant, level] = k.split('|');
    const sessions = new Map<string, ProtoAttempt[]>();
    for (const a of g) {
      if (!sessions.has(a.session)) sessions.set(a.session, []);
      sessions.get(a.session)!.push(a);
    }
    const ss = [...sessions.values()];
    const wins = g.filter((a) => a.result === 'win');
    rows.push({
      variant: variant as ProtoVariant,
      level: Number(level),
      sessions: ss.length,
      attempts: g.length,
      passRate: ss.filter((s) => s.some((a) => a.result === 'win')).length / ss.length,
      avgWinMs: avg(wins.map((a) => a.timeMs)),
      avgDeaths: avg(ss.map((s) => s.filter((a) => a.result !== 'win').length)) ?? 0,
      avgFun: avg(g.filter((a) => a.fun).map((a) => a.fun!)),
      avgClear: avg(g.filter((a) => a.clear).map((a) => a.clear!)),
      avgStallMs: variant === 'A' ? avg(g.map((a) => a.stallMs ?? 0)) : null,
    });
  }
  return rows.sort((a, b) => a.variant.localeCompare(b.variant) || a.level - b.level);
}
