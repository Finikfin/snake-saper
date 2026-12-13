/**
 * Звуковая палитра аркады (T-281): чистый модуль без глобального состояния.
 * Генерирует рецепты и синтезирует короткие Web Audio эффекты для событий аркады.
 */

export type ArcadeSfxEvent =
  | 'lengthLoss'
  | 'threatTelegraph'
  | 'hatch'
  | 'wrap'
  | 'berry'
  | 'unlock'
  | 'nearMiss'
  | 'dodge'
  | 'bonusBreak';

export const ARCADE_SFX_EVENTS: readonly ArcadeSfxEvent[] = [
  'lengthLoss',
  'threatTelegraph',
  'hatch',
  'wrap',
  'berry',
  'unlock',
  'nearMiss',
  'dodge',
  'bonusBreak',
] as const;

export interface ArcadeSfxOptions {
  /** Счётчик комбо/серии для музыкального сдвига высоты без какофонии. */
  combo?: number;
  /** Множитель скорости (в замедлении < 1: ниже и длиннее). */
  rate?: number;
}

export interface ToneLayer {
  kind: 'tone';
  freq: number;
  to?: number;
  dur: number;
  attack: number;
  gain: number;
  delay?: number;
  type: OscillatorType;
}

export interface NoiseLayer {
  kind: 'noise';
  dur: number;
  attack: number;
  gain: number;
  freq: number;
  q?: number;
  delay?: number;
  filterType: BiquadFilterType;
}

export type ArcadeSfxLayer = ToneLayer | NoiseLayer;

export interface ArcadeSfxRecipe {
  event: ArcadeSfxEvent;
  /** Время атаки первого удара/сигнала в миллисекундах. */
  attackMs: number;
  /** Полная длительность звучания в миллисекундах. */
  durationMs: number;
  layers: readonly ArcadeSfxLayer[];
}

/** Минимальный структурный интерфейс AudioParam для совместимости с Web Audio и моками. */
export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): AudioNodeLike;
}

export interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscillatorType;
  frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

export interface AudioBufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  start(when?: number): void;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  frequency: AudioParamLike;
  Q: AudioParamLike;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: AudioNodeLike;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBuffer(numOfChannels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): AudioBufferSourceNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
}

export interface ArcadeSfxConfig {
  ctx?: AudioContextLike | null;
  destination?: AudioNodeLike;
  enabled?: boolean;
  quiet?: boolean;
  volume?: number;
  rate?: number;
  rng?: () => number;
}

const clamp = (v: number, lo: number, hi: number, fallback = lo): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

const semitoneRatio = (steps: number): number => Math.pow(2, steps / 12);

function finalizeRecipe(event: ArcadeSfxEvent, layers: ArcadeSfxLayer[]): ArcadeSfxRecipe {
  let minAttackSec = Infinity;
  let maxEndSec = 0;
  for (const layer of layers) {
    const delay = layer.delay ?? 0;
    minAttackSec = Math.min(minAttackSec, delay + layer.attack);
    maxEndSec = Math.max(maxEndSec, delay + layer.dur);
  }
  return {
    event,
    attackMs: Math.round((Number.isFinite(minAttackSec) ? minAttackSec : 0) * 1000),
    durationMs: Math.round(maxEndSec * 1000),
    layers,
  };
}

/**
 * Чистый конструктор звукового рецепта для события аркады.
 * Не обращается к глобальному состоянию и не создаёт AudioContext.
 */
