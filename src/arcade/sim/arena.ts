/**
 * Арена: ядро аркады «длина — это жизнь» (farm/DESIGN_DECISIONS.md §1, T-203).
 * Строится на Run из src/evo/run.ts (правило окна, ягоды) через хуки `Run.arena`.
 *
 * Правила:
 *  - мина, укус моба (hurt) — минус половина длины; смерть, если осталось меньше minLength;
 *  - укус себя режет хвост с укушенного места, а не убивает;
 *  - ягода +1 (это делает Run);
 *  - цель — целевая длина (ArenaGoal 'length').
 * Всё, что происходит, пишется в `log` как ArenaEvent (metrics.ts).
 */
import { ALT } from '../../camp/config';
import { LevelWorld, startPocket, type LevelLayout } from '../../camp/level-world';
import { loadConfig } from '../../evo/config';
import { BONUS_TIER, Run, type ArenaHooks, type BonusKind, type Dir, type LevelRunSpec } from '../../evo/run';
import { kx, ky } from '../../evo/world';
import type { ArenaRules } from './rules';
import { computeLevelMetrics, type ArenaEvent, type ArenaEventType, type LevelMetrics } from './metrics';

export type ArenaOutcome = 'playing' | 'won' | 'dead' | 'timeout';

/** Сколько длины отнимает удар: половина (округлена вниз), но не меньше 1. */
export const hitLoss = (length: number): number => Math.max(1, Math.floor(length / 2));

