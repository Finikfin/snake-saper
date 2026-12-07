// Headless-плейтест кампании: решаемость раскладок и бот, проходящий уровни по настоящему Run.
// Запуск: npm run farm:playtest -- [--levels 50] [--from 1] [--mode alt|camp] [--root <dir>]
//         [--out file.json] [--baseline file.json]
// В stdout — только JSON. Бот ходит идеально и без раздумий, поэтому время — нижняя граница
// для человека. Цель «обвей мину» бот не выполняет (такие уровни помечены defuseSkipped).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const argv = process.argv.slice(2);
const flag = (name: string, def = ''): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const root = resolve(flag('root', process.cwd())).replace(/\\/g, '/');
const mode = (flag('mode', 'alt') as 'alt' | 'camp');
const from = Number(flag('from', '1'));
const count = Number(flag('levels', '50'));
const DEAD_MS = 3000;

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
};

const load = (p: string): Promise<any> => import(/* @vite-ignore */ `${root}/src/${p}`);
const L = await load('camp/levels.ts');
const { LevelWorld } = await load('camp/level-world.ts');
const { Run } = await load('evo/run.ts');
const { loadConfig } = await load('evo/config.ts');
const { kx, ky } = await load('evo/world.ts');
const { loadCampConfig } = await load('camp/config.ts');

const DIRS = [['up', 0, -1], ['right', 1, 0], ['down', 0, 1], ['left', -1, 0]] as const;
const OPP: Record<string, string> = { up: 'down', down: 'up', left: 'right', right: 'left' };
/** События Run, после которых игроку есть на что смотреть: открытие, награда или угроза. */
const LIVELY = new Set(['open', 'berry', 'defuse', 'bonus', 'glade', 'item', 'golden', 'goldenEat', 'meteor', 'zap', 'wave', 'scan', 'dice', 'infect', 'virusMiss', 'crust', 'drill', 'bubblePop', 'splitPop', 'death', 'win']);

/** Что можно вывести по цифрам: правило одной цифры и правило подмножества. */
function deduce(w: any, lay: any): Set<number> {
  const nums: { n: number; cells: number[] }[] = [];
  for (let y = 0; y < lay.h; y++) {
    for (let x = 0; x < lay.w; x++) {
      if (!w.isOpen(x, y) || w.isWall(x, y)) continue;
      const cells = w.closedAround(x, y);
      if (cells.length) nums.push({ n: w.number(x, y), cells });
    }
  }
  const safe = new Set<number>();
  const mines = new Set<number>();
  const rest = (q: { n: number; cells: number[] }) => ({
    u: q.cells.filter((j) => !safe.has(j) && !mines.has(j)),
    left: q.n - q.cells.filter((j) => mines.has(j)).length,
  });
  for (let r = 0; r < 12; r++) {
    let changed = false;
    const mark = (set: Set<number>, js: number[]) => js.forEach((j) => { set.add(j); changed = true; });
    for (const a of nums) {
      const A = rest(a);
      if (!A.u.length) continue;
      if (A.left === 0) { mark(safe, A.u); continue; }
      if (A.left === A.u.length) { mark(mines, A.u); continue; }
      for (const b of nums) {
        if (a === b) continue;
        const B = rest(b);
        if (B.u.length <= A.u.length || !A.u.every((j) => B.u.includes(j))) continue;
        const extra = B.u.filter((j) => !A.u.includes(j));
        if (B.left - A.left === 0) mark(safe, extra);
        else if (B.left - A.left === extra.length) mark(mines, extra);
      }
    }
    if (!changed) break;
  }
  return safe;
}

