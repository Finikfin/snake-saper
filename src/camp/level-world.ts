// Конечный мир уровня кампании поверх мира «Эволюции»: те же тайлы, биомы, мины и события,
// но поле W×H со сквозными краями или стенами вокруг.
// Сквозной край — как в классической кампании: змейка проходит сквозь него, но цифры считают только мины
// внутри поля, каскад через край не идёт, а для обвивания край — граница (мину в углу можно прижать к краям).
import { cluesHold, gladeOf, windows, type ClueGrid } from '../alt/clues';
import type { EvoConfig } from '../evo/config';
import type { Biome } from '../evo/epochs';
import { key, kx, ky, MAX_AREA, World, type Glade } from '../evo/world';

export interface LevelLayout {
  w: number;
  h: number;
  wrap: boolean;
  /** Индексы клеток y*w + x. */
  walls: number[];
  /** Голова змейки; карман 3×3 — голова в его правом столбце. */
  start: number;
  /** Клетка выхода или -1. */
  exit: number;
  /** Центры сундуков; карман — крест из центра и 4 соседей. */
  chests: number[];
  mines: number[];
  /** Сундуки закопаны: вокруг нет открытого кармана, до сундука надо докопаться. */
  buried?: boolean;
  /** Уровень-ловушка: корка вокруг старта — как стена, пока змейка не съест нужное число ягод. */
  crust?: number[];
  /** Экспериментальные сущности (src/camp/entities.ts). */
  items?: { at: number; kind: string; to?: number }[];
  /** Заранее открытые клетки под сундуками, порталом и предметами (трава). */
  grass?: number[];
}

const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const N4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** Клетки стартового кармана 3×3 (голова — правый столбец, середина). */
export function startPocket(L: Pick<LevelLayout, 'w' | 'h' | 'wrap' | 'start'>): number[] {
  const sx = L.start % L.w;
  const sy = Math.floor(L.start / L.w);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -2; dx <= 0; dx++) {
      const i = cellIndex(L, sx + dx, sy + dy);
      if (i >= 0 && !out.includes(i)) out.push(i);
    }
  }
  return out;
}

/** Карман сундука: центр и соседи по сторонам. */
export function chestPocket(L: Pick<LevelLayout, 'w' | 'h' | 'wrap'>, c: number): number[] {
  const x = c % L.w;
  const y = Math.floor(c / L.w);
  const out = [c];
  for (const [dx, dy] of N4) {
    const i = cellIndex(L, x + dx, y + dy);
    if (i >= 0 && !out.includes(i)) out.push(i);
  }
  return out;
}

/** Индекс клетки поля или -1 (за краем поля со стенами). */
export function cellIndex(L: Pick<LevelLayout, 'w' | 'h' | 'wrap'>, x: number, y: number): number {
  if (L.wrap) {
    const nx = ((x % L.w) + L.w) % L.w;
    const ny = ((y % L.h) + L.h) % L.h;
    return ny * L.w + nx;
  }
  if (x < 0 || y < 0 || x >= L.w || y >= L.h) return -1;
  return y * L.w + x;
}

export class LevelWorld extends World {
  private wallSet: Set<number>;
  private mineSet: Set<number>;
  /** Заранее открытые клетки (карманы). */
  private pocket = new Set<number>();
  private gladeOf = new Map<number, Glade>();
  readonly glades: Glade[] = [];
  /** Корка ловушки: стена, пока не прорвана. */
  private crustSet: Set<number>;
  crustLocked = true;
  /** Двери сущности «ключ»: стена, пока ключ не подобран. */
  doors = new Set<number>();
  /** Сущности на поле (индекс клетки → сущность); одноразовые удаляются при срабатывании. */
  itemMap = new Map<number, { at: number; kind: string; to?: number }>();

  /** Сущность в клетке (или undefined). */
  itemAt(x: number, y: number): { at: number; kind: string; to?: number } | undefined {
    const i = this.idx(x, y);
    return i < 0 ? undefined : this.itemMap.get(i);
  }

  /** Ключ клетки по индексу раскладки. */
  keyOf(i: number): number {
    return key(i % this.L.w, Math.floor(i / this.L.w));
  }
  doorsLocked = true;
  /** Кеш поля для правила окна: пересобирается, только когда поле изменилось. */
  private gridCache: { ver: number; g: ClueGrid } | null = null;
  /** Счётчик изменений поля (открытия, мины, корка) — для кешей. */
  ver = 0;

