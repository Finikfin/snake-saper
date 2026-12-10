// Окно «Режимы» (II.0): 4 вкладки (Классика, Бесконечный, Блиц 90 с, Испытание дня) и инфографика меты из meta.ts.
// Модуль чистый: модель вкладки + HTML; запуск режима делает вызывающий (app.ts → ArcadeApp.play).
import { creatureSnapshot } from './creature';
import { ARENA_PRESETS, type ArenaModeId } from '../sim/rules';
import {
  MASTERY_MAX, RANK_POINTS, currentStreak, dailyDone, rankOf, rewardFor, type MetaState, type Reward,
} from '../sim/meta';

export interface ModeTab {
  id: ArenaModeId;
  title: string;
  /** Короткая подпись под иконкой. */
  label: string;
}

/** Порядок и названия вкладок. */
export const MODE_TABS: readonly ModeTab[] = [
  { id: 'classic', title: 'Классика', label: 'Классика' },
  { id: 'endless', title: 'Бесконечный', label: 'Бесконечный' },
  { id: 'blitz', title: 'Блиц 90 с', label: 'Блиц' },
  { id: 'daily', title: 'Испытание дня', label: 'Поле дня' },
];

export interface RankInfo {
  /** Ранг 1…MASTERY_MAX. */
  rank: number;
  points: number;
  /** Очки на текущем ранге и до следующего; на максимуме need = 0. */
  into: number;
  need: number;
  /** 0…1 — заполнение шкалы до следующего ранга. */
  fill: number;
  /** Награда за следующий ранг; null на максимуме. */
  next: Reward | null;
}

export function rankInfo(mode: ArenaModeId, points: number): RankInfo {
  const rank = rankOf(points);
  if (rank >= MASTERY_MAX) return { rank, points, into: 0, need: 0, fill: 1, next: null };
  const lo = RANK_POINTS[rank - 1];
  const hi = RANK_POINTS[rank];
  return { rank, points, into: points - lo, need: hi - lo, fill: Math.min(1, Math.max(0, (points - lo) / (hi - lo))), next: rewardFor(mode, rank + 1) };
}

export interface DayCell {
  date: string;
  done: boolean;
  today: boolean;
}

export interface TabModel {
  id: ArenaModeId;
  title: string;
  rank: RankInfo;
  bestLength: number;
  bestTimeSec: number;
  runs: number;
  /** Только у «Испытания дня». */
  daily?: { streak: number; bestStreak: number; doneToday: boolean; days: DayCell[]; today: string };
}

/** Прошлые `n` дат, заканчивая `today`, от старых к новым. */
export function lastDays(today: string, n: number): string[] {
  const out: string[] = [];
  const t = new Date(`${today}T00:00:00Z`);
  for (let i = 0; i < n; i++) {
    out.unshift(t.toISOString().slice(0, 10));
    t.setUTCDate(t.getUTCDate() - 1);
  }
  return out;
}

export function tabModel(meta: MetaState, mode: ArenaModeId, today: string): TabModel {
  const rec = meta.modes[mode];
  const title = MODE_TABS.find((t) => t.id === mode)!.title;
  const m: TabModel = {
    id: mode, title, rank: rankInfo(mode, rec.points), bestLength: rec.bestLength, bestTimeSec: rec.bestTimeSec, runs: rec.runs,
  };
  if (mode === 'daily') {
    m.daily = {
      streak: currentStreak(meta, today),
      bestStreak: meta.daily.bestStreak,
      doneToday: dailyDone(meta, today),
      today,
      days: lastDays(today, 7).map((date) => ({ date, done: date in meta.daily.results, today: date === today })),
    };
  }
  return m;
}

export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Одна строка про режим; числа берутся из пресета ArenaRules. */
export function modeBlurb(mode: ArenaModeId): string {
  const r = ARENA_PRESETS[mode];
  if (mode === 'endless') return 'Волны растут, пока жив';
  if (mode === 'blitz') return `${r.durationSec} с на всё, поле зарастает ×2`;
  if (mode === 'daily') return 'Одно поле на всех, одна попытка';
  return 'Дорасти до цели';
}

/** Иконки режимов из кита (public/sprites/ui). */
const MODE_ICON: Record<ArenaModeId, string> = {
  classic: 'sprites/ui/evo-0.png',
  endless: 'sprites/ui/mode-endless.png',
  blitz: 'sprites/ui/mode-blitz.png',
  daily: 'sprites/ui/mode-daily.png',
};

