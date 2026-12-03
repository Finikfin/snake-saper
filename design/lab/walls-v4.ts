// Стены v4: подушки v3, опасность = цвет (темнее/краснее) + все три анимации вместе:
// массив вздымается волной, поверхность бурлит, на самых опасных местах — линза «рыбий глаз».
// Клетки с 0 мин вокруг — свой светлый цвет, чёткая скруглённая граница, без анимации.
// Оптимизация: цвет — одна маленькая картинка N×N со сглаживанием, линзы — только при риске ≥ 0,5, одно кольцо.
import { EPOCHS } from '../../src/evo/epochs';

const pal = EPOCHS[0].pal;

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

const ROWS = [
  '#########',
  '#########',
  '##....###',
  '##.##.###',
  '...##....',
  '##.##.###',
  '##....###',
  '#########',
  '#########',
];

interface Field {
  n: number;
  c: number;
  closed: (x: number, y: number) => boolean;
  /** 0 — безопасно (рядом ноль), иначе ступень риска 0,15…1. */
  risk: (x: number, y: number) => number;
}

function makeField(n: number, c: number): Field {
  const closed = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && ROWS[y % 9][x % 9] === '#';
  const raw = (x: number, y: number) => {
    const X = x % 9;
    const Y = y % 9;
    return Math.max(0, Math.min(1, Math.max(1.15 - Math.hypot(X - 7.5, Y - 1) / 3.2, 1 - Math.hypot(X - 7, Y - 7.5) / 3, 0.8 - Math.hypot(X - 0.5, Y - 8) / 2.6)));
  };
  // Безопасные — закрытые клетки, соседние с открытыми далеко от мин (как «рядом ноль» в игре).
  const nearOpen = (x: number, y: number) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < n && y + dy < n && !closed(x + dx, y + dy));
  // Ступени, как в игре: 0 или от 0,15 и выше — скачок, чтобы граница была видна.
  const risk = (x: number, y: number) => {
    const r = raw(x, y);
    if (nearOpen(x, y) && r < 0.35) return 0;
    return 0.15 + 0.85 * Math.max(0.05, r);
  };
  return { n, c, closed, risk };
}

const BASE = pal.closed;
const SAFE = mix(BASE, '#CFF6F2', 0.42);
const OUTLINE = mix(BASE, '#0A0418', 0.7);
const tint = (r: number, k: number) => (r <= 0 ? SAFE : mix(mix(BASE, '#7A2A50', 0.25 + r * 0.6), '#1A0614', r * 0.3 * k));
const wave = (x: number, y: number, t: number, r: number) => 0.5 + 0.5 * Math.sin((t / 1000) * (1.3 + 2.2 * r) - (x * 0.85 + y * 0.6));

function wallPath(f: Field, grow: (x: number, y: number) => number, only?: (x: number, y: number) => boolean): Path2D {
  const { n, c } = f;
  const p = new Path2D();
  const inSet = (x: number, y: number) => f.closed(x, y) && (!only || only(x, y));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!inSet(x, y)) continue;
    const s = grow(x, y);
    const g = c * (0.06 - s);
    const R = c * (0.26 + s);
    const px = x * c;
    const py = y * c;
    p.roundRect(px + g, py + g, c - 2 * g, c - 2 * g, R);
    if (inSet(x + 1, y)) p.rect(px + c - g - R, py + g, 2 * g + 2 * R, c - 2 * g);
    if (inSet(x, y + 1)) p.rect(px + g, py + c - g - R, c - 2 * g, 2 * g + 2 * R);
    if (inSet(x + 1, y) && inSet(x, y + 1) && inSet(x + 1, y + 1)) p.rect(px + c - g - R, py + c - g - R, 2 * g + 2 * R, 2 * g + 2 * R);
  }
  return p;
}

class Renderer {
  private lo: HTMLCanvasElement;
  private l: CanvasRenderingContext2D;
  private safePath: Path2D;
  constructor(private f: Field) {
    this.lo = document.createElement('canvas');
    this.lo.width = f.n;
    this.lo.height = f.n;
    this.l = this.lo.getContext('2d')!;
    this.safePath = wallPath(f, () => 0, (x, y) => f.risk(x, y) === 0);
  }

