import { beforeEach, describe, expect, it } from 'vitest';

// localStorage для node: простая память.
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

// Старые правила (до патча 2026-12-03): эти тесты проверяют их. Новые механики — в tests/patch.test.ts.
const { LEGACY_TUNE } = await import('../src/camp/tune');
localStorage.setItem('snake-sweeper:tune', JSON.stringify(LEGACY_TUNE));
const { ALT, CAMP_DEFAULTS } = await import('../src/camp/config');
const { LevelWorld } = await import('../src/camp/level-world');
const L = await import('../src/camp/levels');
const P = await import('../src/camp/progress');
const { Run } = await import('../src/evo/run');
const { loadConfig } = await import('../src/evo/config');
const { hash, key, kx, ky } = await import('../src/evo/world');
const { riskTiers } = await import('../src/alt/risk');

type Layout = import('../src/camp/level-world').LevelLayout;
const cfg = { ...CAMP_DEFAULTS };
const N4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** Своя проверка окна (не код режима): открытый ноль на поляне змейки с закрытой клеткой рядом. */
function hasWindow(w: InstanceType<typeof LevelWorld>, hx: number, hy: number): boolean {
  const seen = new Set([w.k(hx, hy)]);
  const q: [number, number][] = [[hx, hy]];
  for (const [x, y] of q) {
    if (w.number(x, y) === 0 && w.closedAround(x, y).length) return true;
    for (const [dx, dy] of N4) {
      const c = w.canon(x + dx, y + dy);
      if (!c || w.isWall(...c) || !w.isOpen(...c) || seen.has(w.k(...c))) continue;
      seen.add(w.k(...c));
      q.push(c);
    }
  }
  return false;
}

function runOf(lay: Layout, n: number, seed = 5) {
  const lv = L.buildLevel(n, cfg, 'alt');
  const w = new LevelWorld(loadConfig(), lv.epoch, seed, lay, lv.biome);
  const r = Run.forLevel(loadConfig(), lv.epoch, w, L.runSpec(lv, lay, 'alt'), '', seed);
  return { lv, w, r };
}

/** Маленькое поле без мин на пути — для проверки ягод. */
const plain = (mines: number[] = []): Layout => ({ w: 9, h: 9, wrap: true, walls: [], start: 4 * 9 + 4, exit: -1, chests: [], mines });

