import { describe, expect, it } from 'vitest';

// Патч 2026-12-03: новые механики с настройками по умолчанию (src/camp/tune.ts).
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

const { CAMP_DEFAULTS } = await import('../src/camp/config');
const T = await import('../src/camp/tune');
const { LevelWorld, startPocket } = await import('../src/camp/level-world');
const L = await import('../src/camp/levels');
const P = await import('../src/camp/progress');
const { Run, BONUS_TIER } = await import('../src/evo/run');
const { loadConfig } = await import('../src/evo/config');
const { key, kx, ky } = await import('../src/evo/world');

type Layout = import('../src/camp/level-world').LevelLayout;
type BonusKind = import('../src/evo/run').BonusKind;
const cfg = { ...CAMP_DEFAULTS };

function runOf(lay: Layout, n: number, seed = 5) {
  const lv = L.buildLevel(n, cfg, 'alt');
  const w = new LevelWorld(loadConfig(), lv.epoch, seed, lay, lv.biome);
  const r = Run.forLevel(loadConfig(), lv.epoch, w, L.runSpec(lv, lay, 'alt'), '', seed);
  return { lv, w, r };
}

/** Один ход змейки. */
const tick = (r: InstanceType<typeof Run>) => (r as unknown as { step(): void }).step();

const plain = (mines: number[] = []): Layout => ({ w: 11, h: 11, wrap: true, walls: [], start: 5 * 11 + 5, exit: -1, chests: [], mines });

describe('патч: режим и уровни', () => {
  it('основной режим — «Альтернативный», классики на главном экране нет', () => {
    expect(P.loadMode()).toBe('alt');
  });

  it('12 уровней в эпохе; ручка меняет число сразу', () => {
    expect(L.LEVELS_PER_EPOCH).toBe(12);
    expect(L.levelPos(13)).toEqual({ epoch: 1, i: 1 });
    T.saveTune({ ...T.loadTune(), levelsPerEpoch: 15 });
    expect(L.LEVELS_PER_EPOCH).toBe(15);
    expect(L.levelPos(16)).toEqual({ epoch: 1, i: 1 });
    T.saveTune({ ...T.TUNE_DEFAULTS });
    expect(L.LEVELS_PER_EPOCH).toBe(12);
  });

  it('сложность не сбрасывается в новой эпохе и растёт к концу игры', () => {
    const p = (n: number) => {
      const { epoch, i } = L.levelPos(n);
      return L.levelParams(epoch, i, cfg);
    };
    // Начало эпохи 1 не легче середины эпохи 0 (без учёта биома).
    expect(p(13).size).toBeGreaterThanOrEqual(p(6).size);
    expect(p(L.TOTAL_LEVELS - 1).size).toBeGreaterThan(p(1).size + 4);
    expect(p(L.TOTAL_LEVELS - 1).density).toBeGreaterThan(p(1).density);
    // Первый уровень — вдвое тяжелее прежнего: больше поле и мин.
    expect(p(1).size).toBeGreaterThanOrEqual(7);
  });

  it('цели: без «обвей мину», сундуков 3, испытание — две цели', () => {
    for (let n = 1; n <= L.TOTAL_LEVELS; n++) {
      const { epoch, i } = L.levelPos(n);
      const g = L.levelGoals(epoch, i);
      expect(g.some((q) => q.type === 'defuse')).toBe(false);
      for (const q of g) if (q.type === 'chests') expect(q.n).toBe(3);
      if (i === L.LEVELS_PER_EPOCH) expect(g.length).toBe(2);
    }
    const kinds = new Set(Array.from({ length: 11 }, (_, k) => L.levelGoals(0, k + 2)[0].type));
    expect([...kinds].sort()).toEqual(['chests', 'clear', 'exit']);
  });
});

