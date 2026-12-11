import { describe, expect, it } from 'vitest';
import { Arena } from '../src/arcade/sim/arena';
import { ArenaBot } from '../src/arcade/sim/bot';
import { emptyMeta } from '../src/arcade/sim/meta';
import { MENU_FPS, MENU_SCALE, menuField, menuRules, menuShown } from '../src/arcade/ui/menu-world';
import { epochPath, homeHtml, pathHtml } from '../src/arcade/ui/epoch-path';
import { modesHtml } from '../src/arcade/ui/modes-window';

describe('аркада: живой мир за меню (T-398)', () => {
  it('поле под телефон 390×844 при половинном разрешении: клетка ~22 px, поле целиком влезает', () => {
    const f = menuField(Math.round(390 / MENU_SCALE), Math.round(844 / MENU_SCALE));
    expect(f).toEqual({ w: 8, h: 18 });
    const big = menuField(960, 540);
    expect(big.w).toBeLessThanOrEqual(14);
    expect(big.h).toBeLessThanOrEqual(20);
    expect(MENU_FPS).toBe(30);
  });
  it('правила фона: без времени и угроз, бот не умирает по таймеру', () => {
    const r = menuRules(8, 18);
    expect([r.durationSec, r.maxHunters, r.nest, r.blight]).toEqual([0, 0, null, null]);
  });
  it('бот сам ползёт, копает и ест: за 60 ходов открыто больше клеток и длина выросла', () => {
    const a = new Arena(menuRules(8, 18), 777);
    for (const p of a.run.snake) a.run.world.open(p.x, p.y, 1, 0);
    const bot = new ArenaBot(2, 777);
    const start = a.length;
    const heads = new Set<string>();
    for (let t = 0; t < 60 && a.outcome === 'playing'; t++) {
      a.input(bot.choose(a));
      a.tick();
      heads.add(`${a.run.head.x},${a.run.head.y}`);
    }
    expect(heads.size).toBeGreaterThan(15);
    expect(a.maxLength).toBeGreaterThan(start);
  });
  it('без DOM меню не считается показанным', () => {
    const doc = { getElementById: () => null } as unknown as Document;
    expect(menuShown(doc)).toBe(false);
  });
  it('в меню нет значков из public/sprites и нет «★»', () => {
    const html = [homeHtml(1), pathHtml(epochPath(11)), modesHtml(emptyMeta(), 'classic', '2026-12-11')].join('');
    expect(html).not.toMatch(/sprites\//);
    expect(html).not.toMatch(/★/);
    expect(html).not.toMatch(/<img[^>]*src="(?!data:)/);
  });
});
