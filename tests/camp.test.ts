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
const { CAMP_DEFAULTS } = await import('../src/camp/config');
const { LevelWorld, startPocket } = await import('../src/camp/level-world');
const L = await import('../src/camp/levels');
const P = await import('../src/camp/progress');
const { Run } = await import('../src/evo/run');
const { loadConfig } = await import('../src/evo/config');
const { EPOCHS } = await import('../src/evo/epochs');

const cfg = { ...CAMP_DEFAULTS };

describe('кампания: параметры уровней', () => {
  it('нумерация сквозная: 1–20 — эпоха 0, 21–40 — эпоха 1', () => {
    expect(L.levelPos(1)).toEqual({ epoch: 0, i: 1 });
    expect(L.levelPos(20)).toEqual({ epoch: 0, i: 20 });
    expect(L.levelPos(21)).toEqual({ epoch: 1, i: 1 });
    expect(L.levelPos(27)).toEqual({ epoch: 1, i: 7 });
    expect(L.TOTAL_LEVELS).toBe(180);
  });

  it('поле, плотность и тик по таблице', () => {
    expect(L.levelParams(0, 1, cfg)).toMatchObject({ size: 6, tickMs: 460 });
    expect(L.levelParams(0, 19, cfg).size).toBe(9);
    expect(L.levelParams(0, 20, cfg).size).toBe(11); // испытание: +2
    expect(L.levelParams(0, 1, cfg).density).toBeCloseTo(0.1);
    expect(L.levelParams(1, 1, cfg)).toMatchObject({ size: 7, tickMs: 440 });
    expect(L.levelParams(1, 1, cfg).density).toBeCloseTo(0.12 * 0.8); // «Отмель» ×0,8
    expect(L.levelParams(1, 19, cfg).size).toBe(10);
    expect(L.levelParams(3, 1, cfg)).toMatchObject({ size: 8, tickMs: 390 });
    expect(L.levelParams(3, 1, cfg).density).toBeCloseTo(0.16);
    expect(L.levelParams(9, 1, cfg).density).toBeCloseTo(0.22);
  });

  it('биомы по номеру уровня', () => {
    expect(L.levelBiome(0, 6).id).toBe('cytoplasm');
    expect(L.levelBiome(0, 7).id).toBe('membrane');
    expect(L.levelBiome(0, 14).id).toBe('acid');
    expect(L.levelBiome(1, 1).id).toBe('shallows');
    expect(L.levelBiome(1, 13).id).toBe('reef');
    expect(L.levelBiome(1, 20).id).toBe('trench');
    expect(L.levelBiome(2, 15).id).toBe(EPOCHS[2].biomes[0].id);
  });

  it('цели: расчистка с 1, сапёр с 3, выход с 6, сокровища с 9, испытание — две цели', () => {
    const first = (type: string) => Array.from({ length: 19 }, (_, k) => k + 1).find((i) => L.levelGoals(1, i).some((g) => g.type === type));
    expect(first('clear')).toBe(1);
    expect(first('defuse')).toBe(3);
    expect(first('exit')).toBe(6);
    expect(first('chests')).toBe(9);
    expect(L.levelGoals(0, 20)).toHaveLength(2);
    expect(L.levelGoals(1, 20)).toHaveLength(2);
  });

  it('события: кубик с 5-го, эпоха 0 — деление с 5, заражение с 10', () => {
    expect(L.levelEvents(0, 4, cfg).events).toEqual([]);
    expect(L.levelEvents(0, 5, cfg)).toMatchObject({ events: ['split'], newEvent: 'split', diceSec: 25 });
    expect(L.levelEvents(0, 10, cfg)).toMatchObject({ events: ['split', 'virus'], newEvent: 'virus', diceSec: 20 });
  });

  it('события океана: новое раз в 3 уровня с 5-го, первым хорошее', () => {
    const intro = [5, 8, 11, 14, 17, 20].map((i) => L.levelEvents(1, i, cfg).newEvent);
    expect(intro).toEqual(['bubble', 'eel', 'fry', 'puff', 'pilot', 'tentacle']);
    expect(L.levelEvents(1, 6, cfg).newEvent).toBeUndefined();
    expect(L.levelEvents(1, 20, cfg).events).toHaveLength(6);
    expect(L.levelEvents(1, 5, cfg).diceSec).toBe(25); // «Отмель»
    expect(L.levelEvents(1, 8, cfg).diceSec).toBe(20);
  });
});

