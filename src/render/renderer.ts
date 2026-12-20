import { config } from '../config';
import { chebyshev, idx, isSolid, moveTarget, neighbors8, square, wrapDelta } from '../core/board';
import { closedAreas } from '../core/defuse';
import type { Game } from '../core/game';
import { jellyPos, LIGHT, starPos } from '../core/light';
import { DX, DY, OPPOSITE, type Dir, type GameEvent, type Pt } from '../core/types';
import { drawCreature } from './creatures';
import { drawFugu, drawSandTile, OceanPainter } from './oceanfx';
import { FX, LANG, PALETTES, SAND, SKINS, mix, rgba, type Palette, type Skin } from './theme';

interface Ring {
  x: number;
  y: number;
  t0: number;
  dur: number;
  color: string;
  from: number;
  to: number;
  width: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t0: number;
  dur: number;
  color: string;
  size: number;
  g?: number;
  round?: boolean;
  glow?: boolean;
}

interface Crack {
  pts: { x: number; y: number }[];
}

interface FogBlob {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
}

export interface RenderSettings {
  showGrid: boolean;
  reduceMotion: boolean;
}

/** Подсказки интерфейса для отрисовки. */
export interface RenderExtras {
  /** Подсвеченная безопасная клетка (обучение «Цифры»), -1 — нет. */
  hintCell: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Профиль затухания света: доля силы на расстоянии t от центра (0..1). */
const SOFT: [number, number][] = Array.from({ length: 9 }, (_, k) => {
  const t = k / 8;
  const s = t * t * (3 - 2 * t);
  return [t, Math.pow(1 - s, 1.6)];
});
/** Прототип B: цвета «горячо-холодно» по числу мин вокруг (индекс 1–3). Яркость убывает: жёлтый → оранжевый → красный. */
const HEAT = ['', 'rgba(250,226,120,0.85)', 'rgba(240,138,40,0.9)', 'rgba(185,28,28,0.95)'];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const OCEAN_OPEN_ALPHA = 0.62;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  cssSize = 300;
  cell = 30;
  private size = 10;
  pal: Palette = PALETTES[0];
  skin: Skin = SKINS[0];

  private revealAt = new Float64Array(0);
  private closeAt = new Float64Array(0);
  private flipAt = new Float64Array(0);
  private rings: Ring[] = [];
  private particles: Particle[] = [];
  private shakeUntil = 0;
  private shakeMag = 0;
  private flashAt = -1e9;
  private flashColor = '#fff';
  private deathAt: number | null = null;
  private winAt: number | null = null;
  private deathSegs: Pt[] = [];
  private scorches: { i: number; t0: number }[] = [];
  private cracks: Crack[] = [];
  private crackFadeAt = -1e9;
  private fogBlobs: FogBlob[] = [];
  private xrayAt = -1e9;
  private introAt = -1e9;
  private eclipseEndAt = -1e9;
  private starAt = -1e9;
  private slowAt = -1e9;
  private slowEndAt = -1e9;
  private portalColor = new Map<number, string>();
  /** Готовые картинки плиток: рисуются один раз и копируются в кадр (иначе сотни фигур за кадр). */
  private sprites = new Map<string, HTMLCanvasElement>();
  /** Видимое положение головы (в клетках) и направление взгляда. */
  private vis: { x: number; y: number } | null = null;
  private visAt = 0;
  private faceDir: Dir = 'right';
  /** Эпоха «Первичный океан»: фуги, события, помощь, сцены обучения. */
  readonly ocean = new OceanPainter();
  /** Эмоция головастика (16.8): глазами — обычные, радостные, испуганные, ушиб. */
  emotion: 'normal' | 'happy' | 'scared' | 'hurt' = 'normal';
  private emotionUntil = 0;
  /** Зум-панч камеры (планктон, обезвреживание). */
  private punchAt = -1e9;
  private punchMag = 0;
  /** Показывать 4 мягкие пульсирующие стрелки вокруг головы до начала движения. */
  startArrows = false;
  /** Показывать полоски-окна противоположного края поля (тор). */
  edgeWindows = true;
  /** Упругое появление головастика из яйца. */
  popAt = -1e9;
  private numberPulses: { cell: number; t0: number; dur: number }[] = [];
  private firstNumberPulsed = false;
  private reduceMotion = false;
  private spriteKey = '';
  private areasTick = -1;
  private layer: HTMLCanvasElement | null = null;
  private layerSig = '';
  private cellKeys = new Int32Array(0);
  /** До какого момента перерисовывать всё поле целиком (после смены уровня). */
  private fullUntil = 0;
  private layerBoard: unknown = null;
  private areasBoard: unknown = null;
  private areasCache: ReturnType<typeof closedAreas> = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  setTheme(pal: Palette, skin: Skin): void {
    this.pal = pal;
    this.skin = skin;
  }

