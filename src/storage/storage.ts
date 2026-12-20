export type ControlScheme = 'both' | 'arrows' | 'wasd';
/** Управление на поле: свайпы или нарисованный путь. */
export type TouchMode = 'swipe' | 'trail';

export interface Settings {
  sound: boolean;
  volume: number;
  controls: ControlScheme;
  touchMode: TouchMode;
  showGrid: boolean;
  reduceMotion: boolean;
  /** Окрас змейки для Дзена, Марафона, Хаоса. */
  skin: string;
  /** Просмотр: все миры, уровни, режимы и окрасы открыты (прогресс не меняется). */
  unlockAll: boolean;
  /** Помощь (16.3) на уровнях, где она по умолчанию выключена: кольца безопасных клеток и иглы. */
  hints: boolean;
}

export interface RecordEntry {
  score: number;
  level: number;
  seed: number;
  date: string;
  fields?: number;
}

/** Таблицы рекордов: по режиму. */
export type RecordTable = 'campaign' | 'endless' | 'marathon' | 'chaos' | 'hunt' | 'daily';

/** Лучший результат уровня кампании. */
export interface LevelBest {
  stars: [boolean, boolean, boolean];
  score: number;
  timeMs: number;
}

export interface Profile {
  nick: string;
  deviceId: string;
  /** Обучение пройдено или пропущено. */
  tutorialSeen: boolean;
}

export interface Stats {
  levels: number;
  mines: number;
  bestCombo: number;
  bestMarathon: number;
  runs: number;
  deaths: number;
  /** Лопнутые пузыри (скин «Рыба-капля» за 20). */
  bubbles: number;
}

const KEY = 'snake-sweeper:';
const DEFAULTS: Settings = { sound: true, volume: 0.6, controls: 'both', touchMode: 'swipe', showGrid: true, reduceMotion: false, skin: 'auto', unlockAll: false, hints: false };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(KEY + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(KEY + key, JSON.stringify(value));
  } catch {
    /* хранилище недоступно — игра работает и без него */
  }
}

function uuid(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return 'dev-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
}

export const storage = {
  loadSettings(): Settings {
    return { ...DEFAULTS, ...read<Partial<Settings>>('settings', {}) };
  },
  saveSettings(s: Settings): void {
    write('settings', s);
  },

  profile(): Profile {
    const p = read<Partial<Profile>>('profile', {});
    const full: Profile = { nick: p.nick ?? '', deviceId: p.deviceId ?? uuid(), tutorialSeen: p.tutorialSeen ?? false };
    if (!p.deviceId) write('profile', full);
    return full;
  },
  saveProfile(p: Profile): void {
    write('profile', p);
  },

  // ----- кампания -----
  progress(): Record<string, LevelBest> {
    return read<Record<string, LevelBest>>('progress', {});
  },
  /** Сохранить результат уровня: звёзды объединяются, очки и время — лучшие. */
  saveLevel(id: string, r: LevelBest): LevelBest {
    const all = this.progress();
    const old = all[id];
    const merged: LevelBest = old
      ? {
          stars: [old.stars[0] || r.stars[0], old.stars[1] || r.stars[1], old.stars[2] || r.stars[2]],
          score: Math.max(old.score, r.score),
          timeMs: Math.min(old.timeMs, r.timeMs),
        }
      : r;
    all[id] = merged;
    write('progress', all);
    return merged;
  },
  starsOf(id: string): number {
    const b = this.progress()[id];
    return b ? b.stars.filter(Boolean).length : 0;
  },

  // ----- рекорды -----
  records(table: RecordTable): RecordEntry[] {
    return read<RecordEntry[]>('records:' + table, []);
  },
  /** Добавить результат; возвращает место (1..10) или 0. */
  addRecord(table: RecordTable, entry: RecordEntry): number {
    const list = this.records(table);
    list.push(entry);
    list.sort((a, b) => b.score - a.score);
    const top = list.slice(0, 10);
    write('records:' + table, top);
    const place = top.indexOf(entry);
    return place >= 0 ? place + 1 : 0;
  },
  best(table: RecordTable): number {
    const r = this.records(table);
    return r.length ? r[0].score : 0;
  },

  // ----- поле дня: в рейтинг идёт только первая попытка -----
  dailyPlayed(key: string): boolean {
    return read<string>('dailyFirst', '') === key;
  },
  markDaily(key: string): void {
    write('dailyFirst', key);
  },

  // ----- статистика -----
  stats(): Stats {
    return { levels: 0, mines: 0, bestCombo: 1, bestMarathon: 0, runs: 0, deaths: 0, bubbles: 0, ...read<Partial<Stats>>('stats', {}) };
  },
  bumpStats(f: (s: Stats) => void): void {
    const s = this.stats();
    f(s);
    write('stats', s);
  },
};
