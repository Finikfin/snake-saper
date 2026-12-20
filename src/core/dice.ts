import { config } from '../config';
import { chebyshev, computeNumbers, isSolid, neighbors4, square, type Board } from './board';
import { isPassable } from './defuse';
import type { Rng } from './rng';
import type { EventKind, Face, Rare } from './types';

export type DicePhase = 'idle' | 'rolling' | 'warning' | 'active';

export interface DiceSetup {
  intervalMs: number;
  faces: Face[];
  /** Шанс редкого события вместо кубика. */
  rareChance: number;
  rarePool: Partial<Record<Rare, number>>;
  /** Заданная последовательность событий (обучение) — вместо случайных граней. */
  script?: EventKind[];
  /** Первый бросок раньше обычного (океан: 8 с) и с заданной гранью — новым событием уровня. */
  firstMs?: number;
  firstFace?: EventKind;
}

export type DiceSignal =
  | { kind: 'roll'; rare: boolean }
  /** Грань показана: бафы применяются сразу, для дебафов начинается предупреждение. */
  | { kind: 'face'; face: EventKind }
  /** Истекло предупреждение — применить событие целиком. */
  | { kind: 'apply'; face: EventKind; targets: number[] }
  /** Длительный эффект закончился. */
  | { kind: 'end'; face: EventKind };

/** Сколько длится предупреждение перед событием, мс (0 — сразу). */
export function warnMs(e: EventKind): number {
  switch (e) {
    case 'meteor':
    case 'quake':
    case 'fog':
    case 'mole':
    case 'reverse':
      return config.dice.warningMs;
    case 'star':
      return config.dice.starWarnMs;
    case 'eclipse':
      return config.dice.eclipseInMs;
    case 'fry':
      return config.ocean.fryWarnMs;
    case 'eel':
      return config.ocean.eelWarnMs;
    case 'puff':
      return config.ocean.puffWarnMs;
    case 'tentacle':
      return config.ocean.tentacleWarnMs;
    default:
      return 0;
  }
}

/** Сколько длится эффект после применения, мс (0 — мгновенный). */
export function activeMs(e: EventKind): number {
  switch (e) {
    case 'xray':
      return config.dice.xrayMs;
    case 'fog':
      return config.dice.fogMs;
    case 'eclipse':
      return config.dice.eclipseMs;
    case 'liars':
      return config.dice.liarsMs;
    case 'slow':
      return config.dice.fruitLifeMs;
    case 'puff':
      return config.ocean.puffMs;
    case 'tentacle':
      return config.ocean.tentacleMs;
    default:
      return 0;
  }
}

export const isRare = (e: EventKind | null): e is Rare => e === 'star' || e === 'eclipse' || e === 'liars';

/**
 * Таймер кубика в миллисекундах игрового времени.
 * Одновременно действует одно событие: следующий бросок ждёт окончания эффекта.
 */
export class Dice {
  phase: DicePhase = 'idle';
  /** Сколько осталось в текущей фазе, мс. */
  timer: number;
  /** Длительность текущей фазы — для полосок в интерфейсе. */
  phaseMs: number;
  face: EventKind | null = null;
  rare = false;
  /** Цели события (метеоры, центр звезды), выбранные в момент показа. */
  targets: number[] = [];
  private scriptPos = 0;
  private firstPending: boolean;

  constructor(public setup: DiceSetup, private rng: Rng) {
    this.timer = setup.firstMs ?? setup.intervalMs;
    this.phaseMs = this.timer;
    this.firstPending = !!setup.firstFace;
  }

  reset(intervalMs = this.setup.intervalMs): void {
    this.setup.intervalMs = intervalMs;
    this.phase = 'idle';
    this.timer = intervalMs;
    this.phaseMs = intervalMs;
    this.face = null;
    this.rare = false;
    this.targets = [];
  }

  /** Немедленно показать событие (отладочные клавиши). */
  force(face: EventKind): DiceSignal[] {
    this.face = face;
    this.rare = isRare(face);
    return this.showFace();
  }

  /** Продлить эффект (фрукт съеден — начинается замедление). */
  extend(ms: number): void {
    if (this.phase !== 'active') return;
    this.timer = ms;
    this.phaseMs = ms;
  }

