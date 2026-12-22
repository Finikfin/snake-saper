/**
 * Обучение «Первая минута» (I.5, I.6; farm/DESIGN_DECISIONS.md §4). Чистый модуль, без DOM.
 * Шаги открываются только по фактам из LearnTracker (src/arcade/sim/learn.ts): действие игрока, а не показ.
 * Облачка — до 4 слов, про мины не повторяем. Новый шаг даёт «медленный момент»: замедление ~1,5 с + подсветка.
 */
import { LearnTracker, type SkillId } from '../sim/learn';
import type { Arena } from '../sim/arena';
import firstMinute from '../levels/first-minute.json';
import { arenaRules, type ArenaRules } from '../sim/rules';
import type { LevelLayout } from '../../camp/level-world';
import { kx, ky } from '../../evo/world';

export type RingTarget = 'ahead' | 'berry' | 'hit' | null;

export interface TutorialStep {
  /** Навык, факт которого закрывает шаг. */
  skill: SkillId;
  /** Облачко: не больше 4 слов. */
  text: string;
  ring: RingTarget;
}

/** Порядок: цвет клеток → ягода (длина) → цифры → обвивание. Удар по мине — отдельная реакция (REACT). */
export const STEPS: readonly TutorialStep[] = [
  { skill: 'dig0', text: 'Копай клетку в рамке', ring: 'ahead' },
  { skill: 'berry', text: 'Ягода — длина растёт', ring: 'berry' },
  { skill: 'readNumber', text: 'Цифра — мины рядом', ring: null },
  { skill: 'wrapMine', text: 'Обвей мину — лопнет', ring: null },
];

/** Реакция на первый удар по мине: объясняет «длина — это жизнь». Один раз. */
export const REACT: TutorialStep = { skill: 'mineHit', text: 'Длина — это жизнь', ring: 'hit' };

export const SLOW_FACTOR = 0.35;
export const SLOW_MS = 1500;
/** Сколько мс шаг висит без выполнения, прежде чем уступить следующему (факт при этом не ставится). */
export const STEP_PATIENCE_MS = 12000;
export const REACT_MS = 3000;
/** Пауза после последнего шага перед «Готово», мс. */
export const DONE_DELAY_MS = 1200;

export interface TutorialFrame {
  /** Текст облачка; null — ничего не показывать. */
  text: string | null;
  /** Подсвеченная клетка. */
  ring: { x: number; y: number } | null;
  /** Множитель времени игры: 1 — обычный, SLOW_FACTOR — медленный момент. */
  timeScale: number;
  /** Обучение пройдено. */
  done: boolean;
  /** Закончилось по таймауту шагов без прохождения. */
  timedOut: boolean;
}

export const wordCount = (s: string): number => s.trim().split(/\s+/).filter((w) => w !== '' && !/^[—–-]$/.test(w)).length;

/** Правила и раскладка обучающего уровня из first-minute.json. */
export function tutorialLevel(): { rules: ArenaRules; layout: LevelLayout } {
  const rules = arenaRules('classic', firstMinute.rules as Partial<ArenaRules>);
  const layout: LevelLayout = { ...(firstMinute.layout as LevelLayout), walls: [], chests: [], mines: [...firstMinute.layout.mines] };
  return { rules, layout };
}

export class Tutorial {
  private readonly tracker: LearnTracker;
  private idx = 0;
  private shownAt = -1;
  private slowFrom = -1;
  private reactAt = -1;
  private reacted = false;
  private doneAt = -1;
  private skipped = 0;
  private hitCell: { x: number; y: number } | null = null;

  constructor(tickMs: number) {
    this.tracker = new LearnTracker({ tickMs });
  }

  get learned(): LearnTracker {
    return this.tracker;
  }

  /** Номер текущего шага (STEPS.length — все пройдены). */
  get step(): number {
    return this.idx;
  }

  /** Вызывать каждый кадр с журналом арены и временем в мс (монотонным). */
  update(a: Arena, now: number): TutorialFrame {
    this.tracker.update(a.log);

    // Первая потеря длины на мине: разовое облачко и медленный момент.
    if (!this.reacted) {
      const hit = a.log.find((e) => e.type === 'hit' && e.kind === 'mine');
      if (hit) {
        this.reacted = true;
        this.reactAt = now;
        this.slowFrom = now;
        this.hitCell = hit.cell;
      }
    }

    while (this.idx < STEPS.length && this.tracker.has(STEPS[this.idx].skill)) {
      this.idx++;
      this.shownAt = -1;
    }
    if (this.idx < STEPS.length && this.shownAt >= 0 && now - this.shownAt > STEP_PATIENCE_MS) {
      this.idx++;
      this.skipped++;
      this.shownAt = -1;
    }
    if (this.idx >= STEPS.length && this.doneAt < 0) this.doneAt = now;
    if (this.idx < STEPS.length && this.shownAt < 0) {
      this.shownAt = now;
      this.slowFrom = now;
    }

    const done = this.doneAt >= 0 && now - this.doneAt >= DONE_DELAY_MS;
    const learnedCount = STEPS.filter((s) => this.tracker.has(s.skill)).length;
    const timedOut = done && (learnedCount === 0 || (learnedCount <= 1 && this.skipped >= STEPS.length - 1));
    const slow = this.slowFrom >= 0 && now - this.slowFrom < SLOW_MS;
    if (this.reactAt >= 0 && now - this.reactAt < REACT_MS) {
      return { text: REACT.text, ring: this.hitCell, timeScale: slow ? SLOW_FACTOR : 1, done, timedOut };
    }
    const step = STEPS[this.idx];
    return {
      text: step ? step.text : null,
      ring: step ? this.ringFor(step, a) : null,
      timeScale: slow ? SLOW_FACTOR : 1,
      done,
      timedOut,
    };
  }

  private ringFor(s: TutorialStep, a: Arena): { x: number; y: number } | null {
    const w = a.layout.w;
    const h = a.layout.h;
    const mod = (v: number, n: number) => ((v % n) + n) % n;
    const head = a.run.head;
    if (s.ring === 'ahead') {
      const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[a.run.dir];
      return { x: mod(head.x + d[0], w), y: mod(head.y + d[1], h) };
    }
    if (s.ring === 'berry') {
      let best: { x: number; y: number } | null = null;
      let bd = Infinity;
      for (const k of a.run.level!.alt!.berries) {
        const x = kx(k);
        const y = ky(k);
        const dd = Math.abs(x - head.x) + Math.abs(y - head.y);
        if (dd < bd) {
          bd = dd;
          best = { x, y };
        }
      }
      return best;
    }
    return null;
  }
}
