import { describe, expect, it } from 'vitest';
import {
  ARCADE_HAPTIC_EVENTS,
  ARCADE_HAPTIC_MAX_MS,
  ARCADE_HAPTIC_MIN_GAP_MS,
  buildArcadeHapticPattern,
  createArcadeHaptic,
} from '../src/ui/haptic-arcade';

function rig(over: Record<string, unknown> = {}) {
  const calls: number[][] = [];
  let t = 1000;
  const h = createArcadeHaptic({
    vibrate: (p) => calls.push(p),
    now: () => t,
    respectGlobal: false,
    ...over,
  });
  return { h, calls, advance: (ms: number) => (t += ms) };
}

describe('haptic-arcade patterns', () => {
  it('у каждого события валидный паттерн: целые >0, нечётная длина, в пределах потолка', () => {
    for (const ev of ARCADE_HAPTIC_EVENTS) {
      const p = buildArcadeHapticPattern(ev, { combo: 99 });
      expect(p.length % 2).toBe(1);
      expect(p.every((v) => Number.isInteger(v) && v > 0)).toBe(true);
      expect(p.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(ARCADE_HAPTIC_MAX_MS);
    }
  });

  it('удар сильнее ягоды, комбо усиливает ягоду ограниченно', () => {
    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
    expect(sum(buildArcadeHapticPattern('lengthLoss'))).toBeGreaterThan(
      sum(buildArcadeHapticPattern('berry')),
    );
    const b0 = buildArcadeHapticPattern('berry', { combo: 0 })[0];
    const b5 = buildArcadeHapticPattern('berry', { combo: 5 })[0];
    const b99 = buildArcadeHapticPattern('berry', { combo: 99 })[0];
    expect(b5).toBeGreaterThan(b0);
    expect(b99 - b0).toBeLessThanOrEqual(12);
    expect(buildArcadeHapticPattern('berry', { combo: NaN })).toEqual(
      buildArcadeHapticPattern('berry'),
    );
  });
});

describe('haptic-arcade instance', () => {
  it('играет и троттлит одно событие, разные события независимы', () => {
    const { h, calls, advance } = rig();
    expect(h.berry()).not.toBeNull();
    advance(ARCADE_HAPTIC_MIN_GAP_MS.berry - 1);
    expect(h.berry()).toBeNull();
    expect(h.lengthLoss()).not.toBeNull();
    advance(1);
    expect(h.berry()).not.toBeNull();
    expect(calls.length).toBe(3);
  });

  it('выключатель и «Уменьшить анимации» глушат вибрацию', () => {
    const { h, calls } = rig();
    h.setEnabled(false);
    expect(h.wrap()).toBeNull();
    h.setEnabled(true);
    h.setReducedMotion(true);
    expect(h.hatch()).toBeNull();
    h.setReducedMotion(false);
    expect(h.hatch()).not.toBeNull();
    expect(calls.length).toBe(1);
  });

  it('ошибка приёмника не пробрасывается', () => {
    const h = createArcadeHaptic({
      vibrate: () => {
        throw new Error('no');
      },
      respectGlobal: false,
    });
    expect(() => h.unlock()).not.toThrow();
  });
});
