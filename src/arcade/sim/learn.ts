/**
 * Трекер понимания механик (I.5, I.6). Чистый модуль: читает журнал ArenaEvent и хранит ФАКТЫ действий
 * игрока, а не показы подсказок. Показ облачка навыком не считается — засчитывает только событие.
 * Правило гарантии: навык ставится по однозначному действию (одно событие) или по ≥2 подтверждениям.
 */
import type { ArenaEvent } from './metrics';

export type SkillId = 'dig0' | 'readNumber' | 'berry' | 'mineHit' | 'wrapMine' | 'dodgeTelegraph';
export const SKILLS: readonly SkillId[] = ['dig0', 'readNumber', 'berry', 'mineHit', 'wrapMine', 'dodgeTelegraph'];

/** Сколько подтверждений нужно навыкам, чьё одно событие неоднозначно. */
export const CONFIRMATIONS = 2;
/** Окно «остался жив и продолжил движение» после удара по мине, мс. */
export const SURVIVE_MS = 2000;

export interface SkillFact {
  /** тик, на котором навык подтверждён */
  tick: number;
}
export type LearnState = Partial<Record<SkillId, SkillFact>>;

export interface LearnOptions {
  /** длительность тика, мс — для окна «жив 2 с после удара» */
  tickMs: number;
}

/**
 * Какие навыки подтверждены журналом. Не мутирует вход; идемпотентна: тот же журнал — тот же результат.
 *  - dig0: событие dig с kind 'zero' (открыт ноль) ИЛИ раскопки игрока в ≥2 разных тика;
 *  - readNumber: ≥2 события skirt (обошёл закрытую клетку по цифре); обход, закончившийся ударом на той же клетке, не в счёт;
 *  - berry: событие berry;
 *  - mineHit: hit по мине + в течение SURVIVE_MS игрок сделал шаг (move) и не умер;
 *  - wrapMine: wrap с kind 'mine' (охотник и моб не в счёт);
 *  - dodgeTelegraph: ≥2 dodge, у каждого раньше был threat того же вида (угроза без предупреждения не в счёт).
 */
export function learnFrom(log: readonly ArenaEvent[], opt: LearnOptions): LearnState {
  const out: LearnState = {};
  const set = (id: SkillId, tick: number) => {
    if (!out[id]) out[id] = { tick };
  };
  const windowTicks = Math.max(1, Math.ceil(SURVIVE_MS / Math.max(1, opt.tickMs)));

  const digTicks = new Set<number>();
  let skirts = 0;
  const pending = new Map<string, number>(); // вид угрозы → предупреждений, ещё не закрытых уворотом
  let dodges = 0;

  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    switch (e.type) {
      case 'dig':
        if (e.kind === 'zero') set('dig0', e.tick);
        digTicks.add(e.tick);
        if (digTicks.size >= CONFIRMATIONS) set('dig0', e.tick);
        break;
      case 'skirt': {
        if (e.kind !== 'number') break;
        const hurt = log.some((h) => h.type === 'hit' && h.tick === e.tick && h.cell.x === e.cell.x && h.cell.y === e.cell.y);
        if (hurt) break;
        if (++skirts >= CONFIRMATIONS) set('readNumber', e.tick);
        break;
      }
      case 'berry':
        set('berry', e.tick);
        break;
      case 'hit':
        if (e.kind === 'mine' && !out.mineHit) {
          let dead = false;
          let moved = false;
          for (let j = i + 1; j < log.length && log[j].tick <= e.tick + windowTicks; j++) {
            if (log[j].type === 'death') dead = true;
            if (log[j].type === 'move' && log[j].tick > e.tick) moved = true;
          }
          if (!dead && moved) set('mineHit', e.tick);
        }
        break;
      case 'wrap':
        if (e.kind === 'mine') set('wrapMine', e.tick);
        break;
      case 'threat':
        pending.set(e.kind ?? '', (pending.get(e.kind ?? '') ?? 0) + 1);
        break;
      case 'dodge': {
        const k = e.kind ?? '';
        const n = pending.get(k) ?? 0;
        if (n > 0) {
          pending.set(k, n - 1);
          if (++dodges >= CONFIRMATIONS) set('dodgeTelegraph', e.tick);
        }
        break;
      }
    }
  }
  return out;
}

/** Непройденные навыки: не считаются выученными, подсказка один раз покажется, когда ситуация случится сама. */
export const unproven = (s: LearnState): SkillId[] => SKILLS.filter((id) => !s[id]);

/** Инкрементальный трекер: факт, однажды поставленный, не снимается и не перезаписывается. */
export class LearnTracker {
  private readonly state: LearnState = {};
  constructor(private readonly opt: LearnOptions) {}
  /** Передать весь журнал арены (можно каждый тик). Возвращает навыки, подтверждённые только что. */
  update(log: readonly ArenaEvent[]): SkillId[] {
    const next = learnFrom(log, this.opt);
    const fresh = SKILLS.filter((id) => next[id] && !this.state[id]);
    for (const id of fresh) this.state[id] = next[id];
    return fresh;
  }
  has(id: SkillId): boolean {
    return !!this.state[id];
  }
  get facts(): Readonly<LearnState> {
    return this.state;
  }
}
