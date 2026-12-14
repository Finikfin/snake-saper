/** Журнал событий арены (I.4). Модуль чистый: ничего не знает об игре, только считает. */
export type ArenaEventType =
  | 'dig' // раскопана клетка
  | 'berry' // съедена ягода (+1)
  | 'grow' // куст вырастил ягоды (`kind: bush`)
  | 'bonus' // взят бонус
  | 'bonus_break' // бонус разрушил `count` закрытых клеток
  | 'threat' // угроза объявлена (красная зона)
  | 'dodge' // угроза не попала
  | 'hit' // потеря длины (мина, моб)
  | 'near_miss' // «на волосок»
  | 'wrap' // обвили мину или моба
  | 'skirt' // обошли закрытую клетку, на которую указывает цифра (`kind: number`)
  | 'regrow' // раскопанная клетка заросла новой стеной (`kind`: mine — со зреющей миной)
  | 'scroll' // «Выживание»: поле сдвинулось на ряд (kind: depthN)
  | 'unlock' // открыт новый контент (`kind` — id)
  | 'move' // шаг змейки; `toward` — к цели ли
  | 'death';

export interface ArenaEvent {
  tick: number;
  type: ArenaEventType;
  cell: { x: number; y: number };
  /** длина змейки ПОСЛЕ события */
  length: number;
  /** подвид: вид угрозы, id контента */
  kind?: string;
  /** для death: причина */
  cause?: string;
  /** для bonus_break: число разрушенных клеток */
  count?: number;
  /** для threat: предупреждение не опасно (пустая трава зарастает без мины) — видно игроку, но не в счёт угроз (T-313) */
  harmless?: boolean;
  /** для move: шаг приблизил к цели */
  toward?: boolean;
}

export interface LevelMeta {
  tickMs: number;
  startLength: number;
  /** закрытых клеток на старте уровня */
  closedCells: number;
  /** длительность уровня в тиках; по умолчанию — тик последнего события */
  durationTicks?: number;
}

export interface BotRun {
  skill: number;
  survived: boolean;
}

export interface LevelMetrics {
  timeToFirstBonusSec: number | null;
  eventsPerMin: number;
  longestQuietSec: number;
  threatsPerMin: number;
  threatsDodged: number;
  dodgeRatio: number;
  nearMissPerMin: number;
  lengthDamage: number;
  deathCauses: Record<string, number>;
  uniqueSituations: number;
  newContent: number;
  botSurvival: Record<number, number>;
  idleShare: number;
  bonusDestroyedShare: number;
}

/** Событиями считается всё, кроме шагов `move`: шаги идут каждый тик и ничего не говорят. */
const isEvent = (e: ArenaEvent) => e.type !== 'move';

export function computeLevelMetrics(
  log: readonly ArenaEvent[],
  meta: LevelMeta,
  botRuns: readonly BotRun[] = [],
): LevelMetrics {
  const events = [...log].sort((a, b) => a.tick - b.tick);
  const lastTick = events.length ? events[events.length - 1].tick : 0;
  const durTicks = Math.max(meta.durationTicks ?? lastTick, 0);
  const sec = (t: number) => (t * meta.tickMs) / 1000;
  const minutes = sec(durTicks) / 60;
  const perMin = (n: number) => (minutes > 0 ? n / minutes : 0);
  const real = events.filter(isEvent);

  // 1. время до первого бонуса
  const firstBonus = events.find((e) => e.type === 'bonus');

  // 3. самая долгая пауза (старт и конец уровня тоже границы)
  let quiet = 0;
  let prev = 0;
  for (const e of real) {
    quiet = Math.max(quiet, e.tick - prev);
    prev = e.tick;
  }
  quiet = Math.max(quiet, durTicks - prev);

  // 4. угрозы
  const threats = real.filter((e) => e.type === 'threat' && !e.harmless).length;
  const dodged = real.filter((e) => e.type === 'dodge').length;

  // 6. урон по длине: только события hit, падение длины относительно предыдущего события
  let curLen = meta.startLength;
  let damage = 0;
  for (const e of events) {
    if (e.type === 'hit') damage += Math.max(0, curLen - e.length);
    curLen = e.length;
  }

  // 7. причины смертей
  const deathCauses: Record<string, number> = {};
  for (const e of real) {
    if (e.type !== 'death') continue;
    const c = e.cause ?? 'unknown';
    deathCauses[c] = (deathCauses[c] ?? 0) + 1;
  }

  // 8. уникальные ситуации: тип + подвид + полоса длины (по 5)
  const situations = new Set(
    real.map((e) => `${e.type}|${e.kind ?? e.cause ?? ''}|${Math.floor(e.length / 5)}`),
  );

  // 9. новый контент: разные открытые id
  const content = new Set(real.filter((e) => e.type === 'unlock').map((e) => e.kind ?? ''));

  // 10. выживаемость бота по уровням навыка
  const bySkill = new Map<number, { n: number; ok: number }>();
  for (const r of botRuns) {
    const s = bySkill.get(r.skill) ?? { n: 0, ok: 0 };
    s.n++;
    if (r.survived) s.ok++;
    bySkill.set(r.skill, s);
  }
  const botSurvival: Record<number, number> = {};
  for (const [k, v] of bySkill) botSurvival[k] = v.ok / v.n;

  // 11. доля шагов не к цели
  const moves = events.filter((e) => e.type === 'move');
  const idle = moves.filter((e) => !e.toward).length;

  // 12. доля разрушенного бонусами
  const broken = events
    .filter((e) => e.type === 'bonus_break')
    .reduce((s, e) => s + (e.count ?? 0), 0);

  return {
    timeToFirstBonusSec: firstBonus ? sec(firstBonus.tick) : null,
    eventsPerMin: perMin(real.length),
    longestQuietSec: sec(quiet),
    threatsPerMin: perMin(threats),
    threatsDodged: dodged,
    dodgeRatio: threats > 0 ? dodged / threats : 0,
    nearMissPerMin: perMin(real.filter((e) => e.type === 'near_miss').length),
    lengthDamage: damage,
    deathCauses,
    uniqueSituations: situations.size,
    newContent: content.size,
    botSurvival,
    idleShare: moves.length ? idle / moves.length : 0,
    bonusDestroyedShare: meta.closedCells > 0 ? broken / meta.closedCells : 0,
  };
}