  /** Закончить эффект досрочно. */
  finish(): DiceSignal[] {
    if (this.phase !== 'active') return [];
    const face = this.face!;
    this.toIdle();
    return [{ kind: 'end', face }];
  }

  private pickEvent(): { face: EventKind; rare: boolean } {
    const s = this.setup;
    if (this.firstPending && s.firstFace) {
      this.firstPending = false;
      return { face: s.firstFace, rare: false };
    }
    if (s.script && s.script.length) {
      const face = s.script[this.scriptPos % s.script.length];
      this.scriptPos++;
      return { face, rare: isRare(face) };
    }
    if (this.rng.next() < s.rareChance) {
      const entries = Object.entries(s.rarePool) as [Rare, number][];
      const total = entries.reduce((a, [, w]) => a + w, 0);
      let r = this.rng.next() * total;
      for (const [k, w] of entries) {
        r -= w;
        if (r < 0) return { face: k, rare: true };
      }
      return { face: entries[0][0], rare: true };
    }
    return { face: this.rng.pick(s.faces), rare: false };
  }

  update(dt: number): DiceSignal[] {
    const out: DiceSignal[] = [];
    let left = dt;
    for (let guard = 0; guard < 8 && left > 0; guard++) {
      const stepMs = Math.min(left, this.timer);
      this.timer -= stepMs;
      left -= stepMs;
      if (this.timer > 0) break;
      switch (this.phase) {
        case 'idle': {
          const ev = this.pickEvent();
          this.phase = 'rolling';
          this.face = ev.face;
          this.rare = ev.rare;
          this.timer = this.phaseMs = config.dice.rollAnimMs;
          out.push({ kind: 'roll', rare: ev.rare });
          break;
        }
        case 'rolling':
          out.push(...this.showFace());
          break;
        case 'warning': {
          const face = this.face!;
          out.push({ kind: 'apply', face, targets: this.targets });
          const act = activeMs(face);
          if (act > 0) {
            this.phase = 'active';
            this.timer = this.phaseMs = act;
          } else this.toIdle();
          break;
        }
        case 'active':
          out.push({ kind: 'end', face: this.face! });
          this.toIdle();
          break;
      }
    }
    return out;
  }

  private showFace(): DiceSignal[] {
    const face = this.face!;
    const out: DiceSignal[] = [{ kind: 'face', face }];
    const w = warnMs(face);
    if (w > 0) {
      this.phase = 'warning';
      this.timer = this.phaseMs = w;
    } else {
      // Бафы применяются сразу.
      out.push({ kind: 'apply', face, targets: this.targets });
      const act = activeMs(face);
      if (act > 0) {
        this.phase = 'active';
        this.timer = this.phaseMs = act;
      } else this.toIdle();
    }
    return out;
  }

  private toIdle(): void {
    this.phase = 'idle';
    this.timer = this.phaseMs = this.setup.intervalMs;
    this.targets = [];
  }

  /** Доля оставшегося времени до броска (для кольца в интерфейсе). */
  get idleFraction(): number {
    return this.phase === 'idle' ? Math.min(1, this.timer / this.phaseMs) : 0;
  }
}

/** Цели метеоров: одна рядом с головой (до r клеток, не сама голова), остальные — по всему полю. */
export function pickMeteorTargets(b: Board, head: number, count: number, nearRadius: number, rng: Rng): number[] {
  const total = b.cells.length;
  const free: number[] = [];
  for (let i = 0; i < total; i++) if (!isSolid(b.cells[i])) free.push(i);
  count = Math.min(count, free.length - 1);
  const chosen = new Set<number>();
  const near = free.filter((i) => {
    const d = chebyshev(b, i, head);
    return d > 0 && d <= nearRadius;
  });
  if (near.length && count > 0) chosen.add(rng.pick(near));
  for (let g = 0; chosen.size < count && g < 1000; g++) chosen.add(rng.pick(free));
  return [...chosen];
}

export interface QuakeResult {
  ok: boolean;
  /** Клетки, у которых изменилась цифра. */
  changed: number[];
}

