/**
 * Боты «Выживания» (T-656, docs/mechanics/mode-survival.md §8): жадный, осторожный, мастер, случайный и «кружащий на месте».
 * Прогон одной партии и сводка метрик ГДД. Модуль чистый: без DOM, без Math.random (сид даёт вызывающий).
 */
import type { Dir } from '../../evo/run';
import { Arena } from './arena';
import { ArenaBot, botRng, type BotSkill } from './bot';
import { survivalRules, type SurvivalOptions } from './survival';

export type SurvivalBotKind = 'greedy' | 'cautious' | 'master' | 'random' | 'circler';
export const SURVIVAL_BOTS: readonly SurvivalBotKind[] = ['greedy', 'cautious', 'master', 'random', 'circler'];

const DIRS: readonly Dir[] = ['up', 'right', 'down', 'left'];
const OPP: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
/** Кружение по периметру 3×3 (8 клеток, больше длины змейки): «стою на месте и кручусь». */
const CIRCLE: readonly Dir[] = ['right', 'right', 'down', 'down', 'left', 'left', 'up', 'up'];

export interface SurvivalResult {
  bot: SurvivalBotKind;
  seed: number;
  /** Глубина в конце партии. */
  depth: number;
  ticks: number;
  /** Секунд игры (тики считаются по tickMs своей глубины). */
  seconds: number;
  /** Причина смерти (edge, mine, hunter, self) или `alive`, если партию оборвал лимит тиков. */
  cause: string;
  maxLength: number;
  /** Сколько раз край отрезал хвост (≥ 1 сегмента) и сколько — ≥ 2 сегментов («сброс хвоста»). */
  edgeCuts: number;
  edgeCuts2: number;
  /** Событий (без шагов) на 10 секунд. */
  eventsPer10s: number;
  /** Самая долгая пауза без события, секунд. */
  longestQuietSec: number;
  /** Секунд до первой ягоды (null — не съела). */
  firstBerrySec: number | null;
  /** Секунд до первого сдвига. */
  firstScrollSec: number | null;
  /** Потеря длины (мины, мобы, край, укус) на 10 рядов. */
  lengthDamagePer10Rows: number;
  /** Рядов, въехавших без решаемого по цифрам поля. */
  unfairRows: number;
  rows: number;
  /** Сколько длины потеряно по причинам (mine, hunter, edge, self). */
  lostBy: Record<string, number>;
}

/** Выбор хода ботом вида kind (для тестов и скриптов — одна точка правды). */
export function makeSurvivalBot(kind: SurvivalBotKind, seed: number): (a: Arena) => Dir {
  if (kind === 'greedy' || kind === 'cautious' || kind === 'master') {
    const skill: BotSkill = kind === 'greedy' ? 0 : kind === 'cautious' ? 1 : 2;
    const bot = new ArenaBot(skill, seed);
    return (a) => bot.choose(a);
  }
  if (kind === 'circler') {
    let i = 0;
    return () => CIRCLE[i++ % CIRCLE.length];
  }
  const rnd = botRng(seed ^ 0x7777);
  let last: Dir = 'right';
  return (a) => {
    const opts = DIRS.filter((d) => d !== OPP[last]);
    // Случайный бот не упирается в край лбом: иначе он просто стоит.
    const w = a.layout.w;
    const h = a.layout.h;
    const hd = a.run.head;
    const ok = opts.filter((d) => {
      const x = hd.x + (d === 'right' ? 1 : d === 'left' ? -1 : 0);
      const y = hd.y + (d === 'down' ? 1 : d === 'up' ? -1 : 0);
      return x >= 0 && y >= 0 && x < w && y < h;
    });
    const pool = ok.length ? ok : opts;
    last = pool[Math.floor(rnd() * pool.length)];
    return last;
  };
}

