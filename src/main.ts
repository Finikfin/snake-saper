import { haptic } from './ui/haptic';
import './ui/style.css';
import './ui/v2.css';
import { App } from './ui/app';

interface TelegramWebApp {
  ready(): void;
  expand(): void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (c: string) => void;
  setBackgroundColor?: (c: string) => void;
  initData: string;
  isVerticalSwipesEnabled?: boolean;
  safeAreaInset?: Inset;
  contentSafeAreaInset?: Inset;
  onEvent?: (e: string, cb: () => void) => void;
}
interface Inset { top: number; bottom: number; left: number; right: number }

/** Отступы Telegram (системные + шапка Mini App) в CSS-переменные --tg-top/--tg-bottom. */
function applyInsets(tg: TelegramWebApp): void {
  const s = tg.safeAreaInset; const c = tg.contentSafeAreaInset;
  const root = document.documentElement.style;
  root.setProperty('--tg-top', `${(s?.top ?? 0) + (c?.top ?? 0)}px`);
  root.setProperty('--tg-bottom', `${(s?.bottom ?? 0) + (c?.bottom ?? 0)}px`);
}

/** Внутри Telegram Mini App: на весь экран, без закрытия свайпом вниз, тёмные цвета. */
function setupTelegram(): void {
  const tg = (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
  if (!tg || !tg.initData) return;
  try {
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes?.();
    tg.setHeaderColor?.('#14161A');
    tg.setBackgroundColor?.('#14161A');
    document.body.classList.add('in-telegram');
    applyInsets(tg);
    tg.onEvent?.('safeAreaChanged', () => applyInsets(tg));
    tg.onEvent?.('contentSafeAreaChanged', () => applyInsets(tg));
  } catch {
    /* старый клиент Telegram — играем как в браузере */
  }
}

setupTelegram();
// Скрипт Telegram грузится async: если он ещё не пришёл, настраиваем Mini App по его загрузке.
if (!(window as unknown as { Telegram?: unknown }).Telegram) {
  document.getElementById('tg-sdk')?.addEventListener('load', setupTelegram, { once: true });
}

// Лёгкая вибрация на любое нажатие кнопки (меню, окна, выбор облика).
document.addEventListener('click', (e) => {
  if ((e.target as HTMLElement | null)?.closest?.('button')) haptic.tap();
}, { capture: true });
new App();