  draw(ctx: CanvasRenderingContext2D, t: number, dpr: number): void {
    const { n, c } = this.f;
    const f = this.f;
    const size = n * c;
    ctx.fillStyle = pal.open;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!f.closed(x, y)) ctx.strokeRect(x * c + 0.5, y * c + 0.5, c - 1, c - 1);
    // 1. Вздымается: опасные клетки раздуваются волной.
    const shape = wallPath(f, (x, y) => {
      const r = f.risk(x, y);
      return r ? r * 0.04 * wave(x, y, t, r) : 0;
    });
    const lw = c * 0.07;
    ctx.fillStyle = OUTLINE;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.save();
      ctx.translate(Math.cos(a) * lw, Math.sin(a) * lw);
      ctx.fill(shape);
      ctx.restore();
    }
    // Цвет: маленькая картинка N×N со сглаживанием — плавно между опасными клетками.
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const r = f.closed(x, y) ? f.risk(x, y) : 0;
      // Безопасные рисуются отдельно — здесь им цвет минимального риска, чтобы светлое не расплывалось ореолом.
      this.l.fillStyle = tint(r || 0.15, wave(x, y, t, r || 0.15));
      this.l.fillRect(x, y, 1, 1);
    }
    ctx.save();
    ctx.clip(shape);
    ctx.imageSmoothingEnabled = true;
    ctx.filter = 'brightness(0.62)';
    ctx.drawImage(this.lo, 0, 0, size, size);
    ctx.filter = 'none';
    ctx.translate(0, -c * 0.07);
    ctx.drawImage(this.lo, 0, c * 0.07, size, size);
    ctx.restore();
    // Безопасные клетки — свой цвет поверх, со своей скруглённой обводкой: видно сразу.
    ctx.save();
    ctx.fillStyle = mix(SAFE, '#2A1A50', 0.55);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.save();
      ctx.translate(Math.cos(a) * c * 0.045, Math.sin(a) * c * 0.045);
      ctx.fill(this.safePath);
      ctx.restore();
    }
    ctx.fillStyle = mix(SAFE, '#3A2A60', 0.3);
    ctx.fill(this.safePath);
    ctx.translate(0, -c * 0.07);
    ctx.clip(this.safePath);
    ctx.fillStyle = SAFE;
    ctx.fill(this.safePath);
    ctx.restore();

    ctx.save();
    ctx.clip(shape);
    // Швы и блики; 2. бурлит — блики и вкрапления колышутся.
    ctx.strokeStyle = 'rgba(40,16,70,0.22)';
    ctx.lineWidth = c * 0.05;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!f.closed(x, y)) continue;
      if (f.closed(x + 1, y)) {
        ctx.moveTo((x + 1) * c, y * c + c * 0.3);
        ctx.lineTo((x + 1) * c, y * c + c * 0.7);
      }
      if (f.closed(x, y + 1)) {
        ctx.moveTo(x * c + c * 0.3, (y + 1) * c);
        ctx.lineTo(x * c + c * 0.7, (y + 1) * c);
      }
    }
    ctx.stroke();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!f.closed(x, y)) continue;
      const r = f.risk(x, y);
      const cx = x * c + c / 2;
      const cy = y * c + c / 2;
      const ph = (t / 1000) * (1.5 + 2.5 * r);
      const hx = Math.sin(ph + x * 1.3) * c * 0.06 * r;
      const hy = Math.cos(ph * 0.8 + y * 1.1) * c * 0.035 * r;
      ctx.fillStyle = mix(tint(r, 0.5), '#FFFFFF', r ? 0.18 : 0.3);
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
    // 3. Линза: только на самых опасных клетках, одно кольцо (берём уже нарисованный кадр).
    const src = ctx.canvas;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const r = f.closed(x, y) ? f.risk(x, y) : 0;
      if (r < 0.5) continue;
      const w = wave(x, y, t, r);
      const z = 1 + 0.16 * r * w;
      const cx = x * c + c / 2 + Math.sin(t / 1300 + y) * c * 0.12;
      const cy = y * c + c / 2 + Math.cos(t / 1100 + x) * c * 0.12;
      const R = c * 0.42;
      const sr = R / z;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(src, (cx - sr) * dpr, (cy - sr) * dpr, sr * 2 * dpr, sr * 2 * dpr, (cx - R) * dpr, (cy - R) * dpr, R * 2 * dpr, R * 2 * dpr);
      ctx.restore();
    }
    ctx.restore();
  }
}

const host = document.getElementById('grid')!;
function panel(title: string, note: string, f: Field, dpr: number): { ctx: CanvasRenderingContext2D; r: Renderer; info: HTMLElement } {
  const box = document.createElement('div');
  box.className = 'card';
  box.innerHTML = `<b>${title}</b><small>${note}</small>`;
  const cv = document.createElement('canvas');
  const size = f.n * f.c;
  cv.width = size * dpr;
  cv.height = size * dpr;
  cv.style.width = `${size}px`;
  cv.style.height = `${size}px`;
  box.appendChild(cv);
  const info = document.createElement('small');
  box.appendChild(info);
  host.appendChild(box);
  return { ctx: cv.getContext('2d')!, r: new Renderer(f), info };
}

const dpr = Math.min(2, window.devicePixelRatio || 1);
const P = [
  panel('Все три вместе', 'вздымается + бурлит + линза на самых опасных; светлые — 0 мин вокруг', makeField(9, 36), dpr),
  panel('Большое поле 16×16 — проверка скорости', 'время кадра ниже; в игре при тормозах анимации отключаются сами', makeField(16, 22), dpr),
];
const ms = P.map(() => 0);
function frame(t: number): void {
  P.forEach((p, i) => {
    const t0 = performance.now();
    p.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    p.r.draw(p.ctx, t, dpr);
    ms[i] += (performance.now() - t0 - ms[i]) * 0.1;
    p.info.textContent = `кадр: ${ms[i].toFixed(1)} мс`;
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
