/**
 * Бот аркады (T-206): играет арену тремя уровнями навыка, детерминирован по сиду.
 * Бот видит только то, что видит игрок: открытые клетки и цифры. Расположение мин он не читает.
 *  - навык 0 («новичок»): идёт к ближайшей ягоде, цифры не учитывает, 20% ходов — случайный поворот;
 *  - навык 1 («обычный»): оценивает опасность закрытой клетки по цифрам соседей и обходит рискованные;
 *  - навык 2 («мастер»): ещё и решает цифры (solveLocal): знает точно безопасные клетки и мины, не кусает себя.
 */
import type { Dir } from '../../evo/run';
import { kx, ky } from '../../evo/world';
import type { Arena } from './arena';

export type BotSkill = 0 | 1 | 2;
export const BOT_SKILLS: readonly BotSkill[] = [0, 1, 2];

const DIRS: readonly Dir[] = ['up', 'right', 'down', 'left'];
const DX: Record<Dir, number> = { up: 0, right: 1, down: 0, left: -1 };
const DY: Record<Dir, number> = { up: -1, right: 0, down: 1, left: 0 };
const OPP: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** Детерминированный генератор бота (отдельный от арены, чтобы не менять раскладку). */
export function botRng(seed: number): () => number {
  let s = (seed ^ 0x9e3779b9) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ArenaBot {
  private readonly rnd: () => number;
  /** T-319: последние клетки головы — чтобы не ходить по кругу (пауза 4–6 с на ур.25–27 была кружением по 2×2). */
  private recent: number[] = [];
  constructor(readonly skill: BotSkill, seed: number) {
    this.rnd = botRng(seed * 3 + skill);
  }

  /** Выбрать направление на этот тик. */
  choose(a: Arena): Dir {
    const run = a.run;
    const w = a.layout.w;
    const h = a.layout.h;
    const world = run.world as typeof run.world & {
      canon(x: number, y: number): [number, number] | null;
      nbrs8(x: number, y: number): [number, number][];
      solveLocal(): { safe: Set<number>; mines: Set<number> };
    };
    const mod = (v: number, n: number) => ((v % n) + n) % n;
    // «Выживание»: поле без сквозных краёв (край — стена) и бегущее вниз.
    const sv = a.scrollView;
    const wrap = a.layout.wrap || !sv;
    const head = run.head;
    const body = new Map<number, number>(); // клетка → индекс в змейке
    run.snake.forEach((p, i) => body.set(mod(p.y, h) * w + mod(p.x, w), i));
    const tailIdx = run.snake.length - 1;
    const solved = this.skill >= 2 ? world.solveLocal() : null;

    /** Риск наступить на мину в клетке (0..1); для открытых — 0. */
    const risk = (x: number, y: number): number => {
      if (world.isOpen(x, y)) return 0;
      if (this.skill === 0) return 0;
      const k = world.k(x, y);
      if (solved?.safe.has(k)) return 0;
      if (solved?.mines.has(k)) return 1;
      let worst = 0;
      let seen = false;
      for (const [nx, ny] of world.nbrs8(x, y)) {
        if (!world.isOpen(nx, ny) || world.isWall(nx, ny)) continue;
        let closed = 0;
        let known = 0;
        for (const [mx, my] of world.nbrs8(nx, ny)) {
          if (world.isOpen(mx, my) || world.isWall(mx, my)) continue;
          closed++;
          if (solved?.mines.has(world.k(mx, my))) known++;
        }
        const p = closed - known > 0 ? Math.max(0, world.number(nx, ny) - known) / (closed - known) : 0;
        worst = Math.max(worst, p);
        seen = true;
      }
      return seen ? Math.min(1, worst) : 0.15; // далеко от цифр: средняя плотность мин
    };

    // Цель: ближайшая ягода (с учётом переноса через край); иначе — ближайшая закрытая клетка.
    const dist = (x: number, y: number, tx: number, ty: number) => {
      if (!wrap) return Math.abs(x - tx) + Math.abs(y - ty);
      const dx = Math.abs(mod(x - tx, w));
      const dy = Math.abs(mod(y - ty, h));
      return Math.min(dx, w - dx) + Math.min(dy, h - dy);
    };
    // «Выживание»: цели выше по полю дешевле — змейка лезет вверх, а не сидит у края.
    const lift = sv && this.skill >= 1 ? (this.skill >= 2 ? 0.9 : 0.6) : 0;
    const berries = [...run.level!.alt!.berries];
    let closed: [number, number][] | null = null;
    const target = (x: number, y: number): number => {
      let best = Infinity;
      if (berries.length) {
        for (const k of berries) best = Math.min(best, dist(x, y, kx(k), ky(k)) + lift * ky(k));
        // T-319: мастер по дороге копает клетку, которую цифры доказали безопасной, если ягода далеко (иначе паузы >3 с).
        if (solved && best > 4) {
          for (const k of solved.safe) if (!world.isOpen(kx(k), ky(k)) && !world.isWall(kx(k), ky(k))) best = Math.min(best, dist(x, y, kx(k), ky(k)) + 3 + lift * ky(k));
        }
        return best;
      }
      // Ягод нет: тянет к ближайшей закрытой клетке (копать); список закрытых клеток один на ход.
      if (!closed) {
        closed = [];
        for (let j = 0; j < w * h; j++) {
          const cx = j % w;
          const cy = (j - cx) / w;
          if (!world.isOpen(cx, cy) && !world.isWall(cx, cy)) closed.push([cx, cy]);
        }
      }
      for (const [cx, cy] of closed) best = Math.min(best, dist(x, y, cx, cy) + lift * cy);
      return best === Infinity ? 0 : best;
    };

    /** Бегущее вниз поле: нижний ряд скоро уйдёт; чем он ближе к краю и чем ближе сдвиг, тем дороже клетка. Тянет вверх. */
    const scrollPressure = (ny: number, warning: boolean, ticksLeft: number): number => {
      const above = h - 1 - ny; // 0 — нижний ряд
      const urgent = warning ? 1 : ticksLeft <= 2 * 3 ? 0.5 : 0.15;
      const edge = above === 0 ? 24 : above === 1 ? 5 : 0;
      return edge * urgent * (this.skill >= 2 ? 1.5 : 1) + ny * (this.skill >= 2 ? 0.5 : 0.3);
    };
    const valves = a.valves;
    const blight = a.blight;
    // T-319: после упора в стену run.dir — это направление в стену, а не последнего шага; «назад» — на шею (сегмент 1),
    // и укус шеи обрезал бы хвост до 1 (смерть «self»). Шею исключаем всегда; если других ходов нет — прежний набор.
    const neck = run.snake[1];
    const intoNeck = (d: Dir) => !!neck && mod(head.x + DX[d], w) === mod(neck.x, w) && mod(head.y + DY[d], h) === mod(neck.y, h);
    const base = DIRS.filter((d) => d !== OPP[run.dir]);
    const opts = base.filter((d) => !intoNeck(d)).length ? base.filter((d) => !intoNeck(d)) : base;
    if (this.skill === 0 && this.rnd() < 0.2) return opts[Math.floor(this.rnd() * opts.length)];

    let bestDir = opts[0];
    let bestScore = Infinity;
    for (const d of opts) {
      const rx = head.x + DX[d];
      const ry = head.y + DY[d];
      const outside = !wrap && (rx < 0 || ry < 0 || rx >= w || ry >= h);
      const nx = mod(rx, w);
      const ny = mod(ry, h);
      let score = target(nx, ny);
      // Край без сквозного прохода — стена: упираться бессмысленно.
      if (outside) score += 1000;
      if (sv && this.skill >= 1) score += scrollPressure(ny, sv.warning, sv.ticksLeft);
      // Закрытая створка — стена: упираться в неё бессмысленно.
      if (world.isWall(nx, ny)) score += 1000;
      // Створка готовится закрыться: опытные боты не лезут в проём (хвост останется в створке).
      if (this.skill >= 1) {
        for (const v of valves) {
          // Мастер считает: тело не успеет выйти из проёма до закрытия (ticksLeft < длина) — створка отрежет хвост.
          const trap = v.warning || (this.skill >= 2 && v.ticksLeft <= run.snake.length + 1);
          if (!v.closed && trap && v.cells.some((c) => c.x === nx && c.y === ny)) score += this.skill >= 2 ? 60 : 12;
        }
      }
      // Зараза: клетка с красной зоной скоро станет стеной; опытные боты не лезут и обходят её (мастер — дальше).
      if (this.skill >= 1 && blight.next) {
        const bd = dist(nx, ny, blight.next.x, blight.next.y);
        if (bd === 0) score += this.skill >= 2 ? 50 : 10;
        else if (bd === 1 && this.skill >= 2) score += 4;
      }
      const idx = body.get(ny * w + nx);
      // Хвост на этом тике уйдёт, остальное тело — укус (режет хвост). T-408: если змейка растёт (ягода, раскопка),
      // хвост остаётся на месте — шаг в него тоже укус. T-630: у «обычного» штраф 30 (при 6 кусал себя ради ягоды).
      if (idx !== undefined && (idx !== tailIdx || run.pendingGrow > 0)) score += this.skill >= 2 ? 100 : this.skill === 1 ? 30 : 0;
      const p = risk(nx, ny);
      const loss = Math.max(1, Math.floor(run.snake.length / 2));
      score += p * (this.skill >= 2 ? 40 : 14) * (loss / 2 + 1);
      // Охотники: не лезть им под нос (навык 1+), мастер ещё и держит дистанцию 2.
      if (this.skill >= 1) {
        for (const hn of a.hunters) {
          const dd = dist(nx, ny, hn.cell.x, hn.cell.y);
          if (dd <= 1) score += 30;
          else if (dd === 2 && this.skill >= 2) score += 6;
        }
      }
      if (this.skill >= 1) {
        const key = ny * w + nx;
        let seen = 0;
        for (const r of this.recent) if (r === key) seen++;
        score += 4 * Math.max(0, seen - 1);
      }
      score += this.rnd() * 0.01; // детерминированная развязка ничьих
      if (score < bestScore) {
        bestScore = score;
        bestDir = d;
      }
    }
    this.recent.push(mod(head.y, h) * w + mod(head.x, w));
    if (this.recent.length > 20) this.recent.shift();
    return bestDir;
  }
}
