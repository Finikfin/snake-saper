// Эффекты бонусов: метеорит, разряд, волна, иглы, радар, озарение, бур.
// Плоская заливка с толстым мягким контуром (design/STYLE.md): помощь — бирюза и синий, удар — золото.
import { METEOR_MS, type FxEvent, type Run } from '../evo/run';
import type { AltDraw } from '../evo/view';

const TURQ = '#7FE0E0';
const BLUE = '#8FC9FF';
const GOLD = '#FFC978';
const INK = '#1B1630';

type Pos = { x: number; y: number };
type At = (v: AltDraw, k: number) => Pos;

interface Anim {
  at: number;
  dur: number;
  /** t — 0…1 от начала до конца. */
  draw(v: AltDraw, t: number, at: At): void;
}

const out = (t: number) => 1 - (1 - t) * (1 - t);

function ring(ctx: CanvasRenderingContext2D, p: Pos, r: number, width: number, color: string, alpha: number): void {
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Кружок с контуром: осколки, искры. */
function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  if (r <= 0.3) return;
  ctx.fillStyle = fill;
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1, r * 0.35);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fill();
}

function burst(ctx: CanvasRenderingContext2D, p: Pos, c: number, t: number, color: string, n: number, reach: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + i * 1.7;
    const d = c * reach * out(t) * (0.7 + 0.3 * ((i * 7) % 5) / 4);
    dot(ctx, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, c * 0.12 * (1 - t), color);
  }
}

export class BonusFx {
  private anims: Anim[] = [];
  private quakes: number[] = [];

  /** reduce — настройка «Уменьшить анимации»: без тряски. */
  constructor(
    private run: Run,
    private reduce: boolean,
  ) {}

  /** Тряска поля при ударе метеорита, в долях клетки. */
  shake(now: number): Pos {
    this.quakes = this.quakes.filter((q) => now < q + 280);
    const q = this.quakes.find((s) => now >= s);
    if (this.reduce || q === undefined) return { x: 0, y: 0 };
    const a = 0.14 * (1 - (now - q) / 280);
    return { x: Math.sin(now / 11) * a, y: Math.cos(now / 14) * a };
  }

  private add(at: number, dur: number, draw: Anim['draw']): void {
    this.anims.push({ at, dur, draw });
  }

  onFx(e: FxEvent, now: number): void {
    switch (e.t) {
      case 'meteor':
        e.cells.forEach((k, n) => this.meteor(k, now + n * e.gap));
        break;
      case 'zap':
        e.cells.forEach((k, n) => this.zap(k, now + n * 90));
        break;
      case 'wave':
        this.wave(e.at, e.radius, e.cells, now);
        break;
      case 'darts':
        e.lines.forEach((l, n) => this.dart(l.from, l.to, now + n * 80));
        break;
      case 'scan':
        if (e.at !== undefined) this.scan(e.at, e.radius ?? 5, e.mines, now);
        break;
      case 'drill':
        this.add(now, 420, (v, t, at) => {
          const p = at(v, e.at);
          ring(v.ctx, p, v.c * (0.3 + 0.9 * out(t)), v.c * 0.16 * (1 - t), GOLD, 1 - t);
          burst(v.ctx, p, v.c, t, GOLD, 10, 1.4);
        });
        break;
      case 'bonus':
        if (e.kind === 'insight') this.insight(now);
        break;
      default:
        break;
    }
  }

  private meteor(k: number, start: number): void {
    // Мишень, пока камень летит.
    this.add(start, METEOR_MS, (v, t, at) => {
      const p = at(v, k);
      ring(v.ctx, p, v.c * (1.7 - 0.5 * t), Math.max(2, v.c * 0.1), GOLD, 0.35 + 0.6 * t);
      ring(v.ctx, p, v.c * 0.45, Math.max(2, v.c * 0.08), GOLD, 0.5 + 0.5 * Math.abs(Math.sin(t * 14)));
      const left = 1 - t * t;
      const x = p.x + v.c * 4.5 * left;
      const y = p.y - v.c * 6.5 * left;
      v.ctx.lineCap = 'round';
      for (const [w, color] of [[0.62, '#E8863C'], [0.34, GOLD]] as const) {
        v.ctx.strokeStyle = color;
        v.ctx.lineWidth = v.c * w;
        v.ctx.beginPath();
        v.ctx.moveTo(x, y);
        v.ctx.lineTo(x + v.c * 1.1, y - v.c * 1.6);
        v.ctx.stroke();
      }
      dot(v.ctx, x, y, v.c * 0.42, '#8A6A8F');
      dot(v.ctx, x - v.c * 0.12, y - v.c * 0.1, v.c * 0.1, '#C3A6C8');
    });
    // Удар: круглая вспышка, кольцо и осколки.
    this.add(start + METEOR_MS, 560, (v, t, at) => {
      const p = at(v, k);
      v.ctx.globalAlpha = Math.max(0, 1 - t * 2.2);
      v.ctx.fillStyle = '#FFF3D6';
      v.ctx.beginPath();
      v.ctx.arc(p.x, p.y, v.c * (1.1 + 0.7 * out(t)), 0, Math.PI * 2);
      v.ctx.fill();
      v.ctx.globalAlpha = 1;
      ring(v.ctx, p, v.c * (0.4 + 2.1 * out(t)), v.c * 0.28 * (1 - t), GOLD, 1 - t);
      burst(v.ctx, p, v.c, t, GOLD, 12, 2.2);
    });
    this.quakes.push(start + METEOR_MS);
  }

