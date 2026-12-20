/**
 * Режим «Пазл» (docs/mechanics/mode-puzzle.md): уровни 1–10, правила по ходам, поле одно на уровень.
 * Решаемость без угадываний проверяет бот-решатель: каждый его шаг — в открытую клетку или в клетку,
 * которую доказали цифры (solveLocal). Поле, где бот вынужден гадать или не успевает, отбрасывается (подбор levelSalt).
 */
import type { Dir } from '../../evo/run';
import { Arena, type ArenaOutcome } from './arena';
import { ArenaBot, type BotSkill } from './bot';
import { arenaRules, seedFor, type ArenaRules } from './rules';

export const PUZZLE_LEVELS = 10;
const MAX_SALT = 160;
/** Сидов бота для проверки устойчивости поля; осторожный должен выигрывать не реже MIN_CAREFUL из них. */
const ROBUST_SEEDS = 8;
const MIN_CAREFUL = 5;
/** Сколько решаемых вариантов поля сравнивать (берём с наименьшим par). */
const CANDIDATES = 4;
/** Ходов сверх par у лимита: 1.5× по ГДД, но не менее +4 (иначе короткий уровень без запаса). */
const LIMIT_FACTOR = 1.5;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Правила уровня без par/лимита и соли: числа из §7 ГДД, сущности вводятся по одной (§5). */
export function puzzleBaseRules(level: number): ArenaRules {
  const n = clamp(Math.round(level), 1, PUZZLE_LEVELS);
  return arenaRules('puzzle', {
    goal: { kind: 'length', target: 8 + Math.round(((n - 1) * 6) / (PUZZLE_LEVELS - 1)) }, // 8 → 14 (в ГДД 16: на 9×9 цель 16 не набирается без урона)
    mineDensity: n < 3 ? 0 : [0, 0, 0.03, 0.04, 0.05, 0.05, 0.05, 0.045, 0.05, 0.05][n - 1],
    threats: n < 3 ? [] : n < 6 ? ['mine'] : ['mine', 'hunter'],
    elements: n < 5 ? ['wall'] : n < 7 ? ['wall', 'regrow'] : ['wall', 'regrow', 'valves'],
    regrowEveryMoves: n < 5 ? 0 : 6,
    hatchMoves: n < 6 ? 0 : 14,
    maxHunters: n < 6 ? 0 : 1,
    valves: n >= 7 ? { count: 2, cycleSec: 8, telegraphSec: 2 } : null,
    bonuses: n < 8 ? [] : ['bubble', 'slow'],
  });
}

export interface PuzzleResult {
  outcome: ArenaOutcome;
  moves: number;
  /** Потерянная длина за попытку. */
  damage: number;
  /** Ходов в закрытую клетку, которую цифры не доказали (угадывание). */
  guesses: number;
  stars: number;
  /** Ходов до первой ягоды (0 — не съедена). */
  firstBerryMove: number;
}

/** Сыграть уровень ботом (навык 0–2) с заданными правилами; ходов не больше лимита. */
export function playPuzzle(rules: ArenaRules, seed: number, skill: BotSkill, botSeed = seed): PuzzleResult {
  const a = new Arena(rules, seed);
  const bot = new ArenaBot(skill, botSeed);
  const cap = rules.moveLimit > 0 ? rules.moveLimit : 200;
  let guesses = 0;
  let stalled = 0;
  let firstBerryMove = 0;
  while (a.outcome === 'playing' && stalled < 8 && a.tickCount < cap) {
    const d: Dir = bot.choose(a);
    const w = a.run.world as typeof a.run.world & { solveLocal(): { safe: Set<number> } };
    const L = a.layout;
    const dx = d === 'left' ? -1 : d === 'right' ? 1 : 0;
    const dy = d === 'up' ? -1 : d === 'down' ? 1 : 0;
    const nx = (((a.run.head.x + dx) % L.w) + L.w) % L.w;
    const ny = (((a.run.head.y + dy) % L.h) + L.h) % L.h;
    if (!w.isOpen(nx, ny) && !w.isWall(nx, ny) && !w.solveLocal().safe.has(w.k(nx, ny))) guesses++;
    const berries = a.log.filter((e) => e.type === 'berry').length;
    stalled = a.move(d) ? 0 : stalled + 1;
    if (!firstBerryMove && a.log.filter((e) => e.type === 'berry').length > berries) firstBerryMove = a.tickCount;
  }
  return { outcome: a.outcome, moves: a.tickCount, damage: a.damageTaken, guesses, stars: a.stars, firstBerryMove };
}

export interface PuzzleLevel {
  level: number;
  rules: ArenaRules;
  seed: number;
  /** Ходов решателя без угадываний и урона. */
  par: number;
  /** Сколько вариантов поля отброшено, пока нашёлся решаемый. */
  salt: number;
}

const cache = new Map<number, PuzzleLevel>();

/** Уровень «Пазла»: правила, сид, par и лимит. Решатель подбирает поле без угадываний. */
export function puzzleLevel(level: number): PuzzleLevel {
  const n = clamp(Math.round(level), 1, PUZZLE_LEVELS);
  const hit = cache.get(n);
  if (hit) return hit;
  const base = puzzleBaseRules(n);
  let best: PuzzleLevel | null = null;
  let bestScore = Infinity;
  let found = 0;
  for (let salt = 0; salt < MAX_SALT && found < CANDIDATES; salt++) {
    // Решатель играет с широким лимитом; лимит уровня выводится из его результата.
    const probe = { ...base, levelSalt: salt, moveLimit: 80 };
    const seed = seedFor(probe, { date: '', levelId: n, entropy: 0 });
    const r = playPuzzle(probe, seed, 2);
    if (r.outcome !== 'won' || r.guesses > 0 || r.damage > 0) continue;
    const par = r.moves;
    // Уровень 1 — обучение: лимит 30 (ГДД §7), дальше par × 1.5.
    const moveLimit = n === 1 ? 30 : Math.max(par + 4, Math.ceil(par * LIMIT_FACTOR));
    const rules = { ...base, levelSalt: salt, par, moveLimit };
    // Устойчивость: поле проходится не одним везучим сидом бота, а стабильно (иначе «5 попыток» не хватит).
    let careful = 0;
    let expert = 0;
    for (let i = 1; i <= ROBUST_SEEDS; i++) {
      if (playPuzzle(rules, seed, 1, i * 101).outcome === 'won') careful++;
      if (playPuzzle(rules, seed, 2, i * 101).outcome === 'won') expert++;
    }
    if (expert < ROBUST_SEEDS - 2 || careful < 3) continue;
    // Устойчивые поля (осторожный ≥ MIN_CAREFUL) считаем кандидатами; иначе запоминаем лучшее из слабых как запас.
    const solid = careful >= MIN_CAREFUL;
    if (solid) found++;
    // Ближе к 65% осторожного (середина 55–75% ГДД), при равенстве — короче; слабые поля заметно хуже.
    const score = Math.abs(careful / ROBUST_SEEDS - 0.65) * 100 + par * 0.1 + (solid ? 0 : 1000);
    if (score < bestScore) {
      bestScore = score;
      best = { level: n, rules, seed, par, salt };
    }
  }
  if (!best) throw new Error(`puzzle level ${n}: нет решаемого поля за ${MAX_SALT} вариантов`);
  cache.set(n, best);
  return best;
}

/** Арена уровня «Пазла»: поле всегда то же. */
export function puzzleArena(level: number): Arena {
  const L = puzzleLevel(level);
  return new Arena(L.rules, L.seed);
}