/** Маленький детерминированный генератор (без Math.random). */
function rngOf(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Раскладка арены: сквозное поле, мины по плотности. Вокруг стартового кармана и тела змейки мин нет —
 * правило окна: у входа всегда есть открытый ноль с закрытым соседом.
 */
export function arenaLayout(rules: ArenaRules, seed: number): LevelLayout {
  const { width: w, height: h } = rules;
  const sx = Math.max(rules.startLength - 1, w >> 1) % w;
  const sy = h >> 1;
  const L: LevelLayout = { w, h, wrap: true, walls: [], start: sy * w + sx, exit: -1, chests: [], mines: [] };
  const pocket = new Set(startPocket(L));
  // Зона без мин: карман, тело змейки и кольцо вокруг (по x от хвоста до +1 за головой, по y ±2).
  const banned = new Set(pocket);
  const mod = (a: number, n: number) => ((a % n) + n) % n;
  for (let dx = -rules.startLength; dx <= 1; dx++) {
    for (let dy = -2; dy <= 2; dy++) banned.add(mod(sy + dy, h) * w + mod(sx + dx, w));
  }
  const free = new Set<number>();
  for (let i = 0; i < w * h; i++) if (!banned.has(i)) free.add(i);
  const rnd = rngOf(seed);
  const cells = [...free];
  const n = Math.min(cells.length, Math.round(rules.mineDensity * (w * h - pocket.size)));
  for (let i = 0; i < n; i++) L.mines.push(cells.splice(Math.floor(rnd() * cells.length), 1)[0]);
  return L;
}

export class Arena implements ArenaHooks {
  readonly run: Run;
  readonly log: ArenaEvent[] = [];
  readonly layout: LevelLayout;
  /** Тиков змейки с начала уровня. */
  tickCount = 0;
  outcome: ArenaOutcome = 'playing';
  /** Сколько длины потеряно за уровень (для звёзд). */
  damageTaken = 0;
  maxLength: number;
  private stepped = false;
  private readonly closedCells: number;

  constructor(
    readonly rules: ArenaRules,
    seed: number,
    /** Своя раскладка (тесты, обучающий уровень); по умолчанию — генератор. */
    layout: LevelLayout = arenaLayout(rules, seed),
  ) {
    this.layout = layout;
    const L = this.layout;
    const world = new LevelWorld(loadConfig(), 0, seed, L, 'ocean' as never);
    const sx = L.start % L.w;
    const sy = Math.floor(L.start / L.w);
    const bonuses = rules.bonuses.filter((b): b is BonusKind => b in BONUS_TIER);
    const spec: LevelRunSpec = {
      // Цель Run — недостижимая: победу объявляет арена по длине.
      goals: [{ type: 'exit' }],
      diceSec: 0,
      events: [],
      tickMs: rules.tickMs,
      alt: {
        ...ALT,
        minLength: rules.minLength,
        defuseCost: 0,
        digGrowEvery: 0,
        bonuses: bonuses.length ? bonuses : undefined,
        // Без бонусов полоска не нужна.
        xpNeed: bonuses.length ? ALT.xpNeed : Infinity,
      },
      snake: Array.from({ length: rules.startLength }, (_, i) => ({ x: sx - i, y: sy })),
    };
    this.run = Run.forLevel(loadConfig(), 0, world, spec, '', seed);
    this.run.arena = this;
    this.maxLength = rules.startLength;
    this.closedCells = L.w * L.h - startPocket(L).length;
  }

  get length(): number {
    return this.run.snake.length;
  }

  /** Длина с учётом ягод, которые змейка ещё отрастит. */
  private get lengthAfter(): number {
    return this.run.snake.length + this.run.pendingGrow;
  }

  input(d: Dir): void {
    this.run.input(d);
  }

  /** Записать событие (для внешних угроз и бонусов: мобы, предупреждения). */
  record(type: ArenaEventType, cell: { x: number; y: number }, extra: Partial<ArenaEvent> = {}): void {
    this.log.push({ tick: this.tickCount, type, cell, length: this.lengthAfter, ...extra });
  }

  // ---------- хуки Run ----------

  onStep(): void {
    this.stepped = true;
  }

  mine(cell: number): boolean {
    return this.hurtAt('mine', cell);
  }

  selfBite(idx: number, cell: number): boolean {
    const keep = idx;
    const lost = this.run.snake.length - keep;
    if (lost <= 0) return true;
    if (keep < this.rules.minLength) return this.kill('self', cell, lost, keep);
    this.run.arenaCut(keep);
    this.damageTaken += lost;
    this.logHit('self', cell, keep + this.run.pendingGrow);
    return true;
  }

  damage(cause: string, cell: number): void {
    this.hurtAt(cause, cell);
  }

  // ---------- публичное API угроз ----------

  /** Угроза нанесла удар (укус моба, угорь): минус половина длины. true — змейка жива. */
  hurt(kind: string, cell?: number): boolean {
    const h = this.run.head;
    return this.hurtAt(kind, cell ?? this.run.world.k(h.x, h.y));
  }

  private hurtAt(kind: string, cell: number): boolean {
    if (this.outcome !== 'playing') return false;
    const len = this.run.snake.length;
    const lost = hitLoss(len);
    const keep = len - lost;
    // Режем до keep: если это мина под головой, шаг добавит голову и уберёт хвост, итог тот же keep.
    if (keep < this.rules.minLength) return this.kill(kind, cell, lost, keep);
    this.run.arenaCut(keep);
    this.damageTaken += lost;
    this.logHit(kind, cell, keep + this.run.pendingGrow);
    return true;
  }

  private kill(kind: string, cell: number, lost: number, keep: number): boolean {
    this.damageTaken += lost;
    this.logHit(kind, cell, keep);
    this.outcome = 'dead';
    this.run.arenaDie(kind, cell);
    this.log.push({ tick: this.tickCount, type: 'death', cell: this.xy(cell), length: keep, cause: kind });
    return false;
  }

  private logHit(kind: string, cell: number, length: number): void {
    this.log.push({ tick: this.tickCount, type: 'hit', cell: this.xy(cell), length, kind });
  }

  private xy(k: number): { x: number; y: number } {
    return { x: kx(k), y: ky(k) };
  }

  // ---------- ход ----------

  /** Один тик змейки. false — уровень закончен или змейка стоит (упёрлась и ждёт ввода). */
  tick(): boolean {
    const run = this.run;
    if (this.outcome !== 'playing' || run.state !== 'playing') return false;
    const fx0 = run.fx.length;
    const before = this.nearestBerry(run.head.x, run.head.y);
    this.stepped = false;
    for (let guard = 0; guard < 400 && !this.stepped && run.state === 'playing'; guard++) run.update(Math.min(50, run.tickMs));
    if (!this.stepped) return false;
    this.tickCount++;

    let progress = false;
    for (const e of run.fx.slice(fx0)) {
      const head = { x: run.head.x, y: run.head.y };
      switch (e.t) {
        case 'open':
          if (e.head) {
            this.record('dig', head);
            progress = true;
          }
          break;
        case 'berry':
          this.record('berry', this.xy(e.at));
          progress = true;
          break;
        case 'defuse':
          for (const m of e.mines) this.record('wrap', this.xy(m), { kind: 'mine' });
          progress = progress || e.mines.length > 0;
          break;
        case 'bonus':
          this.record('bonus', head, { kind: e.kind });
          break;
      }
    }
    if (this.isDead) return true;
    const after = this.nearestBerry(run.head.x, run.head.y);
    this.record('move', { x: run.head.x, y: run.head.y }, { toward: progress || (before !== null && after !== null && after < before) });
    this.maxLength = Math.max(this.maxLength, run.snake.length);
    this.checkEnd();
    return true;
  }

  private get isDead(): boolean {
    return this.run.state === 'dead';
  }

  private nearestBerry(x: number, y: number): number | null {
    const A = this.run.level!.alt!;
    let best: number | null = null;
    for (const k of A.berries) {
      const d = Math.abs(kx(k) - x) + Math.abs(ky(k) - y);
      if (best === null || d < best) best = d;
    }
    return best;
  }

  private checkEnd(): void {
    const g = this.rules.goal;
    if (g.kind === 'length' && this.run.snake.length >= g.target) {
      this.outcome = 'won';
      this.run.arenaWin();
      return;
    }
    if (this.rules.durationSec > 0 && (this.tickCount * this.rules.tickMs) / 1000 >= this.rules.durationSec) {
      this.outcome = 'timeout';
      if (g.kind === 'maxLength') this.run.arenaWin();
      else {
        this.run.arenaDie('time');
        this.log.push({ tick: this.tickCount, type: 'death', cell: { x: this.run.head.x, y: this.run.head.y }, length: this.run.snake.length, cause: 'time' });
      }
    }
  }

  /** Метрики уровня из журнала (I.4). */
  metrics(): LevelMetrics {
    return computeLevelMetrics(this.log, {
      tickMs: this.rules.tickMs,
      startLength: this.rules.startLength,
      closedCells: this.closedCells,
      durationTicks: this.tickCount,
    });
  }
}
