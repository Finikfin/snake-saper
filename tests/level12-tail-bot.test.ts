import { expect, it } from 'vitest';

// T-695: уровень 12 (clear+chests) проходим ботом, который учитывает движение хвоста.
// Прежний бот в scripts/farm считал тело стеной навсегда и запирал себя собственным телом.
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
const L: any = await import('../src/camp/levels');
const { LevelWorld }: any = await import('../src/camp/level-world');
const { Run }: any = await import('../src/evo/run');
const { loadConfig }: any = await import('../src/evo/config');
const { kx, ky }: any = await import('../src/evo/world');
const { loadCampConfig }: any = await import('../src/camp/config');

const DIRS = [['up', 0, -1], ['right', 1, 0], ['down', 0, 1], ['left', -1, 0]] as const;
/** Запас на рост: хвост освобождается позже, если по пути змейка вырастет. */
const SLACK = 3;
const OPP: Record<string, string> = { up: 'down', down: 'up', left: 'right', right: 'left' };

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

/** BFS с освобождением хвоста: клетка тела i-го сегмента (0 — голова) свободна через len-i ходов. */
function route(run: any, w: any, safe: Set<number>, isTarget: (k: number) => boolean, noDeadEnd = true): string | null {
  const head = run.head;
  const len = run.snake.length;
  const freeAt = new Map<number, number>();
  run.snake.forEach((p: any, i: number) => freeAt.set(w.k(p.x, p.y), len - i));
  const queue: { k: number; first: string | null; s: number }[] = [{ k: w.k(head.x, head.y), first: null, s: 0 }];
  const seen = new Set<number>([queue[0].k]);
  for (let h = 0; h < queue.length; h++) {
    const cur = queue[h];
    for (const [d, dx, dy] of DIRS) {
      if (!cur.first && d === OPP[run.dir]) continue;
      const x = kx(cur.k) + dx;
      const y = ky(cur.k) + dy;
      const k = w.k(x, y);
      if (seen.has(k) || w.isWall(x, y)) continue;
      if (cur.s + 1 < (freeAt.has(k) ? freeAt.get(k)! + SLACK : 0)) continue;
      if (!w.isOpen(x, y) && !safe.has(k)) continue;
      seen.add(k);
      const first = cur.first ?? d;
      if (isTarget(k)) {
        // Не заходить в тупик: за клеткой должно быть известное свободное место (тело считаем стеной).
        const seenA = new Set<number>([k, cur.k]);
        const qa = [[x, y]];
        for (let i = 0; i < qa.length && seenA.size < 8; i++) {
          for (const [, ex, ey] of DIRS) {
            const ax = qa[i][0] + ex;
            const ay = qa[i][1] + ey;
            const ak = w.k(ax, ay);
            if (seenA.has(ak) || w.isWall(ax, ay) || freeAt.has(ak) || !(w.isOpen(ax, ay) || safe.has(ak))) continue;
            seenA.add(ak);
            qa.push([ax, ay]);
          }
        }
        const exits = seenA.size - 2;
        if (!noDeadEnd || exits >= 4) return first;
        continue;
      }
      queue.push({ k, first, s: cur.s + 1 });
    }
  }
  return null;
}

/** Ход, после которого остаётся больше всего свободного места (не загоняет себя в тупик). */
function anyMove(run: any, w: any): string | null {
  const body = new Set(run.snake.slice(0, -1).map((p: any) => w.k(p.x, p.y)));
  const area = (sx: number, sy: number): number => {
    const seen = new Set<number>([w.k(sx, sy)]);
    const q = [[sx, sy]];
    for (let h = 0; h < q.length; h++) {
      for (const [, dx, dy] of DIRS) {
        const x = q[h][0] + dx;
        const y = q[h][1] + dy;
        const k = w.k(x, y);
        if (seen.has(k) || w.isWall(x, y) || body.has(k) || w.isMine(x, y)) continue;
        seen.add(k);
        q.push([x, y]);
      }
    }
    return seen.size;
  };
  let best: string | null = null;
  let bestA = -1;
  for (const [d, dx, dy] of DIRS) {
    const x = run.head.x + dx;
    const y = run.head.y + dy;
    if (d === OPP[run.dir] || w.isWall(x, y) || body.has(w.k(x, y)) || w.isMine(x, y)) continue;
    const a = area(x, y);
    if (a > bestA) { bestA = a; best = d; }
  }
  return best;
}

function play(n: number) {
  const camp = loadCampConfig();
  const lv = L.buildLevel(n, camp, 'alt');
  const lay = lv.layouts[0];
  const cfg = loadConfig();
  const world = new LevelWorld(cfg, lv.epoch, lv.n, lay, lv.biome);
  const run = Run.forLevel(cfg, lv.epoch, world, L.runSpec(lv, lay, 'alt'), 'default', lv.n);
  const goals = lv.goals as { type: string }[];
  const chestKeys = new Set<number>(lay.chests.map((i: number) => world.keyOf(i)));
  const exitKey = lay.exit >= 0 ? world.keyOf(lay.exit) : -1;
  let guesses = 0;
  let result = 'timeout';
  for (let step = 0; step < 3000; step++) {
    if (run.state === 'won') { result = 'won'; break; }
    if (run.state === 'dead') { result = 'dead'; break; }
    const safe = deduce(world, lay);
    const want = (type: string) => goals.some((g: any) => g.type === type && run.goalLeft(g) > 0);
    const berries: Set<number> = run.level.alt?.berries ?? new Set();
    const closedSafe = (k: number) => !world.isOpen(kx(k), ky(k)) && safe.has(k);
    let dir =
      (want('exit') ? route(run, world, safe, (k) => k === exitKey) : null) ??
      (want('chests') ? route(run, world, safe, (k) => chestKeys.has(k) && !world.claimed.has(world.gladeAt(kx(k), ky(k))?.id)) : null) ??
      route(run, world, safe, (k) => closedSafe(k) || berries.has(k));
    if (!dir && ![...safe].some((k) => !world.isOpen(kx(k), ky(k)))) {
      const all = new Set<number>(safe);
      for (let y = 0; y < lay.h; y++) for (let x = 0; x < lay.w; x++) if (!world.isMine(x, y) && !world.isWall(x, y)) all.add(world.k(x, y));
      dir = route(run, world, all, (k) => !world.isOpen(kx(k), ky(k)));
      if (dir) guesses++;
    }
    dir ??= anyMove(run, world);
    if (!dir) { result = 'boxed'; break; }
    run.input(dir);
    const before = `${run.head.x},${run.head.y},${run.shiftSeq}`;
    for (let t = 0; t < 40 && run.state === 'playing' && `${run.head.x},${run.head.y},${run.shiftSeq}` === before; t++) run.update(25);
    run.fx.length = 0;
  }
  return { result, guesses };
}

it('уровень 12 (clear+chests) проходим без угадывания, бот с учётом хвоста выигрывает', () => {
  const r = play(12);
  expect(r).toEqual({ result: 'won', guesses: 0 });
});
