/**
 * Мир арены с быстрыми примитивами (T-300). Ответы те же, что у LevelWorld, но состояние поля (открыта /
 * мина / стена) держится в массивах и обновляется в момент изменения множеств opened/defused/added/removed,
 * а не собирается из Set-поисков на каждый вопрос. Арена, бот и Run зовут isOpen/isMine/k/nbrs/solveLocal
 * сотни тысяч раз за забег — на них и уходила почти вся симуляция.
 */
import type { ClueGrid } from '../../alt/clues';
import { cellIndex, LevelWorld, type LevelLayout } from '../../camp/level-world';
import type { EvoConfig } from '../../evo/config';
import type { Biome } from '../../evo/epochs';
import { key, kx, ky, MAX_AREA } from '../../evo/world';
import { cluesHoldFast, tables } from './clues-fast';

const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const N4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];

interface Internals {
  wallSet: Set<number>;
  crustSet?: Set<number>;
  mineSet: Set<number>;
  pocket: Set<number>;
  opened: Set<number>;
  defused: Set<number>;
  added: Set<number>;
  removed: Set<number>;
  exposed: Set<number>;
}

/** Множество, которое сообщает, какой ключ изменился. */
class WatchSet extends Set<number> {
  constructor(private readonly onChange: (k: number) => void) {
    super();
  }

  override add(k: number): this {
    super.add(k);
    this.onChange(k);
    return this;
  }

  override delete(k: number): boolean {
    const had = super.delete(k);
    if (had) this.onChange(k);
    return had;
  }

  override clear(): void {
    const keys = [...this];
    super.clear();
    for (const k of keys) this.onChange(k);
  }
}

export class FastLevelWorld extends LevelWorld {
  private readonly keyTab: number[];
  private readonly n8: [number, number][][];
  private readonly n4: [number, number][][];
  /** Живое поле: массивы всегда соответствуют текущему состоянию мира. */
  private readonly live: ClueGrid;
  /** Счётчик изменений поля — ключ кеша решателя. */
  private gen = 0;
  private solved: { gen: number; res: { safe: Set<number>; mines: Set<number> } } | null = null;

  constructor(cfg: EvoConfig, epoch: number, seed: number, L: LevelLayout, biome: Biome) {
    super(cfg, epoch, seed, L, biome);
    const { w, h } = L;
    this.keyTab = [];
    this.n8 = [];
    this.n4 = [];
    for (let i = 0; i < w * h; i++) {
      const x = i % w;
      const y = (i - x) / w;
      this.keyTab.push(key(x, y));
      const near = (d: number[][]) => d.filter(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h).map(([dx, dy]) => [x + dx, y + dy] as [number, number]);
      this.n8.push(near(N8));
      this.n4.push(near(N4));
    }
    this.live = { w, h, wrap: L.wrap, wall: new Uint8Array(w * h), mine: new Uint8Array(w * h), open: new Uint8Array(w * h) };
    const m = this as unknown as Internals;
    const watch = (set: Set<number>) => {
      const s = new WatchSet((k) => this.touch(k));
      for (const k of set) super_add(s, k);
      return s;
    };
    m.opened = watch(m.opened);
    m.defused = watch(m.defused);
    m.added = watch(m.added);
    m.removed = watch(m.removed);
    this.refreshAll();
  }

  /** Пересчитать клетку ключа k после изменения одного из множеств. */
  private touch(k: number): void {
    this.gen++;
    const x = kx(k);
    const y = ky(k);
    const { w, h } = this.L;
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    this.refresh(y * w + x);
  }

  private refresh(i: number): void {
    const m = this as unknown as Internals;
    const k = this.keyTab[i];
    const g = this.live;
    let mine: boolean;
    if (m.defused.has(k) || m.removed.has(k)) mine = false;
    else if (m.added.has(k)) mine = true;
    else mine = m.mineSet.has(i);
    g.mine[i] = mine ? 1 : 0;
    g.open[i] = m.opened.has(k) || m.defused.has(k) || (m.pocket.has(i) && !mine) ? 1 : 0;
  }