describe('кампания: ручные уровни 1–5', () => {
  it('по 5 на каждую эпоху, все разные', () => {
    expect(L.HAND_LEVELS).toHaveLength(5 * EPOCHS.length);
    const rows = new Set(L.HAND_LEVELS.map((h) => h.rows.join('/')));
    expect(rows.size).toBe(L.HAND_LEVELS.length);
  });
  for (const h of L.HAND_LEVELS) {
    it(`уровень ${h.n} проходится без угадываний (сквозные края и стены)`, () => {
      const { epoch, i } = L.levelPos(h.n);
      expect(i).toBeLessThanOrEqual(5);
      expect(L.solvable(L.parseHand(h, true), epoch)).toBe(true);
      expect(L.solvable(L.parseHand(h, false), epoch)).toBe(true);
    });
  }
});

describe('кампания: сгенерированные уровни эпох 0 и 1', () => {
  beforeEach(() => mem.clear());
  for (const e of [0, 1]) {
    for (let i = 6; i <= 20; i++) {
      const n = L.levelNumber(e, i);
      it(`уровень ${n}: честные раскладки, цели выполнимы, быстрее секунды`, () => {
        const t0 = performance.now();
        const lv = L.buildLevel(n, cfg);
        expect(performance.now() - t0).toBeLessThan(1000);
        expect(lv.layouts.length).toBe(e === 0 ? 1 : cfg.layouts);
        const keys = new Set(lv.layouts.map((x) => x.mines.join()));
        expect(keys.size).toBe(lv.layouts.length); // повторная попытка — другая раскладка
        for (const lay of lv.layouts) {
          expect(L.solvable(lay, e)).toBe(true);
          expect(lay.w).toBe(L.levelParams(e, i, cfg).size);
          for (const g of lv.goals) {
            if (g.type === 'exit') expect(lay.exit).toBeGreaterThanOrEqual(0);
            if (g.type === 'chests') expect(lay.chests.length).toBe(g.n);
          }
          // Нет мин в стартовом кармане.
          for (const c of startPocket(lay)) expect(lay.mines.includes(c)).toBe(false);
          if (lv.biome.walls) expect(lay.walls.length).toBeGreaterThan(0);
        }
        // Второй раз — из кеша.
        const t1 = performance.now();
        L.buildLevel(n, cfg);
        expect(performance.now() - t1).toBeLessThan(150);
      });
    }
  }
});

describe('кампания: «сапёр» — длины хватает', () => {
  for (const e of [0, 1]) {
    for (let i = 1; i <= 20; i++) {
      const n = L.levelNumber(e, i);
      it(`уровень ${n}`, () => {
        const lv = L.buildLevel(n, cfg);
        const def = lv.goals.find((g) => g.type === 'defuse');
        if (!def || def.type !== 'defuse') return;
        for (const lay of lv.layouts) {
          const len = L.growLength(L.solveStats(lay, e).digs);
          const mines = new Set(lay.mines);
          const lone = lay.mines.filter((m) => {
            const x = m % lay.w;
            const y = Math.floor(m / lay.w);
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const ax = x + dx;
              const ay = y + dy;
              if ((dx || dy) && ax >= 0 && ay >= 0 && ax < lay.w && ay < lay.h && mines.has(ay * lay.w + ax)) return false;
            }
            return true;
          });
          expect(lone.filter((m) => L.wrapNeed(lay, m) <= len).length).toBeGreaterThanOrEqual(def.n);
        }
        // Первый «сапёр» эпохи 0 — мина в углу, обвить можно сразу длиной 3.
        if (n === 3) expect(lv.layouts[0].mines.some((m) => L.wrapNeed(lv.layouts[0], m) === 3)).toBe(true);
      });
    }
  }
});

