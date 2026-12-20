// Бесконечная карта режима «Эволюция»: чанки генерируются детерминированно от сида эпохи и координат,
// поверх — разреженные изменения игрока (открытые клетки, обезвреженные и перенесённые мины).
import { at, GLADE_TYPES, type EvoConfig, type GladeType } from './config';
import { EPOCHS, type Biome } from './epochs';

const OFF = 1048576;
const SPAN = 2097152;
export const key = (x: number, y: number): number => (x + OFF) * SPAN + (y + OFF);
export const kx = (k: number): number => Math.floor(k / SPAN) - OFF;
export const ky = (k: number): number => (k % SPAN) - OFF;

/** Детерминированный хэш в [0, 1). */
export function hash(seed: number, x: number, y: number, salt: number): number {
  let h = (seed | 0) ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export interface Disc {
  x: number;
  y: number;
  r: number;
}

export interface Glade {
  id: string;
  /** exit — клетка выхода (кампания по уровням). */
  type: GladeType | 'start' | 'exit';
  x: number;
  y: number;
  r: number;
  discs: Disc[];
  /** Гнездо: клетки мин кольца. */
  nest: number[];
}

interface Chunk {
  mine: Uint8Array;
  wall: Uint8Array;
  glade: (Glade | null)[];
  used: number;
}

const START_R = 5;
export const MAX_AREA = 12;
const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const N4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export class World {
  readonly opened = new Set<number>();
  readonly defused = new Set<number>();
  readonly removed = new Set<number>();
  readonly added = new Set<number>();
  /** Поляны, чью награду забрали. */
  readonly claimed = new Set<string>();
  /** Поляны, на которые заходили (гаснут). */
  readonly visited = new Set<string>();
  /** Мины, показанные событиями (мальки, гнёзда видны и так). */
  readonly exposed = new Set<number>();

  private chunks = new Map<number, Chunk>();
  private grid = new Map<number, Glade | null>();
  private rawGrid = new Map<number, (Glade & { prio: number }) | null>();
  private tick = 0;
  readonly startGlade: Glade;
  readonly firstGlade: Glade;
  /** Вторая гарантированная поляна (с другой стороны) — за 1–2 минуты новичок находит две. */
  readonly secondGlade: Glade;

  constructor(
    readonly cfg: EvoConfig,
    readonly epoch: number,
    readonly seed: number,
  ) {
    this.startGlade = { id: 'start', type: 'start', x: 0, y: 0, r: START_R, discs: [{ x: 0, y: 0, r: START_R }], nest: [] };
    // Первая соседняя поляна — гарантированно в 10–16 клетках от края стартовой.
    const a = hash(seed, 1, 2, 91) * Math.PI * 2;
    const r = 4;
    const d = START_R + cfg.firstGladeMin + hash(seed, 3, 4, 92) * (cfg.firstGladeMax - cfg.firstGladeMin) + r;
    const fx = Math.round(Math.cos(a) * d);
    const fy = Math.round(Math.sin(a) * d);
    this.firstGlade = this.makeGlade('first', fx, fy, r, epoch >= 1 ? 'altar' : 'chest', 5);
    const a2 = a + Math.PI + (hash(seed, 5, 6, 93) - 0.5) * 1.4;
    const d2 = START_R + cfg.firstGladeMax + 2 + hash(seed, 7, 8, 94) * 6 + r;
    this.secondGlade = this.makeGlade('second', Math.round(Math.cos(a2) * d2), Math.round(Math.sin(a2) * d2), r, epoch >= 1 ? 'chest' : 'altar', 6);
  }

  /** Ключ клетки. В конечном мире уровня (сквозные края) — ключ её канонической копии. */
  k(x: number, y: number): number {
    return key(x, y);
  }

  /** Координаты копии клетки k, ближайшей к точке (cx, cy) — для отрисовки на сквозном поле. */
  near(k: number, _cx: number, _cy: number): { x: number; y: number } {
    return { x: kx(k), y: ky(k) };
  }

  /** Сколько закрытых безопасных клеток осталось (только у конечного поля уровня). */
  closedSafeLeft(): number {
    return 0;
  }

  /** Сколько мин осталось на поле (только у конечного поля уровня). */
  minesLeft(): number {
    return Infinity;
  }

  /** Режим «Альтернативный»: правило окна держится (у бесконечной карты его нет). */
  cluesHold(_hx: number, _hy: number): boolean {
    return true;
  }

  /** Открытые клетки, до которых змейка может доползти (только у конечного поля уровня). */
  gladeCells(_hx: number, _hy: number): number[] {
    return [];
  }

  /** Стороны клетки, которые надо занять телом, чтобы её обвить: без стен и края поля уровня. */
  sidesOf(x: number, y: number): number[] {
    return N4.map(([dx, dy]) => [x + dx, y + dy]).filter(([nx, ny]) => !this.isWall(nx, ny)).map(([nx, ny]) => this.k(nx, ny));
  }

  /** Закрытые клетки вокруг (8 соседей). */
  closedAround(x: number, y: number): number[] {
    return N8.map(([dx, dy]) => [x + dx, y + dy]).filter(([nx, ny]) => !this.isWall(nx, ny) && !this.isOpen(nx, ny)).map(([nx, ny]) => this.k(nx, ny));
  }

  /** Период сквозного поля (null — мир не повторяется). */
  get period(): { w: number; h: number } | null {
    return null;
  }

  get ep() {
    return EPOCHS[Math.min(this.epoch, EPOCHS.length - 1)];
  }

  // ---------- биомы ----------

  /** Включённые биомы эпохи (первый — самый спокойный, на нём старт). */
  get biomes(): Biome[] {
    const bs = this.ep.biomes.filter((b, i) => i === 0 || this.cfg.biomes[b.id]?.on !== false);
    return bs.length ? bs : [this.ep.biomes[0]];
  }

  /** Низкочастотный шум (билинейная интерполяция по сетке biomeSize) в [0, 1). */
  noise(x: number, y: number): number {
    const B = Math.max(16, this.cfg.biomeSize);
    const fx = x / B;
    const fy = y / B;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const h = (i: number, j: number) => hash(this.seed, x0 + i, y0 + j, 7);
    const a = h(0, 0) + (h(1, 0) - h(0, 0)) * sx;
    const b = h(0, 1) + (h(1, 1) - h(0, 1)) * sx;
    return a + (b - a) * sy;
  }

  /** Биом клетки и доля соседнего биома (для плавного перехода цветов, полоса ~3 клетки). */
  biomeMix(x: number, y: number): { b: Biome; next: Biome; t: number } {
    const bs = this.biomes;
    // Стартовая зона — всегда в самом спокойном биоме.
    const d = Math.hypot(x, y);
    if (bs.length === 1 || d < 16) return { b: bs[0], next: bs[0], t: 0 };
    let v = this.noise(x, y);
    // Около старта плавно уходим из базового биома.
    if (d < 22) v = v * ((d - 16) / 6);
    const total = bs.reduce((s, b) => s + b.weight, 0);
    let edge = 0;
    for (let i = 0; i < bs.length; i++) {
      const w = bs[i].weight / total;
      if (v < edge + w || i === bs.length - 1) {
        // Ширина полосы перехода в шумовых единицах ≈ 3 клетки / biomeSize.
        const band = 3 / Math.max(16, this.cfg.biomeSize) / 2;
        const toEnd = edge + w - v;
        const t = i < bs.length - 1 && toEnd < band ? 0.5 * (1 - toEnd / band) : 0;
        return { b: bs[i], next: bs[Math.min(bs.length - 1, i + 1)], t };
      }
      edge += w;
    }
    return { b: bs[0], next: bs[0], t: 0 };
  }

  biomeAt(x: number, y: number): Biome {
    return this.biomeMix(x, y).b;
  }

  /** Множители биома с учётом настроек. */
  biomeDensity(b: Biome): number {
    return b.density * (this.cfg.biomes[b.id]?.density ?? 1);
  }
  biomeXp(b: Biome): number {
    return b.xp * (this.cfg.biomes[b.id]?.xp ?? 1);
  }

  // ---------- поляны ----------

  private makeGlade(id: string, x: number, y: number, r: number, type: GladeType, salt: number): Glade {
    const s = this.seed;
    const shape = hash(s, x, y, salt + 1);
    const discs: Disc[] = [];
    if (type === 'nest') r = Math.max(r, 4);
    if (shape < 0.4 || type === 'nest') discs.push({ x, y, r });
    else if (shape < 0.75) {
      // Неровное пятно: основной круг и 2–3 смещённых поменьше.
      discs.push({ x, y, r });
      const n = 2 + Math.floor(hash(s, x, y, salt + 2) * 2);
      for (let k = 0; k < n; k++) {
        const a = hash(s, x + k, y, salt + 3) * Math.PI * 2;
        discs.push({ x: x + Math.round(Math.cos(a) * r * 0.7), y: y + Math.round(Math.sin(a) * r * 0.7), r: Math.max(2, Math.round(r * 0.6)) });
      }
    } else {
      // Цепочка из 2–3 пещер с узким проходом.
      const n = 2 + Math.floor(hash(s, x, y, salt + 4) * 2);
      const a = hash(s, x, y, salt + 5) * Math.PI * 2;
      const rr = Math.max(2, Math.round(r * 0.6));
      const step = rr * 2 + 2;
      for (let k = 0; k < n; k++) {
        const cx = x + Math.round(Math.cos(a) * step * (k - (n - 1) / 2));
        const cy = y + Math.round(Math.sin(a) * step * (k - (n - 1) / 2));
        discs.push({ x: cx, y: cy, r: rr });
        if (k > 0) {
          const px = discs[discs.length - 2];
          for (let t = 1; t < 6; t++) discs.push({ x: Math.round(px.x + ((cx - px.x) * t) / 6), y: Math.round(px.y + ((cy - px.y) * t) / 6), r: 0.75 });
        }
      }
    }
    const nest: number[] = [];
    if (type === 'nest') {
      const ring = [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2]];
      const n = 3 + Math.floor(hash(s, x, y, salt + 6) * 3);
      const order = ring.map((p, i) => ({ p, h: hash(s, x + i, y, salt + 7) })).sort((a2, b2) => a2.h - b2.h);
      for (let k = 0; k < n; k++) nest.push(key(x + order[k].p[0], y + order[k].p[1]));
    }
    return { id, type, x, y, r, discs, nest };
  }

  private gladeType(x: number, y: number, h: number): GladeType {
    const biome = this.biomeAt(x, y);
    const w = this.cfg.weights;
    const keysOk = this.epoch >= this.cfg.keysFrom || biome.id === 'trench';
    const ws = GLADE_TYPES.map((t) => (t === 'key' && !keysOk ? 0 : Math.max(0, w[t]) * (biome.glade[t] ?? 1)));
    const total = ws.reduce((a, b) => a + b, 0) || 1;
    let v = h * total;
    for (let i = 0; i < ws.length; i++) {
      v -= ws[i];
      if (v < 0) return GLADE_TYPES[i];
    }
    return 'chest';
  }

  private raw(gx: number, gy: number): (Glade & { prio: number }) | null {
    const k = key(gx, gy);
    if (this.rawGrid.has(k)) return this.rawGrid.get(k)!;
    const c = this.cfg;
    const s = this.seed;
    let g: (Glade & { prio: number }) | null = null;
    if (hash(s, gx, gy, 1) < c.gladeChance) {
      const G = c.gladeStep;
      const x = gx * G + Math.floor(hash(s, gx, gy, 2) * G);
      const y = gy * G + Math.floor(hash(s, gx, gy, 3) * G);
      const r = c.gladeRMin + Math.floor(hash(s, gx, gy, 4) * (c.gladeRMax - c.gladeRMin + 1));
      const far = (o: Glade) => Math.hypot(o.x - x, o.y - y) >= c.gladeMinDist + o.r + r;
      if (far(this.startGlade) && far(this.firstGlade) && far(this.secondGlade)) {
        const type = this.gladeType(x, y, hash(s, gx, gy, 5));
        g = { ...this.makeGlade(`g${gx},${gy}`, x, y, r, type, 20), prio: hash(s, gx, gy, 6) };
      }
    }
    this.rawGrid.set(k, g);
    return g;
  }

  /** Поляна ячейки сетки с учётом мин. расстояния (при конфликте остаётся поляна с большим приоритетом). */
  gridGlade(gx: number, gy: number): Glade | null {
    const k = key(gx, gy);
    if (this.grid.has(k)) return this.grid.get(k)!;
    const g = this.raw(gx, gy);
    let keep = !!g;
    if (g) {
      for (let dy = -1; dy <= 1 && keep; dy++) {
        for (let dx = -1; dx <= 1 && keep; dx++) {
          if (!dx && !dy) continue;
          const o = this.raw(gx + dx, gy + dy);
          if (o && Math.hypot(o.x - g.x, o.y - g.y) < this.cfg.gladeMinDist + o.r + g.r && o.prio > g.prio) keep = false;
        }
      }
    }
    const res = keep ? g : null;
    this.grid.set(k, res);
    return res;
  }

  /** Все поляны в радиусе R клеток от точки. */
  gladesNear(x: number, y: number, R: number): Glade[] {
    const G = this.cfg.gladeStep;
    const out: Glade[] = [this.startGlade, this.firstGlade, this.secondGlade].filter((g) => Math.hypot(g.x - x, g.y - y) <= R + g.r);
    const gx0 = Math.floor((x - R) / G) - 1;
    const gx1 = Math.floor((x + R) / G) + 1;
    const gy0 = Math.floor((y - R) / G) - 1;
    const gy1 = Math.floor((y + R) / G) + 1;
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const g = this.gridGlade(gx, gy);
        if (g && Math.hypot(g.x - x, g.y - y) <= R + g.r) out.push(g);
      }
    }
    return out;
  }

  private gladeContaining(x: number, y: number): Glade | null {
    for (const g of this.gladesNear(x, y, 8)) {
      for (const d of g.discs) if ((d.x - x) ** 2 + (d.y - y) ** 2 <= d.r * d.r + 0.5) return g;
    }
    return null;
  }

  // ---------- чанки ----------

  private chunkOf(x: number, y: number): { ch: Chunk; i: number } {
    const C = this.cfg.chunk;
    const cx = Math.floor(x / C);
    const cy = Math.floor(y / C);
    const k = key(cx, cy);
    let ch = this.chunks.get(k);
    if (!ch) {
      ch = this.genChunk(cx, cy);
      this.chunks.set(k, ch);
      if (this.chunks.size > 600) this.evict(cx, cy);
    }
    ch.used = ++this.tick;
    return { ch, i: (y - cy * C) * C + (x - cx * C) };
  }

  /** Держим в памяти только недавно нужные чанки (нет утечки за 10+ минут исследования). */
  private evict(cx: number, cy: number): void {
    const arr = [...this.chunks.entries()].sort((a, b) => a[1].used - b[1].used);
    for (const [k] of arr.slice(0, 200)) {
      if (Math.abs(kx(k) - cx) > 3 || Math.abs(ky(k) - cy) > 3) this.chunks.delete(k);
    }
  }

  private genChunk(cx: number, cy: number): Chunk {
    const C = this.cfg.chunk;
    const n = C * C;
    const ch: Chunk = { mine: new Uint8Array(n), wall: new Uint8Array(n), glade: new Array(n).fill(null), used: 0 };
    const s = this.seed;
    const base = at(this.cfg.density, this.epoch);
    for (let j = 0; j < C; j++) {
      for (let i = 0; i < C; i++) {
        const x = cx * C + i;
        const y = cy * C + j;
        const t = j * C + i;
        const g = this.gladeContaining(x, y);
        if (g) {
          ch.glade[t] = g;
          if (g.nest.includes(key(x, y))) ch.mine[t] = 1;
          continue;
        }
        const dist = Math.hypot(x, y);
        // Кольцо в одну клетку вокруг стартовой поляны — без мин и стен.
        if (dist <= START_R + 1.5) continue;
        const b = this.biomeAt(x, y);
        if (this.wallAt(x, y, b)) {
          ch.wall[t] = 1;
          continue;
        }
        const dens = Math.min(0.4, base * this.biomeDensity(b) * (1 + (this.cfg.densityGrowth * dist) / 100));
        if (hash(s, x, y, 3) < dens) ch.mine[t] = 1;
      }
    }
    return ch;
  }

  private wallAt(x: number, y: number, b: Biome): boolean {
    const s = this.seed;
    if (b.walls === 'membrane') {
      // Камеры 11×11 с узкими проходами в каждой стенке.
      const P = 11;
      const mx = ((x % P) + P) % P;
      const my = ((y % P) + P) % P;
      if (mx === 0 && my === 0) return true;
      if (mx === 0) {
        const g = 2 + Math.floor(hash(s, Math.floor(x / P), Math.floor(y / P), 11) * (P - 5));
        return my !== g && my !== g + 1;
      }
      if (my === 0) {
        const g = 2 + Math.floor(hash(s, Math.floor(x / P), Math.floor(y / P), 12) * (P - 5));
        return mx !== g && mx !== g + 1;
      }
      return false;
    }
    if (b.walls === 'coral') {
      // Кораллы: кусты 2×2 по разреженной решётке — лабиринт со множеством проходов.
      const P = 4;
      const mx = ((x % P) + P) % P;
      const my = ((y % P) + P) % P;
      const bx = Math.floor(x / P);
      const by = Math.floor(y / P);
      if (mx === 0 && my !== 2 && hash(s, bx, by, 13) < 0.45) return true;
      if (my === 0 && mx !== 2 && hash(s, bx, by, 14) < 0.45) return true;
      return false;
    }
    if (b.walls === 'rock') {
      // Вулканические валуны: небольшие гряды и выступы по разрежённой сетке 5×5.
      const P = 5;
      const mx = ((x % P) + P) % P;
      const my = ((y % P) + P) % P;
      const bx = Math.floor(x / P);
      const by = Math.floor(y / P);
      if (mx === 0 && my <= 1 && hash(s, bx, by, 15) < 0.42) return true;
      if (my === 0 && mx <= 1 && hash(s, bx, by, 16) < 0.42) return true;
      return false;
    }
    if (b.walls === 'roots') {
      // Ржавая топь: редкие коряги и сплетения корней.
      const P = 6;
      const mx = ((x % P) + P) % P;
      const my = ((y % P) + P) % P;
      const bx = Math.floor(x / P);
      const by = Math.floor(y / P);
      if (mx === 1 && my >= 1 && my <= 2 && hash(s, bx, by, 17) < 0.36) return true;
      if (my === 2 && mx >= 1 && mx <= 3 && hash(s, bx, by, 18) < 0.30) return true;
      return false;
    }
    return false;
  }

  // ---------- клетки ----------

  isWall(x: number, y: number): boolean {
    const { ch, i } = this.chunkOf(x, y);
    return ch.wall[i] === 1;
  }

  gladeAt(x: number, y: number): Glade | null {
    const { ch, i } = this.chunkOf(x, y);
    return ch.glade[i];
  }

  isMine(x: number, y: number): boolean {
    const k = key(x, y);
    if (this.defused.has(k) || this.removed.has(k)) return false;
    if (this.added.has(k)) return true;
    const { ch, i } = this.chunkOf(x, y);
    return ch.mine[i] === 1;
  }

  isOpen(x: number, y: number): boolean {
    const k = key(x, y);
    if (this.opened.has(k) || this.defused.has(k)) return true;
    const { ch, i } = this.chunkOf(x, y);
    return !!ch.glade[i] && ch.mine[i] !== 1 && !this.added.has(k);
  }

  number(x: number, y: number): number {
    let n = 0;
    for (const [dx, dy] of N8) if (this.isMine(x + dx, y + dy)) n++;
    return n;
  }

  /** Открыть клетку (голова/событие); каскад по нулям ограничен. Возвращает открытые клетки. */
  open(x: number, y: number, limit = 400, depth = this.cfg.cascadeDepth ?? 2): number[] {
    const out: number[] = [];
    const k0 = key(x, y);
    if (this.isOpen(x, y) || this.isWall(x, y) || this.isMine(x, y)) return out;
    const q = [k0];
    const dq = [0];
    this.opened.add(k0);
    out.push(k0);
    for (let h = 0; h < q.length && out.length < limit; h++) {
      const cx = kx(q[h]);
      const cy = ky(q[h]);
      if (dq[h] >= depth || this.number(cx, cy) !== 0) continue;
      for (const [dx, dy] of N8) {
        const nx = cx + dx;
        const ny = cy + dy;
        const nk = key(nx, ny);
        if (this.opened.has(nk) || this.isOpen(nx, ny) || this.isWall(nx, ny) || this.isMine(nx, ny)) continue;
        this.opened.add(nk);
        out.push(nk);
        q.push(nk);
        dq.push(dq[h] + 1);
      }
    }
    return out;
  }

  /** Убрать мину (событие её уничтожило); цифры пересчитываются сами. */
  removeMine(x: number, y: number): void {
    const k = key(x, y);
    if (this.added.has(k)) this.added.delete(k);
    else this.removed.add(k);
    this.exposed.delete(k);
  }

  /** Поставить мину в закрытую клетку (вирус зарылся). */
  addMine(x: number, y: number): void {
    const k = key(x, y);
    this.removed.delete(k);
    if (!this.isMine(x, y)) this.added.add(k);
  }

  /** Правило «без угадываний»: мину переносим в случайную закрытую клетку вне экрана. */
  relocate(x: number, y: number, hx: number, hy: number, rnd: () => number): void {
    const k = key(x, y);
    if (this.added.has(k)) this.added.delete(k);
    else this.removed.add(k);
    for (let t = 0; t < 300; t++) {
      const a = rnd() * Math.PI * 2;
      const d = 14 + rnd() * 20;
      const nx = Math.round(hx + Math.cos(a) * d);
      const ny = Math.round(hy + Math.sin(a) * d);
      if (this.isOpen(nx, ny) || this.isWall(nx, ny) || this.isMine(nx, ny) || this.gladeAt(nx, ny)) continue;
      // Не рядом с уже открытыми цифрами, чтобы не менять видимое.
      let nearOpen = false;
      for (const [dx, dy] of N8) if (this.isOpen(nx + dx, ny + dy)) nearOpen = true;
      if (nearOpen) continue;
      this.added.add(key(nx, ny));
      return;
    }
  }

  /** Локальный решатель (правило одной цифры) в окне радиуса R: безопасные клетки и точные мины. */
  solveLocal(cx: number, cy: number, R: number): { safe: Set<number>; mines: Set<number> } {
    const safe = new Set<number>();
    const mines = new Set<number>();
    const nums: { n: number; cells: number[] }[] = [];
    for (let y = cy - R; y <= cy + R; y++) {
      for (let x = cx - R; x <= cx + R; x++) {
        if (!this.isOpen(x, y) || this.isWall(x, y)) continue;
        const cells: number[] = [];
        for (const [dx, dy] of N8) {
          const nx = x + dx;
          const ny = y + dy;
          if (!this.isOpen(nx, ny) && !this.isWall(nx, ny)) cells.push(key(nx, ny));
        }
        if (cells.length) nums.push({ n: this.number(x, y), cells });
      }
    }
    for (let round = 0; round < 5; round++) {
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

  /** Закрытые области, полностью окружённые телом змейки (обвивание): клетки и мины в них. */
  enclosed(occ: Set<number>, body: { x: number; y: number }[]): { cells: number[]; mines: number[] }[] {
    const seen = new Set<number>();
    const out: { cells: number[]; mines: number[] }[] = [];
    const closed = (x: number, y: number) => !this.isOpen(x, y) && !this.isWall(x, y);
    for (const p of body) {
      for (const [dx, dy] of N4) {
        const sx = p.x + dx;
        const sy = p.y + dy;
        const sk = key(sx, sy);
        if (seen.has(sk) || occ.has(sk) || !closed(sx, sy)) continue;
        const cells = [sk];
        seen.add(sk);
        let ok = true;
        for (let h = 0; h < cells.length; h++) {
          const x = kx(cells[h]);
          const y = ky(cells[h]);
          for (const [ex, ey] of N4) {
            const nx = x + ex;
            const ny = y + ey;
            const nk = key(nx, ny);
            if (occ.has(nk) || this.isWall(nx, ny)) continue;
            if (!closed(nx, ny)) {
              ok = false;
              continue;
            }
            if (!seen.has(nk)) {
              seen.add(nk);
              cells.push(nk);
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
}