  /**
   * «Выживание»: поле едет на ряд вниз. Нижний ряд уходит за край, всё остальное сдвигается, сверху — пустой закрытый ряд
   * (мины в него добавляет арена через rowMineOn). Индексы клеток растут на w, ключи — на 1 по y.
   */
  scrollDown(): void {
    const m = this as unknown as Internals;
    const { w, h } = this.L;
    const n = w * h;
    const downIdx = (set: Set<number>): void => {
      const next = [...set].filter((i) => i + w < n).map((i) => i + w);
      Set.prototype.clear.call(set);
      for (const i of next) super_add(set, i);
    };
    const downKey = (set: Set<number>): void => {
      const next = [...set].filter((k) => ky(k) + 1 < h).map((k) => key(kx(k), ky(k) + 1));
      Set.prototype.clear.call(set);
      for (const k of next) super_add(set, k);
    };
    downIdx(m.wallSet);
    downIdx(m.mineSet);
    downIdx(m.pocket);
    downKey(m.opened);
    downKey(m.defused);
    downKey(m.added);
    downKey(m.removed);
    downKey(m.exposed);
    this.refreshAll();
    this.ver++;
  }

  /** «Выживание»: мина в клетке i нового ряда. */
  rowMineOn(i: number): void {
    (this as unknown as Internals).mineSet.add(i);
    this.refresh(i);
    this.gen++;
    this.ver++;
  }

  /** «Выживание»: снять мину (откат пробы правила окна). */
  rowMineOff(i: number): void {
    (this as unknown as Internals).mineSet.delete(i);
    this.refresh(i);
    this.gen++;
    this.ver++;
  }

  /** Клапан арены: закрыть (стена) или открыть клетку i. Только для клеток внутри поля. */
  setValveWall(i: number, on: boolean): void {
    const m = this as unknown as Internals;
    if (on) m.wallSet.add(i);
    else m.wallSet.delete(i);
    this.live.wall[i] = on ? 1 : 0;
    this.gen++;
    this.ver++;
  }

  private refreshWalls(): void {
    const m = this as unknown as Internals;
    const g = this.live;
    for (let i = 0; i < g.wall.length; i++) {
      g.wall[i] = m.wallSet.has(i) || (this.crustLocked && !!m.crustSet?.has(i)) || (this.doorsLocked && this.doors.has(i)) ? 1 : 0;
    }
    this.gen++;
  }

  private refreshAll(): void {
    for (let i = 0; i < this.live.wall.length; i++) this.refresh(i);
    this.refreshWalls();
  }

  override unlockCrust(): number[] {
    const out = super.unlockCrust();
    this.refreshWalls();
    return out;
  }

  override unlockDoors(): number[] {
    const out = super.unlockDoors();
    this.refreshWalls();
    return out;
  }

  /** Живое поле (не копия!): правят на месте только синхронно и возвращают как было. */
  override clueGrid(): ClueGrid {
    return this.live;
  }

  private fi(x: number, y: number): number {
    const { w, h } = this.L;
    if (x >= 0 && y >= 0 && x < w && y < h) return y * w + x;
    return cellIndex(this.L, x, y);
  }

  override k(x: number, y: number): number {
    const i = this.fi(x, y);
    return i < 0 ? super.k(x, y) : this.keyTab[i];
  }

  override nbrs8(x: number, y: number): [number, number][] {
    const i = this.fi(x, y);
    return i < 0 ? [] : this.n8[i];
  }

  override nbrs4(x: number, y: number): [number, number][] {
    const i = this.fi(x, y);
    return i < 0 ? [] : this.n4[i];
  }

  override isWall(x: number, y: number): boolean {
    const i = this.fi(x, y);
    return i < 0 || this.live.wall[i] === 1;
  }

  override isMine(x: number, y: number): boolean {
    const i = this.fi(x, y);
    return i >= 0 && this.live.mine[i] === 1;
  }

  override isOpen(x: number, y: number): boolean {
    const i = this.fi(x, y);
    return i >= 0 && this.live.open[i] === 1;
  }

  override sidesOf(x: number, y: number): number[] {
    const out: number[] = [];
    const { wall } = this.live;
    const w = this.L.w;
    for (const [nx, ny] of this.nbrs4(x, y)) if (!wall[ny * w + nx]) out.push(this.keyTab[ny * w + nx]);
    return out;
  }

