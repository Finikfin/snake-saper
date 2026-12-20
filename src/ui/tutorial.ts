// Обучение 16.3 / 16.8: маленькая история вместо текста правил.
// Режиссёр ведёт сцены поверх обычной игры: смерти нет (ядро делает отскок), змейка стоит,
// пока игрок не свайпнет. Текст — только строка цели под полем и облачка ≤ 4 слов.
import { sound } from '../audio/audio';
import { closedSafeCount, idx, moveTarget, neighbors4 } from '../core/board';
import type { Game } from '../core/game';
import type { GameEvent } from '../core/types';
import { newTutView, SCENE, type TutView } from '../render/oceanfx';
import type { Renderer } from '../render/renderer';
import { LANG } from '../render/theme';

export interface TutHooks {
  /** Поле поменяло размер: пересчитать раскладку; introAt — когда плиткам «проявиться». */
  relayout(introAt: number): void;
  /** Строка цели под полем. */
  setGoal(text: string): void;
  /** Экран итога «Головастик готов к океану». */
  finish(): void;
}

type Stage = 'birth' | 'swim' | 'grow' | 'dig' | 'wrapIntro' | 'wrap' | 'pearl' | 'done';

const FUGU = { x: 6, y: 4 };

export class TutorialDirector {
  stage: Stage = 'birth';
  private t0: number;
  private view: TutView;
  private sandTotal = 0;
  private gold = 0;
  private fugu = -1;
  private finishAt = 0;
  private birthMarks = new Set<string>();

  constructor(private g: Game, private r: Renderer, private hooks: TutHooks, now: number) {
    this.view = newTutView();
    r.ocean.tut = this.view;
    r.ocean.help = false;
    this.t0 = now;
    this.view.birthAt = now;
    this.view.birthCell = g.headIndex;
    this.view.hideSnake = true;
    // Поле проявится волной от центра после вылупления.
    hooks.relayout(now + 1900);
    hooks.setGoal('');
  }

  /** Множитель скорости игрового времени на кадр: сцены останавливают игру, у фуги — в 3 раза медленнее. */
  speed(now: number): number {
    switch (this.stage) {
      case 'birth':
      case 'grow':
      case 'wrapIntro':
        return 0;
      case 'pearl':
        return now - this.t0 < 450 ? 0.25 : 1;
      case 'dig':
        return this.r.ocean.scaredCell >= 0 ? 1 / 3 : 1;
      default:
        return 1;
    }
  }

  /** Тап по полю: сцену рождения можно пропустить. */
  tap(now: number): boolean {
    if (this.stage !== 'birth') return false;
    this.toSwim(now);
    return true;
  }

  /** Победу уровня обрабатывает обучение, а не общий экран результатов. */
  consumes(e: GameEvent): boolean {
    return e.type === 'levelComplete' || e.type === 'death';
  }

  onEvents(events: GameEvent[], now: number): void {
    for (const e of events) {
      switch (e.type) {
        case 'plankton': {
          const eaten = 3 - e.left;
          sound.eat(eaten);
          this.hooks.setGoal(`Съешь планктон · ${eaten} из 3`);
          if (e.left === 0) this.toGrow(now);
          break;
        }
        case 'bump':
          if (e.cause === 'mine') {
            sound.fuguBump();
            window.setTimeout(() => sound.rollback(), 220);
            this.caption(e.i, 'Ай! Это фуга', LANG.danger, now, 1800);
          } else {
            sound.rollback();
          }
          this.view.arrows = true;
          break;
        case 'cellOpened':
          if (e.by === 'head' && this.stage === 'dig') sound.dig();
          break;
        case 'areaDefused':
          if (this.fugu >= 0 && e.mines.includes(this.fugu)) this.toPearl(now);
          break;
        case 'shrink':
          for (let k = 0; k < e.n; k++) window.setTimeout(() => sound.pop(k), 120 + k * 140);
          break;
        default:
          break;
      }
    }
  }