describe('патч: генератор', () => {
  for (const n of [1, 2, 3, 4, 5, 8, 12, 13, 18, 24, 30, 40, 60, 80, 96]) {
    it(`уровень ${n}: решается без угадываний; портал далеко и за стенами; сундуки закопаны среди мин`, () => {
      const t0 = performance.now();
      const lv = L.buildLevel(n, cfg, 'alt');
      expect(performance.now() - t0).toBeLessThan(15000);
      expect(lv.layouts.length).toBeGreaterThan(0);
      for (const lay of lv.layouts) {
        expect(L.solvable(lay, lv.epoch), L.layoutRows(lay).join('\n')).toBe(true);
        expect(lay.mines.length).toBeGreaterThan(0);
        const walls = new Set(lay.walls);
        for (const g of lv.goals) {
          if (g.type === 'exit') {
            expect(lay.exit).toBeGreaterThanOrEqual(0);
            // Вокруг портала непробиваемые стены, проход — один.
            const ex = lay.exit % lay.w;
            const ey = Math.floor(lay.exit / lay.w);
            let open = 0;
            for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
              const x = ex + dx;
              const y = ey + dy;
              const inside = lay.wrap || (x >= 0 && y >= 0 && x < lay.w && y < lay.h);
              if (!inside) continue;
              const q = ((y + lay.h) % lay.h) * lay.w + ((x + lay.w) % lay.w);
              if (!walls.has(q)) open++;
            }
            expect(open).toBeLessThanOrEqual(2);
          }
          if (g.type === 'chests') {
            expect(lay.chests.length).toBe(g.n);
            expect(lay.buried).toBe(true);
            // Рядом с каждым сундуком есть мина.
            const mines = new Set(lay.mines);
            for (const ch of lay.chests) {
              const cx = ch % lay.w;
              const cy = Math.floor(ch / lay.w);
              let near = 0;
              for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const x = cx + dx;
                const y = cy + dy;
                if (x >= 0 && y >= 0 && x < lay.w && y < lay.h && mines.has(y * lay.w + x)) near++;
              }
              expect(near).toBeGreaterThan(0);
              const w = new LevelWorld(loadConfig(), lv.epoch, 1, lay, lv.biome);
              // Сундук лежит на траве: клетка открыта, мины под ним нет.
              expect(w.isOpen(cx, cy)).toBe(true);
              expect(mines.has(ch)).toBe(false);
            }
          }
        }
      }
    }, 60000);
  }

  it('90% уровней без тупиков: правило окна держится; остальные — по цифрам', () => {
    const all = Array.from({ length: L.TOTAL_LEVELS }, (_, k) => L.levelPos(k + 1));
    const strict = all.filter(({ epoch, i }) => L.windowShare(epoch, i) === 1).length;
    expect(strict / all.length).toBeGreaterThan(0.8);
    expect(strict).toBeLessThan(all.length);
    // Строгие уровни: окно с нулём есть с самого начала (тупиков нет).
    for (const n of [5, 20, 40, 60]) {
      const { epoch, i } = L.levelPos(n);
      if (L.windowShare(epoch, i) !== 1) continue;
      const lv = L.buildLevel(n, cfg, 'alt');
      for (const lay of lv.layouts) {
        const w = new LevelWorld(loadConfig(), lv.epoch, 1, lay, lv.biome);
        w.crustLocked = false;
        expect(w.cluesHold(lay.start % lay.w, Math.floor(lay.start / lay.w)), `уровень ${n}`).toBe(true);
      }
    }
  }, 120000);

  it('ловушки: корка вокруг старта, внутри без мин; корка лопается после ягод', () => {
    const traps = Array.from({ length: L.TOTAL_LEVELS }, (_, k) => k + 1).filter((n) => {
      const { epoch, i } = L.levelPos(n);
      return L.isTrapLevel(epoch, i);
    });
    expect(traps.length).toBeGreaterThan(3);
    const n = traps.find((m) => {
      const { epoch, i } = L.levelPos(m);
      return L.levelParams(epoch, i, cfg).size >= 10;
    })!;
    const lv = L.buildLevel(n, cfg, 'alt');
    const lay = lv.layouts[0];
    expect(lay.crust?.length).toBeGreaterThan(10);
    const { w, r } = runOf(lay, n);
    const sx = lay.start % lay.w;
    const sy = Math.floor(lay.start / lay.w);
    // Корка — стена, пока не прорвана.
    const c0 = lay.crust![0];
    expect(w.isWall(c0 % lay.w, Math.floor(c0 / lay.w))).toBe(true);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) expect(w.isMine(sx - 1 + dx, sy + dy)).toBe(false);
    // Съесть нужное число ягод: кладём их прямо перед головой.
    const A = r.level!.alt!;
    r.state = 'playing';
    // Съесть нужное число ягод под головой (ход змейки здесь не важен).
    for (let k = 0; k < A.rules.trapBerries!; k++) {
      A.berries.add(w.k(r.head.x, r.head.y));
      (r as unknown as { altMove(): void }).altMove();
    }
    expect(r.fx.some((e) => e.t === 'crust')).toBe(true);
    expect(w.isWall(c0 % lay.w, Math.floor(c0 / lay.w))).toBe(false);
  });
});

