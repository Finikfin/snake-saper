import { Game, type GameOptions } from './game';
import type { InputEntry } from './types';

/**
 * Проиграть забег заново по сиду и логу ввода (15.16).
 * Тики идут без реального времени: запись с t = N применяется перед тиком N + 1.
 */
export function replay(opts: GameOptions, log: InputEntry[], maxTicks = 500_000): Game {
  const g = new Game(opts);
  let i = 0;
  for (let guard = 0; guard < maxTicks; guard++) {
    while (i < log.length && log[i].t <= g.tickCount) applyEntry(g, log[i++]);
    if (g.state === 'playing') {
      g.tick();
      continue;
    }
    if (g.state === 'gameOver' || i >= log.length) break;
  }
  g.drainEvents();
  return g;
}

export function applyEntry(g: Game, e: InputEntry): void {
  switch (e.k) {
    case 'd':
      if (e.d) g.input(e.d);
      break;
    case 's':
      if (e.d) {
        g.log.push(e);
        g.setDir(e.d);
      }
      break;
    case 'b':
      g.begin();
      break;
    case 'n':
      g.nextLevel();
      break;
  }
}

/** Лог в компактной строке для отправки: «t:k[d]» через запятую. */
export function encodeLog(log: InputEntry[]): string {
  const D = { up: 'u', down: 'd', left: 'l', right: 'r' } as const;
  return log.map((e) => `${e.t}${e.k}${e.d ? D[e.d] : ''}`).join(',');
}

export function decodeLog(s: string): InputEntry[] {
  if (!s) return [];
  const D = { u: 'up', d: 'down', l: 'left', r: 'right' } as const;
  return s.split(',').map((part) => {
    const m = /^(\d+)([dsbn])([udlr])?$/.exec(part);
    if (!m) throw new Error('bad log entry: ' + part);
    return { t: Number(m[1]), k: m[2] as InputEntry['k'], d: m[3] ? D[m[3] as keyof typeof D] : undefined };
  });
}