  frame(now: number): void {
    const g = this.g;
    const v = this.view;
    const t = now - this.t0;
    switch (this.stage) {
      case 'birth': {
        const mark = (k: string, at: number, fn: () => void) => {
          if (t >= at && !this.birthMarks.has(k)) {
            this.birthMarks.add(k);
            fn();
          }
        };
        mark('splash', 600, () => {
          sound.splash();
          this.r.shakeFor(now, 260, 8);
        });
        mark('crack', 1500, () => sound.eggCrack());
        mark('hatch', 2000, () => {
          v.hideSnake = false;
          this.r.popAt = now;
          this.r.setEmotion('happy', now, 900);
          sound.hatch();
        });
        if (t >= SCENE.birth) this.toSwim(now);
        break;
      }
      case 'swim':
        v.edgeShimmer = true;
        break;
      case 'grow':
        if (t >= SCENE.fall + 250) {
          this.stage = 'dig';
          this.t0 = now;
          v.arrows = true;
          v.nearNumbers = true;
          this.r.ocean.help = true;
          this.sandTotal = closedSafeCount(g.board);
          this.hooks.setGoal(`Раскопай весь песок, кроме фуги · 0 из ${this.sandTotal}`);
        }
        break;
      case 'dig': {
        const left = closedSafeCount(g.board);
        this.hooks.setGoal(`Раскопай весь песок, кроме фуги · ${this.sandTotal - left} из ${this.sandTotal}`);
        // Следующий ход ведёт в фугу: клетка дрожит, глаза испуганные, тик медленнее.
        const q = g.snake.queue[0] ?? g.snake.dir;
        const tgt = moveTarget(g.board, g.headIndex, q);
        const danger = g.state === 'playing' && !g.board.cells[tgt].open && g.board.cells[tgt].mine;
        this.r.ocean.scaredCell = danger ? tgt : -1;
        if (danger) this.r.setEmotion('scared', now, 150);
        if (left === 0) this.toWrapIntro(now);
        break;
      }
      case 'wrapIntro':
        if (t >= SCENE.ghost) {
          this.stage = 'wrap';
          this.t0 = now;
          v.ghostAt = -1;
        }
        break;
      case 'wrap': {
        const occ = g.occupancy();
        const k = v.goldCells.filter((i) => occ.has(i)).length;
        if (k > this.gold) sound.wrapNote(k - 1);
        this.gold = k;
        this.hooks.setGoal(`Обвей фугу телом · ${k} из ${v.goldCells.length}`);
        break;
      }
      case 'pearl':
        if (now >= this.finishAt) {
          this.stage = 'done';
          sound.fanfare();
          this.hooks.finish();
        }
        break;
      default:
        break;
    }
  }

  private caption(cell: number, text: string, color: string, now: number, ms: number, delay = 0): void {
    this.view.captions.push({ cell, text, color, t0: now + delay, until: now + delay + ms });
  }

  private toSwim(now: number): void {
    const v = this.view;
    v.birthAt = -1;
    v.hideSnake = false;
    this.stage = 'swim';
    this.t0 = now;
    v.arrows = true;
    this.hooks.setGoal('Съешь планктон · 0 из 3');
  }

  /** Шаг 2: поле растёт, фуга падает и прячется. */
  private toGrow(now: number): void {
    const g = this.g;
    const v = this.view;
    this.stage = 'grow';
    this.t0 = now;
    v.captions = [];
    v.edgeShimmer = false;
    v.arrows = false;
    g.growTutorialField(FUGU);
    this.fugu = idx(g.board, FUGU.x, FUGU.y);
    this.hooks.relayout(now);
    v.fallAt = now + 300;
    v.fallCell = this.fugu;
    this.caption(this.fugu, 'Она здесь', LANG.danger, now, 1300, 800);
    this.caption(idx(g.board, FUGU.x - 1, FUGU.y), 'Цифра = фуги рядом', LANG.safe, now, 3400, 2100);
    window.setTimeout(() => sound.splash(), 800);
    window.setTimeout(() => sound.dig(), 2200);
    this.hooks.setGoal('');
  }

  /** Шаг 4: фуга вылезает, призрак показывает обход, четыре золотые клетки. */
  private toWrapIntro(now: number): void {
    const g = this.g;
    const v = this.view;
    this.stage = 'wrapIntro';
    this.t0 = now;
    v.captions = [];
    this.r.ocean.scaredCell = -1;
    v.nearNumbers = false;
    g.tutorialWrapPhase(this.fugu);
    v.ghostAt = now;
    v.ghostCell = this.fugu;
    v.goldCells = neighbors4(g.board, this.fugu);
    this.caption(this.fugu, 'Обвей фугу', LANG.goal, now, SCENE.ghost);
    this.hooks.setGoal(`Обвей фугу телом · 0 из ${v.goldCells.length}`);
  }

  /** Замкнул: замедление, зум-панч, вспышка, жемчужина, змейка короче и улыбается. */
  private toPearl(now: number): void {
    const v = this.view;
    this.stage = 'pearl';
    this.t0 = now;
    v.goldCells = [];
    v.pearlAt = now;
    v.pearlCell = this.fugu;
    this.r.punch(now, 0.07);
    this.r.burstAt(this.fugu, now, LANG.goal, 30);
    this.r.setEmotion('happy', now, 4000);
    this.caption(this.fugu, 'Короче — значит ловчее', LANG.goal, now, 2800, 500);
    this.hooks.setGoal('Фуга стала жемчужиной');
    this.finishAt = now + 3000;
  }
}