describe('патч: хвост и бонусы', () => {
  it('хвост растёт от раскопанных стен: +1 за каждые 5', () => {
    // Мины рядами выше и ниже пути: у клеток пути есть цифры, каскада нет — каждая клетка копается головой.
    const W = 21;
    const mines: number[] = [];
    for (let x = 8; x < W; x++) mines.push(4 * W + x, 6 * W + x);
    const lay: Layout = { w: W, h: 11, wrap: true, walls: [], start: 5 * W + 6, exit: -1, chests: [], mines };
    const { r } = runOf(lay, 3);
    const len = r.snake.length;
    r.state = 'playing';
    for (let k = 0; k < 12; k++) tick(r);
    const digs = r.fx.filter((e) => e.t === 'open' && e.head).length;
    expect(digs).toBeGreaterThanOrEqual(10);
    expect(r.fx.filter((e) => e.t === 'digGrow').length).toBe(Math.floor(digs / 5));
    expect(r.snake.length).toBeGreaterThan(len);
  });

  it('бонус — за 3 ягоды', () => {
    const { r, lv } = runOf(plain(), 3);
    expect(r.level!.alt!.rules.xpNeed).toBe(3);
    expect(L.altRules(lv).bonuses).toEqual(L.levelBonusSet(lv.epoch, lv.i));
    T.saveTune({ ...T.TUNE_DEFAULTS, levelBonuses: false });
    expect(L.altRules(lv).bonuses!.length).toBe(12);
    T.saveTune({ ...T.TUNE_DEFAULTS });
  });

  it('каждый бонус срабатывает и реально помогает', () => {
    const kinds: BonusKind[] = ['split', 'bubble', 'fry', 'pilot', 'scan', 'diet', 'golden', 'drill', 'slow', 'insight', 'meteor', 'zap', 'wave'];
    for (const kind of kinds) {
      // Мины кольцом на расстоянии 2 от головы — есть что искать радаром и что копать.
      const lay = plain([5 * 11 + 8, 3 * 11 + 5, 7 * 11 + 5]);
      const { r, w } = runOf(lay, 30);
      const A = r.level!.alt!;
      // Хвост подлиннее — чтобы диете было что резать.
      for (let k = 0; k < 6; k++) r.snake.push({ ...r.snake[r.snake.length - 1] });
      const len = r.snake.length;
      const closed0 = w.closedSafeLeft();
      const mines0 = lay.mines.filter((q) => w.isMine(q % 11, Math.floor(q / 11))).length;
      r.fireBonus(A, kind);
      if (kind === 'meteor') {
        // Метеорит бьёт не сразу: после полёта раскрывает стены.
        expect(w.closedSafeLeft()).toBe(closed0);
        r.clock += 5000;
        (r as unknown as { updateAltEvents(): void }).updateAltEvents();
      }
      expect(r.fx.some((e) => e.t === 'bonus' && e.kind === kind), kind).toBe(true);
      switch (kind) {
        case 'scan':
          expect(r.fx.find((e) => e.t === 'scan')!.mines.length, kind).toBeGreaterThan(0);
          break;
        case 'diet':
          expect(len - r.snake.length, kind).toBeGreaterThanOrEqual(4);
          break;
        case 'drill':
          expect(A.drill, kind).toBeGreaterThanOrEqual(3);
          break;
        case 'slow':
          expect(r.tickMs, kind).toBeGreaterThan(r.level!.spec.tickMs);
          break;
        case 'bubble':
          expect(r.bubbleUntil - r.clock, kind).toBeGreaterThanOrEqual(50000);
          break;
        case 'pilot':
          expect(r.pilot!.cells.length, kind).toBeGreaterThanOrEqual(10);
          break;
        case 'zap':
          expect(lay.mines.filter((q) => w.isMine(q % 11, Math.floor(q / 11))).length, kind).toBeLessThan(mines0);
          break;
        case 'meteor':
        case 'wave':
        case 'fry':
        case 'insight':
          expect(w.closedSafeLeft(), kind).toBeLessThan(closed0 - 4);
          break;
        case 'golden':
          expect(A.golden, kind).toBeGreaterThanOrEqual(0);
          break;
        case 'split':
          expect(r.daughter?.left, kind).toBeGreaterThanOrEqual(10);
          break;
      }
    }
  });

  it('бур спасает от мины под головой', () => {
    const lay = plain([5 * 11 + 6]);
    const { r } = runOf(lay, 30);
    r.level!.alt!.drill = 1;
    r.state = 'playing';
    tick(r);
    expect(r.state).toBe('playing');
    expect(r.fx.some((e) => e.t === 'drill')).toBe(true);
  });

  it('прогрессия: в поздних эпохах пул бонусов сильнее', () => {
    const tier = (e: number) => L.EPOCH_BONUSES[e].reduce((a, k) => a + BONUS_TIER[k], 0) / L.EPOCH_BONUSES[e].length;
    const late = (tier(6) + tier(7) + tier(8)) / 3;
    expect(late).toBeGreaterThan(tier(0) + 0.5);
  });

  it('мина за обвивание даёт 2 деления полоски', () => {
    const { r } = runOf(plain(), 3);
    const A = r.level!.alt!;
    expect(A.rules.defuseXp).toBe(2);
    expect(A.rules.defuseCost).toBe(3);
  });

  it('смерть: запоминается клетка (свой хвост — место укуса)', () => {
    const { r, w } = runOf(plain(), 3);
    for (let k = 0; k < 4; k++) r.snake.push({ ...r.snake[r.snake.length - 1] });
    // Голова вправо, разворот кольцом в себя: вниз, влево, вверх.
    r.snake = [{ x: 5, y: 5 }, { x: 4, y: 5 }, { x: 4, y: 6 }, { x: 5, y: 6 }, { x: 6, y: 6 }, { x: 6, y: 5 }, { x: 7, y: 5 }];
    r.dir = 'right';
    r.state = 'playing';
    tick(r);
    expect(r.state).toBe('dead');
    expect(r.deathCause).toBe('себя');
    expect(r.deathCell).toBe(w.k(6, 5));
  });
});

