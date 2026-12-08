/**
 * Вибро-паттерны аркады (T-282): отдельный модуль, события те же, что в T-281 (arcade-sfx).
 * Чистые паттерны + экземпляр с троттлингом и выключателем. Подключение — в T-224.
 * Общий выключатель haptic.enabled из haptic.ts учитывается; haptic.ts не меняется.
 */
import { haptic } from './haptic';

export type ArcadeHapticEvent =
  | 'lengthLoss'
  | 'threatTelegraph'
  | 'hatch'
  | 'wrap'
  | 'berry'
  | 'unlock';

export const ARCADE_HAPTIC_EVENTS: readonly ArcadeHapticEvent[] = [
  'lengthLoss',
  'threatTelegraph',
  'hatch',
  'wrap',
  'berry',
  'unlock',
] as const;

/** Паттерн navigator.vibrate: чётные индексы — вибрация, нечётные — пауза (мс). */
export type VibratePattern = number | readonly number[];

export interface ArcadeHapticOptions {
  /** Счётчик комбо: усиливает короткий отклик ягоды/обвивания, без роста длительности. */
  combo?: number;
}

const BASE: Record<ArcadeHapticEvent, readonly number[]> = {
  lengthLoss: [60, 40, 90], // удар: тяжёлый двойной
  threatTelegraph: [14, 70, 14], // телеграф: лёгкое двойное «тик-тик»
  hatch: [10, 30, 10, 30, 26], // вылупление: треск и толчок
  wrap: [22, 25, 34], // обвивание: нарастающий
  berry: [12], // ягода: короткий тик
  unlock: [18, 50, 18, 50, 40], // открытие: бодрое нарастание
};

/** Минимальный интервал между срабатываниями одного события, мс (защита от гудения). */
export const ARCADE_HAPTIC_MIN_GAP_MS: Record<ArcadeHapticEvent, number> = {
  lengthLoss: 120,
  threatTelegraph: 250,
  hatch: 150,
  wrap: 100,
  berry: 60,
  unlock: 400,
};

/** Потолок общей длительности паттерна, мс. */
export const ARCADE_HAPTIC_MAX_MS = 400;

const clampInt = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : lo;

/** Чистый конструктор паттерна. Комбо поднимает силу первого импульса (до +12 мс), не длительность паузы. */
export function buildArcadeHapticPattern(
  event: ArcadeHapticEvent,
  opts: ArcadeHapticOptions = {},
): number[] {
  const p = [...BASE[event]];
  if (event === 'berry' || event === 'wrap') {
    const combo = clampInt(opts.combo ?? 0, 0, 12);
    p[0] += Math.min(12, combo);
  }
  // Режем по потолку общей длительности.
  let total = 0;
  const out: number[] = [];
  for (const ms of p) {
    if (total >= ARCADE_HAPTIC_MAX_MS) break;
    const v = Math.min(ms, ARCADE_HAPTIC_MAX_MS - total);
    out.push(v);
    total += v;
  }
  // Паттерн не должен заканчиваться паузой.
  if (out.length % 2 === 0) out.pop();
  return out;
}

export interface ArcadeHapticConfig {
  enabled?: boolean;
  /** «Уменьшить анимации»: без вибрации вообще. */
  reducedMotion?: boolean;
  /** Приёмник паттернов; по умолчанию navigator.vibrate. */
  vibrate?: (pattern: number[]) => unknown;
  /** Источник времени, мс; по умолчанию performance.now. */
  now?: () => number;
  /** Учитывать общий выключатель haptic.enabled (по умолчанию да). */
  respectGlobal?: boolean;
}

function defaultVibrate(pattern: number[]): unknown {
  return typeof navigator !== 'undefined' ? navigator.vibrate?.(pattern) : undefined;
}

export class ArcadeHaptic {
  enabled: boolean;
  reducedMotion: boolean;
  private readonly sink: (pattern: number[]) => unknown;
  private readonly now: () => number;
  private readonly respectGlobal: boolean;
  private readonly lastAt = new Map<ArcadeHapticEvent, number>();

  constructor(config: ArcadeHapticConfig = {}) {
    this.enabled = config.enabled ?? true;
    this.reducedMotion = config.reducedMotion ?? false;
    this.sink = config.vibrate ?? defaultVibrate;
    this.now = config.now ?? (() => performance.now());
    this.respectGlobal = config.respectGlobal ?? true;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  isMuted(): boolean {
    return !this.enabled || this.reducedMotion || (this.respectGlobal && !haptic.enabled);
  }

  /** Возвращает сыгранный паттерн или null (выключено / троттлинг / ошибка). */
  play(event: ArcadeHapticEvent, opts: ArcadeHapticOptions = {}): number[] | null {
    if (this.isMuted()) return null;
    const t = this.now();
    const prev = this.lastAt.get(event);
    if (prev !== undefined && t - prev < ARCADE_HAPTIC_MIN_GAP_MS[event]) return null;
    this.lastAt.set(event, t);
    const pattern = buildArcadeHapticPattern(event, opts);
    try {
      this.sink(pattern);
    } catch {
      /* нет вибрации */
    }
    return pattern;
  }

  lengthLoss(opts?: ArcadeHapticOptions): number[] | null {
    return this.play('lengthLoss', opts);
  }
  threatTelegraph(opts?: ArcadeHapticOptions): number[] | null {
    return this.play('threatTelegraph', opts);
  }
  hatch(opts?: ArcadeHapticOptions): number[] | null {
    return this.play('hatch', opts);
  }
  wrap(opts?: ArcadeHapticOptions): number[] | null {
    return this.play('wrap', opts);
  }
  berry(opts?: ArcadeHapticOptions): number[] | null {
    return this.play('berry', opts);
  }
  unlock(opts?: ArcadeHapticOptions): number[] | null {
    return this.play('unlock', opts);
  }
}

export function createArcadeHaptic(config?: ArcadeHapticConfig): ArcadeHaptic {
  return new ArcadeHaptic(config);
}
