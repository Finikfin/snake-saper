/** Чистые помощники карточки «Новое!» (I.1) и полосы пути эпохи (I.10). Без DOM. */
import { LEVELS_PER_EPOCH, epochOf, unlocksAt, type Unlock } from '../sim/unlocks';

/** Карточка живёт не дольше 2 с; тап пропускает. */
export const CARD_MS = 2000;

/** Подписи ≤4 слов. */
const LABEL: Record<string, string> = {
  bubble: 'Пузырь‑щит', slow: 'Замедление', diet: 'Диета', fry: 'Жарка', meteor: 'Метеорит',
  split: 'Раздвоение', scan: 'Сканер', pilot: 'Автопилот', drill: 'Бур', zap: 'Разряд', wave: 'Волна',
  golden: 'Золотая ягода', insight: 'Озарение',
  hunter: 'Охотник!', swarm: 'Рой!', tide: 'Прилив!', queen: 'Королева!', storm: 'Буря!',
  wall: 'Крепкая стена', crust: 'Корка', portal: 'Портал', ice: 'Лёд', lava: 'Лава',
  mint: 'Скин: мята', amber: 'Скин: янтарь', coral: 'Скин: коралл', violet: 'Скин: фиалка', gold: 'Скин: золото', crown: 'Скин: корона',
};
const GLYPH: Record<string, string> = { bonus: '★', threat: '!', element: '▦', skin: '◆' };
/** Существующие спрайты (public/sprites); у остальных — значок вида. Новые нарисует designer (T-219). */
const SPRITE: Record<string, string> = {
  'threat:hunter': 'sprites/arcade/hunter-0.png', 'element:wall': 'sprites/e0/wall-a.png',
  'bonus:bubble': 'sprites/e0/item-shell.png', 'bonus:slow': 'sprites/e0/item-slime.png', 'bonus:scan': 'sprites/e0/item-spore.png',
  'element:valves': 'sprites/arcade/valve-0.png', 'element:nest': 'sprites/arcade/nest-0.png', 'element:bush': 'sprites/arcade/bush-0.png',
  'element:blight': 'sprites/arcade/contagion-0.png',
};

export interface DiscoveryCard {
  title: 'Новое!';
  label: string;
  glyph: string;
  sprite: string | null;
  kind: Unlock['kind'];
}

/** Карточка по первому открытию уровня; null — на уровне ничего нового. */
export function discoveryFor(level: number): DiscoveryCard | null {
  const u = unlocksAt(level)[0];
  if (!u) return null;
  return { title: 'Новое!', label: LABEL[u.id] ?? u.id, glyph: GLYPH[u.kind], sprite: SPRITE[`${u.kind}:${u.id}`] ?? null, kind: u.kind };
}

export interface EpochStrip {
  /** 1…10 внутри эпохи. */
  step: number;
  total: number;
  epoch: number;
  /** Состояния клеток полосы: пройден / текущий / впереди. */
  cells: ('done' | 'cur' | 'next')[];
  /** Следующая форма змейки (номер эпохи); на последней эпохе — тоже +1, это финал пути. */
  nextForm: number;
}

export function epochStrip(level: number): EpochStrip {
  const n = Math.max(1, Math.round(level));
  const epoch = epochOf(n);
  const step = n - epoch * LEVELS_PER_EPOCH;
  const cells = Array.from({ length: LEVELS_PER_EPOCH }, (_, i): 'done' | 'cur' | 'next' => (i + 1 < step ? 'done' : i + 1 === step ? 'cur' : 'next'));
  return { step, total: LEVELS_PER_EPOCH, epoch, cells, nextForm: epoch + 1 };
}
