import { describe, expect, it } from 'vitest';
import {
  ARCADE_SFX_EVENTS,
  buildArcadeSfxRecipe,
  createArcadeSfx,
  type AudioBufferLike,
  type AudioBufferSourceNodeLike,
  type AudioContextLike,
  type AudioNodeLike,
  type AudioParamLike,
  type BiquadFilterNodeLike,
  type GainNodeLike,
  type OscillatorNodeLike,
} from '../src/audio/arcade-sfx';

interface RecordedParamCall {
  kind: 'set' | 'ramp';
  value: number;
  time: number;
}

class MockParam implements AudioParamLike {
  value = 0;
  calls: RecordedParamCall[] = [];

  setValueAtTime(value: number, startTime: number): void {
    this.value = value;
    this.calls.push({ kind: 'set', value, time: startTime });
  }

  exponentialRampToValueAtTime(value: number, endTime: number): void {
    this.value = value;
    this.calls.push({ kind: 'ramp', value, time: endTime });
  }
}

class MockNode implements AudioNodeLike {
  connections: AudioNodeLike[] = [];
  connect(destination: AudioNodeLike): AudioNodeLike {
    this.connections.push(destination);
    return destination;
  }
}

class MockGain extends MockNode implements GainNodeLike {
  gain = new MockParam();
}

class MockOscillator extends MockNode implements OscillatorNodeLike {
  type: OscillatorType = 'sine';
  frequency = new MockParam();
  startedAt: number | null = null;
  stoppedAt: number | null = null;

  start(when = 0): void {
    this.startedAt = when;
  }

  stop(when = 0): void {
    this.stoppedAt = when;
  }
}

class MockBufferSource extends MockNode implements AudioBufferSourceNodeLike {
  buffer: AudioBufferLike | null = null;
  startedAt: number | null = null;

  start(when = 0): void {
    this.startedAt = when;
  }
}

class MockBiquadFilter extends MockNode implements BiquadFilterNodeLike {
  type: BiquadFilterType = 'lowpass';
  frequency = new MockParam();
  Q = new MockParam();
}

function createMockAudioContext() {
  const destination = new MockNode();
  const gains: MockGain[] = [];
  const oscillators: MockOscillator[] = [];
  const sources: MockBufferSource[] = [];
  const filters: MockBiquadFilter[] = [];

  const ctx: AudioContextLike = {
    currentTime: 10,
    sampleRate: 48000,
    destination,
    createGain() {
      const node = new MockGain();
      gains.push(node);
      return node;
    },
    createOscillator() {
      const node = new MockOscillator();
      oscillators.push(node);
      return node;
    },
    createBuffer(_channels, length) {
      const data = new Float32Array(length);
      return {
        getChannelData: () => data,
      };
    },
    createBufferSource() {
      const node = new MockBufferSource();
      sources.push(node);
      return node;
    },
    createBiquadFilter() {
      const node = new MockBiquadFilter();
      filters.push(node);
      return node;
    },
  };

  return { ctx, destination, gains, oscillators, sources, filters };
}

