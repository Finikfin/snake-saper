// Вибрация на взаимодействиях. В Telegram — встроенный HapticFeedback (работает и на iPhone),
// в браузере — navigator.vibrate (Android). Выключается вместе со звуком в настройках (haptic.enabled).

type Impact = 'light' | 'medium' | 'heavy' | 'rigid' | 'soft';
type Note = 'error' | 'success' | 'warning';

interface TgHaptic {
  impactOccurred(s: Impact): void;
  notificationOccurred(t: Note): void;
  selectionChanged(): void;
}

function tg(): TgHaptic | null {
  const w = window as unknown as { Telegram?: { WebApp?: { HapticFeedback?: TgHaptic; initData?: string } } };
  const app = w.Telegram?.WebApp;
  return app?.initData && app.HapticFeedback ? app.HapticFeedback : null;
}

const VIBRO: Record<string, number | number[]> = {
  tap: 8,
  pickup: [10, 30, 16],
  loss: [60, 40, 90],
  light: 12,
  medium: 22,
  heavy: 40,
  success: [18, 60, 28],
  warning: [30, 50, 30],
  error: [50, 40, 70],
};

let last = 0;

export const haptic = {
  enabled: true,

  /** Удар: light — шаг/открытие, medium — обезвреживание/упор, heavy — взрыв/смерть. */
  impact(s: 'light' | 'medium' | 'heavy'): void {
    if (!this.enabled) return;
    // Не чаще 20 раз в секунду — иначе на каскадах телефон гудит без перерыва.
    const now = performance.now();
    if (s === 'light' && now - last < 50) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred(s);
      else navigator.vibrate?.(VIBRO[s]);
    } catch {
      /* нет вибрации */
    }
  },

  notify(t: Note): void {
    if (!this.enabled) return;
    try {
      const h = tg();
      if (h) h.notificationOccurred(t);
      else navigator.vibrate?.(VIBRO[t]);
    } catch {
      /* нет вибрации */
    }
  },

  /** Подбор рассыпанной длины: короткий бодрый «тик-тик». */
  pickup(): void {
    if (!this.enabled) return;
    try {
      const h = tg();
      if (h) h.impactOccurred('rigid');
      else navigator.vibrate?.(VIBRO.pickup);
    } catch {
      /* нет вибрации */
    }
  },

  /** Потеря длины: тяжёлый двойной удар. */
  loss(): void {
    if (!this.enabled) return;
    try {
      const h = tg();
      if (h) h.notificationOccurred('error');
      else navigator.vibrate?.(VIBRO.loss);
    } catch {
      /* нет вибрации */
    }
  },

  /** Нажатие кнопки / выбор. */
  tap(): void {
    if (!this.enabled) return;
    try {
      const h = tg();
      if (h) h.selectionChanged();
      else navigator.vibrate?.(VIBRO.tap);
    } catch {
      /* нет вибрации */
    }
  },
};
