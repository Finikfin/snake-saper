// Прогресс кампании по уровням: текущий уровень, звёзды, попытки (номер раскладки), скины, знакомство с событиями.
// Всё в localStorage, чтения и записи в try/catch.
import type { EvoEventKind } from '../evo/run';
import { SKINS, type Skin } from '../evo/skins';
import { features, type CampMode } from './config';
import { EPOCH_COUNT, LEVELS_PER_EPOCH, levelPos, TOTAL_LEVELS } from './levels';

/** У каждого режима свои уровни, звёзды и уроки. */
const KEYS: Record<CampMode, string> = { camp: 'snake-sweeper:camp', alt: 'snake-sweeper:alt' };
const MODE_KEY = 'snake-sweeper:campMode';
const BIOME_SKINS = 'snake-sweeper:evoSkins';

export interface CampProgress {
  /** Следующий непройденный уровень (сквозной номер, с 1). */
  current: number;
  /** Звёзды по уровням (0–3). */
  stars: Record<number, number>;
  /** Сколько попыток уровня начато (номер следующей раскладки). */
  attempts: Record<number, number>;
  /** Выбранный скин по эпохам. */
  skin: Record<number, string>;
  /** Эпохи, в которые игрок эволюционировал (их форма открыта). */
  evolved: number[];
  /** События, с которыми уже познакомили. */
  introSeen: EvoEventKind[];
  /** Уроки подсказчика, которые уже показаны. */
  coach?: string[];
}

function fresh(): CampProgress {
  return { current: 1, stars: {}, attempts: {}, skin: {}, evolved: [0], introSeen: [] };
}

/** Какой режим выбран на главном экране кампании. */
/** Режим кампании. С патча 2026-12-03 основной — «Альтернативный»; классика только за флагом features.classic. */
export function loadMode(): CampMode {
  if (!features.classic) return 'alt';
  try {
    return localStorage.getItem(MODE_KEY) === 'camp' ? 'camp' : 'alt';
  } catch {
    return 'alt';
  }
}

export function saveMode(m: CampMode): void {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    /* приватный режим */
  }
}

export function loadProgress(mode: CampMode = 'camp'): CampProgress {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS[mode]) || 'null') as Partial<CampProgress> | null;
    if (!raw) return fresh();
    const p = { ...fresh(), ...raw };
    p.current = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(p.current) || 1));
    return p;
  } catch {
    return fresh();
  }
}

export function saveProgress(p: CampProgress, mode: CampMode = 'camp'): void {
  try {
    localStorage.setItem(KEYS[mode], JSON.stringify(p));
  } catch {
    /* приватный режим */
  }
}

/** Эпоха открыта: в неё эволюционировали (или это эпоха 0). */
export function epochOpen(p: CampProgress, e: number): boolean {
  return e === 0 || p.evolved.includes(e) || levelPos(p.current).epoch >= e;
}

/** Уровень можно играть: пройден или это текущий. */
export function levelPlayable(p: CampProgress, n: number): boolean {
  return n <= p.current;
}

export function epochStars(p: CampProgress, e: number): number {
  let s = 0;
  for (let i = 1; i <= LEVELS_PER_EPOCH; i++) s += p.stars[e * LEVELS_PER_EPOCH + i] ?? 0;
  return s;
}

export function totalStars(p: CampProgress = loadProgress()): number {
  return Object.values(p.stars).reduce((a, b) => a + b, 0);
}

/** Сколько уровней эпохи пройдено. */
export function epochPassed(p: CampProgress, e: number): number {
  let s = 0;
  for (let i = 1; i <= LEVELS_PER_EPOCH; i++) if ((p.stars[e * LEVELS_PER_EPOCH + i] ?? 0) > 0) s++;
  return s;
}

// ---------------- скины ----------------

/** Скины за звёзды эпохи: 40★ и 60★. */
export const STAR_SKINS: Record<number, [string, string]> = {
  0: ['amoeba-rose', 'amoeba-gold'],
  1: ['fish-slick', 'fish-noodle'],
  2: ['lizard-ash', 'lizard-rustfen'],
};
export const STAR_THRESHOLDS = [40, 60];

function biomeUnlocked(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(BIOME_SKINS) || '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** Форма эпохи (первый скин эпохи) — открывается за эволюцию. */
export function formSkin(e: number): Skin | undefined {
  return SKINS.find((s) => s.epoch === e);
}

/** Почему скин открыт или как его открыть. */
export function skinStatus(p: CampProgress, s: Skin): { open: boolean; how: string } {
  const e = s.epoch;
  if (formSkin(e)?.id === s.id) return { open: epochOpen(p, e), how: 'форма эпохи — за эволюцию' };
  const star = STAR_SKINS[e]?.indexOf(s.id) ?? -1;
  if (star >= 0) {
    const need = STAR_THRESHOLDS[star];
    return { open: epochStars(p, e) >= need, how: `за ${need}★ в эпохе` };
  }
  if (s.biome) return { open: biomeUnlocked().has(s.id), how: 'за заход в биом' };
  return { open: epochOpen(p, e), how: '' };
}

/** Открытые скины эпохи. */
export function campSkins(p: CampProgress, e: number): Skin[] {
  return SKINS.filter((s) => s.epoch === e && skinStatus(p, s).open);
}

/** Выбранный скин эпохи (или форма эпохи). */
export function chosenSkin(p: CampProgress, e: number): string {
  const id = p.skin[e];
  const list = campSkins(p, e);
  return list.some((s) => s.id === id) ? id : (formSkin(e)?.id ?? '');
}

/** Скины, которые открылись бы при переходе со stars0 на stars1 в эпохе e. */
export function newStarSkins(e: number, stars0: number, stars1: number): Skin[] {
  const ids = STAR_SKINS[e] ?? [];
  return ids
    .filter((_, k) => stars0 < STAR_THRESHOLDS[k] && stars1 >= STAR_THRESHOLDS[k])
    .map((id) => SKINS.find((s) => s.id === id))
    .filter((s): s is Skin => !!s);
}

export const MAX_EPOCH = EPOCH_COUNT - 1;