  /** Подогнать canvas под размер в CSS-пикселях. */
  resize(cssSize: number, boardSize: number): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.size = boardSize;
    this.cell = Math.max(8, Math.floor(cssSize / boardSize));
    this.cssSize = this.cell * boardSize;
    this.canvas.style.width = this.cssSize + 'px';
    this.canvas.style.height = this.cssSize + 'px';
    this.canvas.width = Math.round(this.cssSize * this.dpr);
    this.canvas.height = Math.round(this.cssSize * this.dpr);
  }

  /** Новый уровень: сбросить эффекты и собрать поле из плиток. */
  reset(boardSize: number, now: number, game?: Game, intro = true): void {
    this.size = boardSize;
    const n = boardSize * boardSize;
    this.revealAt = new Float64Array(n).fill(-1e9);
    this.closeAt = new Float64Array(n).fill(-1e9);
    this.flipAt = new Float64Array(n).fill(-1e9);
    this.rings = [];
    this.particles = [];
    this.numberPulses = [];
    this.deathAt = null;
    this.winAt = null;
    this.scorches = [];
    this.cracks = [];
    this.fogBlobs = [];
    this.eclipseEndAt = -1e9;
    this.slowEndAt = -1e9;
    this.introAt = intro ? now : -1e9;
    this.layerSig = '';
    this.flow = new Float32Array(0);
    this.accAt = 0;
    this.fullUntil = now + (intro ? config.anim.boardIntroMs + 100 : 0);
    this.portalColor.clear();
    if (game) {
      const h = game.headIndex;
      let k = 0;
      game.board.cells.forEach((c, i) => {
        if (c.open && !isSolid(c)) this.revealAt[i] = now + (intro ? config.anim.boardIntroMs : 0) + chebyshev(game.board, i, h) * config.anim.cascadeStepMs;
        if (c.terrain === 'portal' && i < c.pair) {
          const col = k++ % 2 === 0 ? FX.portalA : FX.portalB;
          this.portalColor.set(i, col);
          this.portalColor.set(c.pair, col);
        }
      });
    }
  }

  /** Клетка под точкой; clamp — прижать к краю поля вместо null. */
  cellAt(px: number, py: number, clamp = false): Pt | null {
    let x = Math.floor(px / this.cell);
    let y = Math.floor(py / this.cell);
    if (clamp) {
      x = Math.max(0, Math.min(this.size - 1, x));
      y = Math.max(0, Math.min(this.size - 1, y));
    }
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return null;
    return { x, y };
  }

  private center(i: number): { x: number; y: number } {
    return { x: ((i % this.size) + 0.5) * this.cell, y: (Math.floor(i / this.size) + 0.5) * this.cell };
  }

  setEmotion(e: 'normal' | 'happy' | 'scared' | 'hurt', now: number, ms: number): void {
    this.emotion = e;
    this.emotionUntil = now + ms;
  }

  /** До этого момента змейка мигает (удар без смерти на обучающих уровнях). */
  blinkUntil = 0;

  punch(now: number, mag: number): void {
    this.punchAt = now;
    this.punchMag = mag;
  }

  /** Встряска поля извне (обучение). */
  shakeFor(now: number, dur: number, mag: number): void {
    this.shake(now, dur, mag);
  }

  /** Одиночный импульс-кольцо от открытой цифры на 8 соседних клеток. */
  numberPulse(cell: number, now: number, slow = false): void {
    if (cell < 0 || cell >= this.size * this.size) return;
    this.numberPulses.push({ cell, t0: now, dur: slow ? 950 : 560 });
  }

  burstAt(i: number, now: number, color: string, n: number): void {
    const p = this.center(i);
    this.burst(p.x, p.y, now, color, n);
  }

  get oceanPal(): boolean {
    return this.pal.id === 'ocean';
  }

  // ---------------- события ----------------

  handle(events: GameEvent[], now: number, game: Game, rs: RenderSettings): void {
    const c = this.cell;
    for (const e of events) {
      switch (e.type) {
        case 'cellOpened': {
          const openAt = Math.max(now, this.revealAt[e.i] > now ? this.revealAt[e.i] : now) + e.dist * config.anim.cascadeStepMs;
          this.revealAt[e.i] = openAt;
          if (e.by === 'head' && game.board.cells[e.i].number > 0) {
            const slow = !this.firstNumberPulsed;
            this.firstNumberPulsed = true;
            this.numberPulse(e.i, openAt, slow);
          }
          break;
        }
        case 'cellClosed':
          this.closeAt[e.i] = now;
          this.revealAt[e.i] = -1e9;
          break;
        case 'numberChanged':
          this.flipAt[e.i] = now + (game.dice?.face === 'quake' ? Math.random() * 150 : 60);
          break;
        case 'bubblePop': {
          const p = this.center(e.i);
          this.rings.push({ ...p, t0: now, dur: 380, color: LANG.safe2, from: c * 0.6, to: c * 1.4, width: 3 });
          this.burst(p.x, p.y, now, LANG.safe2, 12);
          break;
        }
        case 'bubbleGained':
          this.setEmotion('happy', now, 700);
          break;
        case 'fryPop':
          this.burstAt(e.i, now, LANG.safe, 10);
          break;
        case 'eelStrike':
          this.ocean.bolt(e.cells, now);
          if (!rs.reduceMotion) this.flash(now, 'rgba(255,240,150,0.25)');
          break;
        case 'puffUp':
          if (!rs.reduceMotion) this.shake(now, 220, c * 0.12);
          break;
        case 'tentacleStrike':
          if (!rs.reduceMotion) this.shake(now, 260, c * 0.18);
          for (const i of e.cells) this.burstAt(i, now, '#8E3A5A', 4);
          break;
        case 'plankton': {
          const p = this.center(e.i);
          this.sparkles(p.x, p.y, now, LANG.goal, 14);
          this.setEmotion('happy', now, 650);
          this.punch(now, 0.03);
          break;
        }
        case 'bump':
          this.setEmotion('hurt', now, 1e9);
          if (!rs.reduceMotion) {
            this.shake(now, 300, e.cause === 'mine' ? 10 : 5);
            if (e.cause === 'mine') this.flash(now, 'rgba(255,107,94,0.3)');
          }
          break;
        case 'start':
          if (this.emotion === 'hurt') this.emotion = 'normal';
          break;
        case 'areaDefused': {
          if (this.oceanPal) this.setEmotion('happy', now, 1200);
          for (const i of e.cells) {
            const p = this.center(i);
            this.rings.push({ ...p, t0: now, dur: config.anim.defuseMs, color: '#ffffff', from: c * 0.3, to: c * 1.8, width: 3 });
            this.rings.push({ ...p, t0: now + 60, dur: config.anim.defuseMs, color: this.skin.head, from: c * 0.2, to: c * 1.3, width: 2 });
          }
          for (const m of e.mines) {
            const p = this.center(m);
            this.burst(p.x, p.y, now, FX.flag, 14);
          }
          if (e.mines.length && !rs.reduceMotion) this.flash(now, 'rgba(255,255,255,0.18)');
          break;
        }
        case 'shieldUsed': {
          const p = this.center(e.i);
          this.rings.push({ ...p, t0: now, dur: 500, color: FX.shield, from: c * 0.4, to: c * 2.2, width: 4 });
          this.burst(p.x, p.y, now, FX.shield, 16);
          break;
        }
        case 'mineExploded': {
          const p = this.center(e.i);
          this.burst(p.x, p.y, now, FX.mine, 12);
          break;
        }
        case 'melt': {
          const t = game.snake.segs[game.snake.segs.length - 1];
          if (t) {
            const p = { x: (t.x + 0.5) * c, y: (t.y + 0.5) * c };
            for (let k = 0; k < 6; k++) {
              this.particles.push({
                x: p.x, y: p.y, vx: (Math.random() - 0.5) * c, vy: c * (0.5 + Math.random()), t0: now, dur: 600,
                color: this.skin.body, size: c * 0.12, round: true,
              });
            }
          }
          break;
        }
        case 'diceFace': {
          const h = this.center(game.headIndex);
          if (e.face === 'quake') this.makeCracks(game);
          if (e.face === 'xray') {
            this.xrayAt = now;
            this.rings.push({ ...h, t0: now, dur: 600, color: FX.xray, from: c * 0.3, to: c * 3, width: 3 });
            this.rings.push({ ...h, t0: now + 120, dur: 600, color: FX.xray, from: c * 0.3, to: c * 2.4, width: 2 });
          }
          if (e.face === 'shield') {
            this.rings.push({ ...h, t0: now, dur: 700, color: FX.shield, from: c * 2.5, to: c * 0.5, width: 4 });
            this.rings.push({ ...h, t0: now + 200, dur: 500, color: '#fff', from: c * 0.4, to: c * 1.2, width: 2 });
            this.sparkles(h.x, h.y, now, FX.shield, 18);
          }
          if (e.face === 'star') this.starAt = now;
          break;
        }
        case 'reversed': {
          const h = this.center(game.headIndex);
          this.rings.push({ ...h, t0: now, dur: 500, color: '#fff', from: c * 0.3, to: c * 1.6, width: 3 });
          break;
        }
        case 'fruitSpawn': {
          const p = this.center(e.i);
          this.rings.push({ ...p, t0: now, dur: 700, color: '#7FD4FF', from: c * 2, to: c * 0.4, width: 3 });
          this.sparkles(p.x, p.y, now, '#7FD4FF', 10);
          break;
        }
        case 'fruitEaten': {
          this.slowAt = now;
          const p = this.center(e.i);
          this.burst(p.x, p.y, now, '#7FD4FF', 16);
          this.rings.push({ ...p, t0: now, dur: 900, color: '#7FD4FF', from: c * 0.4, to: this.cssSize, width: 4 });
          break;
        }
        case 'fruitGone': {
          const p = this.center(e.i);
          this.burst(p.x, p.y, now, 'rgba(160,200,230,0.6)', 8);
          break;
        }
        case 'slowEnd':
          this.slowEndAt = now;
          break;
        case 'starStrike': {
          const p = this.center(e.center);
          this.rings.push({ ...p, t0: now, dur: 700, color: FX.gold, from: c * 0.3, to: c * 3, width: 6 });
          this.rings.push({ ...p, t0: now + 80, dur: 600, color: '#fff', from: c * 0.2, to: c * 2, width: 3 });
          this.sparkles(p.x, p.y, now, FX.gold, 40);
          if (!rs.reduceMotion) {
            this.flash(now, 'rgba(255,214,110,0.3)');
            this.shake(now, 250, c * 0.15);
          }
          break;
        }
        case 'eclipseEnd':
          this.eclipseEndAt = now;
          break;
        case 'meteorStrike':
          for (const t of e.targets) {
            const p = this.center(t);
            this.rings.push({ ...p, t0: now, dur: config.anim.meteorImpactMs + 250, color: '#FFB347', from: c * 0.2, to: c * 1.8, width: 5 });
            this.rings.push({ ...p, t0: now + 40, dur: 400, color: '#fff3c4', from: c * 0.1, to: c * 0.9, width: 3 });
            this.burst(p.x, p.y, now, '#FFB347', 10);
            for (let k = 0; k < 12; k++) {
              const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
              const sp = c * (3 + Math.random() * 5);
              this.particles.push({
                x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t0: now, dur: 500 + Math.random() * 400,
                color: Math.random() < 0.5 ? '#FFD27A' : '#FF7A3D', size: c * 0.09, g: c * 22, round: true, glow: true,
              });
            }
            for (let k = 0; k < 5; k++) {
              this.particles.push({
                x: p.x + (Math.random() - 0.5) * c * 0.6, y: p.y, vx: (Math.random() - 0.5) * c * 0.6, vy: -c * (0.6 + Math.random()),
                t0: now + 80, dur: 900 + Math.random() * 500, color: 'rgba(120,120,130,0.5)', size: c * (0.3 + Math.random() * 0.3), round: true,
              });
            }
            this.scorches.push({ i: t, t0: now });
          }
          if (!rs.reduceMotion) {
            this.shake(now, config.anim.meteorImpactMs, c * 0.25);
            this.flash(now, 'rgba(255,170,80,0.25)');
          }
          break;
        case 'quake':
          this.crackFadeAt = now;
          if (!e.ok) break;
          if (!rs.reduceMotion) this.shake(now, config.anim.quakeFlipMs + 200, c * 0.2);
          game.board.cells.forEach((cell, i) => {
            if (cell.open || Math.random() > 0.35) return;
            const p = this.center(i);
            for (let k = 0; k < 2; k++) {
              this.particles.push({
                x: p.x + (Math.random() - 0.5) * c, y: p.y + c * 0.3, vx: (Math.random() - 0.5) * c * 1.2, vy: -c * (0.5 + Math.random() * 1.2),
                t0: now + Math.random() * 200, dur: 700 + Math.random() * 500, color: 'rgba(170,160,140,0.45)', size: c * (0.15 + Math.random() * 0.2), round: true,
              });
            }
          });
          break;
        case 'fog':
          this.makeFog();
          break;
        case 'mole':
          if (e.ok && e.from !== undefined && e.to !== undefined) this.dirtArc(e.from, e.to, now);
          break;
        case 'minerCarry':
          this.dirtArc(e.from, e.to, now);
          break;
        case 'bugBite': {
          const p = this.center(e.i);
          this.burst(p.x, p.y, now, this.skin.body, 10);
          break;
        }
        case 'enemyKilled': {
          const p = this.center(e.i);
          this.burst(p.x, p.y, now, e.kind === 'bug' ? '#C9E265' : '#B08A5A', 16);
          this.rings.push({ ...p, t0: now, dur: 500, color: FX.gold, from: c * 0.3, to: c * 1.6, width: 3 });
          break;
        }
        case 'waypoint': {
          const p = this.center(e.i);
          this.rings.push({ ...p, t0: now, dur: 500, color: FX.gold, from: c * 0.2, to: c * 1.4, width: 3 });
          this.sparkles(p.x, p.y, now, FX.gold, 10);
          break;
        }
        case 'death':
          this.deathAt = now;
          this.deathSegs = game.snake.segs.map((p) => ({ ...p }));
          if (!rs.reduceMotion) {
            this.shake(now, 300, c * 0.2);
            this.flash(now, 'rgba(229,72,77,0.3)');
          }
          break;
        case 'levelComplete':
          this.winAt = now;
          this.confetti(now);
          break;
        case 'fieldCleared':
          this.reset(game.board.size, now, game);
          break;
        default:
          break;
      }
    }
  }

  private burst(x: number, y: number, now: number, color: string, n: number): void {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.4;
      const sp = this.cell * (1.5 + Math.random() * 2.5);
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t0: now, dur: 350 + Math.random() * 250, color, size: this.cell * (0.08 + Math.random() * 0.08) });
    }
  }

  private sparkles(x: number, y: number, now: number, color: string, n: number): void {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const r = this.cell * (0.3 + Math.random() * 1.6);
      this.particles.push({
        x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: 0, vy: -this.cell * (0.4 + Math.random()),
        t0: now + Math.random() * 300, dur: 500 + Math.random() * 400, color: Math.random() < 0.4 ? '#fff' : color,
        size: this.cell * (0.07 + Math.random() * 0.07), round: true, glow: true,
      });
    }
  }

  private dirtArc(from: number, to: number, now: number): void {
    const c = this.cell;
    const a = this.center(from);
    const t = this.center(to);
    for (let k = 0; k < 10; k++) {
      const dur = 450;
      const g = c * 30;
      const sec = dur / 1000;
      this.particles.push({
        x: a.x, y: a.y, vx: (t.x - a.x) / sec + (Math.random() - 0.5) * c, vy: (t.y - a.y) / sec - (g * sec) / 2,
        t0: now + k * 25, dur, color: k % 2 ? '#8B6A4A' : '#A9845C', size: c * 0.14, g, round: true,
      });
    }
  }

  private confetti(now: number): void {
    const colors = [this.skin.head, FX.flag, FX.xray, FX.shield, '#FF8FA3', '#5B9BF8'];
    for (let k = 0; k < 90; k++) {
      const x = Math.random() * this.cssSize;
      this.particles.push({
        x, y: -10, vx: (Math.random() - 0.5) * this.cell * 2, vy: this.cell * (1 + Math.random() * 4),
        t0: now + Math.random() * 600, dur: 1400 + Math.random() * 600, color: colors[k % colors.length],
        size: this.cell * (0.12 + Math.random() * 0.1), g: this.cell * 6,
      });
    }
  }

  private makeCracks(game: Game): void {
    const c = this.cell;
    const W = this.cssSize;
    this.cracks = [];
    this.crackFadeAt = 1e12;
    const head = this.center(game.headIndex);
    const n = 4 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      let x = Math.random() * W;
      let y = Math.random() * W;
      if (Math.hypot(x - head.x, y - head.y) < c * 3) x = (x + W / 2) % W;
      let ang = Math.random() * Math.PI * 2;
      const pts = [{ x, y }];
      const steps = 8 + Math.floor(Math.random() * 8);
      for (let s = 0; s < steps; s++) {
        ang += (Math.random() - 0.5) * 1.2;
        const len = c * (0.5 + Math.random() * 0.7);
        x += Math.cos(ang) * len;
        y += Math.sin(ang) * len;
        pts.push({ x, y });
      }
      this.cracks.push({ pts });
    }
  }

  private makeFog(): void {
    const c = this.cell;
    this.fogBlobs = [];
    for (let k = 0; k < 14; k++) {
      this.fogBlobs.push({
        x: Math.random() * this.cssSize, y: Math.random() * this.cssSize, r: c * (1.8 + Math.random() * 2.5),
        vx: (Math.random() - 0.5) * c * 0.8, vy: (Math.random() - 0.5) * c * 0.4,
      });
    }
  }

  private shake(now: number, dur: number, mag: number): void {
    this.shakeUntil = Math.max(this.shakeUntil, now + dur);
    this.shakeMag = Math.max(this.shakeMag, mag);
  }

  private flash(now: number, color: string): void {
    this.flashAt = now;
    this.flashColor = color;
  }

  // ---------------- отрисовка ----------------

  draw(game: Game, now: number, rs: RenderSettings, extra: RenderExtras = { hintCell: -1 }): void {
    const ctx = this.ctx;
    const c = this.cell;
    const b = game.board;
    const S = b.size;
    const P = this.pal;
    this.reduceMotion = rs.reduceMotion;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.oceanPal) {
      ctx.clearRect(0, 0, this.cssSize, this.cssSize);
    } else {
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, this.cssSize, this.cssSize);
    }

    let sx = 0;
    let sy = 0;
    const dice = game.dice;
    const playing = game.state === 'playing';
    const warn = (f: string) => !!dice && dice.phase === 'warning' && dice.face === f && playing;
    const quakeWarn = warn('quake');
    if (!rs.reduceMotion) {
      if (now < this.shakeUntil) {
        const k = (this.shakeUntil - now) / 250;
        sx = (Math.random() * 2 - 1) * this.shakeMag * Math.min(1, k);
        sy = (Math.random() * 2 - 1) * this.shakeMag * Math.min(1, k);
      } else this.shakeMag = 0;
      if (quakeWarn) {
        sx += (Math.random() * 2 - 1) * c * 0.06;
        sy += (Math.random() * 2 - 1) * c * 0.06;
      }
    }
    ctx.save();
    ctx.translate(sx, sy);
    {
      const pp = (now - this.punchAt) / 260;
      if (pp >= 0 && pp < 1 && !rs.reduceMotion) {
        const k = 1 + this.punchMag * Math.sin(pp * Math.PI);
        const h = this.cssSize / 2;
        ctx.translate(h, h);
        ctx.scale(k, k);
        ctx.translate(-h, -h);
      }
    }
    if (now > this.emotionUntil && this.emotion !== 'hurt') this.emotion = 'normal';

    const occ = game.occupancy();
    const gap = rs.showGrid ? Math.max(1, Math.round(c * 0.04)) : 0;
    const radius = c * 0.14;
    const numFont = `700 ${Math.round(c * 0.6)}px "Segoe UI", system-ui, -apple-system, sans-serif`;
    const head = game.headIndex;
    const introP = clamp01((now - this.introAt) / config.anim.boardIntroMs);
    // Поле — одна готовая картинка: перерисовывается только когда что-то изменилось
    // или идёт анимация плиток. Иначе в кадре одно копирование вместо сотен плиток.
    // Ключ вида каждой клетки: перерисовываются только клетки, у которых он изменился или идёт анимация.
    const n = S * S;
    if (this.cellKeys.length !== n) this.cellKeys = new Int32Array(n).fill(-1);
    const sig = `${gap}|${c}|${this.dpr}|${P.id}|${rs.showGrid}`;
    const lw = Math.round(this.cssSize * this.dpr);
    const full = !this.layer || this.layer.width !== lw || sig !== this.layerSig || b !== this.layerBoard || introP < 1 || quakeWarn || this.fullUntil > now;
    const dirty: number[] = [];
    for (let i = 0; i < n; i++) {
      const cell = b.cells[i];
      let key = 0;
      if (!isSolid(cell)) {
        const showOpen = cell.open && now >= this.revealAt[i];
        const liar = game.liars.get(i);
        const num = liar ?? cell.number;
        let vis = showOpen && num > 0 && !occ.has(i) && !game.fogOn;
        // Туман: цифра полностью видна в радиусе 2, на расстоянии 3 — наполовину, дальше скрыта.
        const fogD = cell.terrain === 'fog' ? chebyshev(b, i, head) : 0;
        if (vis && fogD > 3) vis = false;
        key = (showOpen ? 1 : 0) | (cell.flag && !cell.open && !game.eclipseOn ? 2 : 0) | (vis ? 4 : 0) | (num << 3) | (liar !== undefined ? 128 : 0) | (fogD === 3 ? 256 : 0);
        // Анимация плитки ещё идёт (+ один кадр после, чтобы дорисовать итог).
        const anim = now < this.revealAt[i] + config.anim.openMs + 40 && this.revealAt[i] > 0 || now < this.closeAt[i] + 240 || now < this.flipAt[i] + 390;
        if (anim) key = -2 - (i & 0xffff);
      }
      if (full || key !== this.cellKeys[i] || key < -1) dirty.push(i);
      this.cellKeys[i] = key;
    }
    if (full || dirty.length) {
      if (!this.layer || this.layer.width !== lw) {
        this.layer = document.createElement('canvas');
        this.layer.width = lw;
        this.layer.height = lw;
      }
      this.layerSig = sig;
      this.layerBoard = b;
      const lctx = this.layer.getContext('2d')!;
      lctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const saved = this.ctx;
      this.ctx = lctx;
      try {
        this.drawTiles(lctx, game, now, rs, { S, c, gap, radius, numFont, head, introP, quakeWarn, occ }, full ? null : dirty);
      } finally {
        this.ctx = saved;
      }
    }
    ctx.drawImage(this.layer!, 0, 0, this.cssSize, this.cssSize);
    // Порталы вращаются — их рисуем поверх в каждом кадре.
    for (let i = 0; i < S * S; i++) {
      const cell = b.cells[i];
      if (cell.terrain !== 'portal') continue;
      this.portal((i % S) * c, Math.floor(i / S) * c, c, this.portalColor.get(i) ?? FX.portalA, now);
    }
    if (this.edgeWindows) this.drawEdgeWindows(game, occ);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Воронки.
    this.scorches = this.scorches.filter((s) => now - s.t0 < 3000);
    for (const s of this.scorches) {
      const a = 1 - (now - s.t0) / 3000;
      const p = this.center(s.i);
      const heat = clamp01(1 - (now - s.t0) / 1500);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, c * 0.8);
      g.addColorStop(0, `rgba(255,${120 + 100 * heat},60,${0.55 * heat})`);
      g.addColorStop(0.35, `rgba(${40 + 140 * heat},${25 + 40 * heat},15,${0.8 * a})`);
      g.addColorStop(0.7, `rgba(70,40,25,${0.45 * a})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x - c, p.y - c, c * 2, c * 2);
    }

    // Трещины.
    if (this.cracks.length) {
      let prog = 1;
      let alpha = 1;
      if (quakeWarn) prog = clamp01(1 - dice!.timer / config.dice.warningMs) * 1.15;
      else {
        alpha = clamp01(1 - (now - this.crackFadeAt) / 800);
        if (alpha <= 0) this.cracks = [];
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const cr of this.cracks) {
        const n = Math.max(1, Math.floor(cr.pts.length * Math.min(1, prog)));
        for (const [w, col] of [[c * 0.16, `rgba(0,0,0,${0.7 * alpha})`], [c * 0.05, `rgba(255,180,120,${0.35 * alpha})`]] as const) {
          ctx.strokeStyle = col;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.moveTo(cr.pts[0].x, cr.pts[0].y);
          for (let k = 1; k <= n && k < cr.pts.length; k++) ctx.lineTo(cr.pts[k].x, cr.pts[k].y);
          ctx.stroke();
        }
      }
    }

    // Туман события.
    if (game.fogOn && this.fogBlobs.length) {
      const t = now / 1000;
      ctx.fillStyle = 'rgba(150,158,175,0.12)';
      ctx.fillRect(0, 0, this.cssSize, this.cssSize);
      for (const f of this.fogBlobs) {
        const W = this.cssSize + f.r * 2;
        const x = ((((f.x + f.vx * t) % W) + W) % W) - f.r;
        const y = ((((f.y + f.vy * t) % W) + W) % W) - f.r;
        const g = ctx.createRadialGradient(x, y, 0, x, y, f.r);
        g.addColorStop(0, 'rgba(190,196,210,0.4)');
        g.addColorStop(1, 'rgba(190,196,210,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - f.r, y - f.r, f.r * 2, f.r * 2);
      }
    }

    // Замедление: поле слегка синеет.
    {
      const inA = clamp01((now - this.slowAt) / 400);
      const outA = clamp01((now - this.slowEndAt) / 400);
      const a = game.slowOn ? inA : this.slowEndAt > this.slowAt ? 1 - outA : 0;
      if (a > 0) {
        ctx.fillStyle = `rgba(60,140,255,${0.12 * a})`;
        ctx.fillRect(0, 0, this.cssSize, this.cssSize);
      }
    }

    // Рентген: квадрат 5×5 вокруг головы, через края.
    if (game.xrayOn && playing) {
      const r = config.dice.xrayRadius;
      const fade = dice ? Math.min(1, dice.timer / 400) : 1;
      for (const i of square(b, head, r)) {
        const x = (i % S) * c;
        const y = Math.floor(i / S) * c;
        ctx.fillStyle = rgba(FX.xray, 0.13 * fade);
        ctx.fillRect(x, y, c, c);
        if (b.cells[i].mine && !b.cells[i].open) this.mineIcon(x, y, c, FX.xray, 0.75 * fade);
      }
      const hx = (head % S) * c + c / 2;
      const hy = Math.floor(head / S) * c + c / 2;
      const scan = ((now - this.xrayAt) / 900) % 1;
      ctx.fillStyle = rgba('#C8F0FF', 0.7 * fade);
      ctx.fillRect(hx - (r + 0.5) * c, hy - (r + 0.5) * c + scan * (2 * r + 1) * c, (2 * r + 1) * c, 2);
    }

    // Мины в конце.
    if (game.state === 'gameOver' && this.deathAt !== null) {
      const p = clamp01((now - this.deathAt) / 400);
      for (let i = 0; i < S * S; i++) if (b.cells[i].mine) this.mineIcon((i % S) * c, Math.floor(i / S) * c, c, FX.mine, p * 0.9);
      if (game.deathCell >= 0) {
        const x = (game.deathCell % S) * c;
        const y = Math.floor(game.deathCell / S) * c;
        ctx.strokeStyle = FX.mine;
        ctx.lineWidth = Math.max(2, c * 0.1);
        this.roundRect(x + 2, y + 2, c - 4, c - 4, radius);
        ctx.stroke();
        if (game.deathCause === 'mine') this.mineIcon(x, y, c, '#fff', 1);
      }
    }
    if (game.state === 'levelComplete' && this.winAt !== null) {
      const mines: number[] = [];
      for (let i = 0; i < S * S; i++) if (b.cells[i].mine) mines.push(i);
      const per = config.anim.winRevealMs / Math.max(1, mines.length);
      mines.forEach((i, k) => {
        const t = now - this.winAt! - k * per;
        const a = t < 0 ? 0.9 : clamp01(1 - t / 300) * 0.9;
        if (a > 0) this.mineIcon((i % S) * c, Math.floor(i / S) * c, c, FX.mine, a);
      });
    }

    this.drawTrail(game, now);
    if (game.def?.ghost && (game.state === 'ready' || playing)) this.drawGhost(game, now);
    this.drawEnemies(game, now);
    if (!this.ocean.tut?.hideSnake) {
      // Удар на уровнях-обучалках: змейка мигает (3 вспышки за 0,9 с).
      const blink = now < this.blinkUntil && Math.floor((this.blinkUntil - now) / 150) % 2 === 1;
      if (blink) ctx.globalAlpha = 0.25;
      if (game.stalled && game.stallTarget >= 0 && game.state === 'playing') this.drawPress(game, now);
      this.drawSnake(game, now);
      ctx.globalAlpha = 1;
      if (game.senseOn && (game.state === 'playing' || game.state === 'ready')) this.drawSense(game, now);
    }
    if (warn('reverse')) this.reverseArrows(game, now);

    // ---------- Свечение (15.18): тьма поверх сцены, свет вырезает мягкие круги ----------
    this.drawLighting(game, now);
    // Декор мира (факелы, светлячки, медузы, звезда, лава) — сами источники света, всегда яркие.
    this.drawWorldDecor(game, now);
    if (this.oceanPal) {
      const v = this.vis;
      const headPx = v ? { x: ((((v.x % S) + S) % S) + 0.5) * c, y: ((((v.y % S) + S) % S) + 0.5) * c } : null;
      this.ocean.draw(ctx, c, game, now, this.lightTime(game), this.ocean.tut?.hideSnake ? null : headPx, rs.reduceMotion);
    }
    this.drawNumberPulses(game, now);
    if ((this.startArrows || game.state === 'ready' || (game.state === 'paused' && game.tickCount === 0)) && !this.ocean.tut?.hideSnake) {
      this.drawStartArrows(game, now);
    }
    // Всегда в полную яркость: флажки, рамки почти окружённых областей, фрукт, точки и выход.
    if (!game.eclipseOn) {
      for (let i = 0; i < S * S; i++) {
        const cl = b.cells[i];
        if (cl.flag && !cl.open) this.flagIcon((i % S) * c, Math.floor(i / S) * c, c);
      }
    }
    // Точки маршрута и выход (планктон-магнит: притягивается к голове в радиусе 2 клеток).
    const hx = this.vis ? this.vis.x : game.snake.head.x;
    const hy = this.vis ? this.vis.y : game.snake.head.y;
    for (const w of game.waypoints) {
      const p = this.center(w);
      const wx = w % S;
      const wy = Math.floor(w / S);
      const dx = wrapDelta(hx - wx, S);
      const dy = wrapDelta(hy - wy, S);
      const dist = Math.hypot(dx, dy);
      const magnet = dist > 0.05 && Math.max(Math.abs(dx), Math.abs(dy)) <= 2.15;
      const pull = magnet ? clamp01(1 - (dist - 0.4) / 2.0) : 0;
      const ux = magnet ? dx / dist : 0;
      const uy = magnet ? dy / dist : 0;
      const mx = magnet ? p.x + ux * c * (0.28 * pull + (this.reduceMotion ? 0 : 0.05 * Math.sin(now / 140))) : p.x;
      const my = magnet ? p.y + uy * c * (0.28 * pull + (this.reduceMotion ? 0 : 0.05 * Math.sin(now / 140))) : p.y;
      const pulse = 0.6 + 0.4 * Math.sin(now / 200 + w);
      // Планктон (16.8): золотой, вокруг крутятся 3 искорки (при магните — тянутся потоком к голове).
      if (this.oceanPal) {
        if (magnet) {
          ctx.strokeStyle = rgba(LANG.goal, 0.24 * pull);
          ctx.lineWidth = Math.max(1, c * 0.04);
          ctx.beginPath();
          ctx.arc(p.x, p.y, c * 0.14, 0, Math.PI * 2);
          ctx.stroke();
          for (let k = 0; k < 3; k++) {
            const phase = this.reduceMotion ? (k + 0.5) / 3 : ((now / 420 + k / 3) % 1);
            const stream = c * (0.14 + phase * 0.78 * pull);
            const perp = Math.sin(phase * Math.PI * 2 + k) * c * 0.07 * (1 - phase);
            ctx.fillStyle = rgba(LANG.goal, 0.9 * (1 - phase * 0.65));
            ctx.beginPath();
            ctx.arc(mx + ux * stream - uy * perp, my + uy * stream + ux * perp, c * (0.055 - 0.02 * phase), 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.fillStyle = rgba(LANG.goal, 0.9);
          for (let k = 0; k < 3; k++) {
            const a = now / 400 + (k * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.arc(mx + Math.cos(a) * c * 0.34, my + Math.sin(a) * c * 0.34, c * 0.05, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.save();
      ctx.shadowColor = FX.gold;
      ctx.shadowBlur = c * 0.6 * pulse;
      ctx.fillStyle = FX.gold;
      ctx.beginPath();
      ctx.arc(mx, my, c * 0.16 * (0.9 + 0.2 * pulse), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (game.exit >= 0) this.exitIcon(game.exit, now);

    // Подсказки окружения: области, которым не хватает одной клетки границы.
    if (game.state === 'playing' || game.state === 'ready') {
      const pulse = 0.35 + 0.35 * Math.sin(now / 160);
      ctx.strokeStyle = rgba(this.skin.head, pulse);
      ctx.lineWidth = Math.max(1.5, c * 0.06);
      if (this.areasTick !== game.tickCount || this.areasBoard !== b) {
        this.areasCache = closedAreas(b, occ);
        this.areasTick = game.tickCount;
        this.areasBoard = b;
      }
      for (const a of this.areasCache) {
        if (a.missing !== 1 || a.bySnake === 0) continue;
        for (const i of a.cells) {
          const x = (i % S) * c;
          const y = Math.floor(i / S) * c;
          this.roundRect(x + gap + 1.5, y + gap + 1.5, c - gap * 2 - 3, c - gap * 2 - 3, radius);
          ctx.stroke();
        }
      }
      // Обучение: подсвеченные мины и безопасная клетка (в океане фугу рисует OceanPainter).
      for (const m of this.oceanPal ? [] : game.highlights) {
        if (b.cells[m].open) continue;
        const x = (m % S) * c;
        const y = Math.floor(m / S) * c;
        ctx.strokeStyle = rgba(FX.mine, 0.5 + 0.4 * Math.sin(now / 180));
        ctx.lineWidth = Math.max(2, c * 0.08);
        this.roundRect(x + 2, y + 2, c - 4, c - 4, radius);
        ctx.stroke();
        this.mineIcon(x, y, c, FX.mine, 0.35);
      }
      if (extra.hintCell >= 0 && !b.cells[extra.hintCell].open) {
        const p = this.center(extra.hintCell);
        const k = 0.5 + 0.5 * Math.sin(now / 150);
        ctx.strokeStyle = rgba(FX.xray, 0.5 + 0.5 * k);
        ctx.lineWidth = Math.max(2, c * 0.09);
        ctx.beginPath();
        ctx.arc(p.x, p.y, c * (0.36 + 0.08 * k), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (game.fruit >= 0) this.fruitIcon(game, now);

    // Метки метеоров и падение.
    if (warn('meteor')) this.meteorMarks(game, now);
    // Падающая звезда: золотая метка и звезда со стороны.
    if (dice && dice.face === 'star' && dice.phase === 'warning' && dice.targets.length && playing) this.starMark(game, dice.targets[0], dice.timer - game.tickProgress * game.tickMs, now);

    // Затмение.
    this.drawEclipse(game, now);

    // Кольца и частицы.
    this.rings = this.rings.filter((r) => now - r.t0 < r.dur);
    for (const r of this.rings) {
      const p = (now - r.t0) / r.dur;
      if (p < 0) continue;
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.arc(r.x, r.y, lerp(r.from, r.to, 1 - (1 - p) * (1 - p)), 0, Math.PI * 2);
      ctx.stroke();
    }
    this.particles = this.particles.filter((q) => now - q.t0 < q.dur);
    for (const q of this.particles) {
      const p = (now - q.t0) / q.dur;
      if (p < 0) continue;
      const t = (now - q.t0) / 1000;
      const px = q.x + q.vx * t;
      const py = q.y + q.vy * t + 0.5 * (q.g ?? 0) * t * t;
      ctx.globalAlpha = 1 - p * p;
      ctx.fillStyle = q.color;
      if (q.glow) {
        ctx.shadowColor = q.color;
        ctx.shadowBlur = q.size * 3;
      }
      if (q.round) {
        ctx.beginPath();
        ctx.arc(px, py, q.size / 2, 0, Math.PI * 2);
        ctx.fill();
      } else ctx.fillRect(px - q.size / 2, py - q.size / 2, q.size, q.size);
      if (q.glow) ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    if (this.edgeWindows) this.fadeCanvasEdges();

    if (!rs.reduceMotion) {
      const fp = (now - this.flashAt) / 220;
      if (fp >= 0 && fp < 1) {
        ctx.globalAlpha = 1 - fp;
        ctx.fillStyle = this.flashColor;
        ctx.fillRect(0, 0, this.cssSize, this.cssSize);
        ctx.globalAlpha = 1;
      }
    }
  }


  /** Плитки поля с цифрами и флажками (рисуются в картинку-слой). */
  private drawTiles(
    ctx: CanvasRenderingContext2D,
    game: Game,
    now: number,
    rs: RenderSettings,
    o: { S: number; c: number; gap: number; radius: number; numFont: string; head: number; introP: number; quakeWarn: boolean; occ: Set<number> },
    only: number[] | null,
  ): void {
    const { S, c, gap, radius, numFont, head, introP, quakeWarn, occ } = o;
    const b = game.board;
    const P = this.pal;
    const dice = game.dice;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!only) ctx.clearRect(0, 0, S * c, S * c);
    const list = only ?? Array.from({ length: S * S }, (_, k) => k);
    for (const i of list) {
      const cell = b.cells[i];
      const x = (i % S) * c;
      const y = Math.floor(i / S) * c;
      if (only) ctx.clearRect(x, y, c, c);
      // Поле собирается из плиток.
      let tileScale = 1;
      if (introP < 1 && !rs.reduceMotion) {
        const d = Math.hypot((i % S) - S / 2, Math.floor(i / S) - S / 2) / S;
        const p = clamp01((now - this.introAt - d * config.anim.boardIntroMs * 0.6) / (config.anim.boardIntroMs * 0.5));
        if (p <= 0) continue;
        tileScale = 0.4 + 0.6 * (1 - Math.pow(1 - p, 3));
        ctx.globalAlpha = p;
      }
      if (cell.terrain === 'wall') {
        this.wallTile(x, y, c, gap, radius, tileScale, i);
        ctx.globalAlpha = 1;
        continue;
      }
      if (cell.terrain === 'portal') {
        this.openTile(x, y, c, gap);
        ctx.globalAlpha = 1;
        continue;
      }
      const ra = this.revealAt[i];
      const showOpen = cell.open && now >= ra;
      if (!showOpen) {
        const cp = clamp01((now - this.closeAt[i]) / 200);
        let scale = cp < 1 ? 0.6 + 0.4 * cp : 1;
        scale *= tileScale;
        if (cp < 1) this.openTile(x, y, c, gap);
        let jx = 0;
        let jy = 0;
        if (quakeWarn && !rs.reduceMotion) {
          const amp = c * 0.05 * (1 - dice!.timer / config.dice.warningMs + 0.3);
          jx = Math.sin(now / 35 + i * 1.7) * amp;
          jy = Math.cos(now / 41 + i * 2.3) * amp;
          this.openTile(x, y, c, gap);
        }
        this.closedTile(x + jx, y + jy, c, gap, radius, scale, ctx.globalAlpha, this.oceanPal && cell.terrain === 'floor' ? 'sand' + ((i * 7 + (i >> 3)) % 3) : cell.terrain);
        if (cell.flag && !game.eclipseOn) this.flagIcon(x + jx, y + jy, c);
        ctx.globalAlpha = 1;
        continue;
      }
      this.openTile(x, y, c, gap, cell.terrain);
      const p = (now - ra) / config.anim.openMs;
      if (p < 1) this.closedTile(x, y, c, gap, radius, 1 - 0.35 * p, 1 - p, this.oceanPal && cell.terrain === 'floor' ? 'sand' + ((i * 7 + (i >> 3)) % 3) : cell.terrain);
      // Цифры: скрыты под телом, в тумане события, в клетках тумана вдали от головы.
      let number = cell.number;
      const liar = game.liars.get(i);
      if (liar !== undefined) number = liar;
      if (game.def?.proto === 'B') {
        // Горячо-холодно: 0 — без цвета, 1 — светло-жёлтая, 2 — оранжевая, 3+ — тёмно-красная (разная яркость).
        if (number > 0) {
          const k = Math.min(3, number);
          ctx.fillStyle = HEAT[k];
          this.roundRect(x + gap + c * 0.06, y + gap + c * 0.06, c - gap * 2 - c * 0.12, c - gap * 2 - c * 0.12, radius);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        continue;
      }
      let visible = number > 0 && !occ.has(i) && !game.fogOn;
      const fogD = cell.terrain === 'fog' ? chebyshev(b, i, head) : 0;
      if (visible && fogD > 3) visible = false;
      if (visible) {
        const fp = (now - this.flipAt[i]) / 350;
        let sy2 = 1;
        if (fp >= 0 && fp < 1) sy2 = Math.abs(Math.cos(fp * Math.PI));
        ctx.save();
        ctx.translate(x + c / 2, y + c / 2 + c * 0.03);
        ctx.scale(tileScale, Math.max(0.05, sy2) * tileScale);
        ctx.fillStyle = P.numbers[number];
        if (fogD === 3) ctx.globalAlpha *= 0.45;
        ctx.font = numFont;
        ctx.fillText(String(number), 0, 0);
        ctx.restore();
        if (liar !== undefined) this.crackMark(x, y, c);
      }
      ctx.globalAlpha = 1;
    }
  }


  // ---------------- Свечение (15.18) ----------------

  private lightCanvas: HTMLCanvasElement | null = null;
  private glowCanvas: HTMLCanvasElement | null = null;

  /** Время для плавных источников света: игровые часы + доля текущего тика. */
  private lightTime(game: Game): number {
    return game.clock + (game.state === 'playing' ? game.tickProgress * game.tickMs : 0);
  }

  /** Источники света: {x, y (клетки), радиус (клетки), сила 0..1, цвет}. */
  private collectLights(game: Game, now: number): { x: number; y: number; r: number; i: number; col: string }[] {
    const L: { x: number; y: number; r: number; i: number; col: string }[] = [];
    const st = game.light;
    const S = this.size;
    const b = game.board;
    const col = this.pal.light;
    const t = this.lightTime(game);
    const h = this.vis ?? game.snake.head;
    const tutorial = game.def?.world === 0;
    // Змейка светит всегда (минимум 1,5 клетки); в Цифровом — 3,5 и тело слегка светит.
    // Радиус — где свет уже сошёл на нет; при мягком затухании видимое пятно ≈ 3,5 клетки.
    const snakeR = tutorial ? 6 : st.world === 1 ? 5 : st.world === 3 ? 3.2 : 2.2;
    L.push({ x: h.x, y: h.y, r: snakeR, i: 1, col });
    if (st.world === 1 || tutorial) {
      game.snake.segs.forEach((sg, k) => {
        if (k > 0) L.push({ x: sg.x, y: sg.y, r: 2, i: 0.3, col });
      });
    }
    if (st.world === 2) {
      for (const tr of st.torches) {
        if (game.clock < tr.outUntil) continue;
        const fl = 0.88 + 0.12 * Math.sin(now / 90 + tr.wall) * Math.sin(now / 37 + tr.wall * 3);
        L.push({ x: tr.wall % S, y: Math.floor(tr.wall / S), r: 3.3 * fl, i: 1, col: '#FFB547' });
      }
    }
    if (st.world === 3) {
      for (const f of st.fireflies) {
        const pos = this.fireflyPos(game, f, now);
        // В полёте свет слабеет плавно (синус от доли перелёта) — без скачков на взлёте и посадке.
        const dip = Math.sin(clamp01(pos.p) * Math.PI);
        const flick = 0.85 + 0.15 * Math.sin(now / 300 + f.home);
        L.push({ x: pos.x, y: pos.y, r: 2 - 0.6 * dip, i: 0.85 * flick * (1 - 0.45 * dip), col: '#D6F562' });
      }
    }
    if (st.world === 4) {
      st.jelly.forEach((_, k) => {
        const jp = jellyPos(st, k, t, S);
        L.push({ x: jp.x, y: jp.y, r: 2.8, i: 0.95, col: '#5CC8F0' });
      });
    }
    if (st.world === 5) {
      const sp = starPos(t, S);
      L.push({ x: sp.x, y: sp.y, r: S * 1.05, i: 1, col: '#C08BFF' });
    }
    if (st.world === 6) {
      for (const e of st.lava) {
        const i = e >> 1;
        const x = i % S + ((e & 1) === 0 ? 0.5 : 0);
        const y = Math.floor(i / S) + ((e & 1) === 1 ? 0.5 : 0);
        L.push({ x, y, r: 1.9, i: 0.8, col: '#FF6A3D' });
      }
    }
    // Свет событий: фрукт, выход, точки маршрута, порталы, рентген.
    if (game.fruit >= 0) L.push({ x: game.fruit % S, y: Math.floor(game.fruit / S), r: 1.4, i: 0.8, col: '#7FD4FF' });
    if (game.exit >= 0) L.push({ x: game.exit % S, y: Math.floor(game.exit / S), r: 1.6, i: 0.8, col: FX.gold });
    for (const w of game.waypoints) L.push({ x: w % S, y: Math.floor(w / S), r: 1.3, i: 0.7, col: FX.gold });
    if (game.xrayOn) L.push({ x: h.x, y: h.y, r: 3, i: 0.9, col: FX.xray });
    b.cells.forEach((cl, i) => {
      if (cl.terrain === 'portal') L.push({ x: i % S, y: Math.floor(i / S), r: 1.3, i: 0.6, col: this.portalColor.get(i) ?? FX.portalA });
    });
    return L;
  }

  /** Светлячок: сидит в своей клетке или перелетает (3 с после того, как его вспугнули). */
  private fireflyPos(game: Game, f: { home: number; from: number; scatterAt: number }, now: number): { x: number; y: number; flying: boolean; p: number } {
    const S = this.size;
    const t = this.lightTime(game);
    const p = clamp01((t - f.scatterAt) / LIGHT.scatterMs);
    const hx = (f.home % S) + 0.18 * Math.sin(now / 700 + f.home);
    const hy = Math.floor(f.home / S) + 0.18 * Math.cos(now / 830 + f.home * 1.3);
    if (p >= 1) return { x: hx, y: hy, flying: false, p: 1 };
    const fx = f.from % S;
    const fy = Math.floor(f.from / S);
    const e = p * p * (3 - 2 * p);
    // Дуга вверх при перелёте.
    return { x: fx + (hx - fx) * e, y: fy + (hy - fy) * e - Math.sin(p * Math.PI) * 1.2, flying: true, p };
  }

  /** Тьма и свет: тьма — слой поверх сцены, свет вырезает мягкие круги, затем цветное свечение. */
  private drawLighting(game: Game, now: number): void {
    let dark = this.pal.darkness;
    // Конец уровня и смерть: поле проявляется, чтобы были видны все мины.
    if (game.state === 'levelComplete' && this.winAt !== null) dark *= 1 - clamp01((now - this.winAt) / 700);
    if (game.state === 'gameOver' && this.deathAt !== null) dark *= 1 - 0.75 * clamp01((now - this.deathAt) / 900);
    if (dark <= 0.01) return;
    const S = this.size;
    const PX = 14;
    const W = S * PX;
    if (!this.lightCanvas || this.lightCanvas.width !== W) {
      this.lightCanvas = document.createElement('canvas');
      this.glowCanvas = document.createElement('canvas');
      this.lightCanvas.width = this.lightCanvas.height = W;
      this.glowCanvas!.width = this.glowCanvas!.height = W;
    }
    const lctx = this.lightCanvas.getContext('2d')!;
    const gctx = this.glowCanvas!.getContext('2d')!;
    // Цифровой: свет растекается по сети открытых клеток, а не висит кругом вокруг головы.
    if (game.light.world === 1) {
      this.drawFlowLight(game, now, dark, lctx, gctx, W, PX);
      return;
    }
    const lights = this.collectLights(game, now);
    // Тьма в тон фона мира.
    const tint = mix(this.pal.bg, '#000000', 0.55);
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, W, W);
    lctx.fillStyle = rgba(tint, dark);
    lctx.fillRect(0, 0, W, W);
    lctx.globalCompositeOperation = 'destination-out';
    gctx.globalCompositeOperation = 'source-over';
    gctx.clearRect(0, 0, W, W);
    gctx.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      const x = (l.x + 0.5) * PX;
      const y = (l.y + 0.5) * PX;
      const r = l.r * PX;
      // Плавное затухание (обратный smoothstep по нескольким точкам) — без видимой границы круга.
      const g = lctx.createRadialGradient(x, y, 0, x, y, r);
      const gg = gctx.createRadialGradient(x, y, 0, x, y, r);
      for (const [t, f] of SOFT) {
        g.addColorStop(t, `rgba(0,0,0,${l.i * f})`);
        gg.addColorStop(t, rgba(l.col, 0.2 * l.i * f * f));
      }
      lctx.fillStyle = g;
      lctx.fillRect(x - r, y - r, r * 2, r * 2);
      gctx.fillStyle = gg;
      gctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Свет плавно перетекает: новый кадр света смешивается с прошлым (≈200 мс на смену).
    if (!this.accLight || this.accLight.width !== W) {
      this.accLight = document.createElement('canvas');
      this.accGlow = document.createElement('canvas');
      this.accLight.width = this.accLight.height = W;
      this.accGlow!.width = this.accGlow!.height = W;
      this.accAt = 0;
    }
    const k = this.accAt ? Math.min(1, Math.max(0.05, (now - this.accAt) / 200)) : 1;
    this.accAt = now;
    // Точное смешивание: результат = прошлый × (1 − k) + новый × k (сложение 'lighter'
    // складывает и цвет, и прозрачность). Два буфера на слой — пишем в свободный и меняем местами.
    if (!this.tmpCanvas || this.tmpCanvas.width !== W) {
      this.tmpCanvas = document.createElement('canvas');
      this.tmpCanvas.width = this.tmpCanvas.height = W;
    }
    const blend = (acc: HTMLCanvasElement, src: HTMLCanvasElement): HTMLCanvasElement => {
      const tmp = this.tmpCanvas!;
      const tctx = tmp.getContext('2d')!;
      tctx.globalCompositeOperation = 'source-over';
      tctx.globalAlpha = 1;
      tctx.clearRect(0, 0, W, W);
      if (k < 1) {
        tctx.globalAlpha = 1 - k;
        tctx.drawImage(acc, 0, 0);
        tctx.globalCompositeOperation = 'lighter';
      }
      tctx.globalAlpha = k;
      tctx.drawImage(src, 0, 0);
      tctx.globalAlpha = 1;
      tctx.globalCompositeOperation = 'source-over';
      this.tmpCanvas = acc;
      return tmp;
    };
    this.accLight = blend(this.accLight, this.lightCanvas);
    this.accGlow = blend(this.accGlow!, this.glowCanvas!);
    const ctx = this.ctx;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.accLight, 0, 0, this.cssSize, this.cssSize);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, dark / 0.5);
    ctx.drawImage(this.accGlow!, 0, 0, this.cssSize, this.cssSize);
    ctx.restore();
  }

  private accLight: HTMLCanvasElement | null = null;
  private accGlow: HTMLCanvasElement | null = null;
  private accAt = 0;
  private tmpCanvas: HTMLCanvasElement | null = null;

  /** Освещённость клеток Цифрового мира (плавно догоняет цель). */
  private flow = new Float32Array(0);
  private flowTarget = new Float32Array(0);
  private flowAt = 0;
  private flowCanvas: HTMLCanvasElement | null = null;

  /**
   * Свет Цифрового мира: от головы и тела растекается по открытым клеткам, на каждом шаге слабея.
   * Закрытые клетки на краю открытой зоны подсвечиваются, но свет дальше не пропускают —
   * освещена сама «сеть» открытого поля. Значения плавно догоняют цель: новые клетки
   * разгораются, оставленные позади медленно гаснут.
   */
  private drawFlowLight(game: Game, now: number, dark: number, lctx: CanvasRenderingContext2D, gctx: CanvasRenderingContext2D, W: number, PX: number): void {
    const b = game.board;
    const S = this.size;
    const n = S * S;
    if (this.flow.length !== n) {
      this.flow = new Float32Array(n);
      this.flowTarget = new Float32Array(n);
      this.flowAt = now;
    }
    const tutorial = game.def?.world === 0;
    const step = tutorial ? 0.9 : 0.86;
    const T = this.flowTarget;
    T.fill(0);
    // Источники: голова и тело (голова ярче).
    const queue: number[] = [];
    game.snake.segs.forEach((sg, k) => {
      const i = idx(b, sg.x, sg.y);
      const v = k === 0 ? 1 : Math.max(0.55, 0.85 - k * 0.02);
      if (v > T[i]) {
        T[i] = v;
        queue.push(i);
      }
    });
    // Свет событий тоже растекается: фрукт, выход, точки маршрута.
    for (const i of [game.fruit, game.exit, ...game.waypoints]) {
      if (i >= 0 && T[i] < 0.8) {
        T[i] = 0.8;
        queue.push(i);
      }
    }
    // Растекание по открытым клеткам (приоритет — более яркие; простая очередь с повторной вставкой).
    for (let q = 0; q < queue.length && q < n * 8; q++) {
      const i = queue[q];
      const v = T[i] * step;
      if (v < 0.04) continue;
      for (const nb of neighbors8(b, i)) {
        const c = b.cells[nb];
        const diag = (nb % S !== i % S) && (Math.floor(nb / S) !== Math.floor(i / S));
        const vv = diag ? v * 0.93 : v;
        if (c.open && !isSolid(c)) {
          if (vv > T[nb] + 0.01) {
            T[nb] = vv;
            queue.push(nb);
          }
        } else if (vv * 0.75 > T[nb]) {
          // Закрытая клетка и стена подсвечены с краю, но свет дальше не идёт.
          T[nb] = vv * 0.75;
        }
      }
    }
    // Плавно догоняем цель: разгорается быстрее, гаснет медленнее.
    const dt = Math.min(100, Math.max(0, now - this.flowAt));
    this.flowAt = now;
    const up = Math.min(1, dt / 180);
    const down = Math.min(1, dt / 900);
    const F = this.flow;
    for (let i = 0; i < n; i++) F[i] += (T[i] - F[i]) * (T[i] > F[i] ? up : down);
    // Карта освещённости размером с поле (1 пиксель = клетка), затем мягкое увеличение.
    if (!this.flowCanvas || this.flowCanvas.width !== S) {
      this.flowCanvas = document.createElement('canvas');
      this.flowCanvas.width = this.flowCanvas.height = S;
    }
    const fctx = this.flowCanvas.getContext('2d')!;
    const img = fctx.createImageData(S, S);
    const tint = mix(this.pal.bg, '#000000', 0.55);
    const [tr, tg, tb] = [parseInt(tint.slice(1, 3), 16), parseInt(tint.slice(3, 5), 16), parseInt(tint.slice(5, 7), 16)];
    for (let i = 0; i < n; i++) {
      const l = Math.min(1, F[i]);
      img.data[i * 4] = tr;
      img.data[i * 4 + 1] = tg;
      img.data[i * 4 + 2] = tb;
      img.data[i * 4 + 3] = Math.round(255 * dark * (1 - l * l * (3 - 2 * l)));
    }
    fctx.putImageData(img, 0, 0);
    // Тьма: увеличение с размытием — пятна света текут по полю без ступенек.
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, W, W);
    lctx.imageSmoothingEnabled = true;
    lctx.filter = `blur(${PX * 0.7}px)`;
    // Поля по краям, чтобы размытие не засвечивало кромку.
    lctx.drawImage(this.flowCanvas, -PX * 0.5, -PX * 0.5, W + PX, W + PX);
    lctx.filter = 'none';
    // Цветное свечение — там, где светло.
    for (let i = 0; i < n; i++) {
      const l = Math.min(1, F[i]);
      img.data[i * 4] = 0x3b;
      img.data[i * 4 + 1] = 0xf5;
      img.data[i * 4 + 2] = 0xc9;
      img.data[i * 4 + 3] = Math.round(255 * 0.16 * l * l);
    }
    fctx.putImageData(img, 0, 0);
    gctx.globalCompositeOperation = 'source-over';
    gctx.clearRect(0, 0, W, W);
    gctx.imageSmoothingEnabled = true;
    gctx.filter = `blur(${PX * 0.9}px)`;
    gctx.drawImage(this.flowCanvas, -PX * 0.5, -PX * 0.5, W + PX, W + PX);
    gctx.filter = 'none';
    const ctx = this.ctx;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.lightCanvas!, 0, 0, this.cssSize, this.cssSize);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.glowCanvas!, 0, 0, this.cssSize, this.cssSize);
    ctx.restore();
    void now;
  }

  /** Источники света мира как предметы на поле: всегда яркие. */
  private drawWorldDecor(game: Game, now: number): void {
    const st = game.light;
    const ctx = this.ctx;
    const c = this.cell;
    const S = this.size;
    const b = game.board;
    const t = this.lightTime(game);
    if (st.world === 2) {
      for (const tr of st.torches) {
        const cx = (tr.wall % S + 0.5) * c;
        const cy = (Math.floor(tr.wall / S) + 0.5) * c;
        const out = game.clock < tr.outUntil;
        // Держатель.
        ctx.fillStyle = '#3A2A1C';
        ctx.fillRect(cx - c * 0.06, cy - c * 0.02, c * 0.12, c * 0.32);
        if (out) {
          ctx.fillStyle = 'rgba(90,70,60,0.9)';
          ctx.beginPath();
          ctx.arc(cx, cy - c * 0.04, c * 0.08, 0, Math.PI * 2);
          ctx.fill();
          // Дымок.
          const k = (now / 900) % 1;
          ctx.fillStyle = `rgba(160,150,140,${0.35 * (1 - k)})`;
          ctx.beginPath();
          ctx.arc(cx + Math.sin(now / 300) * c * 0.06, cy - c * (0.15 + 0.3 * k), c * (0.06 + 0.06 * k), 0, Math.PI * 2);
          ctx.fill();
          // Сколько осталось до зажигания — тонкая дуга.
          const left = (tr.outUntil - game.clock) / LIGHT.torchOutMs;
          ctx.strokeStyle = 'rgba(255,181,71,0.6)';
          ctx.lineWidth = Math.max(1, c * 0.04);
          ctx.beginPath();
          ctx.arc(cx, cy, c * 0.36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - left));
          ctx.stroke();
          continue;
        }
        const fl = Math.sin(now / 70 + tr.wall) * 0.15 + Math.sin(now / 43 + tr.wall * 2) * 0.1;
        ctx.save();
        ctx.shadowColor = '#FFB547';
        ctx.shadowBlur = c * 0.6;
        ctx.fillStyle = '#FF8A2A';
        ctx.beginPath();
        ctx.moveTo(cx, cy - c * (0.38 + fl * 0.3));
        ctx.quadraticCurveTo(cx + c * 0.16, cy - c * 0.08, cx, cy + c * 0.02);
        ctx.quadraticCurveTo(cx - c * 0.16, cy - c * 0.08, cx, cy - c * (0.38 + fl * 0.3));
        ctx.fill();
        ctx.fillStyle = '#FFE27A';
        ctx.beginPath();
        ctx.ellipse(cx, cy - c * 0.1, c * 0.06, c * 0.11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    // Лес светлячков: сами светлячки летают на фоне экрана (bg-fx), на поле — только их свет.
    // Подводный: медузы плавают на фоне экрана (bg-fx), на поле — только их свет.
    if (st.world === 5) {
      // Звезда за краем: светящийся край поля в её направлении.
      const sp = starPos(t, S);
      const cx = (S / 2) * c;
      const cy = (S / 2) * c;
      const dx = (sp.x + 0.5) * c - cx;
      const dy = (sp.y + 0.5) * c - cy;
      const k = Math.min((cx - c * 0.3) / Math.max(1e-6, Math.abs(dx)), (cy - c * 0.3) / Math.max(1e-6, Math.abs(dy)));
      const x = cx + dx * k;
      const y = cy + dy * k;
      ctx.save();
      ctx.shadowColor = '#E6CCFF';
      ctx.shadowBlur = c * 1.2;
      ctx.fillStyle = '#F4E8FF';
      ctx.beginPath();
      for (let q = 0; q < 8; q++) {
        const a = (q * Math.PI) / 4 + now / 2000;
        const rr = q % 2 ? c * 0.12 : c * 0.32;
        if (q) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        else ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    if (st.world === 6) {
      // Трещины лавы между клетками.
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = '#FF6A3D';
      ctx.shadowBlur = c * 0.4;
      for (const e of st.lava) {
        const i = e >> 1;
        const x = i % S;
        const y = Math.floor(i / S);
        const glow = 0.7 + 0.3 * Math.sin(now / 350 + i);
        ctx.strokeStyle = `rgba(255,${110 + 60 * glow | 0},50,${0.85 * glow})`;
        ctx.lineWidth = Math.max(1.5, c * 0.07);
        ctx.beginPath();
        if ((e & 1) === 0) {
          ctx.moveTo((x + 1) * c, y * c + c * 0.12);
          ctx.lineTo((x + 1) * c + c * 0.04, (y + 0.5) * c);
          ctx.lineTo((x + 1) * c, (y + 1) * c - c * 0.12);
        } else {
          ctx.moveTo(x * c + c * 0.12, (y + 1) * c);
          ctx.lineTo((x + 0.5) * c, (y + 1) * c + c * 0.04);
          ctx.lineTo((x + 1) * c - c * 0.12, (y + 1) * c);
        }
        ctx.stroke();
      }
      ctx.restore();
      // Мины рядом с лавой подсвечены изнутри красным.
      for (const i of st.lavaCells) {
        const cl = b.cells[i];
        if (!cl.mine || cl.open) continue;
        const p = this.center(i);
        const k = 0.5 + 0.5 * Math.sin(now / 420 + i);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, c * 0.45);
        g.addColorStop(0, `rgba(255,60,40,${0.35 + 0.25 * k})`);
        g.addColorStop(1, 'rgba(255,60,40,0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - c / 2, p.y - c / 2, c, c);
      }
    }
  }

  // ---------------- части ----------------

  private meteorMarks(game: Game, now: number): void {
    const ctx = this.ctx;
    const c = this.cell;
    const dice = game.dice!;
    const p = 1 - dice.timer / config.dice.warningMs;
    for (const t of dice.targets) {
      const { x, y } = this.center(t);
      const blink = 0.6 + 0.4 * Math.sin(now / 60);
      ctx.strokeStyle = FX.mine;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = Math.max(2, c * 0.08);
      ctx.beginPath();
      ctx.arc(x, y, lerp(c * 1.6, c * 0.35, p), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.5 * blink;
      ctx.fillStyle = FX.mine;
      ctx.fillRect(x - c / 2 + 2, y - c / 2 + 2, c - 4, c - 4);
      ctx.globalAlpha = 1;
    }
    // Тики идут ступенями: падение рисуем по реальному времени от последнего тика.
    const left = dice.timer - game.tickProgress * game.tickMs;
    const fallMs = 650;
    if (left < fallMs) {
      const fp = clamp01(1 - left / fallMs);
      const e = fp * fp;
      dice.targets.forEach((t, k) => {
        const to = this.center(t);
        const dx = Math.min(c * (2.2 + (k % 3) * 0.4), this.cssSize - to.x + c * 0.5);
        const dy = -Math.min(c * 5, to.y + c * 1.5);
        const hx = to.x + dx * (1 - e);
        const hy = to.y + dy * (1 - e);
        const tail = c * (1.5 + 2.5 * fp);
        const len = Math.hypot(dx, dy) || 1;
        const g = ctx.createLinearGradient(hx, hy, hx + (dx / len) * tail, hy + (dy / len) * tail);
        g.addColorStop(0, 'rgba(255,240,200,0.95)');
        g.addColorStop(0.3, 'rgba(255,150,60,0.7)');
        g.addColorStop(1, 'rgba(255,80,40,0)');
        ctx.strokeStyle = g;
        ctx.lineCap = 'round';
        ctx.lineWidth = c * 0.35;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx + (dx / len) * tail, hy + (dy / len) * tail);
        ctx.stroke();
        ctx.fillStyle = '#FFF1C9';
        ctx.beginPath();
        ctx.arc(hx, hy, c * 0.22, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  private starMark(game: Game, center: number, timer: number, now: number): void {
    const ctx = this.ctx;
    const c = this.cell;
    const S = this.size;
    const p = 1 - timer / config.dice.starWarnMs;
    const pulse = 0.5 + 0.5 * Math.sin(now / 90);
    for (const i of square(game.board, center, 1)) {
      const x = (i % S) * c;
      const y = Math.floor(i / S) * c;
      ctx.fillStyle = rgba(FX.gold, 0.12 + 0.12 * pulse);
      ctx.fillRect(x + 1, y + 1, c - 2, c - 2);
      ctx.strokeStyle = rgba(FX.gold, 0.7);
      ctx.lineWidth = Math.max(1.5, c * 0.05);
      ctx.strokeRect(x + 2, y + 2, c - 4, c - 4);
    }
    const to = this.center(center);
    const e = p * p;
    const sx = lerp(-c * 2, to.x, e);
    const sy = lerp(to.y - c * 4, to.y, e);
    ctx.save();
    ctx.shadowColor = FX.gold;
    ctx.shadowBlur = c;
    ctx.strokeStyle = rgba(FX.gold, 0.6);
    ctx.lineWidth = c * 0.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - c * 1.6 * (1 - e * 0.5), sy - c * 0.8);
    ctx.stroke();
    this.starShape(sx, sy, c * 0.35, (now - this.starAt) / 200);
    ctx.restore();
  }

  private starShape(x: number, y: number, r: number, rot: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#FFE9A8';
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = rot + (k * Math.PI) / 5;
      const rr = k % 2 ? r * 0.45 : r;
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr;
      if (k) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  /** Затмение: поле темнеет от краёв, видно только радиус 3 вокруг головы, тело вне — тусклым контуром. */
  private drawEclipse(game: Game, now: number): void {
    const dice = game.dice;
    let a = 0;
    if (dice && dice.face === 'eclipse' && game.state === 'playing') {
      if (dice.phase === 'warning') a = clamp01(1 - (dice.timer - game.tickProgress * game.tickMs) / config.dice.eclipseInMs);
      else if (dice.phase === 'active') a = 1;
    }
    if (!a) a = 1 - clamp01((now - this.eclipseEndAt) / config.dice.eclipseOutMs);
    if (a <= 0) return;
    const ctx = this.ctx;
    const c = this.cell;
    const S = this.size;
    const head = game.headIndex;
    const R = config.dice.eclipseRadius;
    const b = game.board;
    const full = dice?.phase === 'active' && dice.face === 'eclipse';
    for (let i = 0; i < S * S; i++) {
      const d = chebyshev(b, i, head);
      if (d <= R) continue;
      // В предупреждении темнота наползает от краёв поля.
      const x = i % S;
      const y = Math.floor(i / S);
      const edge = Math.min(x, y, S - 1 - x, S - 1 - y) / (S / 2);
      const local = full ? a : clamp01(a * 1.6 - edge);
      ctx.fillStyle = `rgba(4,4,8,${0.97 * local})`;
      ctx.fillRect(x * c, y * c, c, c);
    }
    // Тело вне радиуса — тусклый контур.
    ctx.strokeStyle = rgba(this.skin.body, 0.45 * a);
    ctx.lineWidth = Math.max(1, c * 0.06);
    for (const p of game.snake.segs) {
      const i = idx(b, p.x, p.y);
      if (chebyshev(b, i, head) <= R) continue;
      this.roundRect(p.x * c + c * 0.2, p.y * c + c * 0.2, c * 0.6, c * 0.6, c * 0.2);
      ctx.stroke();
    }
  }

  /** Нарисованный путь: пунктир от головы через центры клеток, кольцо в конце. */
  private drawTrail(game: Game, now: number): void {
    const t = game.trail;
    if (!t.length || (game.state !== 'playing' && game.state !== 'ready' && game.state !== 'paused')) return;
    const ctx = this.ctx;
    const c = this.cell;
    const h = game.snake.head;
    const pts = [h, ...t].map((p) => ({ x: (p.x + 0.5) * c, y: (p.y + 0.5) * c }));
    // Линия начинается от видимой головы.
    if (this.vis && game.state === 'playing' && Math.abs(this.vis.x - h.x) <= 1 && Math.abs(this.vis.y - h.y) <= 1) {
      pts.unshift({ x: (this.vis.x + 0.5) * c, y: (this.vis.y + 0.5) * c });
    }
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = rgba(this.skin.head, 0.22);
    ctx.lineWidth = c * 0.42;
    ctx.beginPath();
    pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    ctx.strokeStyle = rgba(this.skin.head, 0.85);
    ctx.lineWidth = Math.max(2, c * 0.08);
    ctx.setLineDash([c * 0.18, c * 0.16]);
    ctx.lineDashOffset = -now / 40;
    ctx.stroke();
    ctx.setLineDash([]);
    const end = pts[pts.length - 1];
    ctx.lineWidth = Math.max(2, c * 0.09);
    ctx.beginPath();
    ctx.arc(end.x, end.y, c * 0.3 * (1 + 0.12 * Math.sin(now / 160)), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Подсказка обучения «окружи мину»: клетки вокруг ближайшей мины, которые надо занять телом.
   * Свободные мягко мигают волной по кругу (показывает направление обхода), занятые змейкой — горят зелёным.
   * Соседи берутся как в правилах окружения: без перехода через край поля, стены не нужны.
   */
  private drawGhost(game: Game, now: number): void {
    const b = game.board;
    const S = b.size;
    const head = game.snake.head;
    let m = -1;
    let best = Infinity;
    for (const i of game.highlights) {
      if (b.cells[i].open) continue;
      const d = Math.abs((i % S) - head.x) + Math.abs(Math.floor(i / S) - head.y);
      if (d < best) { best = d; m = i; }
    }
    if (m < 0) return;
    const mx = m % S;
    const my = Math.floor(m / S);
    const ring = neighbors8(b, m)
      .filter((i) => !isSolid(b.cells[i]))
      .map((i) => ({ i, x: i % S, y: Math.floor(i / S), a: Math.atan2(Math.floor(i / S) - my, (i % S) - mx) }))
      .sort((p, q) => p.a - q.a);
    if (!ring.length) return;
    const body = new Set(game.snake.segs.map((p) => p.y * S + p.x));
    const ctx = this.ctx;
    const c = this.cell;
    const pad = c * 0.1;
    ctx.save();
    ctx.lineWidth = Math.max(1.5, c * 0.06);
    ring.forEach((p, k) => {
      const x = p.x * c + pad;
      const y = p.y * c + pad;
      const w = c - pad * 2;
      if (body.has(p.i)) {
        ctx.fillStyle = 'rgba(110, 231, 160, 0.28)';
        ctx.strokeStyle = 'rgba(110, 231, 160, 0.9)';
        this.roundRect(x, y, w, w, c * 0.22);
        ctx.fill();
        ctx.stroke();
        return;
      }
      // Волна по кругу: каждая следующая клетка вспыхивает чуть позже.
      const wave = 0.5 + 0.5 * Math.sin(now / 260 - k * 0.8);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.05 + 0.1 * wave})`;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 + 0.45 * wave})`;
      this.roundRect(x, y, w, w, c * 0.22);
      ctx.fill();
      ctx.stroke();
    });
    // Сама мина-цель — пульсирующее кольцо.
    const r = c * (0.36 + 0.05 * Math.sin(now / 200));
    ctx.strokeStyle = 'rgba(255, 196, 80, 0.85)';
    ctx.beginPath();
    ctx.arc((mx + 0.5) * c, (my + 0.5) * c, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawEnemies(game: Game, now: number): void {
    if (!game.enemies.length) return;
    const ctx = this.ctx;
    const c = this.cell;
    const S = this.size;
    const t = game.state === 'playing' ? game.tickProgress : 1;
    for (const e of game.enemies) {
      const ax = e.prev % S;
      const ay = Math.floor(e.prev / S);
      let bx = e.i % S;
      let by = Math.floor(e.i / S);
      if (Math.abs(bx - ax) > 1 || Math.abs(by - ay) > 1) {
        bx = ax + wrapDelta(bx - ax, S);
        by = ay + wrapDelta(by - ay, S);
      }
      const x = (lerp(ax, bx, t) + 0.5) * c;
      const y = (lerp(ay, by, t) + 0.5) * c;
      if (e.kind === 'bug') {
        const ang = Math.atan2(by - ay, bx - ax);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.strokeStyle = '#2A2A1A';
        ctx.lineWidth = Math.max(1, c * 0.05);
        const wig = Math.sin(now / 60) * c * 0.05;
        for (const s of [-1, 1]) {
          for (const k of [-1, 0, 1]) {
            ctx.beginPath();
            ctx.moveTo(k * c * 0.12, 0);
            ctx.lineTo(k * c * 0.14 + wig * s, s * c * 0.3);
            ctx.stroke();
          }
        }
        ctx.fillStyle = '#9DBB3B';
        ctx.beginPath();
        ctx.ellipse(0, 0, c * 0.26, c * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#C9E265';
        ctx.beginPath();
        ctx.arc(c * 0.22, 0, c * 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath();
        ctx.moveTo(-c * 0.24, 0);
        ctx.lineTo(c * 0.14, 0);
        ctx.stroke();
        ctx.restore();
      } else {
        // Минёр: бугорок земли поверх закрытой плитки.
        const k = 0.5 + 0.5 * Math.sin(now / 250);
        ctx.fillStyle = '#6B4F33';
        ctx.beginPath();
        ctx.ellipse(x, y + c * 0.12, c * 0.3, c * (0.14 + 0.03 * k), 0, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#8A6A47';
        for (let q = 0; q < 3; q++) {
          ctx.beginPath();
          ctx.arc(x + (q - 1) * c * 0.14, y + c * 0.02 - k * c * 0.03, c * 0.05, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  /** Стрелки бегут вдоль тела от хвоста к голове — предупреждение о развороте. */
  private reverseArrows(game: Game, now: number): void {
    const ctx = this.ctx;
    const c = this.cell;
    const segs = game.snake.segs;
    const phase = (now / 120) % 1;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let k = segs.length - 1; k > 0; k--) {
      if ((segs.length - 1 - k) % 2 !== Math.floor(now / 240) % 2) continue;
      const a = segs[k];
      const bseg = segs[k - 1];
      const dx = wrapDelta(bseg.x - a.x, this.size);
      const dy = wrapDelta(bseg.y - a.y, this.size);
      if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
      const x = (a.x + 0.5 + dx * phase) * c;
      const y = (a.y + 0.5 + dy * phase) * c;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(dy, dx));
      ctx.beginPath();
      ctx.moveTo(c * 0.16, 0);
      ctx.lineTo(-c * 0.1, -c * 0.12);
      ctx.lineTo(-c * 0.1, c * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  private fruitIcon(game: Game, now: number): void {
    const ctx = this.ctx;
    const c = this.cell;
    const { x, y } = this.center(game.fruit);
    const left = game.dice && game.dice.face === 'slow' ? game.dice.timer : 99999;
    if (left < config.dice.fruitBlinkMs && Math.floor(now / 150) % 2 === 0) return;
    const bob = Math.sin(now / 250) * c * 0.04;
    ctx.save();
    ctx.shadowColor = '#7FD4FF';
    ctx.shadowBlur = c * 0.5;
    ctx.fillStyle = '#4FA8FF';
    ctx.beginPath();
    ctx.arc(x, y + bob + c * 0.04, c * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.arc(x - c * 0.08, y + bob - c * 0.04, c * 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5B8A3A';
    ctx.lineWidth = Math.max(1.5, c * 0.06);
    ctx.beginPath();
    ctx.moveTo(x, y + bob - c * 0.18);
    ctx.quadraticCurveTo(x + c * 0.05, y + bob - c * 0.32, x + c * 0.16, y + bob - c * 0.3);
    ctx.stroke();
  }

  private exitIcon(i: number, now: number): void {
    const ctx = this.ctx;
    const c = this.cell;
    const x = (i % this.size) * c;
    const y = Math.floor(i / this.size) * c;
    const k = 0.5 + 0.5 * Math.sin(now / 300);
    ctx.save();
    ctx.shadowColor = FX.gold;
    ctx.shadowBlur = c * (0.3 + 0.4 * k);
    ctx.strokeStyle = FX.gold;
    ctx.lineWidth = Math.max(2, c * 0.08);
    this.roundRect(x + c * 0.18, y + c * 0.14, c * 0.64, c * 0.76, c * 0.3);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = rgba(FX.gold, 0.25 + 0.2 * k);
    this.roundRect(x + c * 0.18, y + c * 0.14, c * 0.64, c * 0.76, c * 0.3);
    ctx.fill();
  }

  /**
   * Змейка на торе: путь разворачивается относительно предыдущего сегмента
   * и рисуется со сдвигами на ±поле, чтобы плавно уходить за край и выходить с другой стороны.
   * Через портал путь разрывается.
   */
  private drawSnake(game: Game, now: number): void {
    const ctx = this.ctx;
    const c = this.cell;
    const S = this.size;
    const W = this.cssSize;
    const segs = game.snake.segs;
    const skin = this.skin;

    if (game.state === 'gameOver' && this.deathAt !== null) {
      const ds = this.deathSegs;
      const p = (now - this.deathAt) / config.anim.deathMs;
      ds.forEach((s, k) => {
        const vanish = k / Math.max(1, ds.length);
        const col = k === 0 ? skin.head : skin.body;
        if (p < vanish) {
          ctx.fillStyle = col;
          this.roundRect(s.x * c + c * 0.15, s.y * c + c * 0.15, c * 0.7, c * 0.7, c * 0.2);
          ctx.fill();
        } else if (p < vanish + 0.4) {
          const q = (p - vanish) / 0.4;
          ctx.globalAlpha = 1 - q;
          ctx.fillStyle = col;
          const cx = (s.x + 0.5) * c;
          const cy = (s.y + 0.5) * c;
          const d = q * c * 0.6;
          const sz = c * 0.25 * (1 - q * 0.5);
          for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.fillRect(cx + dx * d - sz / 2, cy + dy * d - sz / 2, sz, sz);
          ctx.globalAlpha = 1;
        }
      });
      return;
    }
    if (!segs.length) return;
    const live = game.state === 'playing' || game.state === 'paused';
    const t = live ? game.tickProgress : 0.5;
    const prev = game.prevSegs;
    const frozen = game.mercyTick === game.tickCount && game.state === 'playing';

    // Развёрнутые точки: каждая — относительно предыдущей, со сдвигом через край.
    type P = { x: number; y: number; brk?: boolean };
    const pts: P[] = [];
    const h0 = segs[0];
    const vis = this.headVisual(game, now, t, frozen);
    pts.push({ x: vis.x, y: vis.y });
    // После центра клетки голова уже уезжает в следующую — центр текущей входит в изгиб тела.
    if (vis.past) pts.push({ x: h0.x, y: h0.y });
    let lx = h0.x;
    let ly = h0.y;
    for (let k = 1; k < segs.length; k++) {
      const dx = wrapDelta(segs[k].x - segs[k - 1].x, S);
      const dy = wrapDelta(segs[k].y - segs[k - 1].y, S);
      if (Math.abs(dx) + Math.abs(dy) === 1) {
        lx += dx;
        ly += dy;
        pts.push({ x: lx, y: ly });
      } else {
        lx = segs[k].x;
        ly = segs[k].y;
        pts.push({ x: lx, y: ly, brk: true });
      }
    }
    // Хвост тоже на полклетки впереди логики: в первой половине тика дотягивается из прежней
    // клетки к центру своей, во второй — уходит к следующему сегменту (если змейка не растёт).
    const n = segs.length;
    if (n >= 2 && !frozen && live) {
      const tail = segs[n - 1];
      if (t < 0.5) {
        const tp = prev.length >= n ? prev[n - 1] : null;
        if (tp) {
          const dx = wrapDelta(tp.x - tail.x, S);
          const dy = wrapDelta(tp.y - tail.y, S);
          if (Math.abs(dx) + Math.abs(dy) === 1) pts.push({ x: lx + dx * (0.5 - t), y: ly + dy * (0.5 - t) });
        }
      } else if (!vis.grows) {
        const nb = segs[n - 2];
        const dx = wrapDelta(nb.x - tail.x, S);
        const dy = wrapDelta(nb.y - tail.y, S);
        if (Math.abs(dx) + Math.abs(dy) === 1) {
          // Последняя точка — сам хвост, сдвинутый к соседу.
          pts[pts.length - 1] = { ...pts[pts.length - 1], x: lx + dx * (t - 0.5), y: ly + dy * (t - 0.5) };
        }
      }
    }
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    const offs: [number, number][] = [];
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        if (maxX + ox < -1 || minX + ox > S || maxY + oy < -1 || minY + oy > S) continue;
        offs.push([ox, oy]);
      }
    }
    const blink = frozen && Math.floor(now / 90) % 2 === 0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, W);
    ctx.clip();
    for (const [ox, oy] of offs) {
      const X = (p: P) => (p.x + ox + 0.5) * c;
      const Y = (p: P) => (p.y + oy + 0.5) * c;
      if (game.state === 'playing') this.drawHeadWake(X(pts[0]), Y(pts[0]), c, now);
      const path = (dy = 0) => {
        ctx.beginPath();
        pts.forEach((p, k) => {
          if (k === 0 || p.brk) ctx.moveTo(X(p), Y(p) + dy);
          else ctx.lineTo(X(p), Y(p) + dy);
        });
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (skin.shape === 'catfish') {
        this.drawCatfishCreature(pts, X, Y, game, now, live, t, blink, frozen);
        continue;
      } else if (skin.shape === 'tadpole') {
        this.drawTadpoleEel(pts, X, Y, game, now, live, t, blink, frozen);
        continue;
      } else if (pts.length > 1) {
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = c * 0.9;
        path(c * 0.05);
        ctx.stroke();
        ctx.strokeStyle = skin.body;
        ctx.lineWidth = c * 0.82;
        path();
        ctx.stroke();
        this.pattern(pts, X, Y, game, now);
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = c * 0.18;
        path();
        ctx.stroke();
      }
      const H = pts[0];
      const x = X(H);
      const y = Y(H);
      if (game.shield > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(now / 200);
        ctx.save();
        ctx.shadowColor = FX.shield;
        ctx.shadowBlur = c * (0.5 + 0.4 * pulse);
        ctx.strokeStyle = FX.shield;
        ctx.lineWidth = Math.max(2, c * 0.08);
        ctx.beginPath();
        ctx.arc(x, y, c * 0.62, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const dir0 = this.faceDir;
      const fdx = dir0 === 'left' ? -1 : dir0 === 'right' ? 1 : 0;
      const fdy = dir0 === 'up' ? -1 : dir0 === 'down' ? 1 : 0;
      // Плавники у головы (окрас «Бирюзовая»).
      if (skin.pattern === 'fins') {
        ctx.fillStyle = rgba(skin.head, 0.45);
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(x - fdx * c * 0.12 - fdy * side * c * 0.42, y - fdy * c * 0.12 + fdx * side * c * 0.42, c * 0.2, c * 0.1, Math.atan2(fdy, fdx) + side * 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.fillStyle = blink ? '#ffffff' : skin.head;
      ctx.beginPath();
      {
        const hr = c * 0.5;
        const pp = (now - this.popAt) / 600;
        const pop = pp >= 0 && pp < 1 ? 1 + Math.sin(pp * Math.PI * 2.5) * 0.35 * (1 - pp) : 1;
        ctx.ellipse(x, y, hr * pop, hr * pop, Math.atan2(fdy, fdx), 0, Math.PI * 2);
      }
      ctx.fill();
      // Щёчки.
      ctx.fillStyle = 'rgba(255,120,140,0.25)';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(x - fdx * c * 0.05 - fdy * side * c * 0.3, y - fdy * c * 0.05 + fdx * side * c * 0.3, c * 0.09, 0, Math.PI * 2);
        ctx.fill();
      }
      if (frozen) {
        ctx.strokeStyle = rgba('#FFD166', 0.9);
        ctx.lineWidth = Math.max(2, c * 0.08);
        ctx.beginPath();
        ctx.arc(x, y, c * (0.5 + 0.06 * Math.sin(now / 60)), 0, Math.PI * 2);
        ctx.stroke();
      }
      const dir = this.faceDir;
      const fx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
      const fy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
      // Большие мультяшные глаза: белок, зрачок смотрит по ходу движения, блик.
      // Эмоции (16.8): радостные — дуги и улыбка, испуганные — большие белки, ушиб — крестики; моргание раз в 3–4 с.
      const emo = this.emotion;
      const blinkNow = emo === 'normal' && now % 3600 < 120;
      if (emo === 'happy' || emo === 'hurt' || blinkNow) {
        ctx.strokeStyle = '#0B0F14';
        ctx.lineWidth = Math.max(1.5, c * 0.06);
        ctx.lineCap = 'round';
        for (const side of [-1, 1]) {
          const ex = x + fx * c * 0.16 - fy * side * c * 0.19;
          const ey = y + fy * c * 0.16 + fx * side * c * 0.19;
          ctx.beginPath();
          if (emo === 'hurt') {
            const r = c * 0.08;
            ctx.moveTo(ex - r, ey - r);
            ctx.lineTo(ex + r, ey + r);
            ctx.moveTo(ex + r, ey - r);
            ctx.lineTo(ex - r, ey + r);
          } else if (emo === 'happy') {
            ctx.arc(ex, ey + c * 0.03, c * 0.09, Math.PI * 1.1, Math.PI * 1.9);
          } else {
            ctx.moveTo(ex - c * 0.1, ey);
            ctx.lineTo(ex + c * 0.1, ey);
          }
          ctx.stroke();
        }
        if (emo === 'happy') {
          ctx.beginPath();
          ctx.arc(x + fx * c * 0.26, y + fy * c * 0.26, c * 0.12, Math.atan2(fy, fx) - 1.2, Math.atan2(fy, fx) + 1.2);
          ctx.stroke();
        }
        continue;
      }
      const scared = emo === 'scared';
      for (const side of [-1, 1]) {
        const ex = x + fx * c * 0.16 - fy * side * c * 0.19;
        const ey = y + fy * c * 0.16 + fx * side * c * 0.19;
        if (scared) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(ex, ey, c * 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0B0F14';
          ctx.beginPath();
          ctx.arc(ex + fx * c * 0.04, ey + fy * c * 0.04, c * 0.05, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex, ey, c * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0B0F14';
        ctx.beginPath();
        ctx.arc(ex + fx * c * 0.06, ey + fy * c * 0.06, c * 0.09, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex + fx * c * 0.06 - c * 0.035, ey + fy * c * 0.06 - c * 0.035, c * 0.032, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * Морские существа эпохи 1: движение по клеткам, плавные повороты, сжатие шага,
   * взгляд по направлению движения, эмоции, щит и заморозка.
   */
  private drawCatfishCreature(
    pts: { x: number; y: number; brk?: boolean }[],
    X: (p: { x: number; y: number }) => number,
    Y: (p: { x: number; y: number }) => number,
    game: Game,
    now: number,
    live: boolean,
    t: number,
    blink: boolean,
    frozen: boolean,
  ): void {
    const ctx = this.ctx;
    const c = this.cell;
    const skin = this.skin;
    const emo = this.emotion;
    const dir0 = this.faceDir;
    const fdx = dir0 === 'left' ? -1 : dir0 === 'right' ? 1 : 0;
    const fdy = dir0 === 'up' ? -1 : dir0 === 'down' ? 1 : 0;
    const headAng = Math.atan2(fdy, fdx);

    const st = live && !this.reduceMotion ? 1 + 0.065 * Math.sin(t * Math.PI * 2) : 1;
    const pp = (now - this.popAt) / 600;
    const pop = pp >= 0 && pp < 1 ? 1 + Math.sin(pp * Math.PI * 2.5) * 0.35 * (1 - pp) : 1;
    const flinch = emo === 'scared';
    const recoil = flinch ? -c * 0.075 : 0;
    const shudder = flinch && !this.reduceMotion ? Math.sin(now / 28) * c * 0.022 : 0;
    const lenScale = (flinch ? 0.91 : 1) * st * pop;
    const widScale = ((flinch ? 1.07 : 1) / Math.sqrt(st)) * pop;

    const hx0 = X(pts[0]) + fdx * recoil - fdy * shudder;
    const hy0 = Y(pts[0]) + fdy * recoil + fdx * shudder;

    const chunks: { x: number; y: number }[][] = [];
    for (let k = 0; k < pts.length; k++) {
      const px = k === 0 ? hx0 + fdx * c * 0.08 : X(pts[k]);
      const py = k === 0 ? hy0 + fdy * c * 0.08 : Y(pts[k]);
      if (k === 0 || pts[k].brk) chunks.push([]);
      const cur = chunks[chunks.length - 1];
      if (cur.length > 0 && k === 1) {
        const prev = cur[cur.length - 1];
        if (Math.hypot(px - prev.x, py - prev.y) < c * 0.10) continue;
      }
      cur.push({ x: px, y: py });
    }
    if (chunks[0] && chunks[0].length === 1) {
      chunks[0].push({ x: hx0 - fdx * c * 0.65, y: hy0 - fdy * c * 0.65 });
    }

    if (game.shield > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 200);
      ctx.save();
      ctx.shadowColor = FX.shield;
      ctx.shadowBlur = c * (0.5 + 0.4 * pulse);
      ctx.strokeStyle = FX.shield;
      ctx.lineWidth = Math.max(2, c * 0.08);
      ctx.beginPath();
      ctx.arc(hx0, hy0, c * 0.64, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawCreature({
      ctx,
      variant: skin.variant ?? 'catboss',
      chunks,
      hx: hx0,
      hy: hy0,
      headAng,
      c,
      emotion: emo,
      now,
      reduceMotion: this.reduceMotion,
      blink,
      lenScale,
      widScale,
    });

    if (frozen) {
      ctx.save();
      ctx.translate(hx0, hy0);
      ctx.rotate(headAng);
      ctx.strokeStyle = rgba('#FFD166', 0.9);
      ctx.lineWidth = Math.max(2, c * 0.07);
      ctx.beginPath();
      ctx.ellipse(0, 0, c * 0.56, c * 0.58, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * Первичный угорь эпохи 1 в духе Alto's Odyssey:
   * единый плавный силуэт от закруглённо-заострённой головы к тонкому хвосту с плавником,
   * без контуров, без резкого стыка шеи и без глянцевых градиентов.
   */
  private drawTadpoleEel(
    pts: { x: number; y: number; brk?: boolean }[],
    X: (p: { x: number; y: number }) => number,
    Y: (p: { x: number; y: number }) => number,
    game: Game,
    now: number,
    live: boolean,
    t: number,
    blink: boolean,
    frozen: boolean,
  ): void {
    const ctx = this.ctx;
    const c = this.cell;
    const skin = this.skin;
    const emo = this.emotion;
    const dir0 = this.faceDir;
    const fdx = dir0 === 'left' ? -1 : dir0 === 'right' ? 1 : 0;
    const fdy = dir0 === 'up' ? -1 : dir0 === 'down' ? 1 : 0;
    const headAng = Math.atan2(fdy, fdx);

    // Сжатие шага и вздрагивание при испуге.
    const st = live && !this.reduceMotion ? 1 + 0.065 * Math.sin(t * Math.PI * 2) : 1;
    const pp = (now - this.popAt) / 600;
    const pop = pp >= 0 && pp < 1 ? 1 + Math.sin(pp * Math.PI * 2.5) * 0.35 * (1 - pp) : 1;
    const flinch = emo === 'scared';
    const recoil = flinch ? -c * 0.075 : 0;
    const shudder = flinch && !this.reduceMotion ? Math.sin(now / 28) * c * 0.022 : 0;
    const lenScale = (flinch ? 0.91 : 1) * st * pop;
    const widScale = ((flinch ? 1.07 : 1) / Math.sqrt(st)) * pop;

    const hx0 = X(pts[0]) + fdx * recoil - fdy * shudder;
    const hy0 = Y(pts[0]) + fdy * recoil + fdx * shudder;
    const snoutLen = c * 0.48 * lenScale;
    const snoutX = hx0 + fdx * snoutLen;
    const snoutY = hy0 + fdy * snoutLen;

    // Разбиваем исходные точки на связные куски (разрыв через портал).
    type RawPt = { x: number; y: number };
    const rawChunks: RawPt[][] = [];
    for (let k = 0; k < pts.length; k++) {
      const px = k === 0 ? hx0 : X(pts[k]);
      const py = k === 0 ? hy0 : Y(pts[k]);
      if (k === 0 || pts[k].brk) rawChunks.push([]);
      const curChunk = rawChunks[rawChunks.length - 1];
      if (curChunk.length > 0) {
        const prev = curChunk[curChunk.length - 1];
        if (Math.hypot(px - prev.x, py - prev.y) < c * 0.10 && k === 1) continue;
      }
      curChunk.push({ x: px, y: py });
    }
    if (rawChunks[0]) {
      if (rawChunks[0].length === 1) {
        rawChunks[0].push({ x: hx0 - fdx * c * 0.55, y: hy0 - fdy * c * 0.55 });
      }
      rawChunks[0].unshift({ x: snoutX, y: snoutY });
    }

    // Сглаживание поворотов и плотная выборка по длине дуги для каждого куска.
    const smoothCurve = (raw: RawPt[]): RawPt[] => {
      if (raw.length < 3) return raw;
      const out: RawPt[] = [raw[0]];
      for (let k = 1; k < raw.length - 1; k++) {
        const prv = raw[k - 1];
        const cur = raw[k];
        const nxt = raw[k + 1];
        const d1 = Math.hypot(cur.x - prv.x, cur.y - prv.y);
        const d2 = Math.hypot(nxt.x - cur.x, nxt.y - cur.y);
        const cross = Math.abs((cur.x - prv.x) * (nxt.y - cur.y) - (cur.y - prv.y) * (nxt.x - cur.x));
        if (cross < 1e-2 || d1 < 2 || d2 < 2) {
          out.push(cur);
          continue;
        }
        const rPrev = k === 1 ? 0.30 : 0.48;
        const rNext = 0.48;
        const ax = cur.x + (prv.x - cur.x) * rPrev;
        const ay = cur.y + (prv.y - cur.y) * rPrev;
        const bx = cur.x + (nxt.x - cur.x) * rNext;
        const by = cur.y + (nxt.y - cur.y) * rNext;
        for (const f of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
          const u = 1 - f;
          out.push({
            x: u * u * ax + 2 * u * f * cur.x + f * f * bx,
            y: u * u * ay + 2 * u * f * cur.y + f * f * by,
          });
        }
      }
      out.push(raw[raw.length - 1]);
      return out;
    };

    type SpinePt = { x: number; y: number; s: number; r: number; nx: number; ny: number };
    const step = Math.max(1.5, c * 0.065);
    const wigAmp = this.reduceMotion ? 0 : c * (flinch ? 0.14 : 0.095);
    const wigFreq = flinch ? 85 : 145;

    // Считаем суммарную длину тела для непрерывного сужения через портал.
    const chunkPolys = rawChunks.map((rc) => smoothCurve(rc));
    const chunkLens = chunkPolys.map((poly) => {
      let l = 0;
      for (let k = 1; k < poly.length; k++) l += Math.hypot(poly[k].x - poly[k - 1].x, poly[k].y - poly[k - 1].y);
      return l;
    });
    const totalLen = Math.max(c * 1.4, chunkLens.reduce((a, b) => a + b, 0));

    const neckS = snoutLen + c * 0.18;
    const bodyAfterNeck = Math.max(c * 0.80, totalLen - neckS);
    const shoulderS = neckS + Math.min(c * 0.72, bodyAfterNeck * 0.34);
    const rHead = c * 0.295;
    const rNeck = c * 0.278; // Голова слегка шире шеи, плавная челюсть без перехвата.
    const rMax = c * 0.352; // Стройный хищный силуэт (~0.70 клетки в самом широком месте).
    const rTip = c * 0.052;

    const radiusAt = (s: number): number => {
      let base: number;
      if (s <= snoutLen) {
        const u = clamp01(s / Math.max(1, snoutLen));
        // Мягко заострённый вытянутый овал головы (не треугольник и не тупой купол).
        base = lerp(c * 0.022, rHead, Math.pow(Math.sin(u * Math.PI * 0.5), 0.94));
      } else if (s <= neckS) {
        const u = (s - snoutLen) / Math.max(1, neckS - snoutLen);
        base = lerp(rHead, rNeck, 0.5 - 0.5 * Math.cos(u * Math.PI));
      } else if (s <= shoulderS) {
        const u = (s - neckS) / Math.max(1, shoulderS - neckS);
        base = lerp(rNeck, rMax, 0.5 - 0.5 * Math.cos(u * Math.PI));
      } else {
        const v = clamp01((s - shoulderS) / Math.max(1, totalLen - shoulderS));
        const taper = Math.pow(0.5 + 0.5 * Math.cos(v * Math.PI), 0.76);
        base = lerp(rTip, rMax, taper);
      }
      const frontWeight = 1 - clamp01(s / (c * 1.35));
      return base * lerp(1, widScale, frontWeight);
    };

    const spines: SpinePt[][] = [];
    let sAcc = 0;
    for (let ci = 0; ci < chunkPolys.length; ci++) {
      const poly = chunkPolys[ci];
      if (poly.length < 2) {
        sAcc += chunkLens[ci];
        continue;
      }
      const sp: SpinePt[] = [];
      let localS = 0;
      for (let k = 1; k < poly.length; k++) {
        const a = poly[k - 1];
        const b = poly[k];
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        if (L < 0.01) continue;
        const dx = (b.x - a.x) / L;
        const dy = (b.y - a.y) / L;
        const sub = Math.max(1, Math.ceil(L / step));
        for (let q = sp.length === 0 ? 0 : 1; q <= sub; q++) {
          const f = q / sub;
          const s = sAcc + localS + L * f;
          const uBody = clamp01((s - snoutLen) / Math.max(1, totalLen - snoutLen));
          const wave = Math.pow(uBody, 1.85) * Math.sin(now / wigFreq - (s / c) * 1.15) * wigAmp;
          sp.push({
            x: a.x + (b.x - a.x) * f - dy * wave,
            y: a.y + (b.y - a.y) * f + dx * wave,
            s,
            r: radiusAt(s),
            nx: -dy,
            ny: dx,
          });
        }
        localS += L;
      }
      // Пересчитываем плавные нормали уже после волнового сдвига.
      for (let k = 0; k < sp.length; k++) {
        const a = sp[Math.max(0, k - 1)];
        const b = sp[Math.min(sp.length - 1, k + 1)];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        sp[k].nx = -dy / len;
        sp[k].ny = dx / len;
      }
      spines.push(sp);
      sAcc += chunkLens[ci];
    }

    // Плоская приглушённая фиолетовая палитра в духе Alto's Odyssey: тёмный приглушённый фиолет,
    // более тёмный край/брюшко, слегка светлые полупрозрачные щупальца и плавник — без глянца и бликов.
    const mainCol = blink ? '#FFFFFF' : mix(skin.body, '#231A40', 0.66);
    const bellyCol = blink ? '#FFFFFF' : mix(mainCol, '#0E091E', 0.52);
    const tendrilCol = blink ? '#FFFFFF' : mix(mainCol, '#B9A8FF', 0.44);
    const tendrilCol2 = blink ? '#FFFFFF' : mix(mainCol, '#C6B8FF', 0.52);
    const finCol = blink ? '#FFFFFF' : mix(mainCol, '#B9A8FF', 0.36);

    const buildRails = (sp: SpinePt[], dx: number, dy: number, rMul: number, normalShift = 0) => {
      const left: { x: number; y: number }[] = [];
      const right: { x: number; y: number }[] = [];
      for (let k = 0; k < sp.length; k++) {
        const p = sp[k];
        const rr = Math.max(0.8, p.r * rMul);
        const fade = clamp01(p.r / (c * 0.14));
        let cx = p.x + dx * fade;
        let cy = p.y + dy * fade;
        if (normalShift !== 0) {
          const proj = -0.68 * p.nx - 0.73 * p.ny;
          const ns = proj * Math.min(p.r * 0.42, normalShift) * fade;
          cx += p.nx * ns;
          cy += p.ny * ns;
        }
        const tx = p.ny;
        const ty = -p.nx;
        const lx = cx + p.nx * rr;
        const ly = cy + p.ny * rr;
        const rx = cx - p.nx * rr;
        const ry = cy - p.ny * rr;
        if (!left.length || (lx - left[left.length - 1].x) * tx + (ly - left[left.length - 1].y) * ty >= -0.5) {
          left.push({ x: lx, y: ly });
        }
        if (!right.length || (rx - right[right.length - 1].x) * tx + (ry - right[right.length - 1].y) * ty >= -0.5) {
          right.push({ x: rx, y: ry });
        }
      }
      return { left, right };
    };

    const traceEnvelope = (sp: SpinePt[], dx: number, dy: number, rMul: number, normalShift = 0) => {
      const { left, right } = buildRails(sp, dx, dy, rMul, normalShift);
      const first = sp[0];
      const last = sp[sp.length - 1];
      const fFade = clamp01(first.r / (c * 0.14));
      const lFade = clamp01(last.r / (c * 0.14));
      const fProj = normalShift !== 0 ? (-0.68 * first.nx - 0.73 * first.ny) * Math.min(first.r * 0.42, normalShift) * fFade : 0;
      const lProj = normalShift !== 0 ? (-0.68 * last.nx - 0.73 * last.ny) * Math.min(last.r * 0.42, normalShift) * lFade : 0;
      const fR = Math.max(0.8, first.r * rMul);
      const lR = Math.max(0.8, last.r * rMul);
      ctx.beginPath();
      ctx.arc(first.x + dx * fFade + first.nx * fProj, first.y + dy * fFade + first.ny * fProj, fR, Math.atan2(-first.ny, -first.nx), Math.atan2(first.ny, first.nx));
      for (let k = 0; k < left.length; k++) ctx.lineTo(left[k].x, left[k].y);
      ctx.arc(last.x + dx * lFade + last.nx * lProj, last.y + dy * lFade + last.ny * lProj, lR, Math.atan2(last.ny, last.nx), Math.atan2(-last.ny, -last.nx));
      for (let k = right.length - 1; k >= 0; k--) ctx.lineTo(right[k].x, right[k].y);
      ctx.closePath();
    };

    // 0. Четыре тонких текучих щупальца/уса на голове: выходят из головы, обтекают плечи и тянутся назад,
    // покачиваясь с запаздывающей синусоидой и сходя на нет к тонким кончикам.
    const spHead = spines[0];
    if (spHead && spHead.length >= 2) {
      const neckSample = spHead.find((p) => p.s >= snoutLen + c * 0.85) ?? spHead[spHead.length - 1];
      const rawBackAng = Math.atan2(neckSample.y - hy0, neckSample.x - hx0);
      const headBackAng = headAng + Math.PI;
      let angDiff = rawBackAng - headBackAng;
      while (angDiff > Math.PI) angDiff -= Math.PI * 2;
      while (angDiff < -Math.PI) angDiff += Math.PI * 2;
      const neckBackAng = headBackAng + angDiff * 0.42;

      const cosH = Math.cos(headAng);
      const sinH = Math.sin(headAng);
      const drawTendril = (
        rootX: number,
        rootY: number,
        side: -1 | 1,
        len: number,
        rBase: number,
        spread: number,
        arch: number,
        waveAmp: number,
        waveFreq: number,
        phaseShift: number,
        color: string,
        alpha: number,
      ) => {
        const steps = 16;
        const leftPts: { x: number; y: number }[] = [];
        const rightPts: { x: number; y: number }[] = [];
        const sx0 = hx0 + (cosH * rootX * lenScale - sinH * rootY * widScale);
        const sy0 = hy0 + (sinH * rootX * lenScale + cosH * rootY * widScale);
        let curX = sx0;
        let curY = sy0;
        let tipX = sx0;
        let tipY = sy0;
        let tipAng = headBackAng;
        const stepLen = len / steps;
        const phaseBase = this.reduceMotion ? 0 : now / waveFreq;

        for (let k = 0; k <= steps; k++) {
          const u = k / steps;
          // Знак `-side * spread` направляет щупальца наружу по обе стороны головы.
          const outAng = headBackAng - side * spread * (1 - u * 0.65);
          const segAng = lerp(outAng, neckBackAng - side * spread * 0.16, Math.pow(u, 0.88));
          const tx = Math.cos(segAng);
          const ty = Math.sin(segAng);
          // Вектор строго наружу от тела на данном участке щупальца.
          const ox = side * Math.sin(segAng);
          const oy = -side * Math.cos(segAng);
          if (k > 0) {
            curX += tx * stepLen;
            curY += ty * stepLen;
          }
          const archOff = Math.sin(Math.pow(u, 0.72) * Math.PI * 0.86) * arch;
          const sway = this.reduceMotion
            ? Math.sin(u * 2.4) * c * 0.022 * u
            : Math.sin(phaseBase - u * 3.0 + phaseShift) * waveAmp * Math.pow(u, 1.15);
          const px = curX + ox * (archOff + sway);
          const py = curY + oy * (archOff + sway);
          const rw = Math.max(0.45, rBase * Math.pow(1 - u, 0.82));
          leftPts.push({ x: px + ox * rw, y: py + oy * rw });
          rightPts.push({ x: px - ox * rw, y: py - oy * rw });
          if (k === steps) {
            tipX = px;
            tipY = py;
            tipAng = segAng;
          }
        }
        ctx.fillStyle = rgba(color, alpha);
        ctx.beginPath();
        ctx.moveTo(leftPts[0].x, leftPts[0].y);
        for (let k = 1; k < leftPts.length; k++) ctx.lineTo(leftPts[k].x, leftPts[k].y);
        ctx.lineTo(tipX + Math.cos(tipAng) * Math.max(1, rBase * 0.4), tipY + Math.sin(tipAng) * Math.max(1, rBase * 0.4));
        for (let k = rightPts.length - 1; k >= 0; k--) ctx.lineTo(rightPts[k].x, rightPts[k].y);
        ctx.closePath();
        ctx.fill();
      };

      const hurtDim = emo === 'hurt' ? 0.65 : 1;
      for (const side of [-1, 1] as const) {
        // Длинная внешняя пара щупалец: от краёв головы, широкой дугой обходит плечо и струится назад.
        drawTendril(
          c * 0.16,
          side * c * 0.23,
          side,
          c * 1.18,
          c * 0.042,
          0.50,
          c * 0.23,
          c * (flinch ? 0.088 : 0.062),
          flinch ? 95 : 165,
          side * 0.35,
          tendrilCol,
          0.82 * hurtDim,
        );
        // Более короткая передняя пара усов: ближе к носу, идёт по внутреннему контуру без пересечения с длинной.
        drawTendril(
          c * 0.30,
          side * c * 0.15,
          side,
          c * 0.62,
          c * 0.030,
          0.32,
          c * 0.11,
          c * (flinch ? 0.062 : 0.044),
          flinch ? 95 : 165,
          0.55 + side * 0.35,
          tendrilCol2,
          0.62 * hurtDim,
        );
      }
    }

    for (let si = 0; si < spines.length; si++) {
      const sp = spines[si];
      if (sp.length < 2) continue;

      // 1. Мягкая тень на дне.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
      traceEnvelope(sp, 0, c * 0.045, 1.0);
      ctx.fill();

      // 2. Непрерывный изящный хвостовой плавник рисуется до тела, чтобы корень плавника бесшовно выходил из-под кончика хвоста.
      if (si === spines.length - 1) {
        const tailEnd = sp[sp.length - 1];
        const prevEnd = sp[Math.max(0, sp.length - 4)];
        const baseAng = Math.atan2(tailEnd.y - prevEnd.y, tailEnd.x - prevEnd.x);
        const swayPhase = this.reduceMotion ? 0 : now / 145;
        const finLen = c * 0.42;
        const steps = 14;
        const leftPts: { x: number; y: number }[] = [];
        const rightPts: { x: number; y: number }[] = [];
        const tx = Math.cos(baseAng);
        const ty = Math.sin(baseAng);
        const nx = -ty;
        const ny = tx;
        const startX = tailEnd.x - tx * c * 0.06;
        const startY = tailEnd.y - ty * c * 0.06;
        let tipX = tailEnd.x;
        let tipY = tailEnd.y;
        for (let k = 0; k <= steps; k++) {
          const lf = k / steps;
          const dist = lf * (finLen + c * 0.06);
          const sway = this.reduceMotion
            ? Math.sin(lf * 2.0) * c * 0.025 * lf
            : Math.sin(swayPhase - lf * 2.3) * c * 0.095 * Math.pow(lf, 1.2);
          const cx = startX + tx * dist + nx * sway;
          const cy = startY + ty * dist + ny * sway;
          const fw = tailEnd.r * (1 - lf) + c * 0.066 * Math.sin(Math.pow(lf, 0.8) * Math.PI);
          leftPts.push({ x: cx + nx * fw, y: cy + ny * fw });
          rightPts.push({ x: cx - nx * fw, y: cy - ny * fw });
          if (k === steps) {
            tipX = cx;
            tipY = cy;
          }
        }
        ctx.fillStyle = rgba(finCol, 0.86);
        ctx.beginPath();
        ctx.moveTo(leftPts[0].x, leftPts[0].y);
        for (let k = 1; k < leftPts.length; k++) ctx.lineTo(leftPts[k].x, leftPts[k].y);
        ctx.lineTo(tipX + tx * c * 0.04, tipY + ty * c * 0.04);
        for (let k = rightPts.length - 1; k >= 0; k--) ctx.lineTo(rightPts[k].x, rightPts[k].y);
        ctx.closePath();
        ctx.fill();
      }

      // 3. Плоский двухтоновый силуэт в стиле Alto's Odyssey: тёмно-фиолетовый верх, заметно темнее брюшко/нижний край.
      ctx.save();
      traceEnvelope(sp, 0, 0, 1.0);
      ctx.clip();
      ctx.fillStyle = bellyCol;
      ctx.fillRect(0, 0, this.cssSize, this.cssSize);
      ctx.fillStyle = mainCol;
      traceEnvelope(sp, 0, 0, 1.0, c * 0.155);
      ctx.fill();
      ctx.restore();
    }

    // 4. Узор дополнительных скинов эпохи (eelglow / drop), если есть.
    if (skin.pattern !== 'none') this.pattern(pts, X, Y, game, now);

    // 5. Щит вокруг головы и заморозка (если активны).
    if (game.shield > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 200);
      ctx.save();
      ctx.shadowColor = FX.shield;
      ctx.shadowBlur = c * (0.5 + 0.4 * pulse);
      ctx.strokeStyle = FX.shield;
      ctx.lineWidth = Math.max(2, c * 0.08);
      ctx.beginPath();
      ctx.arc(hx0, hy0, c * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Два маленьких узких глаза-щели со слабым свечением (без бликов и лишних пятен на голове).
    ctx.save();
    ctx.translate(hx0, hy0);
    ctx.rotate(headAng);
    ctx.scale(lenScale, widScale);

    if (frozen) {
      ctx.strokeStyle = rgba('#FFD166', 0.9);
      ctx.lineWidth = Math.max(2, c * 0.07);
      ctx.beginPath();
      ctx.ellipse(0, 0, c * 0.50, c * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const blinkNow = !this.reduceMotion && emo === 'normal' && now % 3800 < 100;
    const hurtFlick = emo === 'hurt' ? (this.reduceMotion ? 0.42 : Math.sin(now / 42) * Math.cos(now / 67) > -0.1 ? 0.56 : 0.24) : 1;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(c * 0.14, side * c * 0.125);
      ctx.rotate(side * (emo === 'scared' ? -0.16 : -0.22));

      if (emo === 'happy') {
        ctx.shadowColor = '#C7B8FA';
        ctx.shadowBlur = c * 0.09;
        ctx.fillStyle = '#ECE4FF';
      } else if (emo === 'scared') {
        ctx.shadowColor = '#B09FF0';
        ctx.shadowBlur = c * 0.06;
        ctx.fillStyle = '#DDD3FF';
      } else if (emo === 'hurt') {
        ctx.globalAlpha *= hurtFlick;
        ctx.fillStyle = '#8F82BD';
      } else {
        ctx.shadowColor = '#AA99EB';
        ctx.shadowBlur = c * 0.055;
        ctx.fillStyle = '#D9D0FA';
      }

      const ew = c * (emo === 'happy' ? 0.078 : emo === 'scared' ? 0.082 : emo === 'hurt' ? 0.064 : 0.070);
      const eh = blinkNow ? c * 0.005 : c * (emo === 'scared' ? 0.025 : emo === 'happy' ? 0.022 : emo === 'hurt' ? 0.011 : 0.017);
      const arch = emo === 'happy' ? -side * c * 0.011 : 0;
      ctx.beginPath();
      ctx.moveTo(-ew, 0);
      ctx.quadraticCurveTo(0, -eh + arch, ew, 0);
      ctx.quadraticCurveTo(0, eh + arch, -ew, 0);
      ctx.closePath();
      ctx.fill();

      if (emo === 'scared' && !blinkNow) {
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#17102B';
        ctx.beginPath();
        ctx.arc(0, 0, c * 0.011, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Где нарисовать голову. Голова идёт на полклетки впереди логики: в первой половине тика
   * подъезжает к центру своей клетки, во второй — уезжает к следующей в предсказанном направлении
   * (очередь ввода или текущее). Клетка открывается ровно в момент касания головой, а поворот,
   * нажатый до центра, получается плавным, без ускорений. Если впереди стена или тело — голова
   * ждёт в центре (милосердие). Резкие смены (поворот чуть после центра) сглаживаются за ~70 мс.
   */
  /** Прототип A: голова давит на клетку упора, песок подрагивает и сыплется крошкой. */
  private drawPress(game: Game, now: number): void {
    const ctx = this.ctx;
    const c = this.cell;
    const S = this.size;
    const i = game.stallTarget;
    const cell = game.board.cells[i];
    const x = (i % S) * c;
    const y = Math.floor(i / S) * c;
    const motion = this.reduceMotion ? 0 : 1;
    if (!cell.open && !isSolid(cell)) {
      const jx = Math.sin(now / 38) * c * 0.025 * motion;
      const jy = Math.cos(now / 45) * c * 0.02 * motion;
      this.openTile(x, y, c, 0);
      this.closedTile(x + jx, y + jy, c, 0, c * 0.14, 1, 1, 'floor');
      // Крошки песка у грани, в которую давит голова.
      const dx = DX[game.stallDir];
      const dy = DY[game.stallDir];
      ctx.fillStyle = 'rgba(230,205,150,0.75)';
      for (let k = 0; k < 4; k++) {
        const ph = ((now / 600 + k * 0.27) % 1);
        const side = (k - 1.5) * c * 0.18;
        const px = x + c / 2 - dx * c * 0.48 + (dy !== 0 ? side : 0) - dx * ph * c * 0.12;
        const py = y + c / 2 - dy * c * 0.48 + (dx !== 0 ? side : 0) - dy * ph * c * 0.12 + ph * c * 0.08;
        ctx.globalAlpha = (1 - ph) * 0.8;
        ctx.beginPath();
        ctx.arc(px, py, c * 0.035, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (cell.terrain === 'wall') {
      // Стена: лёгкая белая черта в месте упора.
      ctx.strokeStyle = `rgba(255,255,255,${0.25 + 0.15 * Math.sin(now / 120)})`;
      ctx.lineWidth = Math.max(2, c * 0.06);
      const dx = DX[game.stallDir];
      const dy = DY[game.stallDir];
      const ex = x + c / 2 - dx * c * 0.5;
      const ey = y + c / 2 - dy * c * 0.5;
      ctx.beginPath();
      ctx.moveTo(ex - dy * c * 0.3, ey - dx * c * 0.3);
      ctx.lineTo(ex + dy * c * 0.3, ey + dx * c * 0.3);
      ctx.stroke();
    }
  }

  /** Прототип B: голова-сенсор мягко пульсирует красным, когда рядом мина. */
  private drawSense(game: Game, now: number): void {
    const ctx = this.ctx;
    const c = this.cell;
    const S = this.size;
    const v = this.vis ?? game.snake.head;
    const hx = ((((v.x % S) + S) % S) + 0.5) * c;
    const hy = ((((v.y % S) + S) % S) + 0.5) * c;
    const p = 0.5 + 0.5 * Math.sin(now / 160);
    const r = c * (0.55 + 0.15 * p);
    const g = ctx.createRadialGradient(hx, hy, c * 0.15, hx, hy, r);
    g.addColorStop(0, `rgba(255,60,60,${0.45 + 0.25 * p})`);
    g.addColorStop(1, 'rgba(255,60,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(hx, hy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  private headVisual(game: Game, now: number, t: number, frozen: boolean): { x: number; y: number; past: boolean; grows: boolean } {
    const S = this.size;
    const b = game.board;
    const snake = game.snake;
    const h0 = snake.segs[0];
    const prev = game.prevSegs;
    const sd = snake.dir;
    const onIce = b.cells[idx(b, h0.x, h0.y)].terrain === 'ice';
    let pd: Dir = sd;
    const q = snake.queue[0];
    if (!onIce && q && q !== OPPOSITE[sd]) pd = q;
    let x = h0.x;
    let y = h0.y;
    let past = false;
    let grows = false;
    if (t < 0.5) {
      if (prev.length && !frozen) {
        const dx = wrapDelta(h0.x - prev[0].x, S);
        const dy = wrapDelta(h0.y - prev[0].y, S);
        if (Math.abs(dx) + Math.abs(dy) === 1) {
          x = h0.x - dx * (0.5 - t);
          y = h0.y - dy * (0.5 - t);
        }
      }
      this.faceDir = game.state === 'ready' ? q ?? sd : sd;
    } else {
      past = true;
      const tgt = moveTarget(b, idx(b, h0.x, h0.y), pd);
      const tc = b.cells[tgt];
      const k = snake.indexAt(tgt % S, Math.floor(tgt / S));
      const blocked = tc.terrain === 'wall' || tc.terrain === 'portal' || (tc.open && k >= 0 && k !== snake.length - 1) || game.protoStops(tgt) || game.stalled;
      if (game.state === 'playing' && !blocked) {
        x = h0.x + DX[pd] * (t - 0.5);
        y = h0.y + DY[pd] * (t - 0.5);
      }
      // Рост на следующем шаге: голова въедет в закрытую клетку и счётчик дойдёт до порога.
      grows = !blocked && !tc.open && !tc.mine && !game.slowOn && snake.growCounter + 1 >= config.snake.growEvery;
      this.faceDir = pd;
    }
    // Сглаживание скачков (поворот чуть после центра, несовпадение на границе тика).
    const frameDt = Math.min(100, Math.max(1, now - this.visAt));
    if (this.vis && game.state === 'playing') {
      const ddx = wrapDelta(x - this.vis.x, S);
      const ddy = wrapDelta(y - this.vis.y, S);
      const dist = Math.hypot(ddx, ddy);
      const expected = (frameDt / game.tickMs) * 1.6 + 0.02;
      if (dist > expected && dist < 1.6) {
        const k = Math.min(1, frameDt / 70);
        x = this.vis.x + ddx * k;
        y = this.vis.y + ddy * k;
        x = h0.x + wrapDelta(x - h0.x, S);
        y = h0.y + wrapDelta(y - h0.y, S);
      }
    }
    this.vis = { x, y };
    this.visAt = now;
    return { x, y, past, grows };
  }

  /** Узор окраса: рисуется поверх тела и сдвигается вместе с движением. */
  private pattern(pts: { x: number; y: number; brk?: boolean }[], X: (p: { x: number; y: number }) => number, Y: (p: { x: number; y: number }) => number, game: Game, now: number): void {
    const kind = this.skin.pattern;
    if (kind === 'none') return;
    const ctx = this.ctx;
    const c = this.cell;
    const shift = game.tickCount + game.tickProgress;
    const dark = mix(this.skin.body, '#000000', 0.25);
    const light = mix(this.skin.body, '#ffffff', 0.35);
    ctx.save();
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1];
      const b = pts[k];
      if (b.brk) continue;
      const ax = X(a);
      const ay = Y(a);
      const bx = X(b);
      const by = Y(b);
      const ang = Math.atan2(by - ay, bx - ax);
      const steps = 2;
      for (let s = 0; s < steps; s++) {
        const u = (s + 0.5) / steps;
        const px = lerp(ax, bx, u);
        const py = lerp(ay, by, u);
        const idxPhase = k * steps + s + shift * steps;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        switch (kind) {
          case 'stripes':
            ctx.strokeStyle = rgba(light, 0.35);
            ctx.lineWidth = c * 0.07;
            ctx.beginPath();
            ctx.moveTo(-c * 0.25, -c * 0.16);
            ctx.lineTo(c * 0.25, -c * 0.16);
            ctx.moveTo(-c * 0.25, c * 0.16);
            ctx.lineTo(c * 0.25, c * 0.16);
            ctx.stroke();
            break;
          case 'scales':
            ctx.strokeStyle = rgba(dark, 0.7);
            ctx.lineWidth = Math.max(1, c * 0.05);
            ctx.beginPath();
            ctx.arc(0, 0, c * 0.2, -Math.PI / 2, Math.PI / 2);
            ctx.stroke();
            break;
          case 'glints': {
            const g = (Math.sin(idxPhase * 0.9 - now / 300) + 1) / 2;
            ctx.fillStyle = rgba('#ffffff', 0.15 + 0.45 * g * g);
            ctx.beginPath();
            ctx.ellipse(0, -c * 0.12, c * 0.12, c * 0.05, 0, 0, Math.PI * 2);
            ctx.fill();
            break;
          }
          case 'spots':
            if (Math.floor(idxPhase) % 3 === 0) {
              ctx.fillStyle = rgba(dark, 0.65);
              ctx.beginPath();
              ctx.arc(0, (Math.floor(idxPhase) % 2 ? 1 : -1) * c * 0.1, c * 0.1, 0, Math.PI * 2);
              ctx.fill();
            }
            break;
          case 'stars':
            if (Math.floor(idxPhase) % 2 === 0) {
              const tw = 0.5 + 0.5 * Math.sin(now / 200 + idxPhase * 3);
              ctx.fillStyle = rgba('#ffffff', 0.5 + 0.5 * tw);
              ctx.beginPath();
              ctx.arc(0, ((Math.floor(idxPhase) * 7) % 3 - 1) * c * 0.14, c * 0.045, 0, Math.PI * 2);
              ctx.fill();
            }
            break;
          case 'circuit':
            ctx.strokeStyle = rgba('#E8FFF8', 0.35);
            ctx.lineWidth = Math.max(1, c * 0.035);
            ctx.beginPath();
            ctx.moveTo(-c * 0.25, (s % 2 ? 1 : -1) * c * 0.15);
            ctx.lineTo(0, (s % 2 ? 1 : -1) * c * 0.15);
            ctx.lineTo(c * 0.1, 0);
            ctx.stroke();
            ctx.fillStyle = rgba('#E8FFF8', 0.5);
            ctx.beginPath();
            ctx.arc(c * 0.1, 0, c * 0.035, 0, Math.PI * 2);
            ctx.fill();
            break;
          case 'veins': {
            const g = (Math.sin(idxPhase * 0.6 + now / 250) + 1) / 2;
            ctx.strokeStyle = rgba('#FF8A3D', 0.35 + 0.6 * g);
            ctx.lineWidth = Math.max(1, c * 0.04);
            ctx.beginPath();
            ctx.moveTo(-c * 0.25, 0);
            ctx.quadraticCurveTo(0, (s % 2 ? 1 : -1) * c * 0.18, c * 0.25, 0);
            ctx.stroke();
            break;
          }
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /** Слабый 2-клеточный след-«волна» перед головой по направлению движения. */
  private drawHeadWake(hx: number, hy: number, c: number, now: number): void {
    const ctx = this.ctx;
    const d = this.faceDir;
    const ang = d === 'right' ? 0 : d === 'down' ? Math.PI / 2 : d === 'left' ? Math.PI : -Math.PI / 2;
    const col = this.oceanPal ? LANG.safe2 : mix(this.pal.light, '#ffffff', 0.4);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(ang);
    ctx.lineCap = 'round';
    // Лёгкая центральная струя на 2 клетки вперёд.
    const g = ctx.createLinearGradient(c * 0.45, 0, c * 2.25, 0);
    g.addColorStop(0, rgba(col, 0.22));
    g.addColorStop(0.55, rgba(col, 0.1));
    g.addColorStop(1, rgba(col, 0));
    ctx.strokeStyle = g;
    ctx.lineWidth = c * 0.28;
    ctx.beginPath();
    ctx.moveTo(c * 0.5, 0);
    ctx.lineTo(c * 2.25, 0);
    ctx.stroke();
    // Три мягких дуговых гребня волны, бегущих вперёд.
    const phase = this.reduceMotion ? 0 : (now / 520) % 1;
    for (let k = 0; k < 3; k++) {
      const u = (k / 3 + phase * (1 / 3)) % 1;
      const x = c * (0.62 + u * 1.65);
      const halfW = c * (0.24 + u * 0.16);
      const alpha = 0.26 * Math.sin(u * Math.PI) * (1 - u * 0.45);
      ctx.strokeStyle = rgba(col, alpha);
      ctx.lineWidth = Math.max(1.2, c * 0.055 * (1 - u * 0.35));
      ctx.beginPath();
      ctx.moveTo(x - c * 0.16, -halfW);
      ctx.quadraticCurveTo(x + c * 0.14, 0, x - c * 0.16, halfW);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 4 мягкие пульсирующие стрелки вокруг головы до начала движения. */
  private drawStartArrows(game: Game, now: number): void {
    const ctx = this.ctx;
    const c = this.cell;
    const S = this.size;
    const W = this.cssSize;
    const h = this.vis ?? game.snake.head;
    const hx0 = (((h.x % S) + S) % S + 0.5) * c;
    const hy0 = (((h.y % S) + S) % S + 0.5) * c;
    const pulse = this.reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now / 190);
    const r = c * (0.94 + 0.11 * pulse);
    const col = LANG.safe;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, W);
    ctx.clip();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const ox of [-W, 0, W]) {
      for (const oy of [-W, 0, W]) {
        const cx = hx0 + ox;
        const cy = hy0 + oy;
        if (cx < -c * 1.5 || cx > W + c * 1.5 || cy < -c * 1.5 || cy > W + c * 1.5) continue;
        for (const ang of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          const ax = cx + Math.cos(ang) * r;
          const ay = cy + Math.sin(ang) * r;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(c * 0.16, 0);
          ctx.quadraticCurveTo(c * 0.02, -c * 0.12, -c * 0.10, -c * 0.14);
          ctx.quadraticCurveTo(-c * 0.04, 0, -c * 0.10, c * 0.14);
          ctx.quadraticCurveTo(c * 0.02, c * 0.12, c * 0.16, 0);
          ctx.closePath();
          ctx.strokeStyle = rgba('#04111E', 0.55);
          ctx.lineWidth = Math.max(3, c * 0.10);
          ctx.stroke();
          ctx.fillStyle = rgba(col, 0.28 + 0.24 * pulse);
          ctx.fill();
          ctx.strokeStyle = rgba(col, 0.78 + 0.22 * pulse);
          ctx.lineWidth = Math.max(1.5, c * 0.055);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  /** Расходящееся кольцо зоны цифры по 8 соседним клеткам. */
  private drawNumberPulses(game: Game, now: number): void {
    this.numberPulses = this.numberPulses.filter((p) => now - p.t0 < p.dur);
    if (!this.numberPulses.length) return;
    const ctx = this.ctx;
    const c = this.cell;
    const b = game.board;
    const S = this.size;
    const col = this.oceanPal ? LANG.safe2 : FX.xray;

    for (const pulse of this.numberPulses) {
      const p = (now - pulse.t0) / pulse.dur;
      if (p < 0 || p >= 1) continue;
      const ease = 1 - (1 - p) * (1 - p);
      const fade = Math.sin(p * Math.PI);
      // Подсветка 8 соседних клеток, к которым относится цифра.
      for (const nb of neighbors8(b, pulse.cell)) {
        if (isSolid(b.cells[nb])) continue;
        const nx = (nb % S) * c;
        const ny = Math.floor(nb / S) * c;
        ctx.fillStyle = rgba(col, 0.16 * fade);
        this.roundRect(nx + 2, ny + 2, c - 4, c - 4, c * 0.14);
        ctx.fill();
        ctx.strokeStyle = rgba(LANG.safe, 0.34 * fade);
        ctx.lineWidth = Math.max(1, c * 0.04);
        ctx.stroke();
      }
      // Одиночное кольцо от центра цифры через 8 соседей.
      const center = this.center(pulse.cell);
      const radius = this.reduceMotion ? c * 1.35 : lerp(c * 0.42, c * 1.65, ease);
      ctx.save();
      ctx.strokeStyle = rgba(LANG.safe, 0.85 * (1 - p));
      ctx.lineWidth = Math.max(1.8, c * 0.075 * (1 - p * 0.35));
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private edgeCanvas: HTMLCanvasElement | null = null;

  /** Мягкое затухание самой кромки поля, чтобы холст растворялся в фоне без рамки. */
  private fadeCanvasEdges(): void {
    const ctx = this.ctx;
    const W = this.cssSize;
    const fade = Math.max(6, Math.round(this.cell * 0.16));
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const strips: [number, number, number, number, number, number, number, number][] = [
      [0, 0, fade, 0, 0, 0, fade, W],
      [W, 0, W - fade, 0, W - fade, 0, fade, W],
      [0, 0, 0, fade, 0, 0, W, fade],
      [0, W, 0, W - fade, 0, W - fade, W, fade],
    ];
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of strips) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(0,0,0,0.92)');
      g.addColorStop(0.55, 'rgba(0,0,0,0.32)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rx, ry, rw, rh);
    }
    ctx.restore();
  }

  /** Мягкие бесшовные полоски-«окна» по краям поля: противоположные клетки плавно продолжают тор. */
  private drawEdgeWindows(game: Game, occ: Set<number>): void {
    const c = this.cell;
    const S = this.size;
    const W = this.cssSize;
    const b = game.board;
    const P = this.pal;
    const t = Math.max(8, Math.round(c * 0.26));
    const headIdx = game.headIndex;
    const gap = Math.max(1, Math.round(c * 0.04));
    const ew = Math.round(W * this.dpr);

    if (!this.edgeCanvas || this.edgeCanvas.width !== ew || this.edgeCanvas.height !== ew) {
      this.edgeCanvas = document.createElement('canvas');
      this.edgeCanvas.width = ew;
      this.edgeCanvas.height = ew;
    }
    const ectx = this.edgeCanvas.getContext('2d')!;
    ectx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ectx.clearRect(0, 0, W, W);

    const rr = (cx0: number, cy0: number, cw: number, ch: number, rad: number) => {
      const q = Math.min(rad, cw / 2, ch / 2);
      ectx.beginPath();
      ectx.moveTo(cx0 + q, cy0);
      ectx.arcTo(cx0 + cw, cy0, cx0 + cw, cy0 + ch, q);
      ectx.arcTo(cx0 + cw, cy0 + ch, cx0, cy0 + ch, q);
      ectx.arcTo(cx0, cy0 + ch, cx0, cy0, q);
      ectx.arcTo(cx0, cy0, cx0 + cw, cy0, q);
      ectx.closePath();
    };

    const drawCellSlice = (opp: number, tx: number, ty: number, rx: number, ry: number, rw: number, rh: number) => {
      const cell = b.cells[opp];
      if (cell.terrain === 'wall') {
        ectx.fillStyle = mix(P.closed, '#000000', 0.45);
        ectx.fillRect(tx, ty, c, c);
      } else if (!cell.open) {
        ectx.fillStyle = this.oceanPal && cell.terrain === 'floor' ? SAND[(opp * 7 + (opp >> 3)) % SAND.length] : P.closed;
        rr(tx + gap, ty + gap, c - gap * 2, c - gap * 2, c * 0.14);
        ectx.fill();
      } else {
        ectx.fillStyle = this.oceanPal ? rgba(P.open, OCEAN_OPEN_ALPHA) : P.open;
        ectx.fillRect(tx + gap / 2, ty + gap / 2, c - gap, c - gap);
      }

      const mx = rx + rw / 2;
      const my = ry + rh / 2;
      const dotR = Math.max(1.8, t * 0.24);
      if (occ.has(opp)) {
        ectx.fillStyle = opp === headIdx ? this.skin.head : this.skin.body;
        const pw = Math.max(3, rw * 0.50);
        const ph = Math.max(3, rh * 0.50);
        rr(mx - pw / 2, my - ph / 2, pw, ph, Math.min(pw, ph) / 2);
        ectx.fill();
      } else if (game.waypoints.has(opp)) {
        ectx.fillStyle = LANG.goal;
        ectx.beginPath();
        ectx.arc(mx, my, dotR, 0, Math.PI * 2);
        ectx.fill();
      } else if (opp === game.exit) {
        ectx.strokeStyle = FX.gold;
        ectx.lineWidth = 1.2;
        ectx.strokeRect(mx - dotR, my - dotR, dotR * 2, dotR * 2);
      } else if (cell.open && !game.fogOn) {
        const num = game.liars.get(opp) ?? cell.number;
        if (num > 0) {
          ectx.fillStyle = P.numbers[num];
          ectx.font = `700 ${Math.max(7, Math.round(t * 0.78))}px "Segoe UI", system-ui, sans-serif`;
          ectx.textAlign = 'center';
          ectx.textBaseline = 'middle';
          ectx.fillText(String(num), mx, my + 0.5);
        }
      } else if (!cell.open && (game.ocean.exposed.has(opp) || game.ocean.marked.has(opp) || game.highlights.includes(opp))) {
        ectx.fillStyle = LANG.danger;
        ectx.beginPath();
        ectx.arc(mx, my, dotR, 0, Math.PI * 2);
        ectx.fill();
      } else if (cell.flag && !cell.open) {
        ectx.fillStyle = FX.flag;
        ectx.beginPath();
        ectx.arc(mx, my, dotR * 0.85, 0, Math.PI * 2);
        ectx.fill();
      }
    };

    const drawStrip = (
      clipX: number, clipY: number, clipW: number, clipH: number,
      gx0: number, gy0: number, gx1: number, gy1: number,
      drawFn: () => void,
    ) => {
      ectx.save();
      ectx.beginPath();
      ectx.rect(clipX, clipY, clipW, clipH);
      ectx.clip();
      drawFn();
      // Мягко растворяем полосу внутрь поля без линий и стыков.
      ectx.globalCompositeOperation = 'destination-in';
      const g = ectx.createLinearGradient(gx0, gy0, gx1, gy1);
      g.addColorStop(0, 'rgba(0,0,0,0.68)');
      g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ectx.fillStyle = g;
      ectx.fillRect(clipX, clipY, clipW, clipH);
      ectx.restore();
    };

    // Верхнее окно -> нижняя строка (y = S - 1), сдвинутая вверх на край.
    drawStrip(t, 0, W - t * 2, t, 0, 0, 0, t, () => {
      for (let x = 0; x < S; x++) drawCellSlice((S - 1) * S + x, x * c, t - c, x * c, 0, c, t);
    });
    // Нижнее окно -> верхняя строка (y = 0).
    drawStrip(t, W - t, W - t * 2, t, 0, W, 0, W - t, () => {
      for (let x = 0; x < S; x++) drawCellSlice(x, x * c, W - t, x * c, W - t, c, t);
    });
    // Левое окно -> правый столбец (x = S - 1).
    drawStrip(0, t, t, W - t * 2, 0, 0, t, 0, () => {
      for (let y = 0; y < S; y++) drawCellSlice(y * S + (S - 1), t - c, y * c, 0, y * c, t, c);
    });
    // Правое окно -> левый столбец (x = 0).
    drawStrip(W - t, t, t, W - t * 2, W, 0, W - t, 0, () => {
      for (let y = 0; y < S; y++) drawCellSlice(y * S, W - t, y * c, W - t, y * c, t, c);
    });

    // Уголки — продолжение противоположных диагональных углов, без тёмных заглушек.
    drawStrip(0, 0, t, t, 0, 0, t, t, () => drawCellSlice(S * S - 1, t - c, t - c, 0, 0, t, t));
    drawStrip(W - t, 0, t, t, W, 0, W - t, t, () => drawCellSlice((S - 1) * S, W - t, t - c, W - t, 0, t, t));
    drawStrip(0, W - t, t, t, 0, W, t, W - t, () => drawCellSlice(S - 1, t - c, W - t, 0, W - t, t, t));
    drawStrip(W - t, W - t, t, t, W, W, W - t, W - t, () => drawCellSlice(0, W - t, W - t, W - t, W - t, t, t));

    this.ctx.drawImage(this.edgeCanvas, 0, 0, W, W);
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number): void {
    const ctx = this.ctx;
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private openTile(x: number, y: number, c: number, gap: number, terrain: string = 'floor'): void {
    const ctx = this.ctx;
    if (terrain === 'ice') {
      ctx.drawImage(this.sprite('open-ice', c, gap, () => this.openIceRaw(c, gap)), x, y, c, c);
      return;
    }
    ctx.fillStyle = this.oceanPal ? rgba(this.pal.open, OCEAN_OPEN_ALPHA) : this.pal.open;
    ctx.fillRect(x + gap / 2, y + gap / 2, c - gap, c - gap);
    if (terrain === 'fog') {
      ctx.fillStyle = rgba(FX.fog, 0.12 + 0.04 * Math.sin(x * 0.05 + y * 0.03));
      ctx.fillRect(x + gap / 2, y + gap / 2, c - gap, c - gap);
    }
  }

  private openIceRaw(c: number, gap: number): void {
    const ctx = this.ctx;
    const x = 0;
    const y = 0;
    ctx.fillStyle = this.oceanPal ? rgba(this.pal.open, OCEAN_OPEN_ALPHA) : this.pal.open;
    ctx.fillRect(x + gap / 2, y + gap / 2, c - gap, c - gap);
    {
      ctx.fillStyle = rgba(FX.ice, 0.16);
      ctx.fillRect(x + gap / 2, y + gap / 2, c - gap, c - gap);
      ctx.strokeStyle = rgba('#ffffff', 0.25);
      ctx.lineWidth = Math.max(1, c * 0.04);
      ctx.beginPath();
      ctx.moveTo(x + c * 0.2, y + c * 0.75);
      ctx.lineTo(x + c * 0.45, y + c * 0.5);
      ctx.moveTo(x + c * 0.55, y + c * 0.35);
      ctx.lineTo(x + c * 0.7, y + c * 0.2);
      ctx.stroke();
    }
  }

  /** Картинка плитки из кэша; кэш сбрасывается при смене размера клетки, палитры или сетки. */
  private sprite(name: string, c: number, gap: number, draw: () => void): HTMLCanvasElement {
    const key = `${this.pal.id}|${c}|${this.dpr}|${gap}`;
    if (key !== this.spriteKey) {
      this.sprites.clear();
      this.spriteKey = key;
    }
    let cv = this.sprites.get(name);
    if (cv) return cv;
    cv = document.createElement('canvas');
    cv.width = Math.ceil(c * this.dpr);
    cv.height = Math.ceil(c * this.dpr);
    const octx = cv.getContext('2d')!;
    octx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const saved = this.ctx;
    this.ctx = octx;
    try {
      draw();
    } finally {
      this.ctx = saved;
    }
    this.sprites.set(name, cv);
    return cv;
  }

  /** Выпуклая закрытая плитка (из готовой картинки). */
  private closedTile(x: number, y: number, c: number, gap: number, r: number, scale: number, alpha: number, terrain = 'floor'): void {
    const spr = this.sprite('closed-' + terrain, c, gap, () => this.closedTileRaw(0, 0, c, gap, r, 1, 1, terrain));
    const s = c * scale;
    const ctx = this.ctx;
    const a = ctx.globalAlpha;
    ctx.globalAlpha = alpha;
    ctx.drawImage(spr, x + (c - s) / 2, y + (c - s) / 2, s, s);
    ctx.globalAlpha = a === alpha ? 1 : a;
  }

  private closedTileRaw(x: number, y: number, c: number, gap: number, r: number, scale: number, alpha: number, terrain = 'floor'): void {
    const ctx = this.ctx;
    const s = (c - gap * 2) * scale;
    const ox = x + (c - s) / 2;
    const oy = y + (c - s) / 2;
    const bev = Math.max(1, s * 0.08);
    const P = this.pal;
    if (terrain.startsWith('sand')) {
      ctx.globalAlpha = alpha;
      drawSandTile(ctx, ox, oy, s, r, Number(terrain.slice(4)) || 0);
      ctx.globalAlpha = 1;
      return;
    }
    let base = P.closed;
    if (terrain === 'ice') base = mix(P.closed, FX.ice, 0.35);
    if (terrain === 'fog') base = mix(P.closed, FX.fog, 0.2);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = mix(base, '#000000', 0.28);
    this.roundRect(ox, oy, s, s, r);
    ctx.fill();
    ctx.fillStyle = mix(base, '#ffffff', 0.14);
    this.roundRect(ox, oy, s, s - bev, r);
    ctx.fill();
    ctx.fillStyle = base;
    this.roundRect(ox + bev * 0.6, oy + bev * 0.8, s - bev * 1.2, s - bev * 1.9, r * 0.8);
    ctx.fill();
    if (terrain === 'ice') {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(ox + s * 0.2, oy + s * 0.2, s * 0.25, s * 0.06);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Стена: тёмная кирпичная кладка во всю клетку, без зазоров — сразу читается как
   * сплошное препятствие и не путается с выпуклыми закрытыми плитками.
   */
  private wallTile(x: number, y: number, c: number, gap: number, r: number, scale: number, i: number): void {
    const v = i % 2;
    const spr = this.sprite('wall-' + v, c, gap, () => this.wallTileRaw(0, 0, c, gap, r, 1, v));
    const s = c * scale;
    this.ctx.drawImage(spr, x + (c - s) / 2, y + (c - s) / 2, s, s);
  }

  private wallTileRaw(x: number, y: number, c: number, _gap: number, _r: number, scale: number, i: number): void {
    const ctx = this.ctx;
    const P = this.pal;
    const s = c * scale;
    const ox = x + (c - s) / 2;
    const oy = y + (c - s) / 2;
    const mortar = mix(P.bg, '#000000', 0.35);
    const brick = mix(mix(P.closed, '#6E5A48', 0.45), '#000000', 0.38);
    const hi = mix(brick, '#ffffff', 0.18);
    ctx.fillStyle = mortar;
    ctx.fillRect(ox, oy, s, s);
    const rows = 3;
    const bh = s / rows;
    const m = Math.max(1, s * 0.05);
    for (let rr = 0; rr < rows; rr++) {
      const off = (rr + (i % 2)) % 2 === 0 ? 0 : 0.5;
      for (let k = -1; k < 2; k++) {
        const bx0 = ox + (k + off) * (s / 2);
        const bx = Math.max(ox, bx0) + m / 2;
        const bw = Math.min(ox + s, bx0 + s / 2) - Math.max(ox, bx0) - m;
        if (bw <= 1) continue;
        const by = oy + rr * bh + m / 2;
        ctx.fillStyle = brick;
        ctx.fillRect(bx, by, bw, bh - m);
        ctx.fillStyle = hi;
        ctx.fillRect(bx, by, bw, Math.max(1, (bh - m) * 0.18));
      }
    }
  }

  private portal(x: number, y: number, c: number, color: string, now: number): void {
    const ctx = this.ctx;
    const cx = x + c / 2;
    const cy = y + c / 2;
    const rot = now / 600;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = c * 0.4;
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = rgba(color, 0.9 - k * 0.25);
      ctx.lineWidth = Math.max(1.5, c * (0.08 - k * 0.015));
      ctx.beginPath();
      ctx.arc(cx, cy, c * (0.36 - k * 0.09), rot + k, rot + k + Math.PI * 1.5);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = rgba(color, 0.25);
    ctx.beginPath();
    ctx.arc(cx, cy, c * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  private crackMark(x: number, y: number, c: number): void {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(255,90,90,0.8)';
    ctx.lineWidth = Math.max(1, c * 0.04);
    ctx.beginPath();
    ctx.moveTo(x + c * 0.15, y + c * 0.18);
    ctx.lineTo(x + c * 0.3, y + c * 0.32);
    ctx.lineTo(x + c * 0.22, y + c * 0.45);
    ctx.lineTo(x + c * 0.38, y + c * 0.6);
    ctx.stroke();
  }

  private flagIcon(x: number, y: number, c: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = FX.flag;
    ctx.fillRect(x + c * 0.36, y + c * 0.22, c * 0.07, c * 0.56);
    ctx.beginPath();
    ctx.moveTo(x + c * 0.43, y + c * 0.22);
    ctx.lineTo(x + c * 0.74, y + c * 0.36);
    ctx.lineTo(x + c * 0.43, y + c * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(x + c * 0.28, y + c * 0.74, c * 0.3, c * 0.06);
  }

  private mineIcon(x: number, y: number, c: number, color: string, alpha: number): void {
    const ctx = this.ctx;
    if (this.oceanPal) {
      drawFugu(ctx, x + c / 2, y + c / 2, c, color === '#fff' ? 'puffed' : 'calm', alpha, performance.now());
      return;
    }
    const cx = x + c / 2;
    const cy = y + c / 2;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, c * 0.07);
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 4;
      ctx.moveTo(cx + Math.cos(a) * c * 0.32, cy + Math.sin(a) * c * 0.32);
      ctx.lineTo(cx - Math.cos(a) * c * 0.32, cy - Math.sin(a) * c * 0.32);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, c * 0.21, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(cx - c * 0.07, cy - c * 0.07, c * 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}
