/** Палитры миров и окрасы змейки (15.10). */

import type { CreatureVariant } from './creatures';

export type Pattern = 'none' | 'stripes' | 'scales' | 'glints' | 'spots' | 'veins' | 'fins' | 'stars' | 'circuit';

export interface Palette {
  id: string;
  name: string;
  bg: string;
  closed: string;
  open: string;
  wall: string;
  /** Цвета цифр после проверки контраста с открытой клеткой. */
  numbers: string[];
  closedHi: string;
  closedLo: string;
  /** Цвет света мира (15.18). */
  light: string;
  /** Плотность тьмы: 0,7 — видимость 30% (минимум по 15.18). */
  darkness: number;
}

export interface Skin {
  id: string;
  name: string;
  body: string;
  head: string;
  pattern: Pattern;
  /** Мир, после прохождения которого окрас открывается (0 — сразу). */
  world: number;
  /** Форма (16.6): головастик — большая круглая голова, тело сужается к хвосту, хвост виляет; catfish — существа океана. */
  shape?: 'tadpole' | 'catfish';
  /** Вариант существа для shape === 'catfish'. */
  variant?: CreatureVariant;
  /** Эпоха скина (16.6) и как он получается. */
  epoch?: number;
  source?: 'epoch' | 'stars' | 'stars6' | 'stars12' | 'levels2' | 'challenge' | 'pass' | 'shop';
  how?: string;
}

const BASE_NUMBERS = ['', '#5B9BF8', '#4CC38A', '#E5484D', '#8E7CF8', '#D9822B', '#3CC8C8', '#E6E6E6', '#9AA0AB'];

// ---------- цвет ----------

