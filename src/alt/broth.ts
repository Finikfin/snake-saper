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
const hash = (x: number, y: number, k: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const wave = (x: number, y: number, t: number, r: number) => 0.5 + 0.5 * Math.sin((t / 1000) * (1.3 + 2.2 * r) - (x * 0.85 + y * 0.6));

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

export class BrothWalls {
  private lo = document.createElement('canvas');
  private l = this.lo.getContext('2d')!;

  draw(a: BrothArgs): void {
    const { ctx, x0, y0, x1, y1, sx, sy, c, closed, risk, base } = a;
    const t = a.still ? 0 : a.now;
    const SAFE = mix(base, '#CFF6F2', 0.42);
    const OUTLINE = mix(base, '#0A0418', 0.7);
    const tint = (r: number, k: number) => mix(mix(base, '#7A2A50', 0.25 + r * 0.6), '#1A0614', r * 0.3 * k);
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
    ctx.filter = 'brightness(0.62)';
    ctx.drawImage(this.lo, sx(x0), sy(y0), W * c, H * c);
    ctx.filter = 'none';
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
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const r0 = rk(x, y);
      if (r0 < 0) continue;
      const r = Math.max(0, r0);
      const cx = sx(x) + c / 2;
      const cy = sy(y) + c / 2;
      const ph = (t / 1000) * (1.5 + 2.5 * r);
      const hx = Math.sin(ph + x * 1.3) * c * 0.06 * r;
      const hy = Math.cos(ph * 0.8 + y * 1.1) * c * 0.035 * r;
      ctx.fillStyle = r0 === 0 ? mix(SAFE, '#FFFFFF', 0.3) : mix(tint(r, 0.5), '#FFFFFF', 0.18);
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
      const src = ctx.canvas;
      const m = ctx.getTransform();
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const r = rk(x, y);
        if (r < 0.5) continue;
        const z = 1 + 0.16 * r * wave(x, y, t, r);
        const cx = sx(x) + c / 2 + Math.sin(t / 1300 + y) * c * 0.12;
        const cy = sy(y) + c / 2 + Math.cos(t / 1100 + x) * c * 0.12;
        const Rr = c * 0.42;
        const sr = Rr / z;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, Rr, 0, Math.PI * 2);
        ctx.clip();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const X = (v: number) => v * m.a + m.e;
        const Y = (v: number) => v * m.d + m.f;
        ctx.drawImage(src, X(cx - sr), Y(cy - sr), sr * 2 * m.a, sr * 2 * m.d, X(cx - Rr), Y(cy - Rr), Rr * 2 * m.a, Rr * 2 * m.d);
        ctx.restore();
      }
    }
    ctx.restore();
    void a.dpr;
  }
}
