// Отрисовка режима «Альтернативный» поверх обычного вида: раскраска стен, ягоды, укусы, пыль, взрывы, ворчащие мины.
// Сам арт — в art.ts; здесь только когда и где его рисовать.
import type { LevelWorld } from '../camp/level-world';
import type { FxEvent, Run } from '../evo/run';
import type { AltDraw, AltLayer } from '../evo/view';
import { hash, kx, ky } from '../evo/world';
import { drawBerry, drawBite, drawBurst, drawDust, drawGrumble, drawTailPop, type RiskTier } from './art';
import { riskTiers } from './risk';

const BORN_MS = 420;
const EAT_MS = 170;
const BITE_MS = 300;
const DUST_MS = 620;
const BURST_MS = 900;
/** Моб вылез только в момент обвивания: столько он виден до взрыва. */
const RISE_MS = 350;
const TAIL_MS = 380;
const TAIL_STEP_MS = 70;
/** Больше пыли одновременно не рисуем — иначе на большом каскаде просядут кадры. */
const MAX_DUST = 40;

/** Анимация в клетке: at — начало (может быть в будущем). */
interface Puff {
  k: number;
  at: number;
  seed: number;
}

const seedOf = (k: number) => Math.floor(hash(17, kx(k), ky(k), 9) * 1000);

export class AltView implements AltLayer {
  readonly numAlpha = 0.5;
  private tiers = new Map<number, RiskTier>();
  private tiersAt = -1e9;
  private born = new Map<number, number>();
  private eaten: Puff[] = [];
  private dust: (Puff & { big: boolean; juice: boolean })[] = [];
  /** rise — когда начал вылезать моб, который до обвивания не показывался (иначе 0). */
  private bursts: (Puff & { rise: number })[] = [];
  private tails: Puff[] = [];
  private found = new Map<number, number>();
  /** Плавное значение «насколько обвили» у каждого моба. */
  private wraps = new Map<number, number>();
  private wrapsAt = 0;
  /** Когда рванёт последняя из обвитых мин. */
  private boomAt = -1e9;
  private bite: { at: number; kind: 'wall' | 'berry' } | null = null;
  private shakeAt = -1e9;

  /** reduce — настройка «Уменьшить анимации». */
  constructor(
    private run: Run,
    private reduce: boolean,
  ) {}

  /** Через сколько мс после хода голова доедет до ягоды (пасть захлопнется). */
  get eatDelay(): number {
    return this.run.tickMs * 0.4;
  }

  /** Через сколько мс рванёт каждый обвитый моб (для звука). */
  boomsIn(now: number): number[] {
    return this.bursts.map((p) => p.at + BURST_MS * 0.3 - now).filter((d) => d > 0);
  }

  /** Через сколько мс закончатся взрывы и хвост (чтобы окно победы их не перекрыло). */
  busyFor(now: number): number {
    return Math.max(0, ...this.bursts.map((p) => p.at + BURST_MS - now), ...this.tails.map((p) => p.at + TAIL_MS - now));
  }

  onFx(e: FxEvent, now: number): void {
    const r = this.run;
    const w = r.world;
    switch (e.t) {
      case 'open': {
        this.tiersAt = -1e9;
        if (e.head) this.bite = { at: now, kind: 'wall' };
        const o = w.near(e.keys[0], r.head.x, r.head.y);
        e.keys.forEach((k, i) => {
          if (this.dust.length >= MAX_DUST) return;
          const q = w.near(k, o.x, o.y);
          // Каскад — волной от места укуса.
          this.dust.push({ k, at: now + Math.hypot(q.x - o.x, q.y - o.y) * 50, seed: seedOf(k), big: e.head && i === 0, juice: false });
        });
        break;
      }
      case 'defuse':
        this.tiersAt = -1e9;
        e.mines.forEach((k, i) => {
          const wait = Math.max(0, RISE_MS - (now - (this.found.get(k) ?? Infinity)));
          const hidden = !this.found.has(k) || wait > 0;
          const at = now + i * 130 + (hidden ? Math.min(RISE_MS, wait) : 0);
          this.bursts.push({ k, at, seed: seedOf(k), rise: hidden ? at - RISE_MS : 0 });
          this.boomAt = Math.max(this.boomAt, at + BURST_MS * 0.3);
          this.found.delete(k);
          this.wraps.delete(k);
        });
        for (const k of e.keys) if (!e.mines.includes(k)) this.dust.push({ k, at: now, seed: seedOf(k), big: false, juice: false });
        if (e.mines.length) this.shakeAt = this.boomAt;
        break;
      case 'shrink':
        e.cells.forEach((k, i) => this.tails.push({ k, at: now + i * TAIL_STEP_MS, seed: seedOf(k) }));
        break;
      case 'berrySpawn':
        e.keys.forEach((k, i) => this.born.set(k, now + 250 + i * 90));
        break;
      case 'berry': {
        const at = now + this.eatDelay;
        this.born.delete(e.at);
        this.bite = { at: at - BITE_MS * 0.45, kind: 'berry' };
        this.eaten.push({ k: e.at, at, seed: seedOf(e.at) });
        this.dust.push({ k: e.at, at: at + EAT_MS * 0.6, seed: seedOf(e.at), big: true, juice: true });
        break;
      }
      case 'found':
        this.found.set(e.at, now);
        break;
      default:
        break;
    }
  }

