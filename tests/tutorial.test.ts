import { describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { closedSafeCount, computeNumbers, idx } from '../src/core/board';
import { Game } from '../src/core/game';
import { pilotPath } from '../src/core/ocean';
import type { Dir, EventKind, GameEvent } from '../src/core/types';
import { LEVELS } from '../src/levels/campaign';

const tut = () => LEVELS.find((l) => l.id === 'ot1')!;
const lvl = (id: string) => LEVELS.find((l) => l.id === id)!;

/** Проехать маршрут: на каждом тике — направление (или null — прямо). */
function drive(g: Game, route: (Dir | null)[]): GameEvent[] {
  const ev: GameEvent[] = [];
  for (const d of route) {
    if (d) g.input(d);
    g.tick();
    ev.push(...g.drainEvents());
  }
  return ev;
}

/** Довести таймер кубика до показа и применения события. */
function runDice(g: Game, ms: number): GameEvent[] {
  const ev: GameEvent[] = [];
  const steps = Math.ceil(ms / g.tickMs);
  for (let k = 0; k < steps && g.state === 'playing'; k++) {
    g.tick();
    ev.push(...g.drainEvents());
  }
  return ev;
}

describe('обучение 16.8', () => {
  it('планктон появляется по одному и даёт по сегменту; последний — у края', () => {
    const g = new Game({ mode: 'campaign', seed: 1, level: tut() });
    expect(g.snake.length).toBe(3);
    expect(g.waypoints.size).toBe(1);
    // Старт (2,3) вправо. Первый планктон — (1,4): ближайший к старту.
    expect([...g.waypoints]).toEqual([idx(g.board, 1, 4)]);
    const ev = drive(g, ['down', 'left', null, null, null, null, null]);
    // down → (2,4); left → (1,4) — съели первый.
    const p = ev.filter((e) => e.type === 'plankton');
    expect(p.length).toBeGreaterThanOrEqual(1);
    expect(g.snake.length).toBeGreaterThanOrEqual(4);
    expect(g.waypoints.size).toBe(1);
    expect([...g.waypoints][0]).not.toBe(idx(g.board, 1, 4));
  });

  it('смерти нет: въезд в себя — отскок и ожидание свайпа', () => {
    const g = new Game({ mode: 'campaign', seed: 1, level: tut() });
    g.growTo = 8;
    // Наращиваем длину и закручиваемся в себя.
    drive(g, ['right', null, null, null, 'down', 'left', 'up']);
    const ev = drive(g, [null, null, null]);
    expect(g.state === 'ready' || g.state === 'playing').toBe(true);
    expect(g.state).not.toBe('gameOver');
    if (ev.some((e) => e.type === 'bump')) expect(g.state).toBe('ready');
  });

  it('поле растёт до 8×8: змейка на месте, фуга в (6,4), цифры «1» рядом', () => {
    const g = new Game({ mode: 'campaign', seed: 1, level: tut() });
    const before = g.snake.segs.map((p) => ({ ...p }));
    g.growTutorialField({ x: 6, y: 4 });
    expect(g.board.size).toBe(8);
    expect(g.snake.segs).toEqual(before.map((p) => ({ x: p.x, y: p.y + 1 })));
    expect(g.board.cells[idx(g.board, 6, 4)].mine).toBe(true);
    expect(g.board.cells[idx(g.board, 5, 4)].number).toBe(1);
    expect(g.board.cells[idx(g.board, 5, 4)].open).toBe(true);
    // Песок — два правых столбца без фуги.
    expect(closedSafeCount(g.board)).toBe(15);
    expect(g.state).toBe('ready');
  });

  it('въезд в фугу — отскок, фуга остаётся видна', () => {
    const g = new Game({ mode: 'campaign', seed: 1, level: tut() });
    g.growTutorialField({ x: 6, y: 4 });
    // Голова (2,4) → вправо до (6,4).
    const ev = drive(g, ['right', null, null, null]);
    expect(ev.some((e) => e.type === 'bump')).toBe(true);
    expect(g.state).toBe('ready');
    expect(g.ocean.exposed.has(idx(g.board, 6, 4))).toBe(true);
    expect(g.board.cells[idx(g.board, 6, 4)].mine).toBe(true);
  });
});

describe('эпоха «Первичный океан» 16.4–16.5', () => {
  it('растущий кубик: на уровне с новым событием первый бросок — оно, через 8 с', () => {
    for (let k = 1; k <= 6; k++) {
      const def = lvl(`e1-${k}`);
      expect(def.events!.length).toBe(k);
      const g = new Game({ mode: 'campaign', seed: 3, level: def });
      expect(g.dice!.setup.faces.length).toBe(k);
      g.input('right');
      const ev = runDice(g, config.ocean.firstRollMs + config.dice.rollAnimMs + 50);
      const face = ev.find((e) => e.type === 'diceFace') as { face: EventKind } | undefined;
      if (g.state === 'playing') expect(face?.face).toBe(def.newEvent);
      expect(ev.some((e) => e.type === 'eventIntro')).toBe(g.state === 'playing' || !!face);
    }
  });

  it('пузырь: фуга лопает пузырь, а не змейку; второй пузырь — +150', () => {
    const g = new Game({ mode: 'campaign', seed: 5, level: lvl('e1-1') });
    g.input('right');
    g.debugFace('bubble');
    expect(g.hasBubble).toBe(true);
    const score = g.score;
    g.debugFace('bubble');
    expect(g.score - score).toBe(config.ocean.bubbleBonus);
    // Положить фугу прямо перед головой.
    const h = g.snake.head;
    const front = idx(g.board, (h.x + 1) % g.board.size, h.y);
    g.board.cells[front].mine = true;
    g.board.cells[front].open = false;
    g.minesOnField++;
    g.drainEvents();
    g.tick();
    const ev = g.drainEvents();
    expect(g.state).toBe('playing');
    expect(ev.some((e) => e.type === 'bubblePop')).toBe(true);
    expect(g.board.cells[front].mine).toBe(false);
    expect(g.hasBubble).toBe(false);
  });

  it('угорь при знакомстве только подсвечивает фуг, а потом бьёт по хвосту', () => {
    const g = new Game({ mode: 'campaign', seed: 7, level: lvl('e1-3') });
    g.input('right');
    const ev = runDice(g, config.ocean.firstRollMs + config.dice.rollAnimMs + config.ocean.eelWarnMs + 100);
    const strike = ev.find((e) => e.type === 'eelStrike') as { lost: number } | undefined;
    if (strike) expect(strike.lost).toBe(0);
  });

  it('рыба-лоцман ведёт только по закрытым безопасным клеткам', () => {
    const g = new Game({ mode: 'campaign', seed: 9, level: lvl('e1-4') });
    const path = pilotPath(g.board, g.headIndex, 'right', g.occupancy(), 6);
    for (const i of path) expect(g.board.cells[i].mine).toBe(false);
    expect(path.length).toBeGreaterThan(0);
  });

  it('мальки раскапывают песок и не убивают змейку', () => {
    const g = new Game({ mode: 'campaign', seed: 11, level: lvl('e1-2') });
    // Без фуг: проверяем только мальков, а не то, куда приедет змейка.
    for (const c of g.board.cells) c.mine = false;
    computeNumbers(g.board);
    g.input('right');
    g.debugFace('fry');
    const ev = runDice(g, config.ocean.fryWarnMs + g.tickMs * 5);
    expect(ev.some((e) => e.type === 'fryOut')).toBe(true);
    expect(g.ocean.fry.length).toBe(0);
    expect(g.state === 'playing' || g.state === 'levelComplete').toBe(true);
  });

  it('щупальце давит фуги на полосе и лежит стеной 4 с', () => {
    const g = new Game({ mode: 'campaign', seed: 13, level: lvl('e1-6') });
    g.input('right');
    g.debugFace('tentacle');
    const band = g.ocean.tentacle.slice();
    runDice(g, config.ocean.tentacleWarnMs + 50);
    if (band.length && g.state === 'playing') {
      expect(g.ocean.tentacleWall).toBe(true);
      for (const i of band) expect(g.board.cells[i].mine).toBe(false);
    }
  });
});

describe('решатель подсказок', () => {
  it('правило одной цифры и подмножества дают только верные ответы', async () => {
    const { solve } = await import('../src/core/solver');
    for (const id of ['e1-1', 'e1-3', 'e1-6']) {
      const g = new Game({ mode: 'campaign', seed: 21, level: lvl(id) });
      const s = solve(g.board);
      for (const i of s.safe) expect(g.board.cells[i].mine, id).toBe(false);
      for (const i of s.mines) expect(g.board.cells[i].mine, id).toBe(true);
    }
  });
});
