/**
 * Отклик аркады (T-224). Вид зовёт onArenaEvent на каждое событие журнала арены.
 * Звук — палитра arcade-sfx через общий Sound (старт в том же кадре, ≪100 мс), вибро — haptic-arcade,
 * удар по длине — красная вспышка поверх поля: только opacity, без тряски камеры и стен, без canvas.
 * «Уменьшить анимации»: вспышек и вибро нет, звук остаётся. Звук выключен — Sound молчит.
 */
import { sound } from '../../audio/audio';
import { createArcadeHaptic } from '../../ui/haptic-arcade';
import { storage } from '../../storage/storage';
import type { ArenaEvent } from '../sim/metrics';

const haptic = createArcadeHaptic();

/** Окно серии «ягоды/открытия подряд»; высота растёт по ступеням мажорной гаммы внутри arcade-sfx. */
const COMBO_WINDOW_TICKS = 6;
const COMBO_MAX = 12;
let comboLast = -Infinity;
let combo = 0;

let flashEl: HTMLElement | null = null;
let flashTimer = 0;

/** Вспышка по полю: opacity-переход, один раз создаём элемент. */
function flash(color: string, peak: number, ms: number): void {
  if (typeof document === 'undefined') return;
  const host = document.querySelector('.arc-box') as HTMLElement | null;
  if (!host) return;
  if (!flashEl || flashEl.parentElement !== host) {
    flashEl = document.createElement('div');
    flashEl.setAttribute('aria-hidden', 'true');
    flashEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;z-index:4;will-change:opacity';
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.appendChild(flashEl);
  }
  const el = flashEl;
  el.style.transition = 'none';
  el.style.background = color;
  el.style.opacity = String(peak);
  clearTimeout(flashTimer);
  // следующий кадр: плавное затухание
  requestAnimationFrame(() => {
    el.style.transition = `opacity ${ms}ms ease-out`;
    el.style.opacity = '0';
  });
}

function reduced(): boolean {
  try {
    return storage.loadSettings().reduceMotion;
  } catch {
    return false;
  }
}

function bumpCombo(tick: number): number {
  combo = tick - comboLast <= COMBO_WINDOW_TICKS ? Math.min(COMBO_MAX, combo + 1) : 0;
  comboLast = tick;
  return combo;
}

/** Сброс состояния серии (новый уровень, тесты). */
export function resetArenaFx(): void {
  combo = 0;
  comboLast = -Infinity;
}

export function onArenaEvent(e: ArenaEvent): void {
  const calm = reduced();
  haptic.setReducedMotion(calm);
  switch (e.type) {
    case 'hit':
      // потеря длины: резкий удар, звук сразу
      sound.arcade('lengthLoss');
      haptic.lengthLoss();
      if (!calm) flash('#ff2a2a', 0.38, 220);
      combo = 0;
      break;
    case 'threat':
      // телеграф: звук-предупреждение за 2 с до удара; зарастание стен молчит — оно идёт постоянно
      if (e.kind === 'regrow') break;
      sound.arcade('threatTelegraph');
      haptic.threatTelegraph();
      break;
    case 'wrap':
      // обвивание — крупный момент
      sound.arcade('wrap', bumpCombo(e.tick));
      haptic.wrap();
      if (!calm) flash('#ffe27a', 0.28, 320);
      break;
    case 'berry':
    case 'bonus':
      sound.arcade('berry', bumpCombo(e.tick));
      haptic.berry();
      break;
    case 'unlock':
      // открытие — фанфары
      sound.arcade('unlock');
      haptic.unlock();
      if (!calm) flash('#9dffb0', 0.22, 500);
      break;
    case 'dig':
      sound.dig();
      break;
    case 'death':
      sound.death();
      break;
    default:
      break;
  }
}