/**
 * Землетрясение: мины в закрытых клетках дальше safeRadius от головы перекладываются заново,
 * пока поле не станет проходимым (до attempts попыток).
 */
export function quake(b: Board, head: number, safeRadius: number, attempts: number, rng: Rng): QuakeResult {
  const S: number[] = [];
  for (let i = 0; i < b.cells.length; i++) {
    if (!b.cells[i].open && chebyshev(b, i, head) > safeRadius) S.push(i);
  }
  const original = S.map((i) => b.cells[i].mine);
  const k = original.filter(Boolean).length;
  let ok = false;
  for (let a = 0; a < attempts; a++) {
    for (const i of S) b.cells[i].mine = false;
    const pool = rng.shuffle(S.slice());
    for (let m = 0; m < k; m++) b.cells[pool[m]].mine = true;
    if (isPassable(b, head)) {
      ok = true;
      break;
    }
  }
  if (!ok) {
    S.forEach((i, n) => (b.cells[i].mine = original[n]));
    return { ok: false, changed: [] };
  }
  return { ok: true, changed: computeNumbers(b) };
}

export interface MoleResult {
  ok: boolean;
  from?: number;
  to?: number;
  changed: number[];
}

/** Крот: одна мина переползает на соседнюю по стороне закрытую клетку вне радиуса от головы. */
export function mole(b: Board, head: number, safeRadius: number, rng: Rng): MoleResult {
  const moves: [number, number][] = [];
  for (let i = 0; i < b.cells.length; i++) {
    const c = b.cells[i];
    if (!c.mine || c.open || chebyshev(b, i, head) <= safeRadius) continue;
    for (const n of neighbors4(b, i)) {
      const t = b.cells[n];
      if (!t.open && !t.mine && chebyshev(b, n, head) > safeRadius) moves.push([i, n]);
    }
  }
  rng.shuffle(moves);
  for (const [from, to] of moves) {
    b.cells[from].mine = false;
    b.cells[to].mine = true;
    if (isPassable(b, head)) return { ok: true, from, to, changed: computeNumbers(b) };
    b.cells[from].mine = true;
    b.cells[to].mine = false;
  }
  return { ok: false, changed: [] };
}

/**
 * Падающая звезда: квадрат 3×3 с наибольшим числом закрытых клеток,
 * центр не ближе minDist от головы; при равенстве — случайный. -1, если закрытых клеток нет.
 */
export function pickStarCenter(b: Board, head: number, minDist: number, rng: Rng): number {
  let best = 0;
  let cands: number[] = [];
  for (let i = 0; i < b.cells.length; i++) {
    if (chebyshev(b, i, head) < minDist) continue;
    let n = 0;
    for (const j of square(b, i, 1)) if (!b.cells[j].open) n++;
    if (n > best) {
      best = n;
      cands = [i];
    } else if (n === best && n > 0) cands.push(i);
  }
  return cands.length ? rng.pick(cands) : -1;
}

/** Фрукт замедления: открытая свободная клетка в 3–8 шагах по открытым клеткам, иначе любая открытая свободная. */
export function pickFruitCell(b: Board, head: number, occ: Set<number>, rng: Rng): number {
  const n = b.cells.length;
  const dist = new Int32Array(n).fill(-1);
  dist[head] = 0;
  const q = [head];
  for (let k = 0; k < q.length; k++) {
    for (const nb of neighbors4(b, q[k])) {
      const c = b.cells[nb];
      if (dist[nb] >= 0 || !c.open || isSolid(c)) continue;
      dist[nb] = dist[q[k]] + 1;
      q.push(nb);
    }
  }
  const free = (i: number) => b.cells[i].open && !isSolid(b.cells[i]) && !occ.has(i);
  const near: number[] = [];
  for (let i = 0; i < n; i++) if (free(i) && dist[i] >= config.dice.fruitMinDist && dist[i] <= config.dice.fruitMaxDist) near.push(i);
  if (near.length) return rng.pick(near);
  const any: number[] = [];
  for (let i = 0; i < n; i++) if (free(i)) any.push(i);
  return any.length ? rng.pick(any) : -1;
}
