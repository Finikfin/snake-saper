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
import { cluesHoldFast as cluesHold } from './clues-fast';
import { ALT } from '../../camp/config';
import { startPocket, type LevelLayout, type LevelWorld } from '../../camp/level-world';
import { FastLevelWorld } from './fast-world';
import { loadConfig } from '../../evo/config';
import { BONUS_TIER, Run, type ArenaHooks, type BonusKind, type Dir, type LevelRunSpec } from '../../evo/run';
import { around } from '../../alt/clues';
import { kx, ky, MAX_AREA } from '../../evo/world';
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
  const g = {
    w,
    h,
    wrap: true,
    wall: new Uint8Array(w * h),
    mine: new Uint8Array(w * h),
    open: new Uint8Array(w * h),
  };
  for (const p of pocket) g.open[p] = 1;
  while (cells.length > 0 && L.mines.length < n) {
    const c = cells.splice(Math.floor(rnd() * cells.length), 1)[0];
    g.mine[c] = 1;
    if (cluesHold(g, L.start)) L.mines.push(c);
    else g.mine[c] = 0;
  }
  return L;
}

/** Клетка, которая скоро зарастёт: флаг «скоро зарастёт» для рисования (ui-dev). */
export interface RegrowWarning {
  cell: { x: number; y: number };
  /** Внутри зреет мина (кромка мигает коралловым). */
  mine: boolean;
  /** Тиков до зарастания. */
  ticksLeft: number;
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
  /** Клетки с предупреждением: ключ клетки мира → тик, когда зарастёт, и будет ли мина. */
  private readonly regrowing = new Map<number, { due: number; mine: boolean }>();
  private nextRegrowAt = 0;
  private readonly regrowRnd: () => number;
  private readonly closedCells: number;
  /** Мины: ключ → тик, когда её впервые заметили (возраст нетронутой мины). */
  private mineGraceUntil = 0;
  private mineHitTick = -1;
  /** Клетки, с которых уже засчитан обход по цифре (skirt). */
  private readonly skirted = new Set<number>();
  private readonly mineSince = new Map<number, number>();
  /** Мины, которые трескаются (телеграф): ключ → тик вылупления. */
  private readonly hatching = new Map<number, number>();
  /** Живые охотники (вылупившиеся из мин): клетка мира и тик рождения. */
  /** Тик, до которого охотники замерли после укуса. */
  private biteGraceUntil = 0;
  /** Тик последнего объявленного вылупления. */
  private lastHatchAt = -1e9;
  private readonly hunterList: { k: number; k0: number; born: number }[] = [];
  private readonly nearFlagged = new Set<string>();