describe('кампания: игра на уровне', () => {
  const evoCfg = loadConfig();
  const make = (rows: string[], wrap = true, goals = [{ type: 'clear' as const }]) => {
    const lay = L.parseHand({ n: 1, rows, goals }, wrap);
    const lv = { ...L.buildLevel(1, cfg), goals, layouts: [lay] };
    const w = new LevelWorld(evoCfg, 0, 1, lay, EPOCHS[0].biomes[0]);
    const r = Run.forLevel(evoCfg, 0, w, L.runSpec(lv, lay), 'amoeba', 1);
    return { r, w, lay };
  };
  const tick = (r: InstanceType<typeof Run>, n = 1) => {
    // update режет кадр до 250 мс — шагаем по 50 мс.
    for (let k = 0; k < n; k++) for (let t = 0; t < r.tickMs; t += 50) r.update(Math.min(50, r.tickMs - t));
  };

  it('змейка длиной 3 в открытом кармане 3×3, ждёт свайпа', () => {
    const { r, w } = make(['......', '...S..', '......', '......', '.....M', '......']);
    expect(r.snake).toHaveLength(3);
    expect(r.state).toBe('ready');
    for (const [x, y] of [[1, 0], [2, 1], [3, 2]]) expect(w.isOpen(x, y)).toBe(true);
    tick(r, 5);
    expect(r.head).toEqual({ x: 3, y: 1 });
  });

  it('мина — смерть (в эпохе 0 тоже), state dead', () => {
    const { r } = make(['......', '...SM.', '......', '......', '......', '......']);
    r.input('right');
    tick(r);
    expect(r.state).toBe('dead');
  });

  it('сквозные края: клетки повторяются, змейка проходит через край', () => {
    const { r, w } = make(['......', '....S.', '......', '......', '......', '......']);
    expect(w.k(-1, 1)).toBe(w.k(5, 1));
    expect(w.isOpen(8, 1 + 6)).toBe(w.isOpen(2, 1));
    r.input('right');
    tick(r, 3);
    expect(r.state).toBe('playing');
    expect(w.isOpen(6, 1)).toBe(true); // x=6 — это x=0
    expect(w.period).toEqual({ w: 6, h: 6 });
  });

  it('угловое обезвреживание: край сквозного поля — граница для обвивания и цифр', () => {
    const { r, w } = make(['M.....', '......', '......', '...S..', '......', '......']);
    // Цифры не считают мины с той стороны края.
    expect(w.number(5, 0)).toBe(0);
    expect(w.number(1, 1)).toBe(1);
    // Мина в углу: телом закрыты (1,0) и (0,1) — этого хватает.
    for (const k of [w.k(1, 0), w.k(0, 1), w.k(1, 1)]) w.opened.add(k);
    const areas = w.enclosed(new Set([w.k(1, 0), w.k(0, 1)]), [{ x: 1, y: 0 }, { x: 0, y: 1 }]);
    expect(areas.map((a) => a.mines.length)).toEqual([1]);
    expect(r.level).toBeTruthy();
  });

  it('учебный уровень: невычислимая мина не пропадает: змейка останавливается, мина видна', () => {
    const { r, w } = make(['......', '...SM.', '......', '......', '......', '......']);
    r.mercy = true;
    r.input('right');
    tick(r);
    // Мину (4,1) по цифрам не вычислить — смерти нет, но мина на месте и показана.
    expect(r.state).toBe('ready');
    expect(w.isMine(4, 1)).toBe(true);
    expect(w.exposed.has(w.k(4, 1))).toBe(true);
  });

  it('сапёр: копать нечего, а мина не обвита — змейка растёт до 7', () => {
    const goals = [{ type: 'defuse', n: 1 }] as never;
    const { r, w, lay } = make(['......', '...S..', '......', '......', '...M..', '......'], true, goals);
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) if (!lay.mines.includes(y * 6 + x)) w.opened.add(w.k(x, y));
    expect(w.closedSafeLeft()).toBe(0);
    r.input('right');
    tick(r, 5);
    expect(r.snake.length + (r as unknown as { grow: number }).grow).toBe(7);
    expect(r.fx.some((f) => f.t === 'note')).toBe(true);
  });

  it('сапёр: змейка растёт и от каскада', () => {
    const goals = [{ type: 'defuse', n: 1 }] as never;
    const { r } = make(['......', '...S..', '......', '......', '......', '.....M'], true, goals);
    r.input('up');
    tick(r, 2);
    // Каскад открыл почти всё поле — змейка выросла, хотя голова раскопала 1–2 клетки.
    expect(r.snake.length + (r as unknown as { grow: number }).grow).toBeGreaterThan(4);
  });

  it('свайп назад разворачивает только в тупике', () => {
    const { r } = make(['......', '...S..', '......', '......', '......', '.....M']);
    r.mercy = true;
    const head = { ...r.head };
    r.input('left'); // назад, но вперёд и вбок свободно
    expect(r.head).toEqual(head);
    expect(r.state).toBe('ready');
    expect(r.fx.some((f) => f.t === 'reverse')).toBe(false);
  });

  it('стены по краю: упор и ожидание вместо выхода за поле', () => {
    const { r } = make(['......', '....S.', '......', '......', '......', '......'], false);
    r.input('right');
    tick(r, 3);
    expect(r.state).toBe('ready');
    expect(r.head.x).toBe(5);
  });

  it('расчистка: последняя клетка — победа', () => {
    const { r, w, lay } = make(['......', '...S..', '......', '......', '......', '.....M']);
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) if (!(x === 3 && y === 1) && !lay.mines.includes(y * 6 + x) && !(x === 4 && y === 1)) w.opened.add(w.k(x, y));
    r.input('right');
    tick(r);
    expect(r.state).toBe('won');
    expect(r.fx.some((f) => f.t === 'win')).toBe(true);
  });

  it('выход и сундуки засчитываются заходом', () => {
    const { r, w } = make(['......', '.S.C.E', '......', '......', '......', '......'], true, [{ type: 'chests', n: 1 }, { type: 'exit' }] as never);
    expect(w.gladeAt(3, 1)?.type).toBe('chest');
    expect(w.gladeAt(5, 1)?.type).toBe('exit');
    r.input('right');
    tick(r, 2);
    expect(r.level!.chests).toBe(1);
    expect(r.state).toBe('playing');
    tick(r, 2);
    expect(r.state).toBe('won');
  });

  it('новое событие уровня выпадает первым броском', () => {
    const { r } = make(['......', '...S..', '......', '......', '......', '.....M']);
    r.level!.spec = { ...r.level!.spec, events: ['bubble', 'eel'], diceSec: 20, newEvent: 'eel' };
    r.level!.forced = 'eel';
    r.fireDice();
    expect(r.diceWarn?.kind).toBe('eel');
  });

  it('лоцман и щупальца', () => {
    const { r } = make(['..........', '...S......', '..........', '..........', '..........', '.........M', '..........', '..........', '..........', '..........']);
    r.input('right');
    tick(r);
    r.fireDice('pilot');
    expect(r.pilot!.cells.length).toBeGreaterThan(3);
    r.fireDice('tentacle');
    expect(r.diceWarn?.kind).toBe('tentacle');
    for (let t = 0; t < 2100; t += 50) r.update(50);
    expect(r.tentacle?.cells.length).toBeGreaterThan(0);
  });
});

