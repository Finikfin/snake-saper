// npx vite-node scripts/arcade-playtest.ts -- --levels 10 --out farm/runs/arcade.json
// Headless-плейтест аркады: бот трёх уровней навыка играет все пресеты ArenaRules,
// на каждый пресет и навык — `levels` раскладок (сид = номер попытки). Печатает JSON метрик и сводку.
// Детерминирован: тот же ввод — тот же вывод. Math.random не используется.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
};

const { Arena } = await import('../src/arcade/sim/arena');
const { ARENA_MODES, arenaRules, hashSeed } = await import('../src/arcade/sim/rules');
const { ArenaBot, BOT_SKILLS } = await import('../src/arcade/sim/bot');
const { levelRules } = await import('../src/arcade/sim/levels');
const { unlocksAt } = await import('../src/arcade/sim/unlocks');
const { computeLevelMetrics } = await import('../src/arcade/sim/metrics');
type LevelMetrics = import('../src/arcade/sim/metrics').LevelMetrics;
type ArenaModeId = import('../src/arcade/sim/rules').ArenaModeId;

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const LEVELS = Math.max(1, Number(arg('levels', '10')));
const OUT = arg('out', '');
// T-317: --perLevel — классика по levelRules(from..to) вместо пресетов режимов.
const PER_LEVEL = process.argv.includes('--perLevel');
const LVL_FROM = Number(arg('from', '1'));
const LVL_TO = Number(arg('to', '30'));
// T-322: --scatter N — «рассыпанная длина»: ягоды от удара тают через N с (0 — выкл.).
const SCATTER = Number(arg('scatter', '0'));
/** Потолок длины прогона для режимов без лимита времени (бесконечный), с. */
const CAP_SEC = 90;

interface Attempt {
  survived: boolean;
  outcome: string;
  seconds: number;
  maxLength: number;
  metrics: LevelMetrics;
  hits: number;
  scatter: { dropped: number; eaten: number; melted: number };
}

function play(mode: ArenaModeId, skill: 0 | 1 | 2, n: number, level = 0): Attempt {
  const rules = { ...(level ? levelRules(level) : arenaRules(mode)), scatterLoss: SCATTER };
  const seed = hashSeed(`${mode}:${n}`);
  const arena = new Arena(rules, seed);
  const bot = new ArenaBot(skill, seed);
  // T-311: открытия уровня (новый бонус/угроза/элемент/скин) пишутся событием unlock на старте.
  if (level) for (const u of unlocksAt(level)) arena.record('unlock', { x: arena.run.head.x, y: arena.run.head.y }, { kind: `${u.kind}:${u.id}` });
  const maxTicks = Math.ceil(((rules.durationSec || CAP_SEC) * 1000) / rules.tickMs) + 5;
  let stalled = 0;
  for (let t = 0; t < maxTicks * 2 && arena.outcome === 'playing' && arena.tickCount < maxTicks; t++) {
    arena.input(bot.choose(arena));
    stalled = arena.tick() ? 0 : stalled + 1;
    if (stalled > 50) break; // змейка стоит и не едет: считаем зависанием
  }
  const survived = arena.outcome === 'won' || ((arena.outcome === 'playing' || arena.outcome === 'timeout') && arena.run.state !== 'dead' && rules.goal.kind !== 'length');
  return {
    survived,
    outcome: arena.outcome === 'playing' ? 'cap' : arena.outcome,
    seconds: (arena.tickCount * rules.tickMs) / 1000,
    maxLength: arena.maxLength,
    metrics: arena.metrics(),
    hits: arena.log.filter((e) => e.type === 'hit').length,
    scatter: { ...arena.scatterStats },
  };
}

const round = (v: number) => Math.round(v * 100) / 100;
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0);

