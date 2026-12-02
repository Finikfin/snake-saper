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
  } catch {
    /* старый клиент Telegram — играем как в браузере */
  }
}

setupTelegram();

// Лёгкая вибрация на любое нажатие кнопки (меню, окна, выбор облика).
document.addEventListener('click', (e) => {
  if ((e.target as HTMLElement | null)?.closest?.('button')) haptic.tap();
}, { capture: true });
new App();
