import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<[string, ...unknown[]]> = [];
let reduce = false;

vi.mock('../../audio/audio', () => ({
  sound: {
    arcade: (...a: unknown[]) => calls.push(['arcade', ...a]),
    dig: () => calls.push(['dig']),
    death: () => calls.push(['death']),
  },
}));
vi.mock('../../storage/storage', () => ({ storage: { loadSettings: () => ({ reduceMotion: reduce }) } }));
vi.mock('../../ui/haptic-arcade', () => ({
  createArcadeHaptic: () => ({
    setReducedMotion: () => {},
    lengthLoss: () => calls.push(['h', 'lengthLoss']),
    threatTelegraph: () => calls.push(['h', 'threat']),
    wrap: () => calls.push(['h', 'wrap']),
    berry: () => calls.push(['h', 'berry']),
    unlock: () => calls.push(['h', 'unlock']),
  }),
}));

import { onArenaEvent, resetArenaFx } from './index';

const ev = (type: string, tick = 0, kind?: string) =>
  ({ tick, type, cell: { x: 0, y: 0 }, length: 3, kind }) as never;

describe('onArenaEvent', () => {
  beforeEach(() => {
    calls.length = 0;
    reduce = false;
    resetArenaFx();
  });

  it('потеря длины — звук удара синхронно', () => {
    onArenaEvent(ev('hit'));
    expect(calls[0]).toEqual(['arcade', 'lengthLoss']);
  });

  it('телеграф угрозы звучит, зарастание молчит', () => {
    onArenaEvent(ev('threat', 1, 'mine'));
    onArenaEvent(ev('threat', 2, 'regrow'));
    expect(calls.filter((c) => c[0] === 'arcade')).toEqual([['arcade', 'threatTelegraph']]);
  });

  it('открытие и обвивание имеют свои звуки', () => {
    onArenaEvent(ev('unlock'));
    onArenaEvent(ev('wrap', 5));
    const names = calls.filter((c) => c[0] === 'arcade').map((c) => c[1]);
    expect(names).toEqual(['unlock', 'wrap']);
  });

  it('серия ягод растёт по высоте, разрыв сбрасывает', () => {
    onArenaEvent(ev('berry', 1));
    onArenaEvent(ev('berry', 3));
    onArenaEvent(ev('berry', 5));
    onArenaEvent(ev('berry', 50));
    const combos = calls.filter((c) => c[0] === 'arcade').map((c) => c[2]);
    expect(combos).toEqual([0, 1, 2, 0]);
  });

  it('«Уменьшить анимации»: звук остаётся, без документа вспышки не падают', () => {
    reduce = true;
    expect(() => onArenaEvent(ev('hit'))).not.toThrow();
    expect(calls[0]).toEqual(['arcade', 'lengthLoss']);
  });
});
