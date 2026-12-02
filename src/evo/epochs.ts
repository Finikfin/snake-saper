// Эпохи и биомы режима «Эволюция». Полноценный арт — эпохи 0, 1 и 2; у остальных своя палитра и название.
import type { GladeType } from './config';

export interface EpochPal {
  bg: string;
  closed: string;
  closed2: string;
  open: string;
  line: string;
  wall: string;
  wallAccent?: string;
  body: string;
  head: string;
  mine: string;
  num: string[];
}

export interface Biome {
  id: string;
  name: string;
  /** Множитель плотности мин. */
  density: number;
  /** Множитель опыта за клетку. */
  xp: number;
  /** Множители весов типов полян. */
  glade: Partial<Record<GladeType, number>>;
  walls?: 'membrane' | 'coral' | 'rock' | 'roots';
  /** Видно только около головы и светящихся полян. */
  dark?: boolean;
  /** Вес выпадения биома. */
  weight: number;
  pal?: Partial<EpochPal>;
}

export interface Epoch {
  name: string;
  hero: string;
  mineName: string;
  pal: EpochPal;
  biomes: Biome[];
}

const NUM = ['', '#7FB8FF', '#6FD49A', '#FF9F6B', '#C59BFF', '#FF7B8A', '#5FD6D6', '#E8E8E8', '#B0B0B0'];

const plain = (name: string, hero: string, mineName: string, pal: Omit<EpochPal, 'num'>): Epoch => ({
  name,
  hero,
  mineName,
  pal: { ...pal, num: NUM },
  biomes: [{ id: 'plain', name, density: 1, xp: 1, glade: {}, weight: 1 }],
});