/** Первый ход кратчайшего пути до цели по клеткам, которые бот считает безопасными. */
function route(run: any, w: any, safe: Set<number>, isTarget: (k: number) => boolean): string | null {
  const head = run.head;
  const body = new Set(run.snake.slice(0, -1).map((p: any) => w.k(p.x, p.y)));
  const queue: { k: number; first: string | null }[] = [{ k: w.k(head.x, head.y), first: null }];
  const seen = new Set<number>([queue[0].k]);
  for (let h = 0; h < queue.length; h++) {
    const cur = queue[h];
    for (const [d, dx, dy] of DIRS) {
      if (!cur.first && d === OPP[run.dir]) continue;
      const x = kx(cur.k) + dx;
      const y = ky(cur.k) + dy;
      const k = w.k(x, y);
      if (seen.has(k) || w.isWall(x, y) || body.has(k)) continue;
      if (!w.isOpen(x, y) && !safe.has(k)) continue;
      seen.add(k);
      const first = cur.first ?? d;
      if (isTarget(k)) return first;
      queue.push({ k, first });
    }
  }
  return null;
}

/** Любой ход, который не убивает прямо сейчас. */
function anyMove(run: any, w: any): string | null {
  const body = new Set(run.snake.slice(0, -1).map((p: any) => w.k(p.x, p.y)));
  const moves = DIRS.filter(([d, dx, dy]) => {
    const x = run.head.x + dx;
    const y = run.head.y + dy;
    return d !== OPP[run.dir] && !w.isWall(x, y) && !body.has(w.k(x, y)) && !w.isMine(x, y);
  });
  return moves.length ? moves[0][0] : null;
}

function play(lv: any, lay: any) {
  const cfg = loadConfig();
  const world = new LevelWorld(cfg, lv.epoch, lv.n, lay, lv.biome);
  const run = Run.forLevel(cfg, lv.epoch, world, L.runSpec(lv, lay, mode), 'default', lv.n);
  const goals = lv.goals as { type: string }[];
  const defuseSkipped = goals.some((g) => g.type === 'defuse');
  const done = () => run.state === 'won' || (defuseSkipped && goals.every((g: any) => g.type === 'defuse' || run.goalLeft(g) === 0) && (goals.length > 1 || world.closedSafeLeft() === 0));
  const stats = { cascades: 0, opened: 0, deadSegments: 0, deadMs: 0, longestDeadMs: 0, oracleMoves: 0 };
  let clock = 0;
  let lastLively = 0;
  const lively = () => {
    const gap = clock - lastLively;
    if (gap > DEAD_MS) {
      stats.deadSegments++;
      stats.deadMs += gap;
    }
    stats.longestDeadMs = Math.max(stats.longestDeadMs, gap);
    lastLively = clock;
  };
  let result = 'timeout';
  const chestKeys = new Set<number>(lay.chests.map((i: number) => world.keyOf(i)));
  const exitKey = lay.exit >= 0 ? world.keyOf(lay.exit) : -1;
  for (let step = 0; step < 3000; step++) {
    if (done()) { result = 'won'; break; }
    if (run.state === 'dead') { result = 'dead'; break; }
    if (run.state !== 'playing' && run.state !== 'ready') { result = `stuck:${run.state}`; break; }
    const safe = deduce(world, lay);
    const want = (type: string) => goals.some((g: any) => g.type === type && run.goalLeft(g) > 0);
    const berries: Set<number> = run.level.alt?.berries ?? new Set();
    const closedSafe = (k: number) => !world.isOpen(kx(k), ky(k)) && safe.has(k);
    let dir =
      (want('exit') ? route(run, world, safe, (k) => k === exitKey) : null) ??
      (want('chests') ? route(run, world, safe, (k) => chestKeys.has(k) && !world.claimed.has(world.gladeAt(kx(k), ky(k))?.id)) : null) ??
      route(run, world, safe, (k) => closedSafe(k) || berries.has(k));
    // Если выводимые клетки есть, но до них не доползти из-за хвоста или стен, это не угадывание.
    if (!dir && ![...safe].some((k) => !world.isOpen(kx(k), ky(k)))) {
      // Вывод по цифрам зашёл в тупик: берём настоящую безопасную клетку и считаем это угадыванием.
      const all = new Set<number>(safe);
      for (let y = 0; y < lay.h; y++) for (let x = 0; x < lay.w; x++) if (!world.isMine(x, y) && !world.isWall(x, y)) all.add(world.k(x, y));
      dir = route(run, world, all, (k) => !world.isOpen(kx(k), ky(k)));
      if (dir) stats.oracleMoves++;
    }
    dir ??= anyMove(run, world);
    if (!dir) { result = 'boxed'; break; }
    run.input(dir);
    if (run.state === 'ready') { result = 'boxed'; break; }
    // Прокрутить время ровно до следующего хода змейки.
    const before = `${run.head.x},${run.head.y},${run.shiftSeq}`;
    for (let t = 0; t < 40 && run.state === 'playing' && `${run.head.x},${run.head.y},${run.shiftSeq}` === before; t++) {
      run.update(25);
      clock += 25;
    }
    for (const e of run.fx) {
      if (e.t === 'open') {
        stats.opened += e.keys.length;
        if (e.keys.length > 1) stats.cascades++;
      }
      if (LIVELY.has(e.t)) lively();
    }
    run.fx.length = 0;
  }
  lively();
  return { result, timeMs: Math.round(run.level.timeMs), defuseSkipped, ...stats };
}