export function buildArcadeSfxRecipe(
  event: ArcadeSfxEvent,
  opts: ArcadeSfxOptions = {},
): ArcadeSfxRecipe {
  const rate = clamp(opts.rate ?? 1, 0.25, 2.5, 1);
  const rawCombo = opts.combo ?? 0;
  const combo = clamp(Number.isFinite(rawCombo) ? Math.floor(rawCombo) : 0, 0, 12, 0);

  const scaleLayers = (layers: ArcadeSfxLayer[]): ArcadeSfxLayer[] =>
    layers.map((layer) => {
      const delay = layer.delay !== undefined ? layer.delay / rate : undefined;
      const dur = layer.dur / rate;
      const attack = Math.min(dur * 0.5, layer.attack / rate);
      if (layer.kind === 'tone') {
        return {
          ...layer,
          freq: layer.freq * rate,
          to: layer.to !== undefined ? layer.to * rate : undefined,
          dur,
          attack,
          delay,
        };
      }
      return {
        ...layer,
        dur,
        attack,
        delay,
      };
    });

  switch (event) {
    case 'lengthLoss':
      return finalizeRecipe(
        event,
        scaleLayers([
          {
            kind: 'noise',
            dur: 0.09,
            attack: 0.004,
            gain: 0.38,
            freq: 650,
            filterType: 'lowpass',
            delay: 0,
          },
          {
            kind: 'tone',
            freq: 210,
            to: 75,
            dur: 0.14,
            attack: 0.005,
            gain: 0.18,
            type: 'sawtooth',
            delay: 0,
          },
        ]),
      );

    case 'threatTelegraph':
      return finalizeRecipe(
        event,
        scaleLayers([
          {
            kind: 'tone',
            freq: 740,
            to: 880,
            dur: 0.08,
            attack: 0.008,
            gain: 0.14,
            type: 'triangle',
            delay: 0,
          },
          {
            kind: 'tone',
            freq: 880,
            to: 988,
            dur: 0.1,
            attack: 0.008,
            gain: 0.16,
            type: 'triangle',
            delay: 0.14,
          },
        ]),
      );

    case 'hatch':
      return finalizeRecipe(
        event,
        scaleLayers([
          {
            kind: 'noise',
            dur: 0.03,
            attack: 0.003,
            gain: 0.28,
            freq: 3200,
            filterType: 'highpass',
            delay: 0,
          },
          {
            kind: 'noise',
            dur: 0.03,
            attack: 0.003,
            gain: 0.3,
            freq: 3600,
            filterType: 'highpass',
            delay: 0.06,
          },
          {
            kind: 'tone',
            freq: 380,
            to: 760,
            dur: 0.14,
            attack: 0.01,
            gain: 0.18,
            type: 'triangle',
            delay: 0.1,
          },
        ]),
      );

    case 'wrap': {
      const pitch = semitoneRatio(Math.min(7, combo));
      const notes = [523.25, 659.25, 783.99];
      return finalizeRecipe(
        event,
        scaleLayers([
          ...notes.map(
            (freq, idx): ToneLayer => ({
              kind: 'tone',
              freq: freq * pitch,
              dur: 0.09,
              attack: 0.006,
              gain: 0.16,
              type: 'triangle',
              delay: idx * 0.045,
            }),
          ),
          {
            kind: 'noise',
            dur: 0.06,
            attack: 0.004,
            gain: 0.24,
            freq: 2200,
            q: 3,
            filterType: 'bandpass',
            delay: 0.09,
          },
        ]),
      );
    }

    case 'berry': {
      const pitch = semitoneRatio(Math.min(7, Math.floor(combo / 2)));
      return finalizeRecipe(
        event,
        scaleLayers([
          {
            kind: 'tone',
            freq: 523.25 * pitch,
            to: 880 * pitch,
            dur: 0.1,
            attack: 0.006,
            gain: 0.2,
            type: 'sine',
            delay: 0,
          },
          {
            kind: 'tone',
            freq: 1046.5 * pitch,
            dur: 0.08,
            attack: 0.005,
            gain: 0.1,
            type: 'triangle',
            delay: 0.03,
          },
        ]),
      );
    }

    case 'unlock':
      return finalizeRecipe(
        event,
        scaleLayers(
          [523.25, 659.25, 783.99, 1046.5].map(
            (freq, idx): ToneLayer => ({
              kind: 'tone',
              freq,
              dur: 0.2,
              attack: 0.008,
              gain: 0.15,
              type: 'triangle',
              delay: idx * 0.07,
            }),
          ),
        ),
      );

    case 'nearMiss':
      // «на волосок»: короткий свист мимо уха и высокий пинг; старт сразу
      return finalizeRecipe(
        event,
        scaleLayers([
          { kind: 'noise', dur: 0.1, attack: 0.004, gain: 0.22, freq: 2600, q: 4, filterType: 'bandpass', delay: 0 },
          { kind: 'tone', freq: 1320, to: 1760, dur: 0.08, attack: 0.005, gain: 0.13, type: 'triangle', delay: 0.03 },
        ]),
      );

    case 'dodge': {
      // угроза прошла мимо: мягкое нисходящее «уф», тем выше, чем длиннее серия уклонений (до 5 полутонов)
      const pitch = semitoneRatio(Math.min(5, combo));
      return finalizeRecipe(
        event,
        scaleLayers([
          { kind: 'tone', freq: 784 * pitch, dur: 0.08, attack: 0.006, gain: 0.13, type: 'sine', delay: 0 },
          { kind: 'tone', freq: 587.33 * pitch, dur: 0.12, attack: 0.006, gain: 0.12, type: 'sine', delay: 0.06 },
        ]),
      );
    }
    case 'bonusBreak': {
      // бонус разрушил стены: низкий хруст сразу + восходящий звон; combo здесь = число клеток (1..6), всё < 300 мс
      const k = Math.max(1, Math.min(6, combo));
      return finalizeRecipe(
        event,
        scaleLayers([
          { kind: 'noise', dur: 0.09 + k * 0.01, attack: 0.004, gain: 0.28, freq: 900 - k * 60, q: 1.5, filterType: 'lowpass', delay: 0 },
          { kind: 'tone', freq: 392, to: 587, dur: 0.08, attack: 0.006, gain: 0.15, type: 'triangle', delay: 0.02 },
          { kind: 'tone', freq: 784, to: 1175, dur: 0.1 + k * 0.01, attack: 0.006, gain: 0.13, type: 'triangle', delay: 0.07 },
        ]),
      );
    }
  }
}

