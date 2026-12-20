// Скины развития «Эволюции»: на каждую эпоху — несколько обликов героя.
// Базовые доступны сразу; биомные открываются, когда впервые попадаешь в биом (навсегда, между забегами).
// Выбор — при эволюции (облик новой эпохи) и в начале забега (облик амёбы).
import type { CreatureVariant } from '../render/creatures';
import type { EpochPal } from './epochs';

export type AmoebaLook = 'base' | 'plasma' | 'membrane' | 'acid';
export type LizardLook = 'base' | 'canopy' | 'ash' | 'rustfen';

export interface Skin {
  id: string;
  epoch: number;
  name: string;
  /** Открывается при первом заходе в биом с этим id; без него — базовый. */
  biome?: string;
  /** Перекраска героя (тело/голова). */
  pal?: Partial<Pick<EpochPal, 'body' | 'head'>>;
  /** Эпоха 0: стиль амёбы (помимо цвета). */
  look?: AmoebaLook;
  /** Эпоха 1: вариант рыбы из render/creatures. */
  variant?: CreatureVariant;
  /** Эпоха 2: стиль ящера. */
  lizardLook?: LizardLook;
}

export const SKINS: Skin[] = [
  // Эпоха 0 — амёба.
  { id: 'amoeba', epoch: 0, name: 'Амёба', look: 'base' },
  { id: 'amoeba-rose', epoch: 0, name: 'Розовая амёба', look: 'base', pal: { body: '#F08FB6', head: '#FFD3E4' } },
  { id: 'amoeba-gold', epoch: 0, name: 'Золотая амёба', look: 'base', pal: { body: '#F2C14E', head: '#FFE9A8' } },
  { id: 'amoeba-plasma', epoch: 0, name: 'Плазменная', biome: 'cytoplasm', look: 'plasma', pal: { body: '#8FB8FF', head: '#D6E6FF' } },
  { id: 'amoeba-membrane', epoch: 0, name: 'Мембранная', biome: 'membrane', look: 'membrane', pal: { body: '#C08CF5', head: '#EBD6FF' } },
  { id: 'amoeba-acid', epoch: 0, name: 'Кислотная', biome: 'acid', look: 'acid', pal: { body: '#B8E04A', head: '#EBFFB0' } },
  // Эпоха 1 — рыба.
  { id: 'fish-catboss', epoch: 1, name: 'Сом', variant: 'catboss' },
  { id: 'fish-slick', epoch: 1, name: 'Угорёк', variant: 'slick' },
  { id: 'fish-noodle', epoch: 1, name: 'Лапша', variant: 'noodle' },
  { id: 'fish-axolotl', epoch: 1, name: 'Аксолотль', biome: 'shallows', variant: 'axolotl' },
  { id: 'fish-bramble', epoch: 1, name: 'Колючка', biome: 'reef', variant: 'bramble' },
  { id: 'fish-neon', epoch: 1, name: 'Неон бездны', biome: 'trench', variant: 'neon' },
  // Эпоха 2 — ящер.
  { id: 'lizard-iguana', epoch: 2, name: 'Игуан', lizardLook: 'base', pal: { body: '#B26C38', head: '#C27A42' } },
  { id: 'lizard-canopy', epoch: 2, name: 'Моховик', biome: 'canopy', lizardLook: 'canopy', pal: { body: '#6C8F3B', head: '#7CA344' } },
  { id: 'lizard-ash', epoch: 2, name: 'Уголёк', biome: 'ash', lizardLook: 'ash', pal: { body: '#5D5258', head: '#75666D' } },
  { id: 'lizard-rustfen', epoch: 2, name: 'Болотник', biome: 'rustfen', lizardLook: 'rustfen', pal: { body: '#4F936C', head: '#5FA67D' } },
];

const KEY = 'snake-sweeper:evoSkins';

function load(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) || '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** Скины, доступные для эпохи: базовые + открытые биомные. */
export function skinsFor(epoch: number): Skin[] {
  const open = load();
  return SKINS.filter((s) => s.epoch === epoch && (!s.biome || open.has(s.id)));
}

export function defaultSkin(epoch: number): string {
  return SKINS.find((s) => s.epoch === epoch)?.id ?? '';
}

export function skinById(id: string): Skin | undefined {
  return SKINS.find((s) => s.id === id);
}

/** Первый заход в биом: открыть его скины. Возвращает новые. */
export function unlockBiome(biome: string): Skin[] {
  const open = load();
  const fresh = SKINS.filter((s) => s.biome === biome && !open.has(s.id));
  if (!fresh.length) return [];
  for (const s of fresh) open.add(s.id);
  try {
    localStorage.setItem(KEY, JSON.stringify([...open]));
  } catch {
    /* приватный режим */
  }
  return fresh;
}