  constructor(
    cfg: EvoConfig,
    epoch: number,
    seed: number,
    readonly L: LevelLayout,
    readonly biome: Biome,
  ) {
    super(cfg, epoch, seed);
    this.wallSet = new Set(L.walls);
    this.mineSet = new Set(L.mines);
    const sx = L.start % L.w;
    const sy = Math.floor(L.start / L.w);
    const start: Glade = { id: 'start', type: 'start', x: sx - 1, y: sy, r: 1.5, discs: [], nest: [] };
    this.glades.push(start);
    for (const i of startPocket(L)) {
      this.pocket.add(i);
      this.gladeOf.set(i, start);
    }
    for (const i of L.grass ?? []) this.pocket.add(i);
    this.crustSet = new Set(L.crust ?? []);
    for (const it of L.items ?? []) {
      if (it.kind === 'door') this.doors.add(it.at);
      else this.itemMap.set(it.at, it);
    }
    L.chests.forEach((c, n) => {
      const g: Glade = { id: `chest${n}`, type: 'chest', x: c % L.w, y: Math.floor(c / L.w), r: L.buried ? 0.6 : 1, discs: [], nest: [] };
      this.glades.push(g);
      if (L.buried) {
        // Закопанный сундук: клетка закрыта, сундук забирается, когда голова до неё докопалась.
        this.gladeOf.set(c, g);
        return;
      }
      for (const i of chestPocket(L, c)) {
        if (this.wallSet.has(i)) continue;
        this.pocket.add(i);
        this.gladeOf.set(i, g);
      }
    });
    if (L.exit >= 0) {
      const g: Glade = { id: 'exit', type: 'exit', x: L.exit % L.w, y: Math.floor(L.exit / L.w), r: 0.6, discs: [], nest: [] };
      this.glades.push(g);
      this.gladeOf.set(L.exit, g);
    }
  }

  private idx(x: number, y: number): number {
    return cellIndex(this.L, x, y);
  }

  override k(x: number, y: number): number {
    const i = this.idx(x, y);
    return i < 0 ? key(x, y) : key(i % this.L.w, Math.floor(i / this.L.w));
  }

  override near(k: number, cx: number, cy: number): { x: number; y: number } {
    let x = kx(k);
    let y = ky(k);
    if (this.L.wrap) {
      x += Math.round((cx - x) / this.L.w) * this.L.w;
      y += Math.round((cy - y) / this.L.h) * this.L.h;
    }
    return { x, y };
  }

  override get period(): { w: number; h: number } | null {
    return this.L.wrap ? { w: this.L.w, h: this.L.h } : null;
  }

  /** Каноническая клетка поля (или null — за краем поля со стенами). */
  canon(x: number, y: number): [number, number] | null {
    const i = this.idx(x, y);
    return i < 0 ? null : [i % this.L.w, Math.floor(i / this.L.w)];
  }

  /** Клетка внутри поля (без переноса через край). */
  inField(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.L.w && y < this.L.h;
  }

  /** Соседи клетки по кругу (8) внутри поля — для цифр, каскада и решателя. */
  nbrs8(x: number, y: number): [number, number][] {
    const c = this.canon(x, y);
    if (!c) return [];
    const out: [number, number][] = [];
    for (const [dx, dy] of N8) if (this.inField(c[0] + dx, c[1] + dy)) out.push([c[0] + dx, c[1] + dy]);
    return out;
  }

  /** Соседи по сторонам внутри поля — для обвивания. */
  nbrs4(x: number, y: number): [number, number][] {
    const c = this.canon(x, y);
    if (!c) return [];
    const out: [number, number][] = [];
    for (const [dx, dy] of N4) if (this.inField(c[0] + dx, c[1] + dy)) out.push([c[0] + dx, c[1] + dy]);
    return out;
  }

  override number(x: number, y: number): number {
    let n = 0;
    for (const [nx, ny] of this.nbrs8(x, y)) if (this.isMine(nx, ny)) n++;
    return n;
  }

  override biomeMix(): { b: Biome; next: Biome; t: number } {
    return { b: this.biome, next: this.biome, t: 0 };
  }

  override biomeAt(): Biome {
    return this.biome;
  }

  override isWall(x: number, y: number): boolean {
    const i = this.idx(x, y);
    return i < 0 || this.wallSet.has(i) || (this.crustLocked && !!this.crustSet?.has(i)) || (this.doorsLocked && this.doors.has(i));
  }

  /** Клетка — непробиваемая стена уровня (не корка и не дверь). */
  isSolid(x: number, y: number): boolean {
    const i = this.idx(x, y);
    return i < 0 || this.wallSet.has(i);
  }