  constructor(
    readonly rules: ArenaRules,
    seed: number,
    /** Своя раскладка (тесты, обучающий уровень); по умолчанию — генератор. */
    layout: LevelLayout = arenaLayout(rules, seed),
  ) {
    this.layout = layout;
    const L = this.layout;
    const world = new FastLevelWorld(loadConfig(), 0, seed, L, 'ocean' as never);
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
        xpNeed: bonuses.length ? rules.xpNeed : Infinity,
      },
      snake: Array.from({ length: rules.startLength }, (_, i) => ({ x: sx - i, y: sy })),
    };
    this.regrowRnd = rngOf(seed ^ 0x5bd1e995);
    this.nextRegrowAt = this.regrowIntervalTicks;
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
    // Окно милости: со следующего тика после удара (в том же тике — тот же шаг, второй раз не щадим).
    if (kind === 'mine' && this.tickCount > this.mineHitTick && this.tickCount < this.mineGraceUntil) return true;
    const len = this.run.snake.length;
    // Милость: пока длина выше порога, удар не добивает — режем не глубже minLength (смерть только от удара на самом пороге).
    const lost = len > this.rules.minLength ? Math.min(hitLoss(len), len - this.rules.minLength) : hitLoss(len);
    const keep = len - lost;
    // Режем до keep: если это мина под головой, шаг добавит голову и уберёт хвост, итог тот же keep.
    if (keep < this.rules.minLength) return this.kill(kind, cell, lost, keep);
    this.run.arenaCut(keep);
    this.damageTaken += lost;
    if (kind === 'mine') this.mineHitTick = this.tickCount;
    this.mineGraceUntil = this.tickCount + Math.ceil((this.rules.mineGraceSec * 1000) / this.rules.tickMs);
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
    const prevIdx = this.headIdx();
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
            this.record('dig', head, this.isZeroHere() ? { kind: 'zero' } : {});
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
    this.hunterStep();
    if (this.isDead) return true;
    this.regrowStep();
    this.skirtCheck(prevIdx);
    this.nearMissStep();
    const after = this.nearestBerry(run.head.x, run.head.y);
    this.record('move', { x: run.head.x, y: run.head.y }, { toward: progress || (before !== null && after !== null && after < before) });
    this.maxLength = Math.max(this.maxLength, run.snake.length);
    this.checkEnd();
    return true;
  }

  private headIdx(): number {
    const { w, h } = this.layout;
    const hd = this.run.head;
    return (((hd.y % h) + h) % h) * w + (((hd.x % w) + w) % w);
  }

  /** Голова стоит на открытом нуле: рядом нет мин. */
  private isZeroHere(): boolean {
    const g = (this.run.world as LevelWorld).clueGrid();
    const i = this.headIdx();
    return !g.mine[i] && !around(g, i).some((j) => g.mine[j]);
  }

  /**
   * Обход по цифре: клетка p открыта, её цифра n > 0 и закрытых соседей ровно n (все — мины по цифре);
   * змейка ушла с p на открытую клетку, не наступив на закрытую. Один раз на клетку p.
   */
  private skirtCheck(p: number): void {
    if (this.skirted.has(p) || this.headIdx() === p) return;
    const g = (this.run.world as LevelWorld).clueGrid();
    const here = this.headIdx();
    if (!g.open[p] || g.wall[p] || !g.open[here]) return;
    let n = 0;
    for (const j of around(g, p)) if (g.mine[j]) n++;
    if (n === 0) return;
    const closed = around(g, p).filter((j) => !g.open[j] && !g.wall[j]);
    if (closed.length !== n) return;
    this.skirted.add(p);
    this.record('skirt', { x: closed[0] % this.layout.w, y: Math.floor(closed[0] / this.layout.w) }, { kind: 'number' });
  }

  /** «На волосок»: голова прошла рядом с угрозой и не пострадала. Одна запись на угрозу. */
  private nearMissStep(): void {
    const hx = this.run.head.x;
    const hy = this.run.head.y;
    const flag = (id: string, k: number, kind: string, reach: number): void => {
      if (this.nearFlagged.has(id)) return;
      if (Math.max(Math.abs(kx(k) - hx), Math.abs(ky(k) - hy)) > reach) return;
      this.nearFlagged.add(id);
      this.record('near_miss', this.xy(k), { kind });
    };
    for (const h of this.hunterList) flag(`h${h.born}:${h.k0}`, h.k, 'hunter', 2);
    for (const [k, due] of this.hatching) flag(`m${k}:${due}`, k, 'hunter', 1);
    for (const [k, v] of this.regrowing) flag(`r${k}:${v.due}`, k, 'regrow', 1);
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

  // ---------- охотник из мины (T-205) ----------

  /** Охотники на поле (для рисования): клетка и сколько тиков живёт. */
  get hunters(): { cell: { x: number; y: number }; age: number }[] {
    return this.hunterList.map((h) => ({ cell: this.xy(h.k), age: this.tickCount - h.born }));
  }

  /** Мины, которые трескаются: клетка и тиков до вылупления (красная зона 2 с). */
  get hatchWarnings(): { cell: { x: number; y: number }; ticksLeft: number }[] {
    return [...this.hatching].map(([k, due]) => ({ cell: this.xy(k), ticksLeft: Math.max(0, due - this.tickCount) }));
  }

  private get hatchTicks(): number {
    return Math.max(1, Math.round((this.rules.hatchSec * 1000) / this.rules.tickMs));
  }

  private get hatchWarnTicks(): number {
    return Math.max(1, Math.ceil((Math.min(this.rules.hatchWarnSec, this.rules.hatchSec) * 1000) / this.rules.tickMs));
  }

  /** Проходимая для охотника клетка: любая, кроме стены (под закрытыми клетками он ползёт, не раскрывая их). */
  private walkable(w: LevelWorld, x: number, y: number): boolean {
    return !w.isWall(x, y);
  }

  private hunterStep(): void {
    const r = this.rules;
    if (r.hatchSec <= 0 || r.maxHunters <= 0) return;
    const w = this.run.world as LevelWorld;
    // Возраст мин и отмена вылупления, если мину обвили (или убрали).
    const mines = new Set<number>();
    for (let y = 0; y < this.layout.h; y++) {
      for (let x = 0; x < this.layout.w; x++) {
        if (w.isMine(x, y) && !w.isOpen(x, y)) {
          const k = w.k(x, y);
          mines.add(k);
          if (!this.mineSince.has(k)) this.mineSince.set(k, this.tickCount);
        }
      }
    }
    for (const k of [...this.mineSince.keys()]) if (!mines.has(k)) this.mineSince.delete(k);
    for (const k of [...this.hatching.keys()]) {
      if (mines.has(k)) continue;
      // Мину обвили до вылупления: угроза не сработала.
      this.hatching.delete(k);
      this.record('dodge', this.xy(k), { kind: 'hunter' });
    }
    // Созревшие трещины → охотник.
    for (const [k, due] of [...this.hatching]) {
      if (due > this.tickCount) continue;
      this.hatching.delete(k);
      this.mineSince.delete(k);
      w.removeMine(kx(k), ky(k));
      w.opened.add(k);
      w.ver++;
      this.hunterList.push({ k, k0: k, born: this.tickCount });
    }
    // Охотники: укус, обвивание, шаг.
    if (this.checkHunters(w)) return;
    // I.9: пока змейка на пороге длины, охотники замирают: укус на пороге смертелен, а обойти охотника вплотную нельзя.
    if (this.tickCount >= this.biteGraceUntil && this.run.snake.length > r.minLength && this.tickCount % Math.max(1, r.hunterStepTicks) === 0) {
      for (const h of this.hunterList) h.k = this.stepHunter(w, h.k);
      if (this.checkHunters(w)) return;
    }
    // Новая трещина: самая старая нетронутая мина у открытой травы.
    if (this.hunterList.length + this.hatching.size >= r.maxHunters) return;
    if (this.tickCount - this.lastHatchAt < Math.ceil((r.hatchGapSec * 1000) / r.tickMs)) return;
    const ripe = this.hatchTicks - this.hatchWarnTicks;
    let best: number | null = null;
    for (const [k, since] of this.mineSince) {
      if (this.tickCount - since < ripe || this.hatching.has(k)) continue;
      if (best === null || since < (this.mineSince.get(best) as number)) best = k;
    }
    if (best === null) return;
    this.lastHatchAt = this.tickCount;
    this.hatching.set(best, this.tickCount + this.hatchWarnTicks);
    this.record('threat', this.xy(best), { kind: 'hunter' });
  }

  /** Один шаг охотника к хвосту по открытой траве (кратчайший путь, детерминированно). */
  private stepHunter(w: LevelWorld, from: number): number {
    const snake = this.run.snake;
    const tail = snake[snake.length - 1];
    const target = w.k(tail.x, tail.y);
    // Охотник кусает хвост: клетки передней половины тела для него закрыты, заднюю он может занять (укус).
    const front = new Set(snake.slice(0, Math.ceil(snake.length / 2)).map((p) => w.k(p.x, p.y)));
    const prev = new Map<number, number>([[from, -1]]);
    const q = [from];
    for (let i = 0; i < q.length; i++) {
      const cur = q[i];
      if (cur === target) break;
      for (const [nx, ny] of w.nbrs4(kx(cur), ky(cur))) {
        const nk = w.k(nx, ny);
        if (prev.has(nk) || front.has(nk) || !this.walkable(w, nx, ny)) continue;
        prev.set(nk, cur);
        q.push(nk);
      }
    }
    if (!prev.has(target) || target === from) return from;
    let k = target;
    while (prev.get(k) !== from) k = prev.get(k) as number;
    return k;
  }

  /** Укусы и обвивания. true — змейка погибла. */
  private checkHunters(w: LevelWorld): boolean {
    const body = this.run.occupancy();
    for (const h of [...this.hunterList]) {
      if (body.has(h.k)) {
        // Охотник и тело в одной клетке: укус, охотник выдохся; остальные замирают.
        this.hunterList.splice(this.hunterList.indexOf(h), 1);
        this.biteGraceUntil = this.tickCount + Math.ceil((this.rules.biteGraceSec * 1000) / this.rules.tickMs);
        if (!this.hurt('hunter', h.k)) return true;
        continue;
      }
      const area = this.floodAround(w, h.k, body);
      if (area.length > MAX_AREA) continue;
      // Обвит: стены, край поля и тело — закрытые стороны.
      this.hunterList.splice(this.hunterList.indexOf(h), 1);
      this.record('wrap', this.xy(h.k), { kind: 'hunter' });
      this.record('dodge', this.xy(h.k), { kind: 'hunter' });
      this.dropBerries(w, h.k, area, body);
    }
    return false;
  }

  /** Клетки, достижимые от k, не пересекая тело и стены; обрывается, как только их больше MAX_AREA. */
  private floodAround(w: LevelWorld, k: number, body: Set<number>): number[] {
    const seen = new Set<number>([k]);
    const q = [k];
    for (let i = 0; i < q.length && q.length <= MAX_AREA; i++) {
      for (const [nx, ny] of w.nbrs4(kx(q[i]), ky(q[i]))) {
        const nk = w.k(nx, ny);
        if (seen.has(nk) || body.has(nk) || w.isWall(nx, ny)) continue;
        seen.add(nk);
        q.push(nk);
      }
    }
    return q;
  }

  /** Лопнувший охотник сыплет ягоды: сначала в обвитой области, потом на ближайшей свободной траве. */
  private dropBerries(w: LevelWorld, k: number, area: number[], body: Set<number>): void {
    const A = this.run.level!.alt!;
    const hx = kx(k);
    const hy = ky(k);
    const inArea = new Set(area);
    const free: number[] = [];
    for (let y = 0; y < this.layout.h; y++) {
      for (let x = 0; x < this.layout.w; x++) {
        const c = w.k(x, y);
        if (!w.isOpen(x, y) || w.isWall(x, y) || body.has(c) || A.berries.has(c) || this.hunterList.some((h) => h.k === c)) continue;
        free.push(c);
      }
    }
    const rank = (c: number) => (inArea.has(c) ? 0 : 100) + Math.abs(kx(c) - hx) + Math.abs(ky(c) - hy);
    free.sort((a, b) => rank(a) - rank(b) || a - b);
    const born = free.slice(0, this.rules.hunterBerryDrop);
    for (const c of born) A.berries.add(c);
    if (born.length) this.run.fx.push({ t: 'berrySpawn', keys: born });
  }

  // ---------- зарастание (T-204) ----------

  private get regrowIntervalTicks(): number {
    const r = this.rules;
    return Math.max(1, Math.round((r.regrowIntervalSec * 1000) / (r.tickMs * Math.max(0.01, r.regrowSpeed))));
  }

  /** Клетки, которые скоро зарастут (для рисования красной зоны/ростков). */
  get regrowWarnings(): RegrowWarning[] {
    return [...this.regrowing].map(([k, v]) => ({ cell: this.xy(k), mine: v.mine, ticksLeft: Math.max(0, v.due - this.tickCount) }));
  }

  /** Клетка (ключ мира) предупреждает, что зарастёт. */
  isRegrowing(k: number): boolean {
    return this.regrowing.has(k);
  }

  private regrowStep(): void {
    const r = this.rules;
    if (r.regrowIntervalSec <= 0) return;
    // Созревшие предупреждения.
    for (const [k, v] of [...this.regrowing]) {
      if (v.due > this.tickCount) continue;
      this.regrowing.delete(k);
      if (!this.commitRegrow(k, v.mine)) {
        // Змейка зашла на клетку или правило окна не позволяет: заросшей не будет, берём другую.
        this.record('dodge', this.xy(k), { kind: 'regrow' });
        this.nextRegrowAt = Math.min(this.nextRegrowAt, this.tickCount);
      }
    }
    if (this.tickCount < this.nextRegrowAt) return;
    const w = this.run.world as LevelWorld;
    if (w.opened.size <= r.regrowMinOpen) return;
    const k = this.pickRegrow();
    if (k === null) return;
    this.nextRegrowAt = this.tickCount + this.regrowIntervalTicks;
    const mine = this.regrowRnd() < r.regrowMineChance;
    this.regrowing.set(k, { due: this.tickCount + Math.max(1, Math.ceil((r.regrowWarnSec * 1000) / r.tickMs)), mine });
    this.record('threat', this.xy(k), { kind: 'regrow' });
  }

  private cellIdx(k: number): number {
    return ky(k) * this.layout.w + kx(k);
  }

  /** Расстояние (по Чебышёву, со сквозными краями) от клетки до головы. */
  private distToHead(i: number): number {
    const { w, h } = this.layout;
    const hd = this.run.head;
    const dx = Math.abs((i % w) - (((hd.x % w) + w) % w));
    const dy = Math.abs(Math.floor(i / w) - (((hd.y % h) + h) % h));
    return Math.max(Math.min(dx, w - dx), Math.min(dy, h - dy));
  }

  /** Самая старая раскопанная клетка, которую можно закрыть: не под змейкой, не рядом с головой, без ягоды, не уже предупреждающая. */
  private pickRegrow(): number | null {
    const w = this.run.world as LevelWorld;
    const g0 = w.clueGrid();
    for (const k of w.opened) {
      if (this.regrowing.has(k) || this.regrowBlocked(w, k)) continue;
      if (this.windowHolds(k, false, g0)) return k;
    }
    return null;
  }

  private regrowBlocked(w: LevelWorld, k: number): boolean {
    if (this.hunterList.some((h) => h.k === k) || this.hatching.has(k)) return true;
    if (w.defused.has(k) || this.run.level!.alt!.berries.has(k)) return true;
    if (this.run.level!.alt!.golden === k) return true;
    for (const p of this.run.snake) if (w.k(p.x, p.y) === k) return true;
    return this.distToHead(this.cellIdx(k)) < 2;
  }

  /** Правило окна после зарастания клетки k (с миной или без) — мир не трогаем. */
  private windowHolds(k: number, mine: boolean, g0 = (this.run.world as LevelWorld).clueGrid()): boolean {
    const w = this.run.world as LevelWorld;
    const i = this.cellIdx(k);
    // Правим кеш поля на месте и возвращаем как было: проверка синхронная, копии не нужны.
    const wasOpen = g0.open[i];
    const wasMine = g0.mine[i];
    g0.open[i] = 0;
    if (mine) g0.mine[i] = 1;
    try {
      const hd = this.run.head;
      const c = w.canon(hd.x, hd.y);
      return !!c && cluesHold(g0, c[1] * this.layout.w + c[0]);
    } finally {
      g0.open[i] = wasOpen;
      g0.mine[i] = wasMine;
    }
  }

  private commitRegrow(k: number, mine: boolean): boolean {
    const w = this.run.world as LevelWorld;
    if (!w.opened.has(k) || this.regrowBlocked(w, k)) return false;
    const g0 = w.clueGrid();
    const withMine = mine && this.windowHolds(k, true, g0);
    if (!withMine && !this.windowHolds(k, false, g0)) return false;
    w.opened.delete(k);
    if (withMine) w.addMine(kx(k), ky(k));
    w.ver++;
    this.record('regrow', this.xy(k), withMine ? { kind: 'mine' } : {});
    return true;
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