/** Значок награды: бонус — молния из кита, скин — капля краски. */
function rewardIcon(r: Reward): string {
  return r.kind === 'skin'
    ? '<svg class="mw-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c3.6 4.3 6.5 7.6 6.5 11.2a6.5 6.5 0 0 1-13 0C5.5 10.1 8.4 6.8 12 2.5Z" fill="#7fe0e0" stroke="#0b1a22" stroke-width="1.6" stroke-linejoin="round"/></svg>'
    : `<img class="mw-ic" src="${MODE_ICON.blitz}" alt="" draggable="false">`;
}

/** Что даёт следующий ранг: подпись у полосы. */
export function rewardName(r: Reward): string {
  return r.kind === 'skin' ? 'Скин' : 'Бонус';
}

function statsHtml(m: TabModel): string {
  const cell = (v: string, l: string) => `<div class="mw-stat"><b>${v}</b><span>${l}</span></div>`;
  const cells = [cell(String(m.bestLength), 'лучшая длина')];
  if (m.id !== 'classic') cells.push(cell(fmtTime(m.bestTimeSec), 'лучшее время'));
  cells.push(cell(String(m.runs), 'забегов'));
  return `<div class="mw-stats">${cells.join('')}</div>`;
}

function rankHtml(m: TabModel): string {
  const r = m.rank;
  const pips = Array.from({ length: MASTERY_MAX }, (_, i) => `<i class="${i < r.rank ? 'on' : ''}"></i>`).join('');
  const bar = r.next
    ? `<div class="mw-bar" role="img" aria-label="До ранга ${r.rank + 1}: ${r.into} из ${r.need}"><div style="width:${Math.round(r.fill * 100)}%"></div></div><div class="mw-next"><span class="mw-nl">${rewardIcon(r.next)}${rewardName(r.next)} за ранг ${r.rank + 1}</span><span class="mw-pts">${r.into} / ${r.need}</span></div>`
    : '<div class="mw-bar full"><div style="width:100%"></div></div><div class="mw-next"><span>Максимальный ранг</span></div>';
  return `<div class="mw-rank"><div class="mw-rn"><small>Ранг</small><b>${r.rank}</b></div><div class="mw-rr"><div class="mw-pips">${pips}</div>${bar}</div></div>`;
}

const FLAME = '<svg class="mw-flame" viewBox="5 1.5 14 20" aria-hidden="true"><path d="M12 2.5c1 4-2.5 5.6-2.5 9.2 0 1.4.8 2.4 1.6 2.9-.2-2.4 1.2-3.5 2.2-4.8 2 2 3.7 3.5 3.7 6.1a5 5 0 0 1-10 0c0-1.7.7-3 1.7-4.1C9 8.4 11.6 6.8 12 2.5Z" fill="#ffc978"/></svg>';

function dailyHtml(d: NonNullable<TabModel['daily']>): string {
  const cells = d.days
    .map((c) => `<i class="${c.done ? 'on' : ''}${c.today ? ' today' : ''}" title="${c.date}"></i>`)
    .join('');
  return `<div class="mw-daily"><div class="mw-streak"><b>${FLAME}${d.streak}</b><span>дней подряд, рекорд ${d.bestStreak}</span></div><div class="mw-days" aria-label="Последние 7 дней">${cells}</div></div>`;
}

/** Подпись кнопки: попытка Испытания дня в зачёт одна, дальше — тренировка. */
export function playLabel(m: TabModel): string {
  return m.daily?.doneToday ? 'Тренировка' : 'Играть';
}

/** HTML окна: ряд иконок-режимов + панель активного режима. Название режима — заголовок панели, у иконок только aria-label. */
export function modesHtml(meta: MetaState, active: ArenaModeId, today: string): string {
  const tabs = MODE_TABS.map(
    (t) => `<button role="tab" class="mw-tab${t.id === active ? ' on' : ''}" data-mw-tab="${t.id}" aria-selected="${t.id === active}" aria-label="${esc(t.title)}"><img src="${t.id === 'classic' ? (creatureSnapshot(0) ?? MODE_ICON.classic) : MODE_ICON[t.id]}" alt="" draggable="false"><span class="mw-tab-l">${esc(t.label)}</span></button>`,
  ).join('');
  const m = tabModel(meta, active, today);
  const body = `<div class="mw-panel" role="tabpanel"><h3 class="mw-title">${esc(m.title)}</h3><p class="mw-blurb">${esc(modeBlurb(active))}</p>${rankHtml(m)}${statsHtml(m)}${m.daily ? dailyHtml(m.daily) : ''}<button class="btn btn-primary mw-play" data-mw-play="${active}" style="background-image:url(sprites/ui/btn-normal.png)">${playLabel(m)}</button></div>`;
  return `<div class="mw"><div class="mw-tabs" role="tablist">${tabs}</div>${body}</div>`;
}

/** Дата-строка YYYY-MM-DD по местному времени. */
export function todayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