const camp = loadCampConfig();
const levels: any[] = [];
const problems: { level: number; reason: string; layout: number }[] = [];
const last = Math.min(L.TOTAL_LEVELS, from + count - 1);
for (let n = from; n <= last; n++) {
  const lv = L.buildLevel(n, camp, mode);
  if (!lv.layouts.length) {
    problems.push({ level: n, reason: 'no-layout', layout: -1 });
    levels.push({ n, solvable: false });
    continue;
  }
  const bad = lv.layouts.map((lay: any, i: number) => (L.solvable(lay, lv.epoch) ? -1 : i)).filter((i: number) => i >= 0);
  for (const i of bad) problems.push({ level: n, reason: 'needs-guess', layout: i });
  const r = play(lv, lv.layouts[0]);
  levels.push({ n, solvable: bad.length === 0, goals: lv.goals.map((g: any) => g.type), ...r });
  if (r.result !== 'won') problems.push({ level: n, reason: `bot-${r.result}`, layout: 0 });
  if (r.oracleMoves > 0) problems.push({ level: n, reason: `bot-guessed:${r.oracleMoves}`, layout: 0 });
  if (r.longestDeadMs > DEAD_MS * 2) problems.push({ level: n, reason: `dead-${(r.longestDeadMs / 1000).toFixed(1)}s`, layout: 0 });
}

const played = levels.filter((l) => l.result);
const sum = (f: (l: any) => number) => played.reduce((a, l) => a + f(l), 0);
const avg = (f: (l: any) => number) => (played.length ? sum(f) / played.length : 0);
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const solvablePct = round((100 * levels.filter((l) => l.solvable).length) / Math.max(1, levels.length));
const deadShare = sum((l) => l.deadMs) / Math.max(1, sum((l) => l.timeMs));
const wonShare = played.filter((l) => l.result === 'won').length / Math.max(1, played.length);
const summary = {
  levels: levels.length,
  from,
  mode,
  // Flow Score 0–100: решаемость × доля «живого» времени × доля уровней, пройденных ботом.
  flowScore: round(solvablePct * (1 - Math.min(1, deadShare)) * wonShare),
  solvablePct,
  botWinPct: round(100 * wonShare),
  avgTimeSec: round(avg((l) => l.timeMs) / 1000),
  avgCascades: round(avg((l) => l.cascades)),
  deadSegments: sum((l) => l.deadSegments),
  deadTimePct: round(100 * deadShare),
  guessMoves: sum((l) => l.oracleMoves),
  defuseSkipped: played.filter((l) => l.defuseSkipped).length,
};

const report: Record<string, unknown> = { summary, problems, levels };
const baseline = flag('baseline');
if (baseline) {
  const b = JSON.parse(readFileSync(resolve(baseline), 'utf8')).summary;
  report.diff = Object.fromEntries(
    Object.entries(summary)
      .filter(([k, v]) => typeof v === 'number' && b[k] !== v)
      .map(([k, v]) => [k, `${b[k]} → ${v}`]),
  );
}
const json = JSON.stringify(report, null, 1);
const out = flag('out');
if (out) {
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(resolve(out), json);
}
console.log(out ? JSON.stringify({ summary, diff: report.diff, problems: problems.slice(0, 20), out }, null, 1) : json);