  private zap(k: number, start: number): void {
    this.add(start, 480, (v, t, at) => {
      const a = { x: v.headX, y: v.headY };
      const b = at(v, k);
      const step = Math.floor(v.now / 60);
      const reach = Math.min(1, t * 4);
      const path: Pos[] = [a];
      for (let i = 1; i <= 7; i++) {
        const u = (i / 7) * reach;
        const j = i === 7 ? 0 : Math.sin(step * 12.9 + i * 78.2 + k) * v.c * 0.35;
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        path.push({ x: a.x + (b.x - a.x) * u - ((b.y - a.y) / len) * j, y: a.y + (b.y - a.y) * u + ((b.x - a.x) / len) * j });
      }
      v.ctx.lineJoin = v.ctx.lineCap = 'round';
      v.ctx.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4;
      for (const [w, color] of [[0.26, INK], [0.17, BLUE], [0.06, '#FFFFFF']] as const) {
        v.ctx.strokeStyle = color;
        v.ctx.lineWidth = v.c * w;
        v.ctx.beginPath();
        path.forEach((q, i) => (i ? v.ctx.lineTo(q.x, q.y) : v.ctx.moveTo(q.x, q.y)));
        v.ctx.stroke();
      }
      v.ctx.globalAlpha = 1;
      if (t > 0.25) {
        const e = (t - 0.25) / 0.75;
        ring(v.ctx, b, v.c * (0.3 + 0.8 * out(e)), v.c * 0.18 * (1 - e), BLUE, 1 - e);
        burst(v.ctx, b, v.c, e, BLUE, 8, 1.1);
      }
    });
  }

  private wave(k: number, radius: number, cells: number[], start: number): void {
    this.add(start, 800, (v, t, at) => {
      const p = at(v, k);
      for (let i = 0; i < 3; i++) {
        const u = t * 1.3 - i * 0.13;
        if (u > 0 && u < 1) ring(v.ctx, p, v.c * (radius + 1) * out(u), v.c * (0.34 - i * 0.09), i ? BLUE : TURQ, 1 - u);
      }
      // Пузыри там, где волна смыла стену.
      for (const q of cells) {
        const c = at(v, q);
        const u = (t - (0.5 * Math.hypot(c.x - p.x, c.y - p.y)) / (v.c * (radius + 1))) * 2;
        if (u > 0 && u < 1) {
          ring(v.ctx, { x: c.x, y: c.y - v.c * 0.3 * u }, v.c * (0.12 + 0.2 * u), Math.max(1.5, v.c * 0.07), TURQ, 1 - u);
        }
      }
    });
  }

  private dart(a: number, b: number, start: number): void {
    this.add(start, 460, (v, t, at) => {
      const head = { x: v.headX, y: v.headY };
      const pa = at(v, a);
      const pb = at(v, b);
      // Первую половину игла летит от головы к стене, вторую — пробивает вглубь.
      const first = t < 0.5;
      const s = first ? head : pa;
      const e = first ? pa : pb;
      const u = first ? t * 2 : (t - 0.5) * 2;
      const x = s.x + (e.x - s.x) * u;
      const y = s.y + (e.y - s.y) * u;
      const ang = Math.atan2(e.y - s.y, e.x - s.x);
      v.ctx.save();
      v.ctx.lineCap = 'round';
      v.ctx.strokeStyle = TURQ;
      v.ctx.globalAlpha = 0.55;
      v.ctx.lineWidth = v.c * 0.14;
      v.ctx.beginPath();
      v.ctx.moveTo(s.x, s.y);
      v.ctx.lineTo(x, y);
      v.ctx.stroke();
      v.ctx.globalAlpha = 1;
      v.ctx.translate(x, y);
      v.ctx.rotate(ang);
      v.ctx.fillStyle = TURQ;
      v.ctx.strokeStyle = INK;
      v.ctx.lineWidth = Math.max(1.5, v.c * 0.07);
      v.ctx.beginPath();
      v.ctx.moveTo(v.c * 0.38, 0);
      v.ctx.lineTo(-v.c * 0.25, v.c * 0.2);
      v.ctx.lineTo(-v.c * 0.12, 0);
      v.ctx.lineTo(-v.c * 0.25, -v.c * 0.2);
      v.ctx.closePath();
      v.ctx.stroke();
      v.ctx.fill();
      v.ctx.restore();
      if (!first) ring(v.ctx, pa, v.c * (0.2 + 0.6 * u), v.c * 0.12 * (1 - u), TURQ, 1 - u);
    });
  }