describe('альтернативный: окно с нулём есть всегда', () => {
  beforeEach(() => mem.clear());
  for (const n of [...Array.from({ length: 60 }, (_, k) => k + 1), 80, 100, 113, 140, 160, 180]) {
    it(`уровень ${n}: при любом порядке копания`, () => {
      const lv = L.buildLevel(n, cfg, 'alt');
      expect(lv.layouts.length).toBe(lv.epoch === 0 ? 1 : cfg.layouts);
      for (const [li, lay] of lv.layouts.entries()) {
        for (const g of lv.goals) {
          if (g.type === 'exit') expect(lay.exit).toBeGreaterThanOrEqual(0);
          if (g.type === 'chests') expect(lay.chests.length).toBe(g.n);
        }
        for (let trial = 0; trial < 6; trial++) {
          const w = new LevelWorld(loadConfig(), lv.epoch, trial, lay, lv.biome);
          const sx = lay.start % lay.w;
          const sy = Math.floor(lay.start / lay.w);
          for (let step = 0; w.closedSafeLeft() > 0; step++) {
            expect(step).toBeLessThan(400);
            expect(hasWindow(w, sx, sy), `раскладка ${li}, проба ${trial}, ход ${step}\n${L.layoutRows(lay).join('\n')}`).toBe(true);
            // Чередуем: случайная клетка границы; худший случай — сначала клетки, до которых нулям дальше всего.
            const edge: { x: number; y: number; v: number }[] = [];
            for (let y = 0; y < lay.h; y++) for (let x = 0; x < lay.w; x++) {
              if (w.isWall(x, y) || w.isOpen(x, y) || w.isMine(x, y)) continue;
              if (!N4.some(([dx, dy]) => w.isOpen(x + dx, y + dy) && !w.isWall(x + dx, y + dy))) continue;
              edge.push({ x, y, v: trial % 2 ? hash(trial, x, y, step) : w.number(x, y) + hash(trial, x, y, step) });
            }
            edge.sort((a, b) => b.v - a.v);
            // Без каскада — открываются по одной клетке: игрок мог бы оставить самые неудобные состояния.
            w.open(edge[0].x, edge[0].y, 400, trial < 3 ? undefined : 0);
          }
        }
      }
    });
  }

  it('мин не слишком мало: хотя бы 60% от нормы уровня, а в среднем почти вся норма', () => {
    let have = 0;
    let want = 0;
    for (let n = 1; n <= 60; n++) {
      const { epoch, i } = L.levelPos(n);
      const lay = L.buildLevel(n, cfg, 'alt').layouts[0];
      const target = L.levelParams(epoch, i, cfg).density * (lay.w * lay.h - lay.walls.length);
      have += lay.mines.length;
      want += target;
      expect(lay.mines.length / target, `уровень ${n}`).toBeGreaterThan(0.6);
    }
    console.log(`мин: ${have} из ${want.toFixed(0)} (${((have / want) * 100).toFixed(0)}%)`);
    expect(have / want).toBeGreaterThan(0.85);
  });

  it('прыжок вируса не ломает правило окна', () => {
    let jumps = 0;
    for (const n of [10, 12, 14, 15, 17, 18, 19, 20]) {
      const lay = L.buildLevel(n, cfg, 'alt').layouts[0];
      for (let s = 1; s <= 12; s++) {
        const { w, r } = runOf(lay, n, s);
        r.input('up');
        for (let j = 0; j < 4; j++) {
          r.fireDice('virus');
          if (!r.virusJump) break;
          (r as unknown as { landVirus(): void }).landVirus();
          jumps++;
          expect(w.cluesHold(r.head.x, r.head.y)).toBe(true);
          expect(hasWindow(w, r.head.x, r.head.y)).toBe(true);
        }
      }
    }
    expect(jumps).toBeGreaterThan(20);
  });
});

