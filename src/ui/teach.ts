// Обучение на практике (уровни-обучалки 1-1 и 1-2): в нужный момент игра на секунду замирает,
// объект подсвечивается, рядом облачко ≤ 4 слов. Каждый момент — один раз за уровень.
import { isSolid, neighbors4 } from '../core/board';
import { closedAreas } from '../core/defuse';
import { solve } from '../core/solver';
import type { Game } from '../core/game';
import type { GameEvent } from '../core/types';
import { newTutView, type TutView } from '../render/oceanfx';
import type { Renderer } from '../render/renderer';
import { LANG } from '../render/theme';

export class Teach {
  private pauseUntil = 0;
  private done = new Set<string>();
  private view: TutView;

  constructor(private g: Game, private r: Renderer) {
    this.view = newTutView();
    r.ocean.tut = this.view;
    r.ocean.onGhost = (cell, now) => this.moment('wrap', cell, 'Обвей её телом', LANG.goal, now, 2600);
    // Старт: змейка ждёт свайпа (автостарта на обучалках нет), подсказка у головы.
    const S = g.board.size;
    const above = ((g.snake.head.y - 1 + S) % S) * S + g.snake.head.x;
    this.view.captions.push({ cell: above, text: 'Свайпни, чтобы двигаться', color: LANG.safe, t0: 0, until: Number.POSITIVE_INFINITY });
  }

  /** Каждый кадр: если следующий ход ведёт в вычислимую фугу — стоп-кадр «Там фуга! Сверни». */
  /** Пока змейка ждёт старта: призрак раз в 3 с проплывает вперёд по песку — «туда можно». */
  private nextGhost = 0;
  frame(now: number): void {
    const g = this.g;
    if (g.state === 'ready' && g.tickCount === 0 && now >= this.nextGhost) {
      this.nextGhost = now + 3200;
      // Путь к ближайшему песку (вправо/вверх/вниз, без перехода через край): заплыть на клетку в песок.
      const S = g.board.size;
      const h = g.snake.head;
      let best: number[] = [];
      for (const [dx, dy] of [[1, 0], [0, -1], [0, 1]]) {
        const path = [h.y * S + h.x];
        for (let k = 1; k < S; k++) {
          const x = h.x + dx * k;
          const y = h.y + dy * k;
          if (x < 0 || y < 0 || x >= S || y >= S) break;
          const i = y * S + x;
          if (g.board.cells[i].mine) break;
          path.push(i);
          // Заплыть в песок на 3 клетки — видно, что песок проходим.
          if (path.filter((j) => !g.board.cells[j].open).length >= 3) break;
        }
        const sand = path.filter((j) => !g.board.cells[j].open).length;
        if (sand >= 2 && (!best.length || sand > best.filter((j) => !g.board.cells[j].open).length)) best = path;
      }
      if (best.length >= 2) this.r.ocean.showGhostPath(best, now);
    }
    this.demo(now);
    if (g.state !== 'playing' || this.done.has('danger') || now < this.pauseUntil) return;
    const b = g.board;
    const S = b.size;
    const d = g.snake.queue[0] ?? g.snake.dir;
    const h = g.snake.head;
    const nx = (h.x + (d === 'right' ? 1 : d === 'left' ? -1 : 0) + S) % S;
    const ny = (h.y + (d === 'down' ? 1 : d === 'up' ? -1 : 0) + S) % S;
    const t = ny * S + nx;
    if (b.cells[t].open || !b.cells[t].mine) return;
    if (!solve(b).mines.has(t)) return;
    this.r.ocean.hint(t, now);
    this.moment('danger', t, 'Опасность! Сверни', LANG.danger, now, 1600);
    this.demoCell = t;
    this.demoAt = now + 5000;
  }

  /** Множитель скорости игры: 0 — пока идёт момент. */
  speed(now: number): number {
    return now < this.pauseUntil ? 0 : 1;
  }

  private say(cell: number, text: string, color: string, now: number, ms: number): void {
    this.view.captions.push({ cell, text, color, t0: now, until: now + ms });
  }

  private moment(key: string, cell: number, text: string, color: string, now: number, ms = 1300): boolean {
    if (this.done.has(key)) return false;
    this.done.add(key);
    this.pauseUntil = now + ms;
    // Момент обучения выглядит как фокус: поле притухает, нужная клетка — в луче прожектора.
    this.r.ocean.spot(cell, now);
    this.say(cell, text, color, now, ms + 500);
    return true;
  }

  /** Показать фугу: мигает сквозь плиту ~2,4 с и снова скрывается. */
  showFugu(cell: number, now: number, text = 'Опасность!'): void {
    // Фуга мигает и пропадает: место запоминает игрок, а не экран.
    this.r.ocean.hint(cell, now);
    if (!this.moment('fugu', cell, text, LANG.danger, now, 1400)) this.say(cell, text, LANG.danger, now, 1600);
  }

  onEvents(events: GameEvent[], now: number): void {
    const g = this.g;
    for (const e of events) {
      if (e.type === 'start') this.view.captions = this.view.captions.filter((q) => q.text !== 'Свайпни, чтобы двигаться');
      else if (e.type === 'bump') {
        this.say(e.i, 'Ай! Туда нельзя', LANG.danger, now, 1600);
        if (g.board.cells[e.i]?.mine) this.r.ocean.shown.add(e.i);
      } else if (e.type === 'areaDefused') {
        this.say(e.mines[0] ?? e.cells[0], `+${e.points}`, LANG.goal, now, 1200);
      }
    }
  }

  /** Через несколько секунд после «Опасность! Сверни» — призрак показывает, как обвить эту фугу. */
  private demoAt = 0;
  private demoCell = -1;
  private demo(now: number): void {
    if (this.demoCell < 0 || now < this.demoAt || this.done.has('demo')) return;
    const g = this.g;
    const b = g.board;
    const m = this.demoCell;
    if (b.cells[m].open || !b.cells[m].mine || g.state !== 'playing') return;
    this.done.add('demo');
    const S = b.size;
    const area = closedAreas(b, g.occupancy()).find((a) => a.cells.includes(m));
    const ring = area ? area.border.filter((n) => !isSolid(b.cells[n])) : neighbors4(b, m);
    const cells = area ? area.cells : [m];
    const mx = cells.reduce((a, i) => a + (i % S), 0) / cells.length;
    const my = cells.reduce((a, i) => a + Math.floor(i / S), 0) / cells.length;
    const loop = ring.slice().sort((p, q) => Math.atan2(Math.floor(p / S) - my, (p % S) - mx) - Math.atan2(Math.floor(q / S) - my, (q % S) - mx));
    this.r.ocean.hint(m, now);
    this.r.ocean.showGhost(loop, now);
    this.pauseUntil = now + 2600;
    this.r.ocean.spot(m, now);
    this.say(m, 'Обвей телом — обезвредишь', LANG.goal, now, 3100);
  }
}