  private scan(k: number, radius: number, mines: number[], start: number): void {
    this.add(start, 1100, (v, t, at) => {
      const p = at(v, k);
      const R = v.c * (radius + 0.5);
      const fade = t < 0.75 ? 1 : (1 - t) / 0.25;
      const ang = t * Math.PI * 4;
      v.ctx.globalAlpha = 0.28 * fade;
      v.ctx.fillStyle = TURQ;
      v.ctx.beginPath();
      v.ctx.moveTo(p.x, p.y);
      v.ctx.arc(p.x, p.y, R, ang - 0.9, ang);
      v.ctx.fill();
      v.ctx.globalAlpha = 1;
      ring(v.ctx, p, R, Math.max(2, v.c * 0.1), TURQ, 0.8 * fade);
      for (const m of mines) ring(v.ctx, at(v, m), v.c * (0.75 - 0.3 * ((t * 3) % 1)), Math.max(2, v.c * 0.09), GOLD, fade);
    });
  }

  private insight(start: number): void {
    this.add(start, 900, (v, t) => {
      const p = { x: v.headX, y: v.headY };
      ring(v.ctx, p, v.c * 4.5 * out(t), v.c * 0.14 * (1 - t), GOLD, 1 - t);
      for (let i = 0; i < 14; i++) {
        const a = i * 2.4 + t * 2;
        const d = v.c * (0.8 + (i % 5) * 0.75) * out(Math.min(1, t * 1.6));
        const r = v.c * 0.22 * Math.sin(Math.PI * Math.min(1, Math.max(0, t * 1.4 - (i % 4) * 0.1)));
        if (r <= 0.5) continue;
        const x = p.x + Math.cos(a) * d;
        const y = p.y + Math.sin(a) * d;
        v.ctx.fillStyle = GOLD;
        v.ctx.beginPath();
        for (let j = 0; j < 8; j++) {
          const q = (j * Math.PI) / 4;
          const rr = j % 2 ? r * 0.35 : r;
          v.ctx.lineTo(x + Math.cos(q) * rr, y + Math.sin(q) * rr);
        }
        v.ctx.fill();
      }
    });
  }

  /** Заряженный бур: стальное сверло с резьбой на носу и точки за головой — сколько зарядов. */
  private drillHead(v: AltDraw, charges: number): void {
    const { ctx, c } = v;
    ctx.save();
    ctx.translate(v.headX, v.headY);
    ctx.rotate(v.headAng);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, c * 0.08);
    ctx.save();
    ctx.translate(c * 0.46, 0);
    // Длинное острое сверло — не колпак: уже головы и вытянуто вперёд.
    const cone = () => {
      ctx.beginPath();
      ctx.moveTo(0, -c * 0.27);
      ctx.lineTo(c * 0.92, 0);
      ctx.lineTo(0, c * 0.27);
      ctx.closePath();
    };
    ctx.fillStyle = '#DCE6F0';
    cone();
    ctx.stroke();
    ctx.fill();
    // Витки резьбы бегут к острию — сверло крутится.
    cone();
    ctx.clip();
    ctx.strokeStyle = '#6A7F9E';
    ctx.lineWidth = c * 0.1;
    const shift = this.reduce ? 0 : (v.now / 220) % 1;
    for (let i = -2; i < 5; i++) {
      const x = (i + shift) * c * 0.23;
      ctx.beginPath();
      ctx.moveTo(x, -c * 0.3);
      ctx.lineTo(x + c * 0.2, c * 0.3);
      ctx.stroke();
    }
    ctx.restore();
    // Золотая муфта крепит сверло.
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.roundRect(c * 0.34, -c * 0.31, c * 0.17, c * 0.62, c * 0.07);
    ctx.stroke();
    ctx.fill();
    const n = Math.min(8, charges);
    for (let i = 0; i < n; i++) dot(ctx, -c * 0.52, (i - (n - 1) / 2) * c * 0.17, c * 0.075, GOLD);
    ctx.restore();
  }

  draw(v: AltDraw, at: At): void {
    const ctx = v.ctx;
    const charges = this.run.level?.alt?.drill ?? 0;
    if (charges > 0 && this.run.state !== 'dead') this.drillHead(v, charges);
    this.anims = this.anims.filter((a) => v.now < a.at + a.dur);
    for (const a of this.anims) {
      if (v.now < a.at) continue;
      ctx.save();
      a.draw(v, (v.now - a.at) / a.dur, at);
      ctx.restore();
    }
  }
}
