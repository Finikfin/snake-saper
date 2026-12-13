// Стены «бульон» (витрина: design/lab/walls-v4.html): подушки срастаются в массив, но остаются клетками (швы);
// опасность — цвет темнее/краснее + массив вздымается волной, поверхность бурлит, на самых опасных — линза.
// Клетки с 0 мин вокруг — светлые, своя обводка, без анимации.
// Оптимизация: цвет — одна маленькая картинка на видимое поле; линзы — только при риске ≥ 0,5 и не в облегчённом режиме.

function hexToRgb(h: string): [number, number, number] {
  const v = parseInt(h.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const f = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${f(r1, r2)}${f(g1, g2)}${f(b1, b2)}`;
}
const rnd = (x: number, y: number, t: number) => Math.round(x + (y - x) * t);
/** Бесстрочный tint: то же округление по ступеням, что у mix(mix(base,A,t1),B,t2), но без разбора hex на каждую клетку. */
export function makeTint(base: string, lift = 0): (r: number, k: number) => string {
  const [br, bg, bb] = hexToRgb(base);
  const [ar, ag, ab] = hexToRgb('#7A2A50');
  const [er, eg, eb] = hexToRgb('#1A0614');
  return (r, k) => {
    const t1 = 0.25 + r * 0.6;
    const t2 = r * 0.3 * k;
    const r1 = rnd(br, ar, t1);
    const g1 = rnd(bg, ag, t1);
    const b1 = rnd(bb, ab, t1);
    const r2 = rnd(r1, er, t2);
    const g2 = rnd(g1, eg, t2);
    const b2 = rnd(b1, eb, t2);
    // lift: подмешать белый (как mix(tint, '#FFFFFF', lift)), округление после каждой ступени — как в mix.
    return lift ? `rgb(${rnd(r2, 255, lift)},${rnd(g2, 255, lift)},${rnd(b2, 255, lift)})` : `rgb(${r2},${g2},${b2})`;
  };
}
const hash = (x: number, y: number, k: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const wave = (x: number, y: number, t: number, r: number) => 0.5 + 0.5 * Math.sin((t / 1000) * (1.3 + 2.2 * r) - (x * 0.85 + y * 0.6));

/** Цвет обычной (риск 0,15) клетки «бульона» — для кусков, крошек и краёв нор, чтобы совпадали со стеной. */
export const brothWallColor = (base: string, r = 0.15): string => mix(base, '#7A2A50', 0.25 + r * 0.6);

export interface BrothArgs {
  ctx: CanvasRenderingContext2D;
  /** Видимые клетки: x0…x1, y0…y1 (мировые). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  sx: (x: number) => number;
  sy: (y: number) => number;
  c: number;
  now: number;
  /** Закрытая (стена для копания) клетка. */
  closed: (x: number, y: number) => boolean;
  /** Риск 0 (безопасно) или 0,15…1. */
  risk: (x: number, y: number) => number;
  base: string;
  /** Без анимации движения (настройка «Уменьшить анимации» или слабый телефон). */
  still: boolean;
  dpr: number;
}

/** Сколько миллисекунд за кадр тратим на перерисовку плиток стен (дальше — в следующих кадрах). */
const TILE_BUDGET_MS = 24;

export class BrothWalls {
  private lo = document.createElement('canvas');
  private l = this.lo.getContext('2d')!;
  /** Снимок области линз (один на кадр, холст переиспользуется). */
  private snap = document.createElement('canvas');
  private sn = this.snap.getContext('2d')!;

  /** Готовая картинка стен с запасом по краям: каждый кадр только копируется на экран. */
  private cache = document.createElement('canvas');
  private cc = this.cache.getContext('2d')!;
  private key = '';
  private reg = { x0: 0, y0: 0, x1: -1, y1: -1 };

  /** Перерисовка — только когда изменились клетки, камера вышла за запас или настал кадр бурления (8 раз в секунду). */
  draw(a: BrothArgs): void {
    if (a.still !== this.wasStill) {
      // Кэш общий для обоих режимов: при смене режима начинаем заново.
      this.wasStill = a.still;
      this.key = '';
      this.asmKey = '';
      this.cache.width = 1;
      this.cache.height = 1;
    }
    if (a.still) this.drawTiled(a);
    else this.drawWhole(a);
  }

  // ---- Без анимации (облегчённый режим / «уменьшить анимации»): плитки 4×4 клетки, перерисовывается только изменившаяся плитка ----
  private wasStill = false;
  private tiles = new Map<string, { key: string; cv: HTMLCanvasElement }>();
  /** Холсты выброшенных плиток: переиспользуем, а не создаём заново. */
  private pool: HTMLCanvasElement[] = [];
  private asmKey = '';
  private asmOx = 0;
  private asmOy = 0;
  private asmW = 0;
  private asmH = 0;

  private drawTiled(a: BrothArgs): void {
    const S = 4;
    const { c, dpr: d } = a;
    const wd = (n: number) => Math.round(n * c * d);
    const tx0 = Math.floor(a.x0 / S);
    const tx1 = Math.floor(a.x1 / S);
    const ty0 = Math.floor(a.y0 / S);
    const ty1 = Math.floor(a.y1 / S);
    const ox0 = wd(tx0 * S);
    const oy0 = wd(ty0 * S);
    const aw = wd((tx1 + 1) * S) - ox0;
    const ah = wd((ty1 + 1) * S) - oy0;
    const base = `${c},${d},${a.base}`;
    const asmKey = `${tx0},${ty0},${tx1},${ty1},${base}`;
    const whole = asmKey !== this.asmKey;
    if (whole) {
      this.asmKey = asmKey;
      if (this.cache.width < aw || this.cache.height < ah) {
        this.cache.width = Math.max(this.cache.width, aw);
        this.cache.height = Math.max(this.cache.height, ah);
      } else this.cc.clearRect(0, 0, this.cache.width, this.cache.height);
      this.asmOx = ox0;
      this.asmOy = oy0;
      this.asmW = aw;
      this.asmH = ah;
      if (this.tiles.size > 80) this.evict(tx0, ty0, tx1, ty1);
    }
    this.cc.setTransform(1, 0, 0, 1, 0, 0);
    // Состояние клеток считаем один раз на всю область (а не по 36 раз на каждую плитку с запасом в клетку).
    const gx0 = tx0 * S - 1;
    const gy0 = ty0 * S - 1;
    const gw = (tx1 - tx0 + 1) * S + 2;
    const gh = (ty1 - ty0 + 1) * S + 2;
    const grid = new Int32Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) grid[y * gw + x] = a.closed(gx0 + x, gy0 + y) ? 1 + Math.round(a.risk(gx0 + x, gy0 + y) * 100) : 0;
    const t0 = performance.now();
    let painted = 0;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const cx0 = tx * S;
        const cy0 = ty * S;
        let h = 0;
        for (let y = cy0 - 1 - gy0; y <= cy0 + S - gy0; y++) for (let x = cx0 - 1 - gx0; x <= cx0 + S - gx0; x++) h = (Math.imul(h, 31) + grid[y * gw + x]) | 0;
        const key = `${base},${h}`;
        const id = `${tx},${ty}`;
        let t = this.tiles.get(id);
        const px = wd(cx0);
        const py = wd(cy0);
        const pw = wd(cx0 + S) - px;
        const ph = wd(cy0 + S) - py;
        if (t && t.key === key && !whole) continue;
        if (!t || t.key !== key) {
          // Слабый телефон: за кадр перерисовываем не больше бюджета, остальное — в следующих кадрах (старая плитка пока остаётся на месте).
          if (painted > 0 && performance.now() - t0 > TILE_BUDGET_MS) {
            if (!t) continue;
          } else {
            painted++;
            if (!t) t = { key: '', cv: this.pool.pop() ?? document.createElement('canvas') };
            t.key = key;
            this.tiles.set(id, t);
            const tc = t.cv.getContext('2d')!;
            if (t.cv.width !== pw || t.cv.height !== ph) {
              t.cv.width = pw;
              t.cv.height = ph;
            } else {
              tc.setTransform(1, 0, 0, 1, 0, 0);
              tc.clearRect(0, 0, pw, ph);
            }
            tc.setTransform(d, 0, 0, d, -px, -py);
            this.paint({ ...a, ctx: tc, x0: cx0 - 1, y0: cy0 - 1, x1: cx0 + S, y1: cy0 + S, sx: (x) => x * c, sy: (y) => y * c, still: true }, true);
          }
        }
        this.cc.clearRect(px - ox0, py - oy0, pw, ph);
        this.cc.drawImage(t.cv, px - ox0, py - oy0);
      }
    }
    this.blit(a, a.sx(0) + this.asmOx / d, a.sy(0) + this.asmOy / d, this.asmW, this.asmH);
  }

  /** Выбрасываем плитки вдали от экрана (в пределах двух плиток от области оставляем), холсты — в запас. */
  private evict(tx0: number, ty0: number, tx1: number, ty1: number): void {
    for (const [id, t] of this.tiles) {
      const [tx, ty] = id.split(',').map(Number);
      if (tx >= tx0 - 2 && tx <= tx1 + 2 && ty >= ty0 - 2 && ty <= ty1 + 2) continue;
      this.tiles.delete(id);
      if (this.pool.length < 40) this.pool.push(t.cv);
    }
  }

  /** Копируем на экран только ту часть готовой картинки, что попадает в холст (запас по краям не копируем). */
  private blit(a: BrothArgs, ox: number, oy: number, w: number, h: number): void {
    const d = a.dpr;
    const m = a.ctx.getTransform();
    const cv = a.ctx.canvas;
    const vx0 = Math.max(0, Math.floor(((-m.e) / m.a - ox) * d) - 1);
    const vy0 = Math.max(0, Math.floor(((-m.f) / m.d - oy) * d) - 1);
    const vx1 = Math.min(w, Math.ceil(((cv.width - m.e) / m.a - ox) * d) + 1);
    const vy1 = Math.min(h, Math.ceil(((cv.height - m.f) / m.d - oy) * d) + 1);
    if (vx1 > vx0 && vy1 > vy0) a.ctx.drawImage(this.cache, vx0, vy0, vx1 - vx0, vy1 - vy0, ox + vx0 / d, oy + vy0 / d, (vx1 - vx0) / d, (vy1 - vy0) / d);
  }

  private drawWhole(a: BrothArgs): void {
    const g = this.reg;
    const inside = a.x0 >= g.x0 && a.y0 >= g.y0 && a.x1 <= g.x1 && a.y1 <= g.y1;
    const r = inside ? g : { x0: a.x0 - 2, y0: a.y0 - 2, x1: a.x1 + 2, y1: a.y1 + 2 };
    let h = 0;
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) h = (Math.imul(h, 31) + (a.closed(x, y) ? 1 + Math.round(a.risk(x, y) * 100) : 0)) | 0;
    const key = `${r.x0},${r.y0},${r.x1},${r.y1},${a.c},${a.dpr},${a.base},${a.still ? 's' : Math.floor(a.now / 125)},${h}`;
    const w = (r.x1 - r.x0 + 1) * a.c;
    const hh = (r.y1 - r.y0 + 1) * a.c;
    if (key !== this.key) {
      this.key = key;
      this.reg = r;
      const W = Math.ceil(w * a.dpr);
      const H = Math.ceil(hh * a.dpr);
      if (this.cache.width !== W || this.cache.height !== H) {
        this.cache.width = W;
        this.cache.height = H;
      }
      this.cc.setTransform(1, 0, 0, 1, 0, 0);
      this.cc.clearRect(0, 0, W, H);
      this.cc.setTransform(a.dpr, 0, 0, a.dpr, 0, 0);
      this.paint({ ...a, ...r, ctx: this.cc, sx: (x) => (x - r.x0) * a.c, sy: (y) => (y - r.y0) * a.c });
    }
    this.blit(a, a.sx(r.x0), a.sy(r.y0), Math.ceil(w * a.dpr), Math.ceil(hh * a.dpr));
  }

  /** `tile`: рисуем плитку без анимации — рамка в 1 клетку вокруг нужна только форме, блики клеток рамки лежат за краем плитки. */
  private paint(a: BrothArgs, tile = false): void {
    const { ctx, x0, y0, x1, y1, sx, sy, c, closed, risk, base } = a;
    const t = a.still ? 0 : a.now;
    const SAFE = mix(base, '#CFF6F2', 0.42);
    const OUTLINE = mix(base, '#0A0418', 0.7);
    const tint = makeTint(base);
    const tintLit = makeTint(base, 0.18);
    const SAFE_LIT = mix(SAFE, '#FFFFFF', 0.3);
    const W = x1 - x0 + 1;
    const H = y1 - y0 + 1;
    const R = new Float32Array(W * H);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) R[(y - y0) * W + (x - x0)] = closed(x, y) ? risk(x, y) : -1;
    const rk = (x: number, y: number) => (x < x0 || y < y0 || x > x1 || y > y1 ? (closed(x, y) ? risk(x, y) : -1) : R[(y - y0) * W + (x - x0)]);
    const shut = (x: number, y: number) => rk(x, y) >= 0;

    const path = (grow: (x: number, y: number) => number, only?: (x: number, y: number) => boolean): Path2D => {
      const p = new Path2D();
      const inSet = (x: number, y: number) => shut(x, y) && (!only || only(x, y));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (!inSet(x, y)) continue;
        const s = grow(x, y);
        const g = c * (0.06 - s);
        const r = c * (0.26 + s);
        const px = sx(x);
        const py = sy(y);
        p.roundRect(px + g, py + g, c - 2 * g, c - 2 * g, r);
        if (inSet(x + 1, y)) p.rect(px + c - g - r, py + g, 2 * g + 2 * r, c - 2 * g);
        if (inSet(x, y + 1)) p.rect(px + g, py + c - g - r, c - 2 * g, 2 * g + 2 * r);
        if (inSet(x + 1, y) && inSet(x, y + 1) && inSet(x + 1, y + 1)) p.rect(px + c - g - r, py + c - g - r, 2 * g + 2 * r, 2 * g + 2 * r);
      }
      return p;
    };
    const shape = path((x, y) => {
      const r = rk(x, y);
      return r > 0 ? r * 0.04 * wave(x, y, t, r) : 0;
    });
    const safe = path(() => 0, (x, y) => rk(x, y) === 0);

    // Обводка массива.
    const lw = c * 0.07;
    ctx.fillStyle = OUTLINE;
    for (let k = 0; k < 8; k++) {
      const an = (k / 8) * Math.PI * 2;
      ctx.save();
      ctx.translate(Math.cos(an) * lw, Math.sin(an) * lw);
      ctx.fill(shape);
      ctx.restore();
    }
    // Цвет опасных клеток — маленькая картинка со сглаживанием.
    if (this.lo.width !== W || this.lo.height !== H) {
      this.lo.width = W;
      this.lo.height = H;
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const r = rk(x, y);
      this.l.fillStyle = tint(r > 0 ? r : 0.15, wave(x, y, t, r > 0 ? r : 0.15));
      this.l.fillRect(x - x0, y - y0, 1, 1);
    }
    ctx.save();
    ctx.clip(shape);
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 1;
    // Нижний (тёмный) слой: та же картинка, затемнённая заливкой (ctx.filter нет в Safari и он дорогой).
    ctx.drawImage(this.lo, sx(x0), sy(y0), W * c, H * c);
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(sx(x0), sy(y0), W * c, H * c);
    ctx.translate(0, -c * 0.07);
    ctx.drawImage(this.lo, sx(x0), sy(y0) + c * 0.07, W * c, H * c);
    ctx.restore();

    // Безопасные — свой светлый цвет и обводка.
    ctx.save();
    ctx.fillStyle = mix(SAFE, '#2A1A50', 0.45);
    for (let k = 0; k < 8; k++) {
      const an = (k / 8) * Math.PI * 2;
      ctx.save();
      ctx.translate(Math.cos(an) * c * 0.035, Math.sin(an) * c * 0.035);
      ctx.fill(safe);
      ctx.restore();
    }
    ctx.fillStyle = mix(SAFE, '#3A2A60', 0.3);
    ctx.fill(safe);
    ctx.translate(0, -c * 0.07);
    ctx.clip(safe);
    ctx.fillStyle = SAFE;
    ctx.fill(safe);
    ctx.restore();

    ctx.save();
    ctx.clip(shape);
    // Швы: клетки остаются клетками.
    ctx.strokeStyle = 'rgba(30,10,56,0.38)';
    ctx.lineWidth = c * 0.06;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!shut(x, y)) continue;
      const px = sx(x);
      const py = sy(y);
      if (shut(x + 1, y)) {
        ctx.moveTo(px + c, py + c * 0.2);
        ctx.lineTo(px + c, py + c * 0.8);
      }
      if (shut(x, y + 1)) {
        ctx.moveTo(px + c * 0.2, py + c);
        ctx.lineTo(px + c * 0.8, py + c);
      }
    }
    ctx.stroke();
    // Блики и вкрапления; опасные — колышутся.
    const gx0 = tile ? x0 + 1 : x0;
    const gy0 = tile ? y0 + 1 : y0;
    const gx1 = tile ? x1 - 1 : x1;
    const gy1 = tile ? y1 - 1 : y1;
    for (let y = gy0; y <= gy1; y++) for (let x = gx0; x <= gx1; x++) {
      const r0 = rk(x, y);
      if (r0 < 0) continue;
      const r = Math.max(0, r0);
      const cx = sx(x) + c / 2;
      const cy = sy(y) + c / 2;
      const ph = (t / 1000) * (1.5 + 2.5 * r);
      const hx = Math.sin(ph + x * 1.3) * c * 0.06 * r;
      const hy = Math.cos(ph * 0.8 + y * 1.1) * c * 0.035 * r;
      ctx.fillStyle = r0 === 0 ? SAFE_LIT : tintLit(r, 0.5);
      ctx.beginPath();
      ctx.roundRect(cx - c * 0.36 + hx, cy - c * 0.4 + hy, c * 0.72, c * (0.32 + 0.06 * r * Math.sin(ph * 1.7 + x)), c * 0.14);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const bob = Math.sin(ph * (1.2 + i * 0.4) + i * 2 + x + y) * c * 0.08 * r;
        const bx = cx + c * (hash(x, y, 20 + i) - 0.5) * 0.6 + bob * 0.5;
        const by = cy + c * (hash(x, y, 30 + i) - 0.5) * 0.5 + c * 0.08 - bob;
        const br = c * (i === 0 ? 0.07 : 0.045) * (1 + 0.35 * r * Math.sin(ph + i));
        ctx.moveTo(bx + br, by);
        ctx.arc(bx, by, br, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    // Линзы «рыбий глаз» — только на самых опасных и не в облегчённом режиме.
    if (!a.still) {
      // Сначала собираем линзы, потом ОДИН снимок их области в запасной холст (а не копия всего холста на каждую линзу),
      // и все линзы берут картинку из снимка — соседние линзы не «увеличивают» друг друга.
      const m = ctx.getTransform();
      const L: number[] = [];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const r = rk(x, y);
        if (r < 0.5) continue;
        const z = 1 + 0.16 * r * wave(x, y, t, r);
        L.push(sx(x) + c / 2 + Math.sin(t / 1300 + y) * c * 0.12, sy(y) + c / 2 + Math.cos(t / 1100 + x) * c * 0.12, z);
      }
      if (L.length) {
        const Rr = c * 0.42;
        let bx0 = Infinity;
        let by0 = Infinity;
        let bx1 = -Infinity;
        let by1 = -Infinity;
        for (let i = 0; i < L.length; i += 3) {
          bx0 = Math.min(bx0, L[i] - Rr);
          by0 = Math.min(by0, L[i + 1] - Rr);
          bx1 = Math.max(bx1, L[i] + Rr);
          by1 = Math.max(by1, L[i + 1] + Rr);
        }
        const src = ctx.canvas;
        const X0 = Math.max(0, Math.floor(bx0 * m.a + m.e));
        const Y0 = Math.max(0, Math.floor(by0 * m.d + m.f));
        const X1 = Math.min(src.width, Math.ceil(bx1 * m.a + m.e));
        const Y1 = Math.min(src.height, Math.ceil(by1 * m.d + m.f));
        if (X1 > X0 && Y1 > Y0) {
          if (this.snap.width < X1 - X0 || this.snap.height < Y1 - Y0) {
            this.snap.width = Math.max(this.snap.width, X1 - X0);
            this.snap.height = Math.max(this.snap.height, Y1 - Y0);
          }
          this.sn.clearRect(0, 0, X1 - X0, Y1 - Y0);
          this.sn.drawImage(src, X0, Y0, X1 - X0, Y1 - Y0, 0, 0, X1 - X0, Y1 - Y0);
          for (let i = 0; i < L.length; i += 3) {
            const cx = L[i];
            const cy = L[i + 1];
            const sr = Rr / L[i + 2];
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, Rr, 0, Math.PI * 2);
            ctx.clip();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            const X = (v: number) => v * m.a + m.e;
            const Y = (v: number) => v * m.d + m.f;
            ctx.drawImage(this.snap, X(cx - sr) - X0, Y(cy - sr) - Y0, sr * 2 * m.a, sr * 2 * m.d, X(cx - Rr), Y(cy - Rr), Rr * 2 * m.a, Rr * 2 * m.d);
            ctx.restore();
          }
        }
      }
    }
    ctx.restore();
  }
}
