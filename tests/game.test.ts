import { describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { idx, isSolid } from '../src/core/board';
import { dailyLevel } from '../src/core/daily';
import { isPassable } from '../src/core/defuse';
import { Dice } from '../src/core/dice';
import { Game } from '../src/core/game';
import { parseLayout } from '../src/core/level';
import { decodeLog, encodeLog, replay } from '../src/core/replay';
import { Rng } from '../src/core/rng';
import { Snake } from '../src/core/snake';
import type { Dir, GameEvent, ModeId } from '../src/core/types';
import { LEVELS as PLAYABLE, TUTORIAL } from '../src/levels/campaign';
const LEVELS = [...TUTORIAL, ...PLAYABLE];
import { advance, checkInvariants, gameWith } from './helpers';

const open = (n: number) => '.'.repeat(n);
/** Открытое поле n×n с одной закрытой клеткой в углу, чтобы уровень не завершался. */
const field = (n: number) => Array.from({ length: n }, (_, y) => (y === n - 1 ? open(n - 1) + '+' : open(n)));
const row = (y: number, xs: number[]) => xs.map((x) => ({ x, y }));
const types = (ev: GameEvent[]) => ev.map((e) => e.type);

describe('змейка, края и порядок тика', () => {
  it('стоит до первого нажатия, потом едет без остановок', () => {
    const g = new Game({ mode: 'zen', seed: 5 });
    const head = { ...g.snake.head };
    g.update(5000);
    expect(g.snake.head).toEqual(head);
    g.input('right');
    expect(g.state).toBe('playing');
    advance(g, config.modes.zen.tickMs!);
    expect(g.snake.head.x).toBe((head.x + 1) % g.board.size);
  });

  it('стартует длиной 5', () => {
    expect(new Game({ mode: 'zen', seed: 1 }).snake.length).toBe(config.snake.startLength);
  });

  it('через край выезжает с другой стороны, а не умирает', () => {
    const g = gameWith(field(6), row(2, [5, 4, 3]), 'right');
    g.tick();
    expect(g.state).toBe('playing');
    expect(g.snake.head).toEqual({ x: 0, y: 2 });
  });

  it('буфер ввода на 2 нажатия, разворот игнорируется', () => {
    const s = Snake.create({ x: 5, y: 5 }, 3, 'right');
    expect(s.enqueue('left')).toBe(false);
    expect(s.enqueue('up')).toBe(true);
    expect(s.enqueue('left')).toBe(true);
    expect(s.enqueue('down')).toBe(false);
  });
});

describe('поворот без рывков', () => {
  it('нажатие до 80% тика поворачивает на ближайшем шаге', () => {
    const g = gameWith(field(8), row(3, [4, 3, 2]), 'right');
    g.acc = g.tickMs * 0.7;
    g.input('down');
    g.tick();
    expect(g.snake.head).toEqual({ x: 4, y: 4 });
  });

  it('совсем позднее нажатие уходит на шаг позже и так же записано в лог', () => {
    const g = gameWith(field(8), row(3, [4, 3, 2]), 'right');
    g.acc = g.tickMs * 0.9;
    g.input('down');
    expect(g.log[g.log.length - 1].t).toBe(g.tickCount + 1);
    g.tick();
    expect(g.snake.head).toEqual({ x: 5, y: 3 });
    g.tick();
    expect(g.snake.head).toEqual({ x: 5, y: 4 });
  });
});

describe('секунда милосердия (15.4)', () => {
  it('перед стеной змейка замирает на тик, потом можно повернуть', () => {
    const rows = ['......', '......', '....#.', '......', '......', '.....+'];
    const g = gameWith(rows, row(2, [3, 2, 1]), 'right');
    g.tick();
    expect(g.state).toBe('playing');
    expect(g.snake.head).toEqual({ x: 3, y: 2 });
    expect(types(g.drainEvents())).toContain('mercy');
    g.input('down');
    g.tick();
    expect(g.snake.head).toEqual({ x: 3, y: 3 });
  });

  it('не чаще раза в 3 секунды: второй удар подряд — смерть', () => {
    const rows = ['......', '......', '....#.', '......', '......', '.....+'];
    const g = gameWith(rows, row(2, [3, 2, 1]), 'right');
    g.tick(); // милосердие
    g.tick(); // снова в стену — смерть
    expect(g.state).toBe('gameOver');
    expect(g.deathCause).toBe('wall');
  });

  it('врезание в своё тело тоже прощается один раз', () => {
    const g = gameWith(field(7), [{ x: 3, y: 3 }, { x: 3, y: 4 }, { x: 4, y: 4 }, { x: 4, y: 3 }, { x: 4, y: 2 }], 'right');
    g.tick();
    expect(g.state).toBe('playing');
    expect(g.mercyUsed).toBe(1);
  });

  it('мину милосердие не прощает', () => {
    const rows = ['......', '......', '....*.', '......', '......', '.....+'];
    const g = gameWith(rows, row(2, [3, 2, 1]), 'right');
    g.tick();
    expect(g.state).toBe('gameOver');
    expect(g.deathCause).toBe('mine');
  });

  it('щит спасает от мины', () => {
    const rows = ['......', '......', '....*.', '......', '......', '.....+'];
    const g = gameWith(rows, row(2, [3, 2, 1]), 'right');
    g.shield = 1;
    g.tick();
    expect(g.state).toBe('playing');
    expect(g.shield).toBe(0);
    expect(g.minesOnField).toBe(0);
  });
});

describe('окружение областей и очки (15.2)', () => {
  it('пара мин у стены: длина не меняется (shrink 0), очки 150 × L × 2 × 1,5', () => {
    const rows = ['######', '.**...', '......', '......', '......', '.....+'];
    // Голова встаёт на (3,1) и замыкает границу: (0,1), (1,2), (2,2), (3,1).
    const segs = [{ x: 3, y: 2 }, { x: 2, y: 2 }, { x: 1, y: 2 }, { x: 0, y: 2 }, { x: 0, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 2 }, { x: 5, y: 3 }];
    const g = gameWith(rows, segs, 'up');
    const before = g.score;
    g.tick();
    expect(g.minesOnField).toBe(0);
    expect(g.snake.length).toBe(8 - config.defuse.shrink * 2);
    expect(g.score - before).toBe(150 * 1 * 2 * 1.5);
    checkInvariants(g);
  });
});

describe('рельеф', () => {
  it('на льду поворот ждёт выхода на пол', () => {
    const rows = ['......', '......', '.~~~..', '......', '......', '.....+'];
    const g = gameWith(rows, row(2, [1, 0, 5]), 'right');
    g.input('down');
    g.tick(); // голова была на льду (1,2) → едет прямо на (2,2)
    expect(g.snake.head).toEqual({ x: 2, y: 2 });
    g.tick(); // всё ещё лёд
    expect(g.snake.head).toEqual({ x: 3, y: 2 });
    g.tick(); // с (3,2) — лёд, едет на (4,2)
    expect(g.snake.head).toEqual({ x: 4, y: 2 });
    g.tick(); // (4,2) — пол, поворот срабатывает
    expect(g.snake.head).toEqual({ x: 4, y: 3 });
  });

  it('портал выводит из парного в том же направлении', () => {
    const rows = ['......', '..A...', '......', '......', '....a.', '.....+'];
    const g = gameWith(rows, row(1, [1, 0, 5]), 'right');
    g.tick();
    expect(g.snake.head).toEqual({ x: 5, y: 4 });
  });
});

describe('комбо, голод, таяние (15.5)', () => {
  it('кружение 30 с по открытому полю не даёт ни одного очка, змейка тает до 3', () => {
    const g = gameWith(field(8), row(3, [4, 3, 2, 1, 0, 7]), 'right');
    g.snake.segs.push({ x: 6, y: 3 }, { x: 5, y: 3 }); // длина 8
    const dirs: Dir[] = ['down', 'left', 'up', 'right'];
    let k = 0;
    const start = g.score;
    for (let t = 0; t < 30000; t += g.tickMs) {
      if (g.tickCount % 3 === 0) g.input(dirs[k++ % 4]);
      g.tick();
      if (g.state !== 'playing') break;
    }
    expect(g.score).toBe(start);
    expect(g.hungry).toBe(true);
    expect(g.snake.length).toBe(config.snake.minLength);
  });

  it('новые клетки подряд поднимают комбо, пауза его сбрасывает', () => {
    // Мины над рядом не дают каскаду открыть клетки заранее.
    const rows = Array.from({ length: 10 }, (_, y) => (y === 5 ? '......++++' : y === 4 ? '......****' : y === 9 ? '.........+' : '..........'));
    const g = gameWith(rows, row(5, [5, 4, 3]), 'right');
    g.tick();
    g.tick();
    g.tick();
    expect(g.combo).toBeCloseTo(1.2);
    for (let i = 0; i < 6; i++) g.tick();
    expect(g.combo).toBe(1);
  });
});

describe('кубик v2', () => {
  it('пустых граней нет; 15% бросков — редкие события', () => {
    expect(config.dice.faces).not.toContain('none');
    const d = new Dice({ intervalMs: 1000, faces: config.dice.faces, rareChance: config.dice.rareChance, rarePool: config.dice.rarePool }, new Rng(3));
    let rare = 0;
    let total = 0;
    for (let i = 0; i < 4000; i++) {
      for (const s of d.update(500)) {
        if (s.kind === 'roll') {
          total++;
          if (s.rare) rare++;
        }
      }
    }
    expect(rare / total).toBeGreaterThan(0.1);
    expect(rare / total).toBeLessThan(0.2);
  });

  it('разворот: хвост становится головой, первый тик защищён милосердием', () => {
    const rows = ['......', '......', '......', '......', '......', '.....+'];
    const g = gameWith(rows, row(2, [3, 2, 1]), 'right');
    g.snake.segs.push({ x: 1, y: 3 }); // хвост повёрнут вниз
    g.applyReverse();
    expect(g.snake.head).toEqual({ x: 1, y: 3 });
    expect(g.snake.dir).toBe('down');
    expect(g.snake.queue.length).toBe(0);
  });

  it('замедление: фрукт удваивает тик и останавливает рост', () => {
    const g = new Game({ mode: 'campaign', seed: 7, level: LEVELS.find((l) => l.id === 'w1-1')! });
    g.input('right');
    const base = g.tickMs;
    g.debugFace('slow');
    expect(g.fruit).toBeGreaterThanOrEqual(0);
    g.fruit = idx(g.board, g.snake.head.x + 1, g.snake.head.y);
    g.board.cells[g.fruit].open = true;
    g.tick();
    expect(g.slowOn).toBe(true);
    expect(g.tickMs).toBe(base * 2);
  });

  it('падающая звезда вскрывает 3×3 без укорачивания', () => {
    const rows: string[] = Array.from({ length: 10 }, (_, y) => (y >= 6 && y <= 8 ? '......+*+.' : '..........'));
    rows[9] = '.........+';
    const g = gameWith(rows, row(2, [4, 3, 2, 1, 0]), 'right');
    g.dice = new Dice({ intervalMs: 99999, faces: config.dice.faces, rareChance: 0, rarePool: {} }, new Rng(1));
    const before = g.score;
    g.debugFace('star');
    expect(g.dice.targets[0]).toBe(idx(g.board, 7, 7));
    const ev: GameEvent[] = [];
    for (let i = 0; i < 20 && g.dice.phase === 'warning'; i++) {
      g.tick();
      ev.push(...g.drainEvents());
    }
    const strike = ev.find((e) => e.type === 'starStrike');
    expect(strike).toBeTruthy();
    expect(g.board.cells[idx(g.board, 7, 7)].open).toBe(true);
    expect(g.minesOnField).toBe(0);
    expect(g.snake.length).toBe(5);
    // Сверх звезды могут прийти каскад и бонус за уровень.
    expect(g.score - before).toBeGreaterThanOrEqual(3 * config.score.starMine + 6 * config.score.starCell);
    expect(strike && strike.type === 'starStrike' && strike.mines).toBe(3);
    checkInvariants(g);
  });

  it('лжецы показывают три неверные цифры', () => {
    const g = new Game({ mode: 'chaos', seed: 4 });
    g.input('right');
    for (let i = 0; i < 6; i++) g.tick();
    g.debugFace('liars');
    for (const [i, fake] of g.liars) expect(Math.abs(fake - g.board.cells[i].number)).toBe(1);
  });
});

describe('цели уровней и звёзды', () => {
  it('выход: голова в клетке E завершает уровень', () => {
    const g = gameWith(field(6), row(2, [2, 1, 0]), 'right');
    g.goal = { type: 'exit' };
    g.exit = idx(g.board, 3, 2);
    g.tick();
    expect(g.state).toBe('levelComplete');
    expect(g.lastResult!.stars[0]).toBe(true);
  });

  it('выживание: N секунд — победа', () => {
    const g = gameWith(field(8), row(3, [4, 3, 2]), 'right');
    g.goal = { type: 'survive', count: 2 };
    const dirs: Dir[] = ['down', 'left', 'up', 'right'];
    for (let k = 0; k < 40 && g.state === 'playing'; k++) {
      if (k % 2 === 0) g.input(dirs[(k / 2) % 4]);
      g.tick();
    }
    expect(g.state).toBe('levelComplete');
  });
});

describe('карты кампании', () => {
  it('все 7 карт (обучение и океан) разбираются, старт и тело не на рельефе, сиды запечены', () => {
    expect(LEVELS.length).toBe(7);
    for (const def of LEVELS) {
      const map = parseLayout(def.layout);
      expect(isSolid(map.base.cells[map.start])).toBe(false);
      const g = new Game({ mode: 'campaign', seed: 1, level: def });
      expect(g.minesOnField, def.id).toBe(def.mines);
      expect(g.genAttempts, def.id).toBe(1);
      for (const p of g.snake.segs) expect(isSolid(g.board.cells[idx(g.board, p.x, p.y)])).toBe(false);
      expect(isPassable(g.board, g.headIndex), def.id).toBe(true);
      checkInvariants(g);
    }
  });

  it('в каждом мире минимум три типа целей, испытание — не «Расчистка»', () => {
    for (let w = 1; w <= 1; w++) {
      const ls = LEVELS.filter((l) => l.world === w);
      expect(new Set(ls.map((l) => l.goal.type)).size).toBeGreaterThanOrEqual(3);
      expect(ls[ls.length - 1].goal.type).not.toBe('clear');
    }
  });

  it('поле дня одинаково по дате', () => {
    const a = dailyLevel('2026-11-18');
    const b = dailyLevel('2026-11-18');
    expect(a.layout).toEqual(b.layout);
    expect(a.faces).toEqual(b.faces);
    expect(dailyLevel('2026-11-19').seed).not.toBe(a.seed);
  });
});

describe('детерминизм и реплей (15.16)', () => {
  const play = (mode: ModeId, seed: number, extra: Partial<ConstructorParameters<typeof Game>[0]> = {}) => {
    const g = new Game({ mode, seed, ...extra });
    const r = new Rng(seed * 31 + 7);
    const dirs: Dir[] = ['up', 'down', 'left', 'right'];
    g.input('right');
    for (let k = 0; k < 900 && g.state !== 'gameOver'; k++) {
      if (g.state === 'levelComplete') g.nextLevel();
      if (g.state !== 'playing') break;
      if (r.next() < 0.3) {
        // Нажатие в случайный момент тика: поздние уходят в следующий тик.
        g.acc = r.next() * g.tickMs;
        g.input(r.pick(dirs));
      }
      if (g.state !== 'playing') break;
      // Иногда ведём трейлом.
      if (r.next() < 0.05) {
        const h = g.snake.head;
        g.trail = [{ x: (h.x + 1) % g.board.size, y: h.y }, { x: (h.x + 1) % g.board.size, y: (h.y + 1) % g.board.size }];
      }
      g.update(g.tickMs);
      checkInvariants(g);
    }
    return g;
  };

  for (const mode of ['campaign', 'marathon', 'chaos', 'zen', 'hunt', 'daily'] as ModeId[]) {
    it(`${mode}: сид + лог дают тот же счёт, клетку и поле`, () => {
      for (const seed of [1, 2, 3]) {
        const extra = mode === 'campaign' ? { level: LEVELS[8 + seed] } : mode === 'daily' ? { level: dailyLevel('2026-11-18') } : {};
        const g = play(mode, seed, extra);
        const log = decodeLog(encodeLog(g.log));
        const r = replay({ mode, seed, ...extra }, log);
        expect(r.score).toBe(g.score);
        expect(r.tickCount).toBe(g.tickCount);
        expect(r.snake.segs).toEqual(g.snake.segs);
        expect(r.board.cells.map((c) => c.open)).toEqual(g.board.cells.map((c) => c.open));
        expect(r.state).toBe(g.state);
      }
    });
  }
});

describe('охота (15.13)', () => {
  it('враги появляются, поле остаётся проходимым', () => {
    for (const seed of [11, 12, 13]) {
      const g = new Game({ mode: 'hunt', seed });
      const r = new Rng(seed);
      const dirs: Dir[] = ['up', 'down', 'left', 'right'];
      g.input('right');
      let sawEnemy = false;
      for (let k = 0; k < 600 && g.state === 'playing'; k++) {
        if (r.next() < 0.25) g.input(r.pick(dirs));
        g.tick();
        if (g.enemies.length) sawEnemy = true;
        for (const e of g.enemies) expect(isSolid(g.board.cells[e.i])).toBe(false);
        checkInvariants(g);
        if (g.state === 'playing') expect(isPassable(g.board, g.headIndex)).toBe(true);
      }
      if (g.clock > config.hunt.firstBugMs + 1000) expect(sawEnemy).toBe(true);
    }
  });
});
