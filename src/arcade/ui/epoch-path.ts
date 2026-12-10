/** Главный экран аркады (I.10): путь эпохи — силуэты форм из кита (T-219) и следующая форма. Модель чистая, DOM — в `renderEpochPath`. */
import { MAX_LEVEL } from '../sim/unlocks';
import { discoveryFor, epochStrip } from './discovery';
import './screens.css';
import './world-bg';

/** Сколько форм нарисовано в ките (sprites/ui/evo-N.png). */
export const FORM_COUNT = 3;
export const LEVEL_KEY = 'arcade.level.v1';

export interface PathNode {
  form: number;
  state: 'done' | 'cur' | 'next';
  src: string;
}

export interface EpochPath {
  level: number;
  epoch: number;
  step: number;
  total: number;
  /** Силуэты форм: пройденная, текущая, будущая. */
  nodes: PathNode[];
  /** Номер следующей формы; на последней эпохе — она же текущая (финал). */
  nextForm: number;
  /** Доля пути внутри эпохи 0…1 (для соединительной линии). */
  fill: number;
  /** Что откроет следующий уровень (≤4 слов) или null. */
  unlock: string | null;
  /** Спрайт того, что откроется (вещь из игры); без своего спрайта — ключ. */
  unlockSprite: string;
}

export function formSrc(form: number): string {
  return `sprites/ui/evo-${Math.max(0, Math.min(FORM_COUNT - 1, form))}.png`;
}

export function epochPath(level: number): EpochPath {
  const n = Math.max(1, Math.min(MAX_LEVEL, Math.round(level) || 1));
  const s = epochStrip(n);
  const cur = Math.min(s.epoch, FORM_COUNT - 1);
  const nodes = Array.from({ length: FORM_COUNT }, (_, i): PathNode => ({ form: i, state: i < cur ? 'done' : i === cur ? 'cur' : 'next', src: formSrc(i) }));
  const card = discoveryFor(Math.min(MAX_LEVEL, n));
  return {
    level: n,
    epoch: s.epoch,
    step: s.step,
    total: s.total,
    nodes,
    nextForm: Math.min(s.epoch + 1, FORM_COUNT - 1),
    fill: (s.step - 1) / s.total,
    unlock: card ? card.label : null,
    unlockSprite: card?.sprite ?? 'sprites/e0/item-key.png',
  };
}

/** Уровень, до которого дошёл игрок (1…MAX_LEVEL). Битые данные дают 1. */
export function loadLevel(store: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): number {
  try {
    const v = Number(store?.getItem(LEVEL_KEY));
    return Number.isFinite(v) && v >= 1 ? Math.min(MAX_LEVEL, Math.floor(v)) : 1;
  } catch {
    return 1;
  }
}

/** Запомнить уровень, если он выше сохранённого. */
export function saveLevel(level: number, store: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): void {
  if (!store) return;
  const n = Math.min(MAX_LEVEL, Math.floor(level));
  if (n > loadLevel(store)) store.setItem(LEVEL_KEY, String(n));
}

/** Разметка панели «Путь эпохи». Тексты: заголовок эпохи, «n / 10» и значок открытия — не больше трёх. */
export function pathHtml(p: EpochPath): string {
  const nodes = p.nodes
    .map((n) => `<span class="ep-node ${n.state}${n.form === p.nextForm && n.state === 'next' ? ' goal' : ''}"><img src="${n.src}" data-creature="${n.form}" alt="" draggable="false"></span>`)
    .join('<i class="ep-link"></i>');
  const badge = p.unlock ? `<span class="ep-badge"><img src="${p.unlockSprite}" alt="" draggable="false"><b>Откроется: ${p.unlock}</b></span>` : '';
  return `<div class="ep-head"><span>Эпоха ${p.epoch + 1}</span><b>${p.step} / ${p.total}</b></div><div class="ep-bar" role="img" aria-label="Шаг ${p.step} из ${p.total}">${Array.from({ length: p.total }, (_, i) => `<i${i < p.step - 1 ? ' class="dug"' : i === p.step - 1 ? ' class="on"' : ''}></i>`).join('')}</div><div class="ep-row">${nodes}</div>${badge}`;
}

export function renderEpochPath(el: HTMLElement, level: number = loadLevel()): EpochPath {
  const p = epochPath(level);
  el.className = 'epoch-path';
  el.setAttribute('aria-label', 'Путь эволюции');
  el.innerHTML = pathHtml(p);
  return p;
}

/** Главный экран: подпись режима, путь эпохи, змея-герой и две кнопки. Текстов: «Классика», «Эпоха N», «n / 10», подпись открытия, «Играть», «Меню». */
export function homeHtml(level: number): string {
  const p = epochPath(level);
  return `<div class="hm-mode">Классика</div><div class="epoch-path" aria-label="Путь эволюции">${pathHtml(p)}</div><div class="hm-pool"><canvas data-pool="22" aria-hidden="true"></canvas><canvas class="ep-hero" data-hero="${Math.min(p.epoch, FORM_COUNT - 1)}" aria-hidden="true"></canvas></div><div class="hm-actions"><button data-a="play" class="ep-play">Играть</button><button data-a="exit" class="ghost">Меню</button></div>`;
}
