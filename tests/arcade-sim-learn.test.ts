import { beforeEach, describe, expect, it } from 'vitest';
import { learnFrom, LearnTracker, unproven, SKILLS } from '../src/arcade/sim/learn';
import type { ArenaEvent, ArenaEventType } from '../src/arcade/sim/metrics';

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
};
const { Arena } = await import('../src/arcade/sim/arena');
const { ArenaBot } = await import('../src/arcade/sim/bot');
const { arenaRules } = await import('../src/arcade/sim/rules');

const ev = (tick: number, type: ArenaEventType, extra: Partial<ArenaEvent> = {}): ArenaEvent => ({ tick, type, cell: { x: 1, y: 1 }, length: 5, ...extra });
const opt = { tickMs: 500 };

describe('трекер понимания', () => {
  it('пустой журнал — ничего не выучено', () => {
    expect(unproven(learnFrom([], opt))).toEqual([...SKILLS]);
  });
  it('dig0: ноль — сразу; обычная раскопка — только вторая в другой тик', () => {
    expect(learnFrom([ev(1, 'dig', { kind: 'zero' })], opt).dig0?.tick).toBe(1);
    expect(learnFrom([ev(1, 'dig')], opt).dig0).toBeUndefined();
    expect(learnFrom([ev(1, 'dig'), ev(2, 'dig')], opt).dig0?.tick).toBe(2);
  });
  it('readNumber: нужно два обхода; один — нет; обход с ударом не считается', () => {
    const sk = (t: number) => ev(t, 'skirt', { kind: 'number' });
    expect(learnFrom([sk(1)], opt).readNumber).toBeUndefined();
    expect(learnFrom([sk(1), sk(4)], opt).readNumber?.tick).toBe(4);
    expect(learnFrom([sk(1), sk(4), ev(4, 'hit', { kind: 'mine' })], opt).readNumber).toBeUndefined();
    expect(learnFrom([ev(1, 'skirt'), ev(2, 'skirt')], opt).readNumber).toBeUndefined();
  });
  it('berry: по событию ягоды; бонус и шаги не в счёт', () => {
    expect(learnFrom([ev(3, 'berry')], opt).berry?.tick).toBe(3);
    expect(learnFrom([ev(3, 'move'), ev(4, 'bonus', { kind: 'berry' })], opt).berry).toBeUndefined();
  });
  it('mineHit: удар по мине и шаг в течение 2 с; смерть, стоянка, чужой удар — нет', () => {
    const hit = ev(5, 'hit', { kind: 'mine', length: 3 });
    expect(learnFrom([hit, ev(6, 'move')], opt).mineHit?.tick).toBe(5);
    expect(learnFrom([hit], opt).mineHit).toBeUndefined();
    expect(learnFrom([hit, ev(6, 'death', { cause: 'mine' })], opt).mineHit).toBeUndefined();
    expect(learnFrom([hit, ev(12, 'move')], opt).mineHit).toBeUndefined();
    expect(learnFrom([ev(5, 'hit', { kind: 'hunter' }), ev(6, 'move')], opt).mineHit).toBeUndefined();
  });
  it('wrapMine: только обвитая мина; охотник не считается', () => {
    expect(learnFrom([ev(2, 'wrap', { kind: 'mine' })], opt).wrapMine?.tick).toBe(2);
    expect(learnFrom([ev(2, 'wrap', { kind: 'hunter' })], opt).wrapMine).toBeUndefined();
  });
  it('dodgeTelegraph: два уворота предупреждённых угроз; без телеграфа, один или чужого вида — нет', () => {
    const t = (n: number) => ev(n, 'threat', { kind: 'regrow' });
    const d = (n: number) => ev(n, 'dodge', { kind: 'regrow' });
    expect(learnFrom([t(1), d(3)], opt).dodgeTelegraph).toBeUndefined();
    expect(learnFrom([t(1), t(2), d(3), d(4)], opt).dodgeTelegraph?.tick).toBe(4);
    expect(learnFrom([d(3), d(4)], opt).dodgeTelegraph).toBeUndefined();
    expect(learnFrom([t(1), t(2), d(3), ev(4, 'dodge', { kind: 'hunter' })], opt).dodgeTelegraph).toBeUndefined();
  });
  it('ложные срабатывания: шаги, зарастание, бонусы ничего не выучивают', () => {
    const noise = [ev(1, 'move'), ev(2, 'regrow'), ev(3, 'bonus', { kind: 'x' }), ev(4, 'unlock', { kind: 'y' }), ev(5, 'near_miss')];
    expect(learnFrom(noise, opt)).toEqual({});
  });
  it('трекер: факт не снимается и не перезаписывается; вход не мутируется', () => {
    const log = [ev(1, 'berry')];
    const tr = new LearnTracker(opt);
    expect(tr.update(log)).toEqual(['berry']);
    log.push(ev(9, 'berry'));
    expect(tr.update(log)).toEqual([]);
    expect(tr.facts.berry?.tick).toBe(1);
    expect(log).toHaveLength(2);
    expect(tr.has('wrapMine')).toBe(false);
  });
});

describe('арена пишет события для трекера', () => {
  beforeEach(() => mem.clear());
  it('бот: есть dig zero и skirt; skirt не совпадает с ударом; навыки выводятся из журнала детерминированно', () => {
    let zero = 0;
    let skirt = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const a = new Arena(arenaRules('classic', { goal: { kind: 'none' }, durationSec: 0 }), seed);
      const bot = new ArenaBot(2, seed);
      for (let g = 0, t = 0; g < 3000 && t < 300 && a.outcome !== 'dead'; g++) {
        a.input(bot.choose(a));
        if (a.tick()) t++;
      }
      zero += a.log.filter((e) => e.type === 'dig' && e.kind === 'zero').length;
      const sk = a.log.filter((e) => e.type === 'skirt');
      skirt += sk.length;
      for (const e of sk) expect(e.kind).toBe('number');
      expect(learnFrom(a.log, opt)).toEqual(learnFrom([...a.log], opt));
    }
    expect(zero).toBeGreaterThan(0);
    expect(skirt).toBeGreaterThan(0);
  });
});