describe('альтернативный: ягоды и XP', () => {
  beforeEach(() => mem.clear());

  it('от открытых клеток ягоды появляются только на старой траве', () => {
    const { w, r } = runOf(plain([0]), 1);
    const before = new Set<number>();
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (w.isOpen(x, y)) before.add(key(x, y));
    r.input('up');
    let born: number[] = [];
    for (let t = 0; t < 4 && !born.length; t++) {
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (w.isOpen(x, y)) before.add(key(x, y));
      r.update(r.tickMs);
      r.update(r.tickMs);
      const fx = r.fx.splice(0);
      const opened = new Set(fx.flatMap((e) => (e.t === 'open' ? e.keys : [])));
      born = fx.flatMap((e) => (e.t === 'berrySpawn' ? e.keys : []));
      if (born.length === 1) expect(opened.has(born[0])).toBe(false);
    }
    expect(born.length).toBeGreaterThan(0);
    for (const k of born) {
      expect(w.isOpen(kx(k), ky(k))).toBe(true);
      expect(r.occupancy().has(k)).toBe(false);
    }
  });

  it('ягода: +1 длина и +1 XP; полная полоска обнуляется и даёт событие', () => {
    const { w, r } = runOf(plain([0]), 1);
    const A = r.level!.alt!;
    // Вся трава открыта (кроме мины), чтобы рост шёл только от ягод.
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (!w.isMine(x, y)) w.opened.add(key(x, y));
    r.level!.spec.goals = [{ type: 'defuse', n: 1 }];
    const total = () => r.snake.length + (r as unknown as { grow: number }).grow;
    r.snake = Array.from({ length: 7 }, (_, k) => ({ x: 4 - k < 0 ? 4 - k + 9 : 4 - k, y: 4 }));
    r.input('up');
    const tick = () => {
      const c = r.clock;
      while (r.clock - c < r.tickMs) r.update(r.tickMs / 2);
    };
    const len0 = total();
    for (let b = 1; b <= ALT.xpNeed; b++) {
      A.berries.add(w.k(r.head.x, r.head.y - 1));
      tick();
      expect(A.eaten).toBe(b);
      expect(A.xp).toBe(b % ALT.xpNeed);
      if (b < ALT.xpNeed) expect(total()).toBe(len0 + b);
    }
    const fx = r.fx.splice(0);
    expect(fx.some((e) => e.t === 'xpFull')).toBe(true);
    r.input('right');
    for (let t = 0; t < 3; t++) tick();
    expect(r.fx.some((e) => e.t === 'dice') || fx.some((e) => e.t === 'dice')).toBe(true);
    expect(A.events).toBe(0);
  });

  it('длину дают только ягоды: от открытых клеток змейка не растёт', () => {
    const { w, r } = runOf(plain([0]), 1);
    r.level!.spec.goals = [{ type: 'clear' }];
    r.input('up');
    for (let t = 0; t < 12; t++) r.update(r.tickMs / 2);
    expect(r.level!.cells).toBeGreaterThan(4);
    expect(w.opened.size).toBeGreaterThan(4);
    const total = r.snake.length + (r as unknown as { grow: number }).grow;
    expect(total).toBe(3 + r.level!.alt!.eaten);
  });

  it('выпадают только хорошие события', () => {
    for (let n = 1; n <= 180; n++) {
      const { epoch, i } = L.levelPos(n);
      const ev = L.levelEvents(epoch, i, cfg);
      const bad = ev.events.filter((k) => !L.GOOD_EVENTS.includes(k));
      if (n <= 60 || bad.length === 0 || i === 20) {
        const lv = L.buildLevel(n, { ...cfg, layouts: 1 }, 'alt');
        expect(lv.events.length, `уровень ${n}`).toBeGreaterThan(0);
        expect(lv.events.every((k) => L.GOOD_EVENTS.includes(k)), `уровень ${n}`).toBe(true);
        if (lv.newEvent) expect(lv.events).toContain(lv.newEvent);
      }
    }
  }, 60000);

  it('обвивание стоит 2 клетки длины за мину, но змейка не короче 3', () => {
    for (const [len, want] of [[10, 8], [7, 5]]) {
      const mine = 4 * 9 + 4;
      const { w, r } = runOf({ ...plain([mine, 0]), start: 8 * 9 + 4 }, 1);
      r.level!.spec.goals = [{ type: 'defuse', n: 2 }];
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (!w.isMine(x, y) && !(x === 8 && y === 8)) w.opened.add(key(x, y));
      // Тело закрыло три стороны мины, следующий ход закрывает четвёртую.
      const path = [[3, 5], [4, 5], [5, 5], [5, 4], [5, 3], [4, 3], [4, 2], [4, 1], [5, 1], [6, 1]];
      r.snake = path.slice(0, len).map(([x, y]) => ({ x, y }));
      (r as unknown as { grow: number }).grow = 0;
      r.dir = 'left';
      r.input('up');
      const mk = key(4, 4);
      const A = r.level!.alt!;
      expect(A.found.has(mk)).toBe(false);
      for (let t = 0; t < 2 && !w.defused.has(mk); t++) r.update(r.tickMs / 2);
      expect(w.defused.has(mk)).toBe(true);
      expect(r.snake.length).toBe(want);
      const cut = r.fx.find((e) => e.t === 'shrink');
      expect(cut && cut.t === 'shrink' && cut.cells.length).toBe(2);
      (r as unknown as { payForDefuse(n: number): void }).payForDefuse(9);
      expect(r.snake.length).toBe(3);
    }
  });

  it('таймера кубика нет, события есть на всех уровнях', () => {
    for (const n of [1, 5, 12, 21, 30, 45]) {
      const lv = L.buildLevel(n, cfg, 'alt');
      expect(lv.events.length).toBeGreaterThan(0);
      expect(runOf(lv.layouts[0], n).r.diceAt).toBe(Infinity);
    }
  });

  it('обычная кампания не изменилась: нет ягод, таймер на месте, прогресс отдельный', () => {
    const lv = L.buildLevel(6, cfg);
    const w = new LevelWorld(loadConfig(), 0, 1, lv.layouts[0], lv.biome);
    const r = Run.forLevel(loadConfig(), 0, w, L.runSpec(lv, lv.layouts[0]), '', 1);
    expect(r.level!.alt).toBeUndefined();
    expect(r.diceAt).toBe(25000);
    P.saveProgress({ ...P.loadProgress('alt'), current: 7 }, 'alt');
    expect(P.loadProgress('alt').current).toBe(7);
    expect(P.loadProgress().current).toBe(1);
  });
});