function hex(c: string): [number, number, number] {
  const v = c.replace('#', '');
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

function toHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

const mixCache = new Map<string, string>();

/** Смешать два цвета (результат кэшируется — функция вызывается в каждом кадре). */
export function mix(a: string, b: string, t: number): string {
  const key = a + b + t;
  const hit = mixCache.get(key);
  if (hit) return hit;
  const v = mixRaw(a, b, t);
  if (mixCache.size > 4000) mixCache.clear();
  mixCache.set(key, v);
  return v;
}

function mixRaw(a: string, b: string, t: number): string {
  const x = hex(a);
  const y = hex(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

export function rgba(c: string, a: number): string {
  const [r, g, b] = hex(c);
  return `rgba(${r},${g},${b},${a})`;
}

function luminance(c: string): number {
  const ch = hex(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Осветлить цифру, пока контраст с фоном клетки не достигнет 4,5:1. */
export function readable(color: string, bg: string): string {
  let c = color;
  for (let k = 0; k < 20 && contrast(c, bg) < 4.5; k++) c = mix(c, '#ffffff', 0.12);
  return c;
}

function palette(id: string, name: string, bg: string, closed: string, open: string, light: string, darkness: number): Palette {
  return {
    id,
    name,
    bg,
    closed,
    open,
    light,
    darkness,
    wall: mix(closed, '#000000', 0.15),
    closedHi: mix(closed, '#ffffff', 0.14),
    closedLo: mix(closed, '#000000', 0.28),
    numbers: BASE_NUMBERS.map((n) => (n ? readable(n, open) : n)),
  };
}

/**
 * Палитры «Свечения» (15.18): 0 — обучение (как Цифровой, но светлее), 1–6 — миры.
 * Закрытые клетки чуть светлее, чем в таблице, — тьма поверх всё равно приглушает поле.
 */
export const PALETTES: Palette[] = [
  palette('tutorial', 'Обучение', '#04060D', '#1A2540', '#0A1020', '#3BF5C9', 0.45),
  palette('digital', 'Цифровой', '#04060D', '#16203A', '#080D18', '#3BF5C9', 0.6),
  palette('medieval', 'Средневековье', '#0D0906', '#33261C', '#140E0A', '#FFB547', 0.7),
  palette('forest', 'Лес светлячков', '#050B07', '#18301F', '#08120B', '#D6F562', 0.64),
  palette('underwater', 'Подводный', '#03101A', '#123247', '#061826', '#5CC8F0', 0.68),
  palette('space', 'Космос', '#06040F', '#221B40', '#0C0920', '#C08BFF', 0.7),
  palette('lava', 'Лава', '#120705', '#3F1D14', '#1C0B07', '#FF6A3D', 0.42),
];

/** Окрасы (15.18): мультяшная змейка, голова всегда светлее тела. */
export const SKINS: Skin[] = [
  { id: 'classic', name: 'Классика', body: '#4CC38A', head: '#7CF2B4', pattern: 'none', world: 0 },
  { id: 'digital', name: 'Мятная', body: '#2FD6AE', head: '#F2FFFB', pattern: 'circuit', world: 1 },
  { id: 'medieval', name: 'Бронзовая', body: '#C2873F', head: '#F2C985', pattern: 'scales', world: 2 },
  { id: 'forest', name: 'Изумрудная', body: '#25B866', head: '#9FF2BE', pattern: 'spots', world: 3 },
  { id: 'underwater', name: 'Бирюзовая', body: '#25B9C4', head: '#A6F2F6', pattern: 'fins', world: 4 },
  { id: 'space', name: 'Звёздная', body: '#28357A', head: '#8C9BF0', pattern: 'stars', world: 5 },
  { id: 'lava', name: 'Угольная', body: '#231917', head: '#5A4038', pattern: 'veins', world: 6 },
];

/**
 * Скины эпох (16.6): чисто косметика. Основной цвет — не красный, не бирюзовый и не золотой (16.2).
 * Эпоха 1: морские существа (Сом-тупица — основной, Рентген-червь — легендарный приз).
 */
export const EPOCH_SKINS: Skin[] = [
  { id: 'noodle', name: 'Индиго-лапша', body: '#5061A6', head: '#7B8ED4', pattern: 'stripes', world: 0, shape: 'catfish', variant: 'noodle', epoch: 1, source: 'epoch', how: 'Стартовый' },
  { id: 'slick', name: 'Сом-хитрец', body: '#7162A6', head: '#A496DE', pattern: 'spots', world: 0, shape: 'catfish', variant: 'slick', epoch: 1, source: 'epoch', how: 'Стартовый' },
  { id: 'axolotl', name: 'Аксолотль', body: '#8E5877', head: '#C48DAB', pattern: 'stripes', world: 0, shape: 'catfish', variant: 'axolotl', epoch: 1, source: 'epoch', how: 'Стартовый' },
  { id: 'catboss', name: 'Сом-тупица', body: '#7A5687', head: '#AE86BD', pattern: 'spots', world: 0, shape: 'catfish', variant: 'catboss', epoch: 1, source: 'levels2', how: 'Пройти 2 уровня эпохи' },
  { id: 'neon', name: 'Бездный неон', body: '#253554', head: '#475F94', pattern: 'spots', world: 0, shape: 'catfish', variant: 'neon', epoch: 1, source: 'stars12', how: 'Собрать 12 звёзд эпохи' },
  { id: 'bramble', name: 'Лягушка-сом', body: '#5D7856', head: '#8BA87F', pattern: 'spots', world: 0, shape: 'catfish', variant: 'bramble', epoch: 1, source: 'stars', how: 'Собрать все звёзды эпохи' },
  { id: 'xray', name: 'Рентген-червь', body: '#38B86D', head: '#A8FFC7', pattern: 'stripes', world: 0, shape: 'catfish', variant: 'xray', epoch: 1, source: 'pass', how: 'Пройти эпоху' },
  // { id: 'xray2', name: 'Рентген-призрак', body: '#E6EFFA', head: '#FFFFFF', pattern: 'stripes', world: 0, shape: 'catfish', variant: 'xray2', epoch: 1, source: 'pass', how: 'Пройти эпоху' },
  // Эпоха 2 — закрытые силуэты-призы.
  { id: 'lizard', name: 'Маленький ящер', body: '#7C9A3D', head: '#C3DB86', pattern: 'scales', world: 0, epoch: 2, source: 'epoch', how: 'Войти в эпоху динозавров' },
  { id: 'raptor', name: 'Ящер-охотник', body: '#9A6B3D', head: '#E0B784', pattern: 'stripes', world: 0, epoch: 2, source: 'stars', how: 'Собрать 18 из 18 звёзд эпохи' },
  { id: 'ptero', name: 'Птеро-змейка', body: '#6E6A9A', head: '#B7B3E0', pattern: 'none', world: 0, epoch: 2, source: 'challenge', how: 'Испытание эпохи' },
];

export const skinById = (id: string): Skin => EPOCH_SKINS.find((s) => s.id === id) ?? SKINS.find((s) => s.id === id) ?? EPOCH_SKINS[0];

/** Палитра эпохи «Первичный океан» (16.4): глубокая бирюзово-тёмная бездна (Alto's Odyssey), приглушённый песок. */
const OCEAN_OPEN = '#164F6E';
const OCEAN_OPEN_OVER_WATER = mix(OCEAN_OPEN, '#0A253A', 0.38);
export const OCEAN_PALETTE: Palette = {
  ...palette('ocean', 'Первичный океан', '#0A253A', '#9C845C', OCEAN_OPEN, '#8FC9FF', 0),
  numbers: BASE_NUMBERS.map((n) => (n ? readable(n, OCEAN_OPEN_OVER_WATER) : n)),
};
/** Эпоха 2 «Динозавры» (закрытая): джунгли на закате. */
export const DINO_PALETTE: Palette = palette('dino', 'Динозавры', '#1C120A', '#4B3A22', '#22170D', '#FFB067', 0.5);
/** Оттенки песчаных плит закрытых клеток. */
export const SAND = ['#9C845C', '#927B54', '#A68E65'];

/** Язык цвета и формы (16.2): опасное — коралловое и острое, безопасное — бирюзовое и круглое, цель — золотая. */
export const LANG = { danger: '#FF6B5E', safe: '#7FE0E0', safe2: '#8FC9FF', goal: '#FFC978' };

/** Общие цвета элементов (раздел 10). */
export const FX = {
  flag: '#F2C14E',
  mine: '#E5484D',
  xray: '#5BC0EB',
  shield: '#B08CFF',
  gold: '#FFC94A',
  portalA: '#FF9A3D',
  portalB: '#2EC4B6',
  ice: '#9FDCF5',
  fog: '#B9B3C9',
};