  /** Клетка — корка ловушки (пока заперта). */
  isCrust(x: number, y: number): boolean {
    const i = this.idx(x, y);
    return this.crustLocked && i >= 0 && !!this.crustSet?.has(i);
  }

  /** Клетка — запертая дверь. */
  isDoor(x: number, y: number): boolean {
    const i = this.idx(x, y);
    return this.doorsLocked && i >= 0 && this.doors.has(i);
  }

  get hasCrust(): boolean {
    return this.crustSet.size > 0;
  }

  unlockCrust(): number[] {
    this.crustLocked = false;
    this.ver++;
    return [...this.crustSet].map((i) => key(i % this.L.w, Math.floor(i / this.L.w)));
  }

  unlockDoors(): number[] {
    this.doorsLocked = false;
    this.ver++;
    return [...this.doors].map((i) => key(i % this.L.w, Math.floor(i / this.L.w)));
  }

  override gladeAt(x: number, y: number): Glade | null {
    const i = this.idx(x, y);
    return i < 0 ? null : (this.gladeOf.get(i) ?? null);
  }

  /** Поляны уровня (все их копии на сквозном поле), что попадают в радиус R. */
  override gladesNear(x: number, y: number, R: number): Glade[] {
    const out: Glade[] = [];
    const { w, h, wrap } = this.L;
    for (const g of this.glades) {
      const rx = wrap ? Math.ceil(R / w) + 1 : 0;
      const ry = wrap ? Math.ceil(R / h) + 1 : 0;
      const bx = wrap ? g.x + Math.round((x - g.x) / w) * w : g.x;
      const by = wrap ? g.y + Math.round((y - g.y) / h) * h : g.y;
      for (let oy = -ry; oy <= ry; oy++) {
        for (let ox = -rx; ox <= rx; ox++) {
          const gx = bx + ox * w;
          const gy = by + oy * h;
          if (Math.hypot(gx - x, gy - y) > R + 2) continue;
          out.push(ox || oy || gx !== g.x || gy !== g.y ? { ...g, x: gx, y: gy } : g);
        }
      }
    }
    return out;
  }

  override isMine(x: number, y: number): boolean {
    const i = this.idx(x, y);
    if (i < 0) return false;
    const k = this.k(x, y);
    if (this.defused.has(k) || this.removed.has(k)) return false;
    if (this.added.has(k)) return true;
    return this.mineSet.has(i);
  }

  override isOpen(x: number, y: number): boolean {
    const i = this.idx(x, y);
    if (i < 0) return false;
    const k = this.k(x, y);
    if (this.opened.has(k) || this.defused.has(k)) return true;
    return this.pocket.has(i) && !this.isMine(x, y);
  }

  override open(x: number, y: number, limit = 400, depth = this.cfg.cascadeDepth ?? 2): number[] {
    const out: number[] = [];
    if (this.isOpen(x, y) || this.isWall(x, y) || this.isMine(x, y)) return out;
    const c0 = this.canon(x, y)!;
    const q: [number, number, number][] = [[c0[0], c0[1], 0]];
    const k0 = this.k(x, y);
    this.opened.add(k0);
    out.push(k0);
    for (let h = 0; h < q.length && out.length < limit; h++) {
      const [cx, cy, d] = q[h];
      if (d >= depth || this.number(cx, cy) !== 0) continue;
      // Каскад не переходит через край поля.
      for (const [nx, ny] of this.nbrs8(cx, cy)) {
        const nk = this.k(nx, ny);
        if (this.opened.has(nk) || this.isOpen(nx, ny) || this.isWall(nx, ny) || this.isMine(nx, ny)) continue;
        this.opened.add(nk);
        out.push(nk);
        q.push([nx, ny, d + 1]);
      }
    }
    return out;
  }

  override removeMine(x: number, y: number): void {
    const k = this.k(x, y);
    if (this.added.has(k)) this.added.delete(k);
    else this.removed.add(k);
    this.exposed.delete(k);
    this.ver++;
  }

  override addMine(x: number, y: number): void {
    const k = this.k(x, y);
    this.ver++;
    this.removed.delete(k);
    if (!this.isMine(x, y)) this.added.add(k);
  }

