// Отрисовка эпохи «Первичный океан» (16.4–16.5, 16.8): фуги, события, помощь и сцены обучения.
// Стиль «Сумерки»: плоские силуэты, плоские цифры, без подложек. Язык цвета 16.2:
// опасное — коралловое и острое, безопасное — бирюзовое и круглое, цель — золотая.
import { config } from '../config';
import { isSolid, neighbors4, neighbors8 } from '../core/board';
import type { Game } from '../core/game';
import { solve, type Solved } from '../core/solver';
import { LANG, SAND, mix, rgba } from './theme';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

export type FuguMood = 'calm' | 'puffed' | 'scared';

/** Облачко над объектом: не длиннее 4 слов, в цвете смысла. */
export interface Caption {
  cell: number;
  text: string;
  color: string;
  t0: number;
  until: number;
}

/** Что показывает обучение поверх поля (заполняет ui/tutorial.ts). */
export interface TutView {
  captions: Caption[];
  /** Золотые клетки вокруг фуги (шаг «Обвей»). */
  goldCells: number[];
  /** Мерцание противоположных краёв, когда голова у края. */
  edgeShimmer: boolean;
  /** Стрелки вокруг головы (кроме назад) — «свайпни». */
  arrows: boolean;
  /** Подсветка закрытых клеток вокруг цифры, рядом с которой голова. */
  nearNumbers: boolean;
  hideSnake: boolean;
  /** Сцена рождения: комета → яйцо → головастик. -1 — нет. */
  birthAt: number;
  birthCell: number;
  /** Фуга падает и зарывается (шаг 2). */
  fallAt: number;
  fallCell: number;
  /** Призрак головастика дважды обплывает фугу (шаг 4). */
  ghostAt: number;
  ghostCell: number;
  /** Жемчужина на месте обезвреженной фуги. */
  pearlAt: number;
  pearlCell: number;
}

export function newTutView(): TutView {
  return {
    captions: [], goldCells: [], edgeShimmer: false, arrows: false, nearNumbers: false, hideSnake: false,
    birthAt: -1, birthCell: -1, fallAt: -1, fallCell: -1, ghostAt: -1, ghostCell: -1, pearlAt: -1, pearlCell: -1,
  };
}

/** Длительности сцен обучения, мс. */
export const SCENE = { birth: 2500, fall: 2600, ghost: 2600 };

/** Рыба-фуга: спокойная — круглая и сонная, иглы прижаты; раздутая — красная, иглы торчат, злая мордочка. */
export function drawFugu(ctx: CanvasRenderingContext2D, cx: number, cy: number, c: number, mood: FuguMood, alpha = 1, now = 0): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  const puffed = mood === 'puffed';
  const r = c * (puffed ? 0.36 : 0.27);
  const body = puffed ? LANG.danger : mood === 'scared' ? '#E9DDB8' : '#D8CCA6';
  // Иглы.
  const n = puffed ? 12 : 8;
  ctx.fillStyle = puffed ? mix(LANG.danger, '#000000', 0.25) : mix(body, '#000000', 0.3);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + (puffed ? Math.sin(now / 90) * 0.05 : 0);
    const len = puffed ? c * 0.16 : c * 0.05;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a - 0.18) * r, cy + Math.sin(a - 0.18) * r);
    ctx.lineTo(cx + Math.cos(a) * (r + len), cy + Math.sin(a) * (r + len));
    ctx.lineTo(cx + Math.cos(a + 0.18) * r, cy + Math.sin(a + 0.18) * r);
    ctx.fill();
  }
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  // Светлое брюшко.
  ctx.fillStyle = rgba('#ffffff', puffed ? 0.18 : 0.28);
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.35, r * 0.65, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  // Мордочка.
  ctx.strokeStyle = '#2A1C16';
  ctx.fillStyle = '#2A1C16';
  ctx.lineWidth = Math.max(1, c * 0.035);
  const ey = cy - r * 0.2;
  for (const s of [-1, 1]) {
    const ex = cx + s * r * 0.38;
    if (mood === 'calm') {
      // Сонные глаза-дуги.
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.16, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    } else if (mood === 'scared') {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2A1C16';
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.07, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Злые: брови и зрачки.
      ctx.beginPath();
      ctx.arc(ex, ey + r * 0.05, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(ex - s * r * 0.22, ey - r * 0.25);
      ctx.lineTo(ex + s * r * 0.05, ey - r * 0.12);
      ctx.stroke();
    }
  }
  ctx.beginPath();
  if (puffed) ctx.arc(cx, cy + r * 0.32, r * 0.14, Math.PI * 1.1, Math.PI * 1.9);
  else ctx.arc(cx, cy + r * 0.18, r * 0.1, 0, Math.PI);
  ctx.stroke();
  ctx.restore();
}