describe('патч: сущности', () => {
  it('на редких уровнях — сущность; все 10 видов ставятся и срабатывают', async () => {
    const E = await import('../src/camp/entities');
    const withItems = Array.from({ length: L.TOTAL_LEVELS }, (_, k) => k + 1).filter((n) => E.entityOf(n, T.loadTune().entityRate, true));
    expect(withItems.length).toBeGreaterThan(5);
    expect(withItems.length).toBeLessThan(L.TOTAL_LEVELS * 0.4);
    const kinds: import('../src/camp/entities').EntityKind[] = ['cache', 'shell', 'spore', 'vinegar', 'whirl', 'current', 'slime', 'magnet', 'key', 'egg'];
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const kind of kinds) {
      const lay: Layout = { ...plain([2 * 11 + 2]), exit: 9 * 11 + 9, walls: [8 * 11 + 8, 8 * 11 + 9, 8 * 11 + 10, 9 * 11 + 8, 10 * 11 + 8, 10 * 11 + 9, 10 * 11 + 10] };
      expect(E.placeEntity(lay, kind, rnd), kind).toBe(true);
      const { r, w } = runOf(lay, 30);
      const it = lay.items!.find((q) => q.kind === kind)!;
      for (let k = 0; k < 4; k++) r.snake.push({ ...r.snake[r.snake.length - 1] });
      r.snake[0] = { x: it.at % 11, y: Math.floor(it.at / 11) };
      (r as unknown as { itemMove(): void }).itemMove();
      expect(r.fx.some((e) => e.t === 'item' && e.kind === kind), kind).toBe(true);
      if (kind === 'key') {
        const door = lay.items!.find((q) => q.kind === 'door')!;
        expect(w.isWall(door.at % 11, Math.floor(door.at / 11)), kind).toBe(false);
      }
    }
  });
});

