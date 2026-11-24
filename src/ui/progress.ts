import { config } from '../config';
import type { LevelDef } from '../core/level';
import { LAST_TUTORIAL_ID, LEVELS, levelsOfWorld } from '../levels/campaign';
import { storage } from '../storage/storage';

/** Режим просмотра: всё открыто. */
const unlocked = (): boolean => storage.loadSettings().unlockAll;

/** Звёзды мира (из 18). */
export function worldStars(w: number): number {
  return levelsOfWorld(w).reduce((a, l) => a + storage.starsOf(l.id), 0);
}

export function totalStars(): number {
  return LEVELS.filter((l) => l.world > 0).reduce((a, l) => a + storage.starsOf(l.id), 0);
}

export const passed = (id: string): boolean => storage.starsOf(id) > 0;

/** Мир (эпоха) пройден, когда пройден его последний уровень (испытание). */
export const worldPassed = (w: number): boolean => {
  const ls = levelsOfWorld(w);
  return ls.length > 0 && passed(ls[ls.length - 1].id);
};

/** Мир открыт: первый мир и обучение — всегда, дальше нужно 12 из 18 звёзд предыдущего. */
export function worldOpen(w: number): boolean {
  if (w <= 1 || unlocked()) return true;
  return worldStars(w - 1) >= config.stars.worldUnlock && worldPassed(w - 1);
}

/** Сколько ещё звёзд нужно, чтобы открыть мир. */
export function starsNeeded(w: number): number {
  if (w <= 1) return 0;
  return Math.max(0, config.stars.worldUnlock - worldStars(w - 1));
}

/** Уровень открыт: мир открыт и предыдущий уровень мира пройден. */
export function levelOpen(def: LevelDef): boolean {
  if (unlocked()) return true;
  if (!worldOpen(def.world)) return false;
  if (def.index === 1) return true;
  return passed(levelsOfWorld(def.world)[def.index - 2].id);
}

/** Следующий непройденный уровень для кнопки «Продолжить». */
export function continueLevel(): LevelDef {
  const last = LEVELS.find((l) => l.id === LAST_TUTORIAL_ID)!;
  if (!storage.profile().tutorialSeen && !passed(last.id)) {
    return LEVELS.find((l) => l.world === 0 && !passed(l.id)) ?? last;
  }
  const open = LEVELS.filter((l) => l.world > 0 && levelOpen(l));
  return open.find((l) => !passed(l.id)) ?? open[open.length - 1] ?? LEVELS.find((l) => l.world === 1)!;
}

export const endlessOpen = (): boolean => unlocked() || worldPassed(6);

/** Закрытые режимы: что нужно для открытия (null — открыт). */
export function modeLock(mode: string): string | null {
  if (unlocked()) return null;
  if (mode === 'chaos' && !worldPassed(1)) return 'Пройдите эпоху «Первичный океан»';
  if (mode === 'hunt' && !worldPassed(1)) return 'Пройдите эпоху «Первичный океан»';
  if (mode === 'endless' && !endlessOpen()) return 'Откроется в следующих эпохах';
  return null;
}

/** Окрас открыт, когда пройден его мир. */
export const skinOpen = (world: number): boolean => world === 0 || unlocked() || worldPassed(world);