describe('arcade-sfx', () => {
  it('nearMiss и dodge стартуют быстрее 100 мс, короче 300 мс; серия уклонений поднимает высоту', () => {
    for (const ev of ['nearMiss', 'dodge'] as const) {
      const r = buildArcadeSfxRecipe(ev);
      expect(r.attackMs).toBeLessThan(100);
      expect(r.durationMs).toBeLessThan(300);
    }
    const lo = buildArcadeSfxRecipe('dodge', { combo: 0 }).layers[0];
    const hi = buildArcadeSfxRecipe('dodge', { combo: 9 }).layers[0];
    expect(hi.kind === 'tone' && lo.kind === 'tone' && hi.freq > lo.freq).toBe(true);
  });

  it('у каждого обязательного события аркады есть звуковой рецепт и длительность в пределах', () => {
    expect(ARCADE_SFX_EVENTS).toEqual([
      'lengthLoss',
      'threatTelegraph',
      'hatch',
      'wrap',
      'berry',
      'unlock',
      'nearMiss',
      'dodge',
      'bonusBreak',
    ]);

    for (const event of ARCADE_SFX_EVENTS) {
      const recipe = buildArcadeSfxRecipe(event);
      expect(recipe.event).toBe(event);
      expect(recipe.layers.length).toBeGreaterThan(0);
      expect(recipe.attackMs).toBeGreaterThan(0);
      expect(recipe.durationMs).toBeGreaterThanOrEqual(recipe.attackMs);
      expect(recipe.durationMs).toBeLessThanOrEqual(600);
    }
  });

  it('потеря длины: атака не дольше 100 мс', () => {
    const recipe = buildArcadeSfxRecipe('lengthLoss');
    expect(recipe.attackMs).toBeLessThanOrEqual(100);
    const firstLayer = recipe.layers[0];
    expect(firstLayer.delay ?? 0).toBe(0);
    expect(firstLayer.attack * 1000).toBeLessThanOrEqual(100);
  });

  it('синтезирует Web Audio ноды для каждого события аркады', () => {
    for (const event of ARCADE_SFX_EVENTS) {
      const mock = createMockAudioContext();
      const sfx = createArcadeSfx({ ctx: mock.ctx, rng: () => 0.25 });
      const recipe = sfx.play(event);
      expect(recipe).not.toBeNull();
      expect(mock.oscillators.length + mock.sources.length).toBe(recipe!.layers.length);
      for (const osc of mock.oscillators) {
        expect(osc.startedAt).not.toBeNull();
        expect(osc.stoppedAt).not.toBeNull();
        expect(osc.stoppedAt!).toBeGreaterThan(osc.startedAt!);
      }
      for (const src of mock.sources) {
        expect(src.startedAt).not.toBeNull();
        expect(src.buffer).not.toBeNull();
      }
    }
  });

  it('уважает громкость, выключение и тихий режим', () => {
    const mock = createMockAudioContext();
    const sfx = createArcadeSfx({ ctx: mock.ctx, volume: 0.8 });
    expect(mock.gains[0].gain.value).toBeCloseTo(0.4);

    sfx.setVolume(0.2);
    expect(mock.gains[0].gain.value).toBeCloseTo(0.1);

    sfx.setVolume(2);
    expect(sfx.volume).toBe(1);
    expect(mock.gains[0].gain.value).toBeCloseTo(0.5);

    sfx.setQuiet(true);
    expect(sfx.isMuted()).toBe(true);
    expect(mock.gains[0].gain.value).toBe(0);
    expect(sfx.berry()).toBeNull();
    expect(mock.oscillators.length).toBe(0);

    sfx.setQuiet(false);
    sfx.setEnabled(false);
    expect(sfx.isMuted()).toBe(true);
    expect(mock.gains[0].gain.value).toBe(0);
    expect(sfx.wrap()).toBeNull();
    expect(mock.oscillators.length).toBe(0);

    sfx.setEnabled(true);
    sfx.setVolume(0);
    expect(sfx.isMuted()).toBe(true);
    expect(sfx.unlock()).toBeNull();
    expect(mock.oscillators.length).toBe(0);
  });

  it('не имеет глобального состояния: два экземпляра независимы', () => {
    const mockA = createMockAudioContext();
    const mockB = createMockAudioContext();
    const a = createArcadeSfx({ ctx: mockA.ctx, volume: 0.8, quiet: true });
    const b = createArcadeSfx({ ctx: mockB.ctx, volume: 0.4, quiet: false });

    expect(a.berry()).toBeNull();
    expect(b.berry()).not.toBeNull();
    expect(mockA.oscillators.length).toBe(0);
    expect(mockB.oscillators.length).toBeGreaterThan(0);
    expect(mockA.gains[0].gain.value).toBe(0);
    expect(mockB.gains[0].gain.value).toBeCloseTo(0.2);
  });

  it('комбо музыкально повышает высоту и ограничивает потолок без какофонии', () => {
    const low = buildArcadeSfxRecipe('wrap', { combo: 0 });
    const mid = buildArcadeSfxRecipe('wrap', { combo: 4 });
    const high = buildArcadeSfxRecipe('wrap', { combo: 50 });

    const lowFreq = low.layers[0].kind === 'tone' ? low.layers[0].freq : 0;
    const midFreq = mid.layers[0].kind === 'tone' ? mid.layers[0].freq : 0;
    const highFreq = high.layers[0].kind === 'tone' ? high.layers[0].freq : 0;

    expect(midFreq).toBeGreaterThan(lowFreq);
    expect(highFreq).toBeGreaterThanOrEqual(midFreq);
    expect(highFreq / lowFreq).toBeLessThanOrEqual(2);
  });

  it('масштабирует темп и высоту при замедлении, сохраняя быструю атаку потери длины', () => {
    const normal = buildArcadeSfxRecipe('lengthLoss', { rate: 1 });
    const slow = buildArcadeSfxRecipe('lengthLoss', { rate: 0.5 });

    expect(slow.durationMs).toBeGreaterThan(normal.durationMs);
    expect(slow.attackMs).toBeLessThanOrEqual(100);
  });

  it('устойчив к NaN и применяет настройки громкости при позднем attach', () => {
    const recipe = buildArcadeSfxRecipe('berry', { combo: Number.NaN, rate: Number.NaN });
    expect(Number.isFinite(recipe.durationMs)).toBe(true);
    expect(recipe.attackMs).toBeGreaterThan(0);

    const sfx = createArcadeSfx({ volume: Number.NaN, rate: Number.NaN });
    expect(sfx.volume).toBe(0.6);
    expect(sfx.rate).toBe(1);

    sfx.setQuiet(true);
    sfx.setVolume(Number.NaN);
    expect(sfx.volume).toBe(0.6);

    const mock = createMockAudioContext();
    sfx.attach(mock.ctx);
    expect(mock.gains[0].gain.value).toBe(0);
    expect(sfx.berry()).toBeNull();

    sfx.setQuiet(false);
    expect(mock.gains[0].gain.value).toBeCloseTo(0.3);
    expect(sfx.berry()).not.toBeNull();
  });
});

describe('bonusBreak (T-477)', () => {
  it('короче 300 мс, старт сразу, число клеток утяжеляет хруст', () => {
    const one = buildArcadeSfxRecipe('bonusBreak', { combo: 1 });
    const six = buildArcadeSfxRecipe('bonusBreak', { combo: 6 });
    expect(six.durationMs).toBeLessThan(300);
    expect(six.attackMs).toBeLessThan(20);
    const f = (r: typeof one) => (r.layers[0].kind === 'noise' ? r.layers[0].freq : 0);
    expect(f(six)).toBeLessThan(f(one));
  });
});