export const EPOCHS: Epoch[] = [
  {
    name: 'Молекулярный мир',
    hero: 'амёба',
    mineName: 'вирус',
    pal: { bg: '#2F264F', closed: '#A698CE', closed2: '#B3A5DA', open: '#473B72', line: '#5B4D8C', wall: '#B47CE8', body: '#7AE0BE', head: '#BDF7E2', mine: '#FF6B5E', num: NUM },
    biomes: [
      { id: 'cytoplasm', name: 'Цитоплазма', density: 1, xp: 1, glade: {}, weight: 3, pal: { bg: '#322854', open: '#493D75', closed: '#A89AD0', closed2: '#B6A8DE' } },
      { id: 'membrane', name: 'Мембраны', density: 1, xp: 1, glade: { chest: 2 }, walls: 'membrane', weight: 2, pal: { bg: '#1D1233', open: '#261844', closed: '#583F84', closed2: '#644994', wall: '#B47CE8' } },
      { id: 'acid', name: 'Кислотное пятно', density: 1, xp: 1, glade: {}, weight: 1.5, pal: { bg: '#16240B', open: '#213310', closed: '#567822', closed2: '#63882B', wall: '#7BA634' } },
    ],
  },
  {
    name: 'Первичный океан',
    hero: 'головастик',
    mineName: 'фуга',
    pal: { bg: '#041726', closed: '#9C845C', closed2: '#927B54', open: '#113F5B', line: '#0E3350', wall: '#C46858', body: '#7A5687', head: '#AE86BD', mine: '#FF6B5E', num: NUM },
    biomes: [
      { id: 'shallows', name: 'Отмель', density: 1, xp: 1, glade: { spring: 2 }, weight: 2, pal: { bg: '#0D364D', closed: '#C9B184', closed2: '#D4BC90', open: '#1D5E7E' } },
      { id: 'reef', name: 'Коралловый риф', density: 1, xp: 1, glade: { chest: 2, nest: 2 }, walls: 'coral', weight: 2, pal: { bg: '#061D2E', closed: '#9C845C', closed2: '#927B54', open: '#0F3A55', wall: '#C46858' } },
      { id: 'trench', name: 'Тёмная впадина', density: 1, xp: 1, glade: { key: 3, nest: 3 }, dark: true, weight: 1.2, pal: { bg: '#020912', open: '#051422', closed: '#343238', closed2: '#3D3B42' } },
    ],
  },
  {
    name: 'Динозавры',
    hero: 'ящер',
    mineName: 'яйцо-ловушка',
    pal: { bg: '#0C1611', closed: '#566442', closed2: '#606F4B', open: '#15251D', line: '#21382C', wall: '#3E5146', wallAccent: '#5E4B39', body: '#B26C38', head: '#C27A42', mine: '#FF6B5E', num: NUM },
    biomes: [
      { id: 'canopy', name: 'Тропа гигантов', density: 1, xp: 1, glade: {}, weight: 3, pal: { bg: '#0C1611', open: '#15251D', closed: '#566442', closed2: '#606F4B', line: '#21382C', wall: '#3E5146', wallAccent: '#5E4B39' } },
      { id: 'ash', name: 'Вулканический пепел', density: 1, xp: 1, glade: { chest: 2, nest: 2 }, walls: 'rock', weight: 2, pal: { bg: '#111013', open: '#1B191E', closed: '#4B4447', closed2: '#554D50', line: '#2B2830', wall: '#683E3A', wallAccent: '#422524' } },
      { id: 'rustfen', name: 'Ржавая топь', density: 1, xp: 1, glade: { spring: 2, altar: 1.5 }, walls: 'roots', weight: 1.5, pal: { bg: '#0F1616', open: '#172222', closed: '#6C5338', closed2: '#765B3F', line: '#233333', wall: '#4D593D', wallAccent: '#363F2B' } },
    ],
  },
  plain('Первобытные люди', 'змей-тотем', 'капкан', { bg: '#1A1410', closed: '#5A4632', closed2: '#66503A', open: '#2A2018', line: '#34281E', wall: '#8A6A4A', body: '#C4823F', head: '#E8B37A', mine: '#E5484D' }),
  plain('Викинги', 'дракар-змей', 'руна', { bg: '#0E1620', closed: '#3E4A58', closed2: '#485666', open: '#16222E', line: '#1C2A38', wall: '#7C8C9C', body: '#9FB7C9', head: '#D5E4EF', mine: '#FF6B5E' }),
  plain('Средневековье', 'дракон', 'ядро', { bg: '#1A1020', closed: '#4A3A44', closed2: '#56444E', open: '#221828', line: '#2C2032', wall: '#8A6A7A', body: '#6FBF73', head: '#B5E5B8', mine: '#FF9F43' }),
  plain('Цифровая эпоха', 'вирус-змей', 'баг', { bg: '#04101A', closed: '#123248', closed2: '#163A54', open: '#071A28', line: '#0B2436', wall: '#3BF5C9', body: '#3BF5C9', head: '#B4FFF0', mine: '#FF3D7F' }),
  plain('Космос', 'звёздный змей', 'астероид', { bg: '#05040E', closed: '#262040', closed2: '#2E2750', open: '#0B0920', line: '#130F2C', wall: '#7F75C9', body: '#B9A8FF', head: '#E6DEFF', mine: '#FFB347' }),
  plain('Корабль пришельцев', 'симбионт', 'спора', { bg: '#060F0A', closed: '#1E3A2A', closed2: '#244634', open: '#0A1A12', line: '#10261A', wall: '#7CFF9E', body: '#7CFF9E', head: '#D2FFE0', mine: '#E93DFF' }),
];

export const GLADE_INFO: Record<GladeType | 'exit', { name: string; icon: string; color: string }> = {
  altar: { name: 'Алтарь мутаций', icon: '✦', color: '#C59BFF' },
  chest: { name: 'Сундук', icon: '◆', color: '#FFC978' },
  nest: { name: 'Гнездо', icon: '✸', color: '#FF8A5E' },
  spring: { name: 'Источник', icon: '●', color: '#7FE0E0' },
  beacon: { name: 'Маяк', icon: '▲', color: '#8FC9FF' },
  key: { name: 'Ключ', icon: '⚷', color: '#FFE38A' },
  exit: { name: 'Выход', icon: '◎', color: '#9CF7C8' },
};