/** Одна партия: бот играет, пока змейка жива или не вышел лимит тиков. */
export function playSurvival(kind: SurvivalBotKind, seed: number, opts: SurvivalOptions & { maxTicks?: number } = {}): SurvivalResult {
  const a = new Arena(survivalRules(opts), seed);
  const choose = makeSurvivalBot(kind, seed);
  const maxTicks = opts.maxTicks ?? 4000;
  let seconds = 0;
  let stalled = 0;
  let firstScrollSec: number | null = null;
  const secAt = new Map<number, number>();
  for (let t = 0; t < maxTicks * 3 && a.outcome === 'playing' && a.tickCount < maxTicks; t++) {
    a.input(choose(a));
    const before = a.rules.tickMs;
    if (a.tick()) {
      stalled = 0;
      seconds += before / 1000;
      secAt.set(a.tickCount, seconds);
      if (firstScrollSec === null && a.depth > 0) firstScrollSec = seconds;
    } else if (++stalled > 60) break;
  }
  const sec = (tick: number): number => secAt.get(tick) ?? seconds;
  let edgeCuts = 0;
  let edgeCuts2 = 0;
  let prevLen = a.rules.startLength;
  const lostBy: Record<string, number> = {};
  const events = a.log.filter((e) => e.type !== 'move');
  let quiet = 0;
  let prevSec = 0;
  for (const e of a.log) {
    if (e.type === 'hit') {
      const lost = prevLen - e.length;
      lostBy[e.kind ?? '?'] = (lostBy[e.kind ?? '?'] ?? 0) + Math.max(0, lost);
      if (e.kind === 'edge' && lost >= 1) edgeCuts++;
      if (e.kind === 'edge' && lost >= 2) edgeCuts2++;
    }
    prevLen = e.length;
  }
  for (const e of events) {
    quiet = Math.max(quiet, sec(e.tick) - prevSec);
    prevSec = sec(e.tick);
  }
  quiet = Math.max(quiet, seconds - prevSec);
  const death = a.log.find((e) => e.type === 'death');
  const berry = a.log.find((e) => e.type === 'berry');
  return {
    bot: kind,
    seed,
    depth: a.depth,
    ticks: a.tickCount,
    seconds,
    cause: death?.cause ?? (a.outcome === 'playing' ? 'alive' : a.outcome),
    maxLength: a.maxLength,
    edgeCuts,
    edgeCuts2,
    eventsPer10s: seconds > 0 ? (events.length / seconds) * 10 : 0,
    longestQuietSec: quiet,
    firstBerrySec: berry ? sec(berry.tick) : null,
    firstScrollSec,
    lengthDamagePer10Rows: a.depth > 0 ? (a.damageTaken / a.depth) * 10 : a.damageTaken,
    unfairRows: a.unfairRows,
    rows: a.depth,
    lostBy,
  };
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((p, q) => p - q);
  return s.length ? (s[s.length >> 1] + s[(s.length - 1) >> 1]) / 2 : 0;
};

export interface SurvivalSummary {
  bot: SurvivalBotKind;
  games: number;
  medianDepth: number;
  medianSeconds: number;
  /** Доля партий, доживших до глубины 15 / 40. */
  reach15: number;
  reach40: number;
  edgeDeathShare: number;
  edgeCutShare2: number;
  eventsPer10s: number;
  maxQuietSec: number;
  medianFirstBerrySec: number;
  lengthDamagePer10Rows: number;
  unfairRows: number;
  rows: number;
}

/** Сводка по N партиям одного бота (сиды 1…N). */
export function summarize(bot: SurvivalBotKind, games: number, opts: SurvivalOptions & { maxTicks?: number } = {}): SurvivalSummary {
  const rs: SurvivalResult[] = [];
  for (let seed = 1; seed <= games; seed++) rs.push(playSurvival(bot, seed, opts));
  const dead = rs.filter((r) => r.cause !== 'alive');
  const berry = rs.map((r) => r.firstBerrySec).filter((v): v is number => v !== null);
  const rows = rs.reduce((n, r) => n + r.rows, 0);
  return {
    bot,
    games,
    medianDepth: median(rs.map((r) => r.depth)),
    medianSeconds: median(rs.map((r) => r.seconds)),
    reach15: rs.filter((r) => r.depth >= 15).length / games,
    reach40: rs.filter((r) => r.depth >= 40).length / games,
    edgeDeathShare: dead.length ? dead.filter((r) => r.cause === 'edge').length / dead.length : 0,
    edgeCutShare2: rs.filter((r) => r.edgeCuts2 > 0).length / games,
    eventsPer10s: rs.reduce((n, r) => n + r.eventsPer10s, 0) / games,
    maxQuietSec: Math.max(...rs.map((r) => r.longestQuietSec)),
    medianFirstBerrySec: median(berry),
    lengthDamagePer10Rows: rs.reduce((n, r) => n + r.lengthDamagePer10Rows, 0) / games,
    unfairRows: rs.reduce((n, r) => n + r.unfairRows, 0),
    rows,
  };
}