/** Три кончика игл из песка над точной фугой. */
export function drawSpikeTips(ctx: CanvasRenderingContext2D, x: number, y: number, c: number, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = LANG.danger;
  for (const [dx, h] of [[-0.16, 0.2], [0, 0.27], [0.16, 0.2]] as const) {
    const bx = x + c / 2 + dx * c;
    const by = y + c * 0.62;
    ctx.beginPath();
    ctx.moveTo(bx - c * 0.05, by);
    ctx.lineTo(bx, by - h * c);
    ctx.lineTo(bx + c * 0.05, by);
    ctx.fill();
  }
  ctx.restore();
}

/** Песчаная плита закрытой клетки (плоско, «Сумерки»): оттенок по номеру. */
export function drawSandTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number, r: number, variant: number): void {
  const base = SAND[variant % SAND.length];
  const rr = (x: number, y: number, w: number, h: number, q: number) => {
    ctx.beginPath();
    ctx.moveTo(x + q, y);
    ctx.arcTo(x + w, y, x + w, y + h, q);
    ctx.arcTo(x + w, y + h, x, y + h, q);
    ctx.arcTo(x, y + h, x, y, q);
    ctx.arcTo(x, y, x + w, y, q);
    ctx.closePath();
  };
  ctx.fillStyle = mix(base, '#000000', 0.22);
  rr(ox, oy, s, s, r);
  ctx.fill();
  ctx.fillStyle = base;
  rr(ox, oy, s, s * 0.92, r);
  ctx.fill();
  // Зёрна песка.
  ctx.fillStyle = rgba('#ffffff', 0.07);
  for (let k = 0; k < 5; k++) {
    const px = ox + s * (0.18 + ((k * 37 + variant * 13) % 64) / 100);
    const py = oy + s * (0.2 + ((k * 53 + variant * 29) % 58) / 100);
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.6, s * 0.025), 0, Math.PI * 2);
    ctx.fill();
  }
}

export class OceanPainter {
  /** Показывать помощь (бирюзовые кольца и иглы над точной фугой). */
  help = false;
  tut: TutView | null = null;
  /** Клетка, куда ведёт следующий ход и где фуга (обучение: клетка дрожит). */
  scaredCell = -1;
  private solved: Solved | null = null;
  private solvedKey = '';
  private boltAt = -1;
  private boltCells: number[] = [];

  /** Знакомство с событием: поле чуть темнеет, объект — в луче прожектора (1,5 с). */
  private spotAt = -1e9;
  private spotCell = -1;
  spot(cell: number, now: number): void {
    this.spotAt = now;
    this.spotCell = cell;
  }

  /** Разряд угря: вспышка вдоль линии. */
  bolt(cells: number[], now: number): void {
    this.boltAt = now;
    this.boltCells = cells;
  }

  private solvedFor(game: Game): Solved {
    const key = `${game.tickCount}|${game.board.size}|${game.minesOnField}`;
    if (!this.solved || key !== this.solvedKey || this.solvedBoard !== game.board) {
      this.solved = solve(game.board);
      this.solvedKey = key;
      this.solvedBoard = game.board;
    }
    return this.solved;
  }
  private solvedBoard: unknown = null;