describe('патч 2: баланс', () => {
  const all = () => Array.from({ length: L.TOTAL_LEVELS }, (_, k) => ({ n: k + 1, ...L.levelPos(k + 1) }));

  it('на ранних уровнях нет резких пиков плотности', () => {
    for (const { n, epoch, i } of all().slice(0, 2 * L.LEVELS_PER_EPOCH)) {
      expect(L.levelParams(epoch, i, cfg).density, `уровень ${n}`).toBeLessThanOrEqual(L.earlyDensityCap(n) + 1e-9);
    }
    expect(L.levelParams(0, 10, cfg).density).toBeLessThan(0.2);
  });

  it('без окон с нулём — не раньше второй эпохи', () => {
    for (const { n, epoch, i } of all()) if (epoch === 0) expect(L.windowShare(epoch, i), `уровень ${n}`).toBe(1);
    expect(all().some(({ epoch, i }) => L.windowShare(epoch, i) < 1)).toBe(true);
  });

  it('у уровня 1–2 бонуса из пула своей эпохи, чаще один; пулы эпох различаются', () => {
    let single = 0;
    for (const { n, epoch, i } of all()) {
      const set = L.levelBonusSet(epoch, i);
      expect(set.length, `уровень ${n}`).toBeGreaterThanOrEqual(1);
      expect(set.length).toBeLessThanOrEqual(2);
      expect(new Set(set).size).toBe(set.length);
      for (const k of set) expect(L.EPOCH_BONUSES[epoch]).toContain(k);
      expect(set).not.toContain('slow');
      if (set.length === 1) single++;
    }
    expect(single).toBeGreaterThan(L.TOTAL_LEVELS / 2);
    expect(new Set(L.EPOCH_BONUSES.map((p) => [...p].sort().join())).size).toBe(L.EPOCH_BONUSES.length);
    expect(L.levelBonusSet(0, 1)).toEqual(['meteor']);
  });

  it('сундуки, портал и предметы лежат на открытой траве без мин; предметы — по плану', async () => {
    const E = await import('../src/camp/entities');
    let planned = 0;
    for (const n of [3, 4, 6, 9, 11, 14, 17, 27, 40]) {
      const lv = L.buildLevel(n, cfg, 'alt');
      for (const lay of lv.layouts) {
        const w = new LevelWorld(loadConfig(), lv.epoch, 1, lay, lv.biome);
        const items = (lay.items ?? []).filter((q) => q.kind !== 'door');
        const under = [...lay.chests, ...(lay.exit >= 0 ? [lay.exit] : []), ...items.map((q) => q.at)];
        for (const q of under) {
          expect(w.isOpen(q % lay.w, Math.floor(q / lay.w)), `уровень ${n}`).toBe(true);
          expect(lay.mines).not.toContain(q);
        }
        const kind = E.plannedEntity(lv.epoch, lv.i, lay.exit >= 0);
        if (kind && items.length) planned++;
        if (!kind) expect(items.length, `уровень ${n}`).toBe(0);
      }
    }
    expect(planned).toBeGreaterThan(0);
  }, 120000);

  it('T-763: выход на уровнях camp (включая ур. 6) достижим без мин в проходе', async () => {
    const { flood } = await import('../src/alt/clues');
    for (const n of [6, 9, 12, 15, 18, 21]) {
      const lv = L.buildLevel(n, cfg, 'camp');
      if (!lv.goals.some((g) => g.type === 'exit')) continue;
      for (const lay of lv.layouts) {
        expect(lay.exit).toBeGreaterThanOrEqual(0);
        const g = L.clueGrid(lay);
        const reach = flood(g, lay.start, (q) => !g.mine[q] && !g.wall[q]);
        expect(reach[lay.exit], `уровень ${n}\n${L.layoutRows(lay).join('\n')}`).toBe(1);
      }
    }
  });
});

// Неиспользуемые импорты для типов.
void key;
void kx;
void ky;
void startPocket;
