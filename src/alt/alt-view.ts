// Отрисовка режима «Альтернативный» поверх обычного вида: раскраска стен, ягоды, укусы, пыль, взрывы, ворчащие мины.
// Сам арт — в art.ts; здесь только когда и где его рисовать.
import type { LevelWorld } from '../camp/level-world';
import type { FxEvent, Run } from '../evo/run';
import { amoebaHeadR, type AltDraw, type AltLayer } from '../evo/view';
import { hash, kx, ky } from '../evo/world';
import { drawBerry, drawBite, drawBurst, drawDust, drawGrumble, drawTailPop, type RiskTier } from './art';
import { EAT_GRAB_MS, EAT_MS as AMOEBA_EAT_MS, WALL_EAT_MS, drawEatOverlay, drawWallEatOverlay, eatOffset } from './eat';
import { loadTune } from '../camp/tune';
import { BonusFx } from './bonus-fx';
import { riskTiers } from './risk';
import { drawMobBurstSprite, drawMobSprite, mobVariant } from './sprites';

const BORN_MS = 420;
const EAT_MS = 170;
const BITE_MS = 300;
const DUST_MS = 620;
const BURST_MS = 900;
/** Моб вылез только в момент обвивания: столько он виден до взрыва. */
const RISE_MS = 350;
/** Тело душит обвитую мину перед тем, как она лопнет. */
const SQUEEZE_MS = 520;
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
  private bursts: (Puff & { rise: number; from: number; choke: number })[] = [];
  private tails: Puff[] = [];
  private found = new Map<number, number>();
  /** Плавное значение «насколько обвили» у каждого моба. */
  private wraps = new Map<number, number>();
  private wrapsAt = 0;
  /** Когда рванёт последняя из обвитых мин. */
  private boomAt = -1e9;
  private bite: { at: number; kind: 'wall' | 'berry' } | null = null;
  /** Эпоха 0: амёба ест ложноножками (src/alt/eat.ts) — ягоду или кусок стены в клетке k. */
  private eat: { at: number; k: number; kind: 'berry' | 'wall'; seed: number; dur: number } | null = null;
  private shakeAt = -1e9;
  /** До этого момента витки держат мину: отданный за неё хвост ещё нарисован. */
  holdUntil = -1e9;
  /** Мины, уже открытые в мире, но ждущие, пока голова доедет: вылезают сразу, без пустой клетки. */
  private waiting = new Map<number, number>();

  await(mines: number[], now: number): void {
    for (const k of mines) if (!this.found.has(k)) this.waiting.set(k, now);
  }
  private bonusFx: BonusFx;

  /** reduce — настройка «Уменьшить анимации». */
  constructor(
    private run: Run,
    private reduce: boolean,
  ) {
    this.bonusFx = new BonusFx(run, reduce);
  }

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

  /** Эпоха 0 и анимации включены: едим ложноножками вместо пасти. */
  private get amoeba(): boolean {
    return this.run.epoch === 0 && !this.reduce;
  }

  /** Когда начать поедание, чтобы ложноножки сомкнулись, когда голова (едет 1 клетку за тик) будет в ~0.7 клетки от еды. */
  private eatStart(now: number): number {
    return now + Math.max(-30, this.run.tickMs * 0.28 - EAT_GRAB_MS);
  }

  onFx(e: FxEvent, now: number): void {
    this.bonusFx.onFx(e, now);
    const r = this.run;
    const w = r.world;
    switch (e.t) {
      case 'open': {
        this.tiersAt = -1e9;
        if (e.head && this.amoeba) {
          // Копаем подряд: укус целиком укладывается в один ход и не перебивает ягоду — иначе кадр прыгает.
          const busy = this.eat?.kind === 'berry' && now < this.eat.at + this.eat.dur;
          const dur = Math.min(WALL_EAT_MS, this.run.tickMs * 0.95);
          if (!busy) this.eat = { at: now, k: e.keys[0], kind: 'wall', seed: seedOf(e.keys[0]), dur };
        } else if (e.head) this.bite = { at: now, kind: 'wall' };
        const o = w.near(e.keys[0], r.head.x, r.head.y);
        e.keys.forEach((k, i) => {
          if (this.dust.length >= MAX_DUST) return;
          const q = w.near(k, o.x, o.y);
          // Каскад — волной от места укуса.
          // Эпоха 0: клетку под головой едят ложноножки (крошки рисует оверлей) — пыль обычная, без большого облака на голове.
          this.dust.push({ k, at: now + Math.hypot(q.x - o.x, q.y - o.y) * 50, seed: seedOf(k), big: e.head && i === 0 && !this.amoeba, juice: false });
        });
        break;
      }
      case 'defuse':
        this.tiersAt = -1e9;
        e.mines.forEach((k, i) => {
          const wait = Math.max(0, RISE_MS - (now - (this.found.get(k) ?? Infinity)));
          const since = this.waiting.get(k);
          this.waiting.delete(k);
          const hidden = since === undefined && (!this.found.has(k) || wait > 0);
          const choke = loadTune().chokeAnim && !this.reduce ? SQUEEZE_MS : 0;
          const lead = hidden ? Math.min(RISE_MS, wait) : 0;
          const at = now + lead + choke + i * 130;
          this.bursts.push({ k, at, seed: seedOf(k), rise: since ?? (hidden ? at - choke - RISE_MS : 0), from: now + lead, choke });
          this.boomAt = Math.max(this.boomAt, at + BURST_MS * 0.3);
          this.found.delete(k);
          this.wraps.delete(k);
        });
        for (const k of e.keys) if (!e.mines.includes(k)) this.dust.push({ k, at: now, seed: seedOf(k), big: false, juice: false });
        if (e.mines.length) this.shakeAt = this.boomAt;
        if (e.mines.length && loadTune().chokeAnim && !this.reduce) this.holdUntil = Math.max(...this.bursts.map((p) => p.at));
        break;
      case 'shrink':
        // Хвост лопается после того, как задушил мину.
        e.cells.forEach((k, i) => this.tails.push({ k, at: Math.max(now, this.holdUntil) + i * TAIL_STEP_MS, seed: seedOf(k) }));
        break;
      case 'berrySpawn':
        e.keys.forEach((k, i) => this.born.set(k, now + 250 + i * 90));
        break;
      case 'berry': {
        const at = now + this.eatDelay;
        this.born.delete(e.at);
        if (this.amoeba) {
          // Ягоду рисует сам оверлей поедания: из клетки в ложноножки и внутрь.
          this.eat = { at: this.eatStart(now), k: e.at, kind: 'berry', seed: seedOf(e.at), dur: AMOEBA_EAT_MS };
          break;
        }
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
    const t = this.bite && this.bite.kind !== 'berry' ? (now - this.bite.at) / BITE_MS : 1;
    return t > 0 && t < 1 && !this.reduce ? Math.sin(t * Math.PI) * 0.04 : 0;
  }

  /** Сдвиг сегмента i вдоль тела при поедании (клетки). */
  eatOffset(now: number, i: number): number {
    const e = this.eat;
    // Пружина тела — только на ягоде и вполсилы; при копании тело едет ровно.
    if (!e || e.kind !== 'berry') return 0;
    return eatOffset(now - e.at, i) * 0.5;
  }

  /** Насколько сейчас сжата мина 0…1: два нажима, второй сильнее — до хлопка. */
  private pressure(p: { at: number; from: number; choke: number }, now: number): number {
    if (!p.choke || now >= p.at + 220) return 0;
    if (now >= p.at) return 1 - (now - p.at) / 220;
    const u = Math.max(0, Math.min(1, (now - p.from) / (p.at - p.from)));
    return u < 0.45 ? 0.55 * Math.sin((u / 0.45) * Math.PI * 0.75) : 0.39 + 0.61 * Math.pow((u - 0.45) / 0.55, 0.7);
  }

  /** Витки вокруг обвитой мины стягиваются к ней и после хлопка отпускают. */
  squeeze(now: number, q: { x: number; y: number }): { x: number; y: number } {
    let { x, y } = q;
    for (const p of this.bursts) {
      const s = this.pressure(p, now);
      if (s <= 0) continue;
      const m = this.run.world.near(p.k, q.x, q.y);
      const dx = m.x - q.x;
      const dy = m.y - q.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.4 || d > 2.2) continue;
      const pull = 0.26 * s * Math.min(1, (2.2 - d) / 0.7);
      x += (dx / d) * pull;
      y += (dy / d) * pull;
    }
    return { x, y };
  }

  /** Тряска поля при взрыве, в долях клетки. */
  shake(now: number): { x: number; y: number } {
    const q = this.bonusFx.shake(now);
    const t = (now - this.shakeAt) / 260;
    if (this.reduce || t <= 0 || t >= 1) return q;
    const a = 0.09 * (1 - t);
    return { x: q.x + Math.sin(now / 13) * a, y: q.y + Math.cos(now / 17) * a };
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
      if (this.run.state === 'dead' && k === this.run.deathCell) continue;
      const was = this.wraps.get(k) ?? 0;
      const wrap = was + (this.run.wrapOf(k) - was) * ease;
      this.wraps.set(k, wrap);
      const age = v.now - (this.found.get(k) ?? v.now);
      if (age <= 0) continue;
      const pos = this.at(v, k);
      // Эпоха 0: нарисованный моб-вирус (если спрайты загрузились), иначе прежний вид.
      if (v.epoch !== 0 || !drawMobSprite(v.ctx, pos.x, pos.y, v.c, mobVariant(seedOf(k)), age, wrap, v.now, seedOf(k), this.reduce)) drawGrumble({ ...mob, ...pos, age, seed: seedOf(k), wrap });
    }
    // Мобы, которых уже обвили, ждут своей очереди взорваться.
    for (const p of this.bursts) {
      if (v.now >= p.at) continue;
      const age = p.rise ? v.now - p.rise : 5000;
      if (age <= 0) continue;
      const pos = this.at(v, p.k);
      // Душат: мину плющит и трясёт, по сторонам — штрихи натуги.
      const s = this.pressure(p, v.now);
      v.ctx.save();
      v.ctx.translate(pos.x + Math.sin(v.now / 19 + p.seed) * s * v.c * 0.05, pos.y);
      v.ctx.scale(1 - 0.34 * s, 1 - 0.2 * s);
      v.ctx.translate(-pos.x, -pos.y);
      if (v.epoch !== 0 || !drawMobSprite(v.ctx, pos.x, pos.y, v.c, mobVariant(p.seed), age, 1, v.now, p.seed, this.reduce)) drawGrumble({ ...mob, ...pos, age, seed: p.seed, wrap: 1 });
      v.ctx.restore();
      if (s > 0.45) {
        v.ctx.strokeStyle = `rgba(255,235,225,${(s - 0.45) * 1.6})`;
        v.ctx.lineWidth = Math.max(1.5, v.c * 0.06);
        v.ctx.lineCap = 'round';
        v.ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = Math.PI / 4 + (i * Math.PI) / 2;
          v.ctx.moveTo(pos.x + Math.cos(a) * v.c * 0.5, pos.y + Math.sin(a) * v.c * 0.5);
          v.ctx.lineTo(pos.x + Math.cos(a) * v.c * (0.62 + 0.1 * s), pos.y + Math.sin(a) * v.c * (0.62 + 0.1 * s));
        }
        v.ctx.stroke();
      }
    }
    if (this.run.state === 'dead') this.eat = this.bite = null;
    const e = this.eat;
    if (e) {
      const t = v.now - e.at;
      if (t >= e.dur || v.epoch !== 0) this.eat = null;
      else {
        const food = this.at(v, e.k);
        const p = { ctx: v.ctx, x: v.headX, y: v.headY, ang: v.headAng, c: v.c, t: Math.max(0.5, e.kind === 'wall' ? (t * WALL_EAT_MS) / e.dur : t), now: v.now, pal: v.snakePal, r: amoebaHeadR(), foodX: food.x, foodY: food.y, seed: e.seed, scared: v.scared, plain: v.plainLook };
        if (e.kind === 'berry') drawEatOverlay(p);
        else drawWallEatOverlay({ ...p, wall: v.wallColor });
      }
    }
    if (this.bite) {
      const t = (v.now - this.bite.at) / BITE_MS;
      if (t >= 1) this.bite = null;
      // Ягоду змейка ест «как желе» (jelly) — пасть не рисуется; стену — прежний укус.
      else if (t > 0 && this.bite.kind !== 'berry') drawBite({ ...base, x: v.headX, y: v.headY, ang: v.headAng, t, kind: this.bite.kind, color: v.bodyColor });
    }
    this.dust = this.dust.filter((p) => v.now < p.at + DUST_MS);
    for (const p of this.dust) {
      if (v.now > p.at) drawDust({ ...base, ...this.at(v, p.k), t: (v.now - p.at) / DUST_MS, seed: p.seed, color: p.juice ? '#FFC978' : v.wallColor, big: p.big });
    }
    for (const [k, since] of this.waiting) {
      const pos = this.at(v, k);
      const seed = seedOf(k);
      const age = v.now - since + 1;
      if (v.epoch !== 0 || !drawMobSprite(v.ctx, pos.x, pos.y, v.c, mobVariant(seed), age, 1, v.now, seed, this.reduce)) drawGrumble({ ...mob, ...pos, age, seed, wrap: 1 });
    }
    this.bursts = this.bursts.filter((p) => v.now < p.at + BURST_MS);
    for (const p of this.bursts) {
      if (v.now <= p.at) continue;
      const pos = this.at(v, p.k);
      const bt = (v.now - p.at) / BURST_MS;
      if (v.epoch !== 0 || !drawMobBurstSprite(v.ctx, pos.x, pos.y, v.c, mobVariant(p.seed), bt)) drawBurst({ ...base, ...pos, t: bt, seed: p.seed, color: v.mineColor, mine: v.mine });
    }
    this.tails = this.tails.filter((p) => v.now < p.at + TAIL_MS);
    for (const p of this.tails) {
      if (v.now > p.at) drawTailPop({ ...base, ...this.at(v, p.k), t: (v.now - p.at) / TAIL_MS, seed: p.seed, color: v.bodyColor });
    }
    this.bonusFx.draw(v, (d, k) => this.at(d, k));
  }
}
