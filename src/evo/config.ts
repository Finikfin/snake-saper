// Режим «Эволюция»: все настраиваемые значения в одном конфиге (раздел «Генерация мира»).
// Хранится в localStorage; пресеты «Лёгкий», «Обычный» (по умолчанию), «Плотный».

export type GladeType = 'altar' | 'chest' | 'nest' | 'spring' | 'beacon' | 'key';
export const GLADE_TYPES: GladeType[] = ['altar', 'chest', 'nest', 'spring', 'beacon', 'key'];

export interface EvoConfig {
  seedMode: 'random' | 'fixed';
  seed: number;
  chunk: number;
  gladeStep: number;
  gladeChance: number;
  gladeMinDist: number;
  firstGladeMin: number;
  firstGladeMax: number;
  gladeRMin: number;
  gladeRMax: number;
  weights: Record<GladeType, number>;
  /** Плотность мин по эпохам 0..8. */
  density: number[];
  /** Рост плотности на каждые 100 клеток от старта (доля, 0.1 = +10%). */
  densityGrowth: number;
  noGuess: boolean;
  /** Глубина каскада по нулям от открытой клетки (как в кампании). */
  cascadeDepth: number;
  glowRadius: number;
  beaconRadius: number;
  tickMs: number[];
  /** Интервал кубика по эпохам, с; 0 — кубика нет. */
  diceSec: number[];
  xp: number[];
  /** С какой эпохи нужны ключи и сколько на первой такой (дальше +1 за эпоху). */
  keysFrom: number;
  keysBase: number;
  zoomMs: number;
  zoomCooldownMs: number;
  /** Размер области биома (клеток, 40–80). */
  biomeSize: number;
  /** Биомы: включение и множители плотности/опыта (поверх значений биома). */
  biomes: Record<string, BiomeCfg>;
}

export interface BiomeCfg {
  on: boolean;
  density: number;
  xp: number;
}

export const BIOME_DEFAULTS: Record<string, BiomeCfg> = {
  cytoplasm: { on: true, density: 1, xp: 1 },
  membrane: { on: true, density: 1, xp: 1 },
  acid: { on: true, density: 1.5, xp: 1.5 },
  shallows: { on: true, density: 0.8, xp: 1 },
  reef: { on: true, density: 1, xp: 1 },
  trench: { on: true, density: 1.3, xp: 1 },
  canopy: { on: true, density: 1, xp: 1 },
  ash: { on: true, density: 1.2, xp: 1.2 },
  rustfen: { on: true, density: 1.3, xp: 1.3 },
};

const BASE: EvoConfig = {
  seedMode: 'random',
  seed: 12345,
  chunk: 16,
  gladeStep: 22,
  gladeChance: 0.85,
  gladeMinDist: 12,
  firstGladeMin: 10,
  firstGladeMax: 16,
  gladeRMin: 3,
  gladeRMax: 6,
  weights: { altar: 2, chest: 4, nest: 2, spring: 2, beacon: 1.5, key: 2 },
  density: [0.16, 0.17, 0.18, 0.19, 0.2, 0.21, 0.22, 0.23, 0.24],
  densityGrowth: 0.1,
  noGuess: true,
  cascadeDepth: 2,
  glowRadius: 3,
  beaconRadius: 30,
  tickMs: [430, 410, 390, 370, 355, 340, 325, 310, 300],
  diceSec: [0, 20, 19, 18, 17, 16, 15, 14, 13],
  xp: [150, 300, 500, 750, 1000, 1300, 1600, 2000],
  keysFrom: 4,
  keysBase: 2,
  zoomMs: 4000,
  zoomCooldownMs: 30000,
  biomeSize: 56,
  biomes: JSON.parse(JSON.stringify(BIOME_DEFAULTS)),
};

export const PRESETS: Record<'easy' | 'normal' | 'dense', Partial<EvoConfig>> = {
  easy: { density: BASE.density.map((d) => +(d * 0.75).toFixed(3)), gladeStep: 18, gladeMinDist: 10, densityGrowth: 0.05, tickMs: BASE.tickMs.map((t) => t + 40) },
  normal: {},
  dense: { density: BASE.density.map((d) => +(d * 1.3).toFixed(3)), gladeStep: 26, gladeMinDist: 14, densityGrowth: 0.15, tickMs: BASE.tickMs.map((t) => t - 30) },
};

const KEY = 'snake-sweeper:evoConfig';
/** Версия умолчаний: при её росте сохранённые плотность и кубик сбрасываются на новые значения. */
const VER = 2;

export function defaultConfig(): EvoConfig {
  return JSON.parse(JSON.stringify(BASE)) as EvoConfig;
}

export function presetConfig(p: keyof typeof PRESETS): EvoConfig {
  return { ...defaultConfig(), ...JSON.parse(JSON.stringify(PRESETS[p])) } as EvoConfig;
}

export function loadConfig(): EvoConfig {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<EvoConfig> & { ver?: number };
      if ((saved.ver ?? 1) < VER) {
        delete saved.density;
        delete saved.diceSec;
      }
      const c = { ...defaultConfig(), ...saved } as EvoConfig;
      c.weights = { ...BASE.weights, ...c.weights };
      c.biomes = { ...JSON.parse(JSON.stringify(BIOME_DEFAULTS)), ...c.biomes };
      return c;
    }
  } catch {
    /* без хранилища — по умолчанию */
  }
  return defaultConfig();
}

export function saveConfig(c: EvoConfig): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...c, ver: VER }));
  } catch {
    /* ignore */
  }
}

export const at = (arr: number[], i: number): number => arr[Math.min(arr.length - 1, Math.max(0, i))];
