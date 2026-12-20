import { describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio/audio';

type Spy = ReturnType<typeof vi.fn>;
function spied(): { s: Sound; tone: Spy; noise: Spy } {
  const s = new Sound();
  const tone = vi.fn();
  const noise = vi.fn();
  (s as unknown as { tone: Spy }).tone = tone;
  (s as unknown as { noise: Spy }).noise = noise;
  return { s, tone, noise };
}

describe('аркада: отклик на «на волосок» и увёрнулся', () => {
  it('nearMiss: свист и пинг, первый звук стартует сразу, всё короче 250 мс', () => {
    const { s, tone, noise } = spied();
    s.nearMiss();
    expect(noise).toHaveBeenCalledTimes(1);
    expect(tone).toHaveBeenCalledTimes(1);
    expect(noise.mock.calls[0][1].delay ?? 0).toBe(0);
    const end = Math.max(noise.mock.calls[0][0], tone.mock.calls[0][1] + (tone.mock.calls[0][2].delay ?? 0));
    expect(end).toBeLessThan(0.25);
  });

  it('dodge: две ноты вниз, тише удара', () => {
    const { s, tone } = spied();
    s.dodge();
    expect(tone).toHaveBeenCalledTimes(2);
    expect(tone.mock.calls[1][0]).toBeLessThan(tone.mock.calls[0][0]);
    for (const c of tone.mock.calls) expect(c[2].gain).toBeLessThanOrEqual(0.15);
  });

  it('без включённого звука не падает', () => {
    const s = new Sound();
    expect(() => {
      s.nearMiss();
      s.dodge();
    }).not.toThrow();
  });
});

describe('аркада: отклик на разрушение стен бонусом', () => {
  it('bonusBreak: хруст стартует сразу, звон растёт вверх, всё короче 300 мс', () => {
    for (const n of [1, 3, 99, NaN]) {
      const { s, tone, noise } = spied();
      s.bonusBreak(n);
      expect(noise).toHaveBeenCalledTimes(1);
      expect(noise.mock.calls[0][1].delay ?? 0).toBe(0);
      expect(tone).toHaveBeenCalledTimes(2);
      for (const c of tone.mock.calls) expect(c[2].to).toBeGreaterThan(c[0]);
      const end = Math.max(...tone.mock.calls.map((c) => c[1] + (c[2].delay ?? 0)));
      expect(end).toBeLessThan(0.3);
    }
  });

  it('bonusBreak без звука не падает', () => {
    expect(() => new Sound().bonusBreak(2)).not.toThrow();
  });
});