  /** Всё океанское поверх поля (после света): помощь, события, сцены. headPx — центр головы на экране. */
  draw(ctx: CanvasRenderingContext2D, c: number, game: Game, now: number, clock: number, headPx: { x: number; y: number } | null): void {
    const b = game.board;
    const S = b.size;
    const o = game.ocean;
    const dice = game.dice;
    const playing = game.state === 'playing';
    const cx = (i: number) => ((i % S) + 0.5) * c;
    const cy = (i: number) => (Math.floor(i / S) + 0.5) * c;
    const warnP = (f: string) => (dice && dice.phase === 'warning' && dice.face === f && playing ? clamp01(1 - dice.timer / dice.phaseMs) : -1);
    const active = (f: string) => !!dice && dice.phase === 'active' && dice.face === f;

    // ---------- помощь ----------
    if (this.help && (playing || game.state === 'ready')) {
      const s = this.solvedFor(game);
      const pulse = 0.55 + 0.25 * Math.sin(now / 420);
      ctx.lineWidth = Math.max(1.5, c * 0.06);
      ctx.strokeStyle = rgba(LANG.safe, pulse);
      for (const i of s.safe) {
        if (b.cells[i].open) continue;
        ctx.beginPath();
        ctx.arc(cx(i), cy(i), c * 0.3, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const i of s.mines) if (!b.cells[i].open && !o.exposed.has(i)) drawSpikeTips(ctx, (i % S) * c, Math.floor(i / S) * c, c, 0.9);
    }
    // Навсегда отмеченные фуги (раздувались) — кончики игл.
    for (const i of o.marked) if (b.cells[i].mine && !b.cells[i].open && !o.spikes.has(i)) drawSpikeTips(ctx, (i % S) * c, Math.floor(i / S) * c, c, 0.85);
    // Обучение: фуга, в которую врезались, видна раздутой.
    for (const i of o.exposed) {
      if (!b.cells[i].mine || b.cells[i].open) continue;
      const wrapPhase = game.highlights.includes(i);
      drawFugu(ctx, cx(i), cy(i), c, wrapPhase ? 'scared' : 'puffed', 1, now);
    }

    // ---------- обучение: подсветка у цифры и дрожь клетки с фугой ----------
    const tv = this.tut;
    if (tv?.nearNumbers && playing) {
      const h = game.headIndex;
      const near = neighbors8(b, h).filter((i) => b.cells[i].open && b.cells[i].number > 0);
      ctx.fillStyle = rgba(LANG.safe2, 0.12);
      for (const n of near) for (const j of neighbors8(b, n)) if (!b.cells[j].open && !isSolid(b.cells[j])) ctx.fillRect((j % S) * c + 2, Math.floor(j / S) * c + 2, c - 4, c - 4);
    }
    if (this.scaredCell >= 0 && !b.cells[this.scaredCell].open) {
      const i = this.scaredCell;
      const jx = Math.sin(now / 30) * c * 0.04;
      drawSpikeTips(ctx, (i % S) * c + jx, Math.floor(i / S) * c - c * 0.05, c, 0.7);
    }

    // ---------- пилот: рыбка плывёт по пути, потом бирюзовые точки ----------
    if (o.pilot.length && clock < o.pilotUntil) {
      const fade = clamp01((o.pilotUntil - clock) / 600);
      const swim = clamp01((clock - o.pilotAt) / config.ocean.pilotSwimMs);
      const shown = Math.ceil(swim * o.pilot.length);
      ctx.fillStyle = rgba(LANG.safe, 0.85 * fade);
      for (let k = 0; k < shown; k++) {
        ctx.beginPath();
        ctx.arc(cx(o.pilot[k]), cy(o.pilot[k]), c * 0.11, 0, Math.PI * 2);
        ctx.fill();
      }
      if (swim < 1) {
        const f = swim * (o.pilot.length - 1);
        const a = o.pilot[Math.floor(f)];
        const bb = o.pilot[Math.min(o.pilot.length - 1, Math.floor(f) + 1)];
        const t = f - Math.floor(f);
        const x = cx(a) + (cx(bb) - cx(a)) * (Math.abs(cx(bb) - cx(a)) > c * 1.5 ? 0 : t);
        const y = cy(a) + (cy(bb) - cy(a)) * (Math.abs(cy(bb) - cy(a)) > c * 1.5 ? 0 : t);
        this.smallFish(ctx, x, y, c * 0.42, Math.atan2(cy(bb) - cy(a), cx(bb) - cx(a)), '#9FD8F5', true);
      }
    }

    // ---------- мальки: икра у головы, потом рыбки ----------
    const fryW = warnP('fry');
    if (fryW >= 0 && headPx) {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + now / 600;
        const sw = Math.sin(now / 160 + k) * c * 0.05;
        ctx.fillStyle = rgba('#F7E7B4', 0.85);
        ctx.beginPath();
        ctx.arc(headPx.x + Math.cos(a) * c * 0.62 + sw, headPx.y + Math.sin(a) * c * 0.62, c * 0.07, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const f of o.fry) {
      const t = playing ? game.tickProgress : 0;
      const ang = f.dir === 'right' ? 0 : f.dir === 'left' ? Math.PI : f.dir === 'down' ? Math.PI / 2 : -Math.PI / 2;
      const x = (f.x + 0.5 + Math.cos(ang) * (t - 0.5) * 0.6) * c;
      const y = (f.y + 0.5 + Math.sin(ang) * (t - 0.5) * 0.6) * c;
      this.smallFish(ctx, x, y, c * 0.34, ang, '#CFE8FF', false);
    }

    // ---------- угорь: искры по линии, голова у края, вспышка разряда ----------
    const eelW = warnP('eel');
    if (eelW >= 0 && o.eel.length) {
      for (const i of o.eel) {
        const k = (now / 70 + i * 3.7) % 1;
        ctx.fillStyle = k < 0.5 ? rgba('#FFE066', 0.8) : rgba(LANG.danger, 0.8);
        ctx.fillRect(cx(i) - c * 0.06 + Math.sin(now / 50 + i) * c * 0.25, cy(i) - c * 0.06 + Math.cos(now / 60 + i) * c * 0.25, c * 0.12, c * 0.12);
      }
      const first = o.eel[0];
      const last = o.eel[o.eel.length - 1];
      const horiz = Math.floor(first / S) === Math.floor(last / S);
      const hx = horiz ? -c * 0.2 + eelW * c * 0.5 : cx(first);
      const hy = horiz ? cy(first) : -c * 0.2 + eelW * c * 0.5;
      this.eelHead(ctx, hx, hy, c, horiz ? 0 : Math.PI / 2);
    }
    if (this.boltAt > 0 && now - this.boltAt < 450) {
      const p = (now - this.boltAt) / 450;
      ctx.save();
      ctx.strokeStyle = rgba('#FFF4A0', 1 - p);
      ctx.lineWidth = c * 0.16 * (1 - p);
      ctx.shadowColor = '#FFE066';
      ctx.shadowBlur = c * 0.8;
      ctx.beginPath();
      this.boltCells.forEach((i, k) => {
        const jx = (Math.sin(i * 12.9 + now / 20) * c) / 6;
        if (k) ctx.lineTo(cx(i) + jx, cy(i) - jx);
        else ctx.moveTo(cx(i), cy(i));
      });
      ctx.stroke();
      ctx.restore();
    }
    if (o.reveal.length && clock < o.revealUntil) {
      const a = clamp01((o.revealUntil - clock) / 500);
      for (const i of o.reveal) if (b.cells[i].mine && !b.cells[i].open) drawFugu(ctx, cx(i), cy(i), c, 'calm', 0.85 * a, now);
    }

    // ---------- фуги раздуваются ----------
    const puffW = warnP('puff');
    if (puffW >= 0) {
      for (const m of o.puff) {
        const jx = Math.sin(now / 28 + m) * c * 0.05;
        drawSpikeTips(ctx, (m % S) * c + jx, Math.floor(m / S) * c, c, 0.6 + 0.4 * puffW);
        ctx.strokeStyle = rgba(LANG.danger, 0.5 + 0.4 * Math.sin(now / 120));
        ctx.lineWidth = Math.max(1.5, c * 0.06);
        for (const n of neighbors4(b, m)) ctx.strokeRect((n % S) * c + 3, Math.floor(n / S) * c + 3, c - 6, c - 6);
      }
    }
    if (active('puff')) {
      for (const i of o.spikes) {
        if (o.puff.includes(i)) continue;
        ctx.fillStyle = rgba(LANG.danger, 0.18);
        ctx.fillRect((i % S) * c + 1, Math.floor(i / S) * c + 1, c - 2, c - 2);
        // Иглы, торчащие в клетку соседа.
        ctx.fillStyle = LANG.danger;
        for (let k = 0; k < 3; k++) {
          const bx = (i % S) * c + c * (0.25 + k * 0.25);
          const by = Math.floor(i / S) * c + c * 0.7;
          ctx.beginPath();
          ctx.moveTo(bx - c * 0.06, by);
          ctx.lineTo(bx, by - c * 0.3);
          ctx.lineTo(bx + c * 0.06, by);
          ctx.fill();
        }
      }
      for (const m of o.puff) if (b.cells[m].mine) drawFugu(ctx, cx(m), cy(m), c, 'puffed', 1, now);
    }

    // ---------- щупальце: тени присосок, кончик у края, удар и стена ----------
    const tenW = warnP('tentacle');
    if (tenW >= 0 && o.tentacle.length) {
      for (const i of o.tentacle) {
        ctx.fillStyle = rgba('#2B0F2A', 0.25 + 0.3 * tenW);
        for (const [dx, dy] of [[-0.18, -0.12], [0.16, 0.1], [-0.05, 0.22]]) {
          ctx.beginPath();
          ctx.arc(cx(i) + dx * c, cy(i) + dy * c, c * 0.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const e = o.tentacle[0];
      ctx.fillStyle = rgba('#B24A6E', 0.9);
      ctx.beginPath();
      ctx.arc(cx(e), cy(e), c * 0.18 * (0.6 + tenW * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    if (o.tentacleWall && o.tentacle.length) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#8E3A5A';
      ctx.lineWidth = c * 0.78;
      ctx.beginPath();
      o.tentacle.forEach((i, k) => (k ? ctx.lineTo(cx(i), cy(i)) : ctx.moveTo(cx(i), cy(i))));
      ctx.stroke();
      ctx.fillStyle = '#E8A9C0';
      for (const i of o.tentacle) {
        ctx.beginPath();
        ctx.arc(cx(i), cy(i), c * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ---------- пузырь на голове ----------
    if (game.hasBubble && headPx) {
      const left = game.ocean.bubbleUntil - clock;
      const blink = left < config.ocean.bubbleBlinkMs && Math.floor(now / 180) % 2 === 0;
      if (!blink) {
        ctx.save();
        ctx.strokeStyle = rgba(LANG.safe2, 0.85);
        ctx.fillStyle = rgba(LANG.safe2, 0.12);
        ctx.lineWidth = Math.max(1.5, c * 0.05);
        ctx.beginPath();
        ctx.arc(headPx.x, headPx.y, c * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = rgba('#ffffff', 0.7);
        ctx.beginPath();
        ctx.ellipse(headPx.x - c * 0.3, headPx.y - c * 0.32, c * 0.12, c * 0.06, -0.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Прожектор знакомства с событием.
    const sp = (now - this.spotAt) / config.ocean.introMs;
    if (sp >= 0 && sp < 1 && this.spotCell >= 0) {
      const a = Math.sin(sp * Math.PI) * 0.45;
      const x = cx(this.spotCell);
      const y = cy(this.spotCell);
      const W = S * c;
      const g = ctx.createRadialGradient(x, y, c * 0.8, x, y, c * 2.6);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, W);
    }
    if (tv) this.drawTut(ctx, c, game, now, tv, headPx);
  }

  /** Сцены и подсказки обучения. */
  private drawTut(ctx: CanvasRenderingContext2D, c: number, game: Game, now: number, tv: TutView, headPx: { x: number; y: number } | null): void {
    const b = game.board;
    const S = b.size;
    const W = S * c;
    const cx = (i: number) => ((i % S) + 0.5) * c;
    const cy = (i: number) => (Math.floor(i / S) + 0.5) * c;

    // Мерцание противоположных краёв: сквозной край.
    if (tv.edgeShimmer && headPx) {
      const h = game.snake.head;
      const a = 0.35 + 0.3 * Math.sin(now / 120);
      ctx.fillStyle = rgba(LANG.safe, a);
      const t = Math.max(3, c * 0.1);
      if (h.x === 0 || h.x === S - 1) {
        ctx.fillRect(0, 0, t, W);
        ctx.fillRect(W - t, 0, t, W);
      }
      if (h.y === 0 || h.y === S - 1) {
        ctx.fillRect(0, 0, W, t);
        ctx.fillRect(0, W - t, W, t);
      }
    }

    // Стрелки вокруг головы, кроме назад.
    if (tv.arrows && headPx && game.state === 'ready') {
      const back = game.snake.dir;
      const opp = back === 'left' ? 'right' : back === 'right' ? 'left' : back === 'up' ? 'down' : 'up';
      const k = 0.5 + 0.5 * Math.sin(now / 160);
      ctx.fillStyle = rgba(LANG.safe, 0.55 + 0.4 * k);
      for (const [d, ang] of [['right', 0], ['down', Math.PI / 2], ['left', Math.PI], ['up', -Math.PI / 2]] as const) {
        if (d === opp) continue;
        const r = c * (0.95 + 0.12 * k);
        const x = headPx.x + Math.cos(ang) * r;
        const y = headPx.y + Math.sin(ang) * r;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(c * 0.18, 0);
        ctx.lineTo(-c * 0.1, -c * 0.16);
        ctx.lineTo(-c * 0.1, c * 0.16);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Золотые клетки вокруг фуги: пунктир, занятая телом — заливка; кольцо растёт.
    if (tv.goldCells.length) {
      const occ = game.occupancy();
      let filled = 0;
      for (const i of tv.goldCells) {
        const x = (i % S) * c;
        const y = Math.floor(i / S) * c;
        if (occ.has(i)) {
          filled++;
          ctx.fillStyle = rgba(LANG.goal, 0.45);
          ctx.fillRect(x + 2, y + 2, c - 4, c - 4);
        }
        ctx.save();
        ctx.setLineDash([c * 0.12, c * 0.09]);
        ctx.lineDashOffset = -now / 40;
        ctx.strokeStyle = rgba(LANG.goal, 0.95);
        ctx.lineWidth = Math.max(2, c * 0.07);
        ctx.strokeRect(x + 3, y + 3, c - 6, c - 6);
        ctx.restore();
      }
      const f = game.highlights[0];
      if (f !== undefined && filled > 0 && b.cells[f].mine) {
        ctx.strokeStyle = rgba(LANG.goal, 0.9);
        ctx.lineWidth = Math.max(2, c * 0.08);
        ctx.beginPath();
        ctx.arc(cx(f), cy(f), c * 0.45, -Math.PI / 2, -Math.PI / 2 + (filled / tv.goldCells.length) * Math.PI * 2);
        ctx.stroke();
      }
    }

    // Призрак головастика обплывает фугу дважды.
    if (tv.ghostAt >= 0 && tv.ghostCell >= 0) {
      const p = (now - tv.ghostAt) / SCENE.ghost;
      if (p >= 0 && p < 1) {
        const fx = cx(tv.ghostCell);
        const fy = cy(tv.ghostCell);
        for (let k = 0; k < 6; k++) {
          const a = p * Math.PI * 4 - k * 0.22;
          const x = fx + Math.cos(a) * c * 1.05;
          const y = fy + Math.sin(a) * c * 1.05;
          ctx.fillStyle = rgba('#DDD3FF', (k === 0 ? 0.55 : 0.35) * (1 - k / 7));
          ctx.beginPath();
          ctx.arc(x, y, c * (k === 0 ? 0.42 : 0.34 - k * 0.04), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Фуга падает, лучи к цифрам, зарывается.
    if (tv.fallAt >= 0 && tv.fallCell >= 0) {
      const t = now - tv.fallAt;
      const fx = cx(tv.fallCell);
      const fy = cy(tv.fallCell);
      if (t < SCENE.fall) {
        const drop = easeOut(clamp01(t / 520));
        const sink = clamp01((t - 1900) / 500);
        const y = -c + (fy + c) * drop + sink * c * 0.35;
        if (t > 520 && t < 1900) {
          ctx.save();
          ctx.setLineDash([c * 0.1, c * 0.08]);
          ctx.strokeStyle = rgba(LANG.goal, 0.75);
          ctx.lineWidth = Math.max(1.5, c * 0.05);
          for (const n of neighbors8(b, tv.fallCell)) {
            if (!b.cells[n].open || b.cells[n].number === 0) continue;
            ctx.beginPath();
            ctx.moveTo(fx, fy);
            ctx.lineTo(cx(n), cy(n));
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, sink > 0 ? fy + c * 0.5 : W);
        ctx.clip();
        drawFugu(ctx, fx, y, c, 'calm', 1 - sink * 0.9, now);
        ctx.restore();
        if (sink > 0 && sink < 1) {
          ctx.fillStyle = rgba(SAND[0], 0.7 * (1 - sink));
          for (let k = 0; k < 6; k++) {
            ctx.beginPath();
            ctx.arc(fx + Math.cos(k) * c * 0.4 * sink, fy + c * 0.2 - sink * c * 0.3 * Math.abs(Math.sin(k)), c * 0.1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // Жемчужина на месте фуги.
    if (tv.pearlAt >= 0 && tv.pearlCell >= 0) {
      const p = clamp01((now - tv.pearlAt) / 450);
      const x = cx(tv.pearlCell);
      const y = cy(tv.pearlCell);
      const r = c * 0.24 * (0.4 + 0.6 * easeOut(p));
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, '#F4EEFF');
      g.addColorStop(1, '#C9C1E0');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Рождение: комета падает в клетку старта, вспышка, яйцо трескается, головастик выскакивает.
    if (tv.birthAt >= 0 && tv.birthCell >= 0) this.drawBirth(ctx, c, now - tv.birthAt, cx(tv.birthCell), cy(tv.birthCell), W);

    // Облачка.
    tv.captions = tv.captions.filter((q) => now < q.until);
    for (const q of tv.captions) this.caption(ctx, c, W, cx(q.cell), cy(q.cell), q.text, q.color, clamp01((now - q.t0) / 200) * clamp01((q.until - now) / 250));
  }

  private drawBirth(ctx: CanvasRenderingContext2D, c: number, t: number, x: number, y: number, W: number): void {
    if (t < 0 || t > SCENE.birth) return;
    // 0–600 мс: комета наискосок.
    if (t < 600) {
      const p = t / 600;
      const sx = x - W * 0.8 * (1 - p);
      const sy = y - W * 0.9 * (1 - p);
      const g = ctx.createLinearGradient(sx, sy, sx - W * 0.25, sy - W * 0.28);
      g.addColorStop(0, rgba('#FFF2C4', 0.95));
      g.addColorStop(1, rgba('#FFC978', 0));
      ctx.strokeStyle = g;
      ctx.lineWidth = c * 0.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - W * 0.25, sy - W * 0.28);
      ctx.stroke();
      ctx.fillStyle = '#FFF6DA';
      ctx.beginPath();
      ctx.arc(sx, sy, c * 0.26, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    // 600–900: вспышка и кольцо.
    if (t < 1000) {
      const p = (t - 600) / 400;
      ctx.strokeStyle = rgba(LANG.safe2, 1 - p);
      ctx.lineWidth = c * 0.12;
      ctx.beginPath();
      ctx.arc(x, y, c * (0.4 + p * 2.2), 0, Math.PI * 2);
      ctx.stroke();
    }
    // 900–2000: яйцо качается и трескается.
    if (t < 2000) {
      const wob = Math.sin(t / 70) * 0.18 * clamp01((t - 900) / 300);
      ctx.save();
      ctx.translate(x, y + c * 0.08);
      ctx.rotate(wob);
      ctx.fillStyle = '#F3EEDC';
      ctx.beginPath();
      ctx.ellipse(0, 0, c * 0.3, c * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      if (t > 1500) {
        ctx.strokeStyle = '#7A6D58';
        ctx.lineWidth = Math.max(1, c * 0.04);
        ctx.beginPath();
        ctx.moveTo(-c * 0.28, -c * 0.02);
        ctx.lineTo(-c * 0.12, -c * 0.12);
        ctx.lineTo(0, 0);
        ctx.lineTo(c * 0.12, -c * 0.12);
        ctx.lineTo(c * 0.28, -c * 0.02);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    // 2000–2500: скорлупки разлетаются (головастик рисуется самой змейкой с упругим масштабом).
    const p = (t - 2000) / 500;
    ctx.fillStyle = rgba('#F3EEDC', 1 - p);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(x + s * c * (0.3 + p * 0.6), y + c * (0.1 + p * 0.5), c * 0.18, c * 0.12, s * p * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Облачко с текстом над клеткой (не перекрывает поле: маленькое, у объекта). */
  private caption(ctx: CanvasRenderingContext2D, c: number, W: number, x: number, y: number, text: string, color: string, a: number): void {
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    const fs = Math.max(11, Math.round(c * 0.34));
    ctx.font = `800 ${fs}px "Segoe UI", system-ui, sans-serif`;
    const w = ctx.measureText(text).width + fs * 1.1;
    const h = fs * 1.7;
    let bx = x - w / 2;
    let by = y - c * 0.75 - h;
    if (by < 2) by = y + c * 0.75;
    bx = Math.max(2, Math.min(W - w - 2, bx));
    ctx.fillStyle = 'rgba(6,16,28,0.88)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    const r = h / 2;
    ctx.beginPath();
    ctx.moveTo(bx + r, by);
    ctx.arcTo(bx + w, by, bx + w, by + h, r);
    ctx.arcTo(bx + w, by + h, bx, by + h, r);
    ctx.arcTo(bx, by + h, bx, by, r);
    ctx.arcTo(bx, by, bx + w, by, r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + w / 2, by + h / 2 + 1);
    ctx.restore();
  }

  private smallFish(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, ang: number, color: string, stripes: boolean): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 0, len * 0.5, len * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-len * 0.42, 0);
    ctx.lineTo(-len * 0.75, -len * 0.22);
    ctx.lineTo(-len * 0.75, len * 0.22);
    ctx.closePath();
    ctx.fill();
    if (stripes) {
      ctx.fillStyle = rgba('#1B3550', 0.8);
      for (const k of [-0.15, 0.08]) ctx.fillRect(len * k, -len * 0.24, len * 0.08, len * 0.48);
    }
    ctx.fillStyle = '#0B1A2A';
    ctx.beginPath();
    ctx.arc(len * 0.28, -len * 0.06, len * 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private eelHead(ctx: CanvasRenderingContext2D, x: number, y: number, c: number, ang: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = '#3E5C3A';
    ctx.beginPath();
    ctx.ellipse(0, 0, c * 0.45, c * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFE066';
    ctx.beginPath();
    ctx.arc(c * 0.22, -c * 0.06, c * 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