function aggregate(skill: number, runs: Attempt[]) {
  const ms = runs.map((r) => r.metrics);
  const firstBonus = ms.map((m) => m.timeToFirstBonusSec).filter((v): v is number => v !== null);
  const causes: Record<string, number> = {};
  for (const m of ms) for (const [c, k] of Object.entries(m.deathCauses)) causes[c] = (causes[c] ?? 0) + k;
  const survival = computeLevelMetrics([], { tickMs: 1, startLength: 0, closedCells: 0 }, runs.map((r) => ({ skill, survived: r.survived }))).botSurvival[skill];
  const outcomes: Record<string, number> = {};
  for (const r of runs) outcomes[r.outcome] = (outcomes[r.outcome] ?? 0) + 1;
  return {
    skill,
    runs: runs.length,
    survival: round(survival),
    outcomes,
    avgSeconds: round(mean(runs.map((r) => r.seconds))),
    avgMaxLength: round(mean(runs.map((r) => r.maxLength))),
    timeToFirstBonusSec: firstBonus.length ? round(mean(firstBonus)) : null,
    eventsPerMin: round(mean(ms.map((m) => m.eventsPerMin))),
    longestQuietSec: round(Math.max(0, ...ms.map((m) => m.longestQuietSec))),
    threatsPerMin: round(mean(ms.map((m) => m.threatsPerMin))),
    dodgeRatio: round(mean(ms.map((m) => m.dodgeRatio))),
    nearMissPerMin: round(mean(ms.map((m) => m.nearMissPerMin))),
    lengthDamage: round(mean(ms.map((m) => m.lengthDamage))),
    hits: round(mean(runs.map((r) => r.hits))),
    scatterDropped: round(mean(runs.map((r) => r.scatter.dropped))),
    scatterEaten: round(mean(runs.map((r) => r.scatter.eaten))),
    deathCauses: causes,
    uniqueSituations: round(mean(ms.map((m) => m.uniqueSituations))),
    newContent: round(mean(ms.map((m) => m.newContent))),
    idleShare: round(mean(ms.map((m) => m.idleShare))),
    bonusDestroyedShare: round(mean(ms.map((m) => m.bonusDestroyedShare))),
  };
}

const result: Record<string, ReturnType<typeof aggregate>[]> = {};
for (const mode of PER_LEVEL ? [] : ARENA_MODES) {
  result[mode] = BOT_SKILLS.map((skill) => {
    const runs: Attempt[] = [];
    for (let n = 0; n < LEVELS; n++) runs.push(play(mode, skill, n));
    return aggregate(skill, runs);
  });
}

// T-311: классика по реальным уровням 1–3 (есть бонусы и открытия).
for (const level of PER_LEVEL ? Array.from({ length: LVL_TO - LVL_FROM + 1 }, (_, i) => LVL_FROM + i) : [1, 2, 3]) {
  result[PER_LEVEL ? `L${level}` : `level${level}`] = BOT_SKILLS.map((skill) => {
    const runs: Attempt[] = [];
    for (let n = 0; n < LEVELS; n++) runs.push(play('classic', skill, n, level));
    return aggregate(skill, runs);
  });
}
const MODE_KEYS = Object.keys(result);

const summary = MODE_KEYS.map((mode) => ({
  mode,
  survivalBySkill: Object.fromEntries(result[mode].map((r) => [r.skill, r.survival])),
  avgMaxLengthBySkill: Object.fromEntries(result[mode].map((r) => [r.skill, r.avgMaxLength])),
  avgSecondsBySkill: Object.fromEntries(result[mode].map((r) => [r.skill, r.avgSeconds])),
  eventsPerMinBySkill: Object.fromEntries(result[mode].map((r) => [r.skill, r.eventsPerMin])),
}));

const report = { levels: LEVELS, scatterSec: SCATTER, capSec: CAP_SEC, ...(PER_LEVEL ? { perLevel: true } : {}), result, summary };
const json = JSON.stringify(report, null, 2);
if (OUT) {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, json);
}
console.log(json);