  override enclosed(occ: Set<number>, body: { x: number; y: number }[]): { cells: number[]; mines: number[] }[] {
    const seen = new Set<number>();
    const out: { cells: number[]; mines: number[] }[] = [];
    const closed = (x: number, y: number) => !this.isOpen(x, y) && !this.isWall(x, y);
    // Край поля — граница окружения (как стена); соседи — только внутри поля.
    for (const p of body) {
      for (const [sx, sy] of this.nbrs4(p.x, p.y)) {
        const sk = this.k(sx, sy);
        if (seen.has(sk) || occ.has(sk) || !closed(sx, sy)) continue;
        const cells = [sk];
        const pts: [number, number][] = [[sx, sy]];
        seen.add(sk);
        let ok = true;
        for (let h = 0; h < pts.length; h++) {
          const [x, y] = pts[h];
          for (const [nx, ny] of this.nbrs4(x, y)) {
            const nk = this.k(nx, ny);
            if (occ.has(nk) || this.isWall(nx, ny)) continue;
            if (!closed(nx, ny)) {
              ok = false;
              continue;
            }
            if (!seen.has(nk)) {
              seen.add(nk);
              cells.push(nk);
              pts.push([nx, ny]);
              if (cells.length > MAX_AREA) ok = false;
            }
          }
          if (cells.length > MAX_AREA * 3) break;
        }
        if (ok && cells.length <= MAX_AREA) out.push({ cells, mines: cells.filter((k) => this.isMine(kx(k), ky(k))) });
      }
    }
    return out;
  }

  /** Решатель (правило одной цифры) по всему полю; ключи — канонические. */
  override solveLocal(): { safe: Set<number>; mines: Set<number> } {
    const safe = new Set<number>();
    const mines = new Set<number>();
    const nums: { n: number; cells: number[] }[] = [];
    for (let y = 0; y < this.L.h; y++) {
      for (let x = 0; x < this.L.w; x++) {
        if (!this.isOpen(x, y) || this.isWall(x, y)) continue;
        const cells: number[] = [];
        for (const [nx, ny] of this.nbrs8(x, y)) if (!this.isOpen(nx, ny) && !this.isWall(nx, ny)) cells.push(this.k(nx, ny));
        if (cells.length) nums.push({ n: this.number(x, y), cells });
      }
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

  // ---------- режим «Альтернативный»: правило окна (src/alt/clues.ts) ----------

  /** Поле для правила окна; пересобирается, только если что-то открылось или мины сдвинулись. */
  clueGrid(): ClueGrid {
    const ver = this.ver * 1e6 + this.opened.size * 1e3 + this.defused.size;
    if (this.gridCache && this.gridCache.ver === ver) return this.gridCache.g;
    const g = this.buildClueGrid();
    this.gridCache = { ver, g };
    return g;
  }

  private buildClueGrid(): ClueGrid {
    const { w, h, wrap } = this.L;
    const g: ClueGrid = { w, h, wrap, wall: new Uint8Array(w * h), mine: new Uint8Array(w * h), open: new Uint8Array(w * h) };
    for (let i = 0; i < w * h; i++) {
      const x = i % w;
      const y = (i - x) / w;
      if (this.isWall(x, y)) g.wall[i] = 1;
      if (this.isMine(x, y)) g.mine[i] = 1;
      if (this.isOpen(x, y)) g.open[i] = 1;
    }
    return g;
  }

  /** Окна: нули на поляне змейки, рядом с которыми ещё есть закрытые клетки (индексы). */
  clueWindows(hx: number, hy: number): number[] {
    return windows(this.clueGrid(), this.idx(hx, hy));
  }

  override cluesHold(hx: number, hy: number): boolean {
    return cluesHold(this.clueGrid(), this.idx(hx, hy));
  }

  override gladeCells(hx: number, hy: number): number[] {
    const out: number[] = [];
    gladeOf(this.clueGrid(), this.idx(hx, hy)).forEach((v, i) => v && out.push(key(i % this.L.w, Math.floor(i / this.L.w))));
    return out;
  }

  override sidesOf(x: number, y: number): number[] {
    return this.nbrs4(x, y).filter(([nx, ny]) => !this.isWall(nx, ny)).map(([nx, ny]) => this.k(nx, ny));
  }

  override closedAround(x: number, y: number): number[] {
    return this.nbrs8(x, y).filter(([nx, ny]) => !this.isWall(nx, ny) && !this.isOpen(nx, ny)).map(([nx, ny]) => this.k(nx, ny));
  }

  override minesLeft(): number {
    const { w, h } = this.L;
    let n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (this.isMine(x, y)) n++;
    return n;
  }

  override closedSafeLeft(): number {
    const { w, h } = this.L;
    let n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!this.isWall(x, y) && !this.isMine(x, y) && !this.isOpen(x, y)) n++;
    return n;
  }
}