describe('кампания: прогресс и скины', () => {
  beforeEach(() => mem.clear());
  it('звёзды и текущий уровень переживают перезагрузку', () => {
    const p = P.loadProgress();
    expect(p.current).toBe(1);
    p.stars[1] = 3;
    p.current = 2;
    P.saveProgress(p);
    expect(P.loadProgress()).toMatchObject({ current: 2, stars: { 1: 3 } });
    expect(P.totalStars()).toBe(3);
  });

  it('форма эпохи — за эволюцию, 2 скина — за 40 и 60 звёзд', () => {
    const p = P.loadProgress();
    const fish = P.formSkin(1)!;
    expect(P.skinStatus(p, fish).open).toBe(false);
    p.evolved.push(1);
    expect(P.skinStatus(p, fish).open).toBe(true);
    for (let i = 1; i <= 14; i++) p.stars[i] = 3; // 42★
    const rose = P.STAR_SKINS[0][0];
    const gold = P.STAR_SKINS[0][1];
    const sk = (id: string) => P.campSkins(p, 0).some((s) => s.id === id);
    expect(sk(rose)).toBe(true);
    expect(sk(gold)).toBe(false);
    expect(P.newStarSkins(0, 39, 42).map((s) => s.id)).toEqual([rose]);
  });
});