/** Экземпляр синтезатора звуков аркады без глобального состояния. */
export class ArcadeSfx {
  private ctx: AudioContextLike | null = null;
  private master: GainNodeLike | null = null;
  private readonly rng: () => number;
  enabled: boolean;
  quiet: boolean;
  volume: number;
  rate: number;

  constructor(config: ArcadeSfxConfig = {}) {
    this.enabled = config.enabled ?? true;
    this.quiet = config.quiet ?? false;
    this.volume = clamp(config.volume ?? 0.6, 0, 1, 0.6);
    this.rate = clamp(config.rate ?? 1, 0.25, 2.5, 1);
    this.rng = config.rng ?? Math.random;
    if (config.ctx) this.attach(config.ctx, config.destination);
  }

  attach(ctx: AudioContextLike, destination: AudioNodeLike = ctx.destination): void {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(destination);
    this.applyVolume();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.applyVolume();
  }

  setQuiet(quiet: boolean): void {
    this.quiet = quiet;
    this.applyVolume();
  }

  setVolume(volume: number): void {
    this.volume = clamp(volume, 0, 1, this.volume);
    this.applyVolume();
  }

  setRate(rate: number): void {
    this.rate = clamp(rate, 0.25, 2.5, this.rate);
  }

  isMuted(): boolean {
    return !this.enabled || this.quiet || this.volume <= 0;
  }

  effectiveGain(): number {
    return this.isMuted() ? 0 : this.volume * 0.5;
  }

  applyVolume(): void {
    if (this.master) this.master.gain.value = this.effectiveGain();
  }

  play(event: ArcadeSfxEvent, opts: ArcadeSfxOptions = {}): ArcadeSfxRecipe | null {
    if (this.isMuted() || !this.ctx || !this.master) return null;
    const recipe = buildArcadeSfxRecipe(event, {
      combo: opts.combo,
      rate: opts.rate ?? this.rate,
    });
    const baseTime = this.ctx.currentTime;
    for (const layer of recipe.layers) {
      if (layer.kind === 'tone') this.scheduleTone(this.ctx, this.master, baseTime, layer);
      else this.scheduleNoise(this.ctx, this.master, baseTime, layer);
    }
    return recipe;
  }

  lengthLoss(opts?: ArcadeSfxOptions): ArcadeSfxRecipe | null {
    return this.play('lengthLoss', opts);
  }

  threatTelegraph(opts?: ArcadeSfxOptions): ArcadeSfxRecipe | null {
    return this.play('threatTelegraph', opts);
  }

  hatch(opts?: ArcadeSfxOptions): ArcadeSfxRecipe | null {
    return this.play('hatch', opts);
  }

  wrap(opts?: ArcadeSfxOptions): ArcadeSfxRecipe | null {
    return this.play('wrap', opts);
  }

  berry(opts?: ArcadeSfxOptions): ArcadeSfxRecipe | null {
    return this.play('berry', opts);
  }

  unlock(opts?: ArcadeSfxOptions): ArcadeSfxRecipe | null {
    return this.play('unlock', opts);
  }

  nearMiss(opts?: ArcadeSfxOptions): ArcadeSfxRecipe | null {
    return this.play('nearMiss', opts);
  }

  dodge(opts?: ArcadeSfxOptions): ArcadeSfxRecipe | null {
    return this.play('dodge', opts);
  }
  bonusBreak(opts?: ArcadeSfxOptions): ArcadeSfxRecipe | null {
    return this.play('bonusBreak', opts);
  }

  private scheduleTone(
    ctx: AudioContextLike,
    master: AudioNodeLike,
    baseTime: number,
    layer: ToneLayer,
  ): void {
    const t0 = baseTime + (layer.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = layer.type;
    osc.frequency.setValueAtTime(layer.freq, t0);
    if (layer.to !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(layer.to, t0 + layer.dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(layer.gain, t0 + layer.attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + layer.dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + layer.dur + 0.02);
  }

  private scheduleNoise(
    ctx: AudioContextLike,
    master: AudioNodeLike,
    baseTime: number,
    layer: NoiseLayer,
  ): void {
    const t0 = baseTime + (layer.delay ?? 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * layer.dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = this.rng() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = layer.filterType;
    filter.frequency.value = layer.freq;
    filter.Q.value = layer.q ?? 1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(layer.gain, t0 + layer.attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + layer.dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t0);
  }
}

export function createArcadeSfx(config?: ArcadeSfxConfig): ArcadeSfx {
  return new ArcadeSfx(config);
}