  tier(k: number, now: number): RiskTier | null {
    // Клетки меняются и без событий (карманы, вирусы), поэтому пересчёт ещё и раз в 150 мс.
    if (now - this.tiersAt > 150) {
      this.tiersAt = now;
      this.tiers = riskTiers(this.run.world as LevelWorld);
    }
    return this.tiers.get(k) ?? null;
  }

  isFound(k: number): boolean {
    return this.run.level?.alt?.found.has(k) ?? false;
  }

  /** Рывок головы вперёд во время укуса, в долях клетки. */
  lunge(now: number): number {
    const t = this.bite ? (now - this.bite.at) / BITE_MS : 1;
    return t > 0 && t < 1 && !this.reduce ? Math.sin(t * Math.PI) * 0.12 : 0;
  }

  /** Тряска поля при взрыве, в долях клетки. */
  shake(now: number): { x: number; y: number } {
    const t = (now - this.shakeAt) / 260;
    if (this.reduce || t <= 0 || t >= 1) return { x: 0, y: 0 };
    const a = 0.09 * (1 - t);
    return { x: Math.sin(now / 13) * a, y: Math.cos(now / 17) * a };
  }

  private at(v: AltDraw, k: number): { x: number; y: number } {
    const q = this.run.world.near(k, v.camX - 0.5, v.camY - 0.5);
    return { x: v.sx(q.x + 0.5), y: v.sy(q.y + 0.5) };
  }

  /** Под змейкой: ягоды. */
  under(v: AltDraw): void {
    const base = { ctx: v.ctx, c: v.c, now: v.now, epoch: v.epoch, reduce: this.reduce };
    for (const k of this.run.level?.alt?.berries ?? []) {
      const born = Math.max(0, Math.min(1, (v.now - (this.born.get(k) ?? -1e9)) / BORN_MS));
      drawBerry({ ...base, ...this.at(v, k), born, eaten: 0, seed: seedOf(k) });
    }
    this.eaten = this.eaten.filter((p) => v.now < p.at + EAT_MS);
    for (const p of this.eaten) drawBerry({ ...base, ...this.at(v, p.k), born: 1, eaten: Math.max(0, (v.now - p.at) / EAT_MS), seed: p.seed });
  }

  /** Над змейкой: ворчащие мины, пасть, пыль и взрывы. */
  over(v: AltDraw): void {
    const base = { ctx: v.ctx, c: v.c, epoch: v.epoch, reduce: this.reduce };
    const mob = { ...base, now: v.now, mine: v.mine, wallColor: v.wallColor };
    const ease = 1 - Math.exp(-Math.max(0, Math.min(100, v.now - this.wrapsAt)) / 120);
    this.wrapsAt = v.now;
    for (const k of this.run.level?.alt?.found ?? []) {
      const was = this.wraps.get(k) ?? 0;
      const wrap = was + (this.run.wrapOf(k) - was) * ease;
      this.wraps.set(k, wrap);
      const age = v.now - (this.found.get(k) ?? v.now);
      if (age > 0) drawGrumble({ ...mob, ...this.at(v, k), age, seed: seedOf(k), wrap });
    }
    // Мобы, которых уже обвили, ждут своей очереди взорваться.
    for (const p of this.bursts) {
      if (v.now >= p.at) continue;
      const age = p.rise ? v.now - p.rise : 5000;
      if (age > 0) drawGrumble({ ...mob, ...this.at(v, p.k), age, seed: p.seed, wrap: 1 });
    }
    if (this.bite) {
      const t = (v.now - this.bite.at) / BITE_MS;
      if (t >= 1) this.bite = null;
      else if (t > 0) drawBite({ ...base, x: v.headX, y: v.headY, ang: v.headAng, t, kind: this.bite.kind, color: v.bodyColor });
    }
    this.dust = this.dust.filter((p) => v.now < p.at + DUST_MS);
    for (const p of this.dust) {
      if (v.now > p.at) drawDust({ ...base, ...this.at(v, p.k), t: (v.now - p.at) / DUST_MS, seed: p.seed, color: p.juice ? '#FFC978' : v.wallColor, big: p.big });
    }
    this.bursts = this.bursts.filter((p) => v.now < p.at + BURST_MS);
    for (const p of this.bursts) {
      if (v.now > p.at) drawBurst({ ...base, ...this.at(v, p.k), t: (v.now - p.at) / BURST_MS, seed: p.seed, color: v.mineColor, mine: v.mine });
    }
    this.tails = this.tails.filter((p) => v.now < p.at + TAIL_MS);
    for (const p of this.tails) {
      if (v.now > p.at) drawTailPop({ ...base, ...this.at(v, p.k), t: (v.now - p.at) / TAIL_MS, seed: p.seed, color: v.bodyColor });
    }
  }
}