describe('альтернативный: раскраска и вычисленные мины', () => {
  it('безопасная раскраска — только рядом с нулём и никогда на мине', () => {
    for (const n of [1, 8, 15, 20, 25, 33, 40, 50]) {
      const lv = L.buildLevel(n, cfg, 'alt');
      const lay = lv.layouts[0];
      const w = new LevelWorld(loadConfig(), lv.epoch, 3, lay, lv.biome);
      for (let step = 0; w.closedSafeLeft() > 0 && step < 200; step++) {
        const tiers = riskTiers(w);
        const safe = [...tiers].filter(([, t]) => t === 'safe').map(([k]) => k);
        expect(safe.length).toBeGreaterThan(0);
        for (const [k, t] of tiers) {
          expect(w.isOpen(kx(k), ky(k))).toBe(false);
          if (t === 'safe') expect(w.isMine(kx(k), ky(k))).toBe(false);
          if (t === 'r4') expect(w.isMine(kx(k), ky(k))).toBe(true);
        }
        const k = safe.find((q) => N4.some(([dx, dy]) => w.isOpen(kx(q) + dx, ky(q) + dy)))!;
        w.open(kx(k), ky(k));
      }
    }
  });

  it('ягоды и мобы рисуются внутри поля и на полях с чётной стороной', () => {
    for (let size = 6; size <= 13; size++) {
      const w = new LevelWorld(loadConfig(), 0, 1, { ...plain(), w: size, h: size, start: size + 3 }, L.levelBiome(0, 1));
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        // Камера стоит в центре поля (size / 2), а координаты клетки — её левый верхний угол.
        expect(w.near(key(x, y), size / 2 - 0.5, size / 2 - 0.5)).toEqual({ x, y });
      }
    }
  });

  it('моб вылезает, когда змейка почти обвила мину, но не когда проползла мимо', () => {
    const { r } = runOf(plain([4 * 9 + 4, 0]), 1);
    const A = r.level!.alt!;
    const mk = key(4, 4);
    const look = (cells: number[][]) => {
      r.snake = cells.map(([x, y]) => ({ x, y }));
      (r as unknown as { findMines(a: typeof A): void }).findMines(A);
      return A.found.has(mk);
    };
    // Вокруг всё закрыто: по цифрам мину не вычислить.
    expect(look([[3, 3], [4, 3], [5, 3]])).toBe(false);
    expect(look([[4, 3], [5, 3], [5, 4]])).toBe(false);
    expect(r.wrapOf(mk)).toBeCloseTo(2 / 3);
    expect(look([[4, 3], [5, 3], [5, 4], [5, 5], [4, 5]])).toBe(true);
    expect(r.wrapOf(mk)).toBe(1);
    // Угловая мина: одна занятая сторона её не выдаёт.
    r.snake = [[1, 0], [1, 1], [2, 1]].map(([x, y]) => ({ x, y }));
    (r as unknown as { findMines(a: typeof A): void }).findMines(A);
    expect(A.found.has(key(0, 0))).toBe(false);
  });

  it('мина показывается, когда вокруг неё нет других закрытых клеток, и только тогда', () => {
    const mine = 2 * 9 + 4;
    const { w, r } = runOf(plain([mine, 0]), 1);
    const mk = key(4, 2);
    const A = r.level!.alt!;
    const look = () => (r as unknown as { findMines(a: typeof A): void }).findMines(A);
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (!w.isMine(x, y) && !(x === 5 && y === 1)) w.opened.add(key(x, y));
    look();
    expect(A.found.has(mk)).toBe(false);
    w.opened.add(key(5, 1));
    look();
    expect(A.found.has(mk)).toBe(true);
    expect(r.fx.some((e) => e.t === 'found' && e.at === mk)).toBe(true);
    w.defused.add(mk);
    look();
    expect(A.found.has(mk)).toBe(false);
  });
});
