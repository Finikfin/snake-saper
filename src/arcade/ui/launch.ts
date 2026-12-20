// Запуск игры (T-225): новый игрок сразу попадает в «Первую минуту», затем — в уровень 1 без промежуточных экранов.
// Старый режим (кампания, окно приветствия) включается в настройках.
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const TUTORIAL_KEY = 'arcade.tutorial.v1';
export const LEGACY_KEY = 'arcade.legacy.v1';
// Свой ключ, а не общий с кампанией: мультик в новом запуске должны увидеть и те, кто уже играл.
export const INTRO_KEY = 'arcade.intro.v1';

export type LaunchPlan = 'legacy' | 'tutorial' | 'home';

const defStore = (): Store | null => (typeof localStorage === 'undefined' ? null : localStorage);

function get(key: string, store: Pick<Storage, 'getItem'> | null): boolean {
  try {
    return store?.getItem(key) === '1';
  } catch {
    return false;
  }
}

function set(key: string, on: boolean, store: Pick<Storage, 'setItem'> | null): void {
  try {
    store?.setItem(key, on ? '1' : '0');
  } catch {
    /* хранилище недоступно — игра работает и без него */
  }
}

export const isLegacy = (store: Pick<Storage, 'getItem'> | null = defStore()): boolean => get(LEGACY_KEY, store);
export const setLegacy = (on: boolean, store: Pick<Storage, 'setItem'> | null = defStore()): void => set(LEGACY_KEY, on, store);
export const tutorialDone = (store: Pick<Storage, 'getItem'> | null = defStore()): boolean => get(TUTORIAL_KEY, store);
export const markTutorialDone = (store: Pick<Storage, 'setItem'> | null = defStore()): void => set(TUTORIAL_KEY, true, store);

export const arcadeIntroSeen = (store: Pick<Storage, 'getItem'> | null = defStore()): boolean => get(INTRO_KEY, store);
export const markArcadeIntroSeen = (store: Pick<Storage, 'setItem'> | null = defStore()): void => set(INTRO_KEY, true, store);

/** Что показать при запуске: старый режим, обучение (новый игрок) или экран «Играть» с путём эпохи. */
export function launchPlan(store: Store | null = defStore()): LaunchPlan {
  if (isLegacy(store)) return 'legacy';
  return tutorialDone(store) ? 'home' : 'tutorial';
}