  override closedAround(x: number, y: number): number[] {
    const out: number[] = [];
    const { wall, open } = this.live;
    const w = this.L.w;
    for (const [nx, ny] of this.nbrs8(x, y)) {
      const i = ny * w + nx;
      if (!wall[i] && !open[i]) out.push(this.keyTab[i]);
    }
    return out;
  }

  override cluesHold(hx: number, hy: number): boolean {
    return cluesHoldFast(this.live, this.fi(hx, hy));
  }

  override minesLeft(): number {
    const { mine } = this.live;
    let n = 0;
    for (let i = 0; i < mine.length; i++) n += mine[i];
    return n;
  }

  override closedSafeLeft(): number {
    const { wall, mine, open } = this.live;
    let n = 0;
    for (let i = 0; i < wall.length; i++) if (!wall[i] && !mine[i] && !open[i]) n++;
    return n;
  }

  override enclosed(occ: Set<number>, body: { x: number; y: number }[]): { cells: number[]; mines: number[] }[] {
    const { open, wall, mine } = this.live;
    const w = this.L.w;
    const seen = new Set<number>();
    const out: { cells: number[]; mines: number[] }[] = [];
    // Те же правила, что у LevelWorld.enclosed, но по массивам поля: закрытая = не открыта и не стена.
    for (const p of body) {
      for (const [sx, sy] of this.nbrs4(p.x, p.y)) {
        const si = sy * w + sx;
        const sk = this.keyTab[si];
        if (seen.has(sk) || occ.has(sk) || open[si] || wall[si]) continue;
        const cells = [sk];
        const idx = [si];
        seen.add(sk);
        let ok = true;
        for (let h = 0; h < idx.length; h++) {
          const i = idx[h];
          for (const [nx, ny] of this.nbrs4(i % w, (i - (i % w)) / w)) {
            const ni = ny * w + nx;
            const nk = this.keyTab[ni];
            if (occ.has(nk) || wall[ni]) continue;
            if (open[ni]) {
              ok = false;
              continue;
            }
            if (!seen.has(nk)) {
              seen.add(nk);
              cells.push(nk);
              idx.push(ni);
              if (cells.length > MAX_AREA) ok = false;
            }
          }
          if (cells.length > MAX_AREA * 3) break;
        }
        if (ok && cells.length <= MAX_AREA) out.push({ cells, mines: cells.filter((_, n) => mine[idx[n]]) });
      }
    }
    return out;
  }

  /** Решатель (правило одной цифры) по всему полю; пока поле не менялось, ответ берётся из кеша. */
  override solveLocal(): { safe: Set<number>; mines: Set<number> } {
    if (this.solved && this.solved.gen === this.gen) return this.solved.res;
    const res = this.solve();
    this.solved = { gen: this.gen, res };
    return res;
  }

  private solve(): { safe: Set<number>; mines: Set<number> } {
    const g = this.live;
    const { start, ndx } = tables(g.w, g.h, g.wrap);
    const n = g.w * g.h;
    const num = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (g.mine[i]) for (let p = start[i]; p < start[i + 1]; p++) num[ndx[p]]++;
    const safe = new Set<number>();
    const mines = new Set<number>();
    const nums: { n: number; cells: number[] }[] = [];
    for (let i = 0; i < n; i++) {
      if (!g.open[i] || g.wall[i]) continue;
      const cells: number[] = [];
      for (let p = start[i]; p < start[i + 1]; p++) {
        const j = ndx[p];
        if (!g.open[j] && !g.wall[j]) cells.push(this.keyTab[j]);
      }
      if (cells.length) nums.push({ n: num[i], cells });
    }
    for (let round = 0; round < 6; round++) {
      let changed = false;
      for (const q of nums) {
        const u = q.cells.filter((j) => !safe.has(j) && !mines.has(j));
        if (!u.length) continue;
        const left = q.n - q.cells.filter((j) => mines.has(j)).length;
        if (left === 0) for (const j of u) { safe.add(j); changed = true; }
        else if (left === u.length) for (const j of u) { mines.add(j); changed = true; }
      }
      if (!changed) break;
    }
    return { safe, mines };
  }
}

/** Добавить ключ в множество без уведомления (перенос того, что уже лежало в исходном множестве). */
function super_add(s: Set<number>, k: number): void {
  Set.prototype.add.call(s, k);
}
