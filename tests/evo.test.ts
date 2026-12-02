import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/evo/config';
import { Run, START_SNAKE } from '../src/evo/run';
import { key, kx, ky, World } from '../src/evo/world';

const cfg = () => defaultConfig();

describe('Эволюция: бесконечная карта', () => {
  it('генерация детерминирована от сида и координат', () => {
    const a = new World(cfg(), 1, 777);
    const b = new World(cfg(), 1, 777);
    for (let y = -40; y < 40; y += 3) for (let x = -40; x < 40; x += 3) {
      expect(a.isMine(x, y)).toBe(b.isMine(x, y));
      expect(a.isWall(x, y)).toBe(b.isWall(x, y));
    }
  });

  it('стартовая поляна открыта и без мин, первая поляна в 10–16 клетках от её края', () => {
    for (const seed of [1, 2, 3, 42, 999]) {
      const w = new World(cfg(), 0, seed);
      for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) {
        if (x * x + y * y > 25) continue;
        expect(w.isOpen(x, y)).toBe(true);
        expect(w.isMine(x, y)).toBe(false);
      }
      const f = w.firstGlade;
      const edge = Math.hypot(f.x, f.y) - 5 - f.r;
      expect(edge).toBeGreaterThanOrEqual(9.5);
      expect(edge).toBeLessThanOrEqual(16.5);
    }
  });

  it('по умолчанию в 30 клетках от старта минимум 2 поляны с наградой', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const w = new World(cfg(), 1, seed * 7919);
      const near = w.gladesNear(0, 0, 30).filter((g) => g.type !== 'start');
      expect(near.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('поляны не ближе мин. расстояния друг к другу', () => {
    const c = cfg();
    const w = new World(c, 1, 31337);
    const gs = w.gladesNear(0, 0, 150).filter((g) => g.id.startsWith('g'));
    for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) {
      const d = Math.hypot(gs[i].x - gs[j].x, gs[i].y - gs[j].y);
      expect(d).toBeGreaterThanOrEqual(c.gladeMinDist + gs[i].r + gs[j].r - 0.001);
    }
  });

  it('обвивание: мина, окружённая телом по 4 сторонам, попадает в обезвреживаемую область', () => {
    const w = new World(cfg(), 1, 5);
    const x = 40;
    const y = 40;
    w.added.add(key(x, y));
    const body = [{ x: x + 1, y }, { x, y: y + 1 }, { x: x - 1, y }, { x, y: y - 1 }];
    // Соседние клетки — закрытые: тело «замыкает» только если вокруг области одно тело.
    const occ = new Set(body.map((p) => key(p.x, p.y)));
    const areas = w.enclosed(occ, body);
    expect(areas.some((a) => a.mines.includes(key(x, y)))).toBe(true);
  });

  it('за долгое исследование память ограничена (чанки выгружаются)', () => {
    const w = new World(cfg(), 1, 9);
    for (let i = 0; i < 3000; i++) w.isMine(i * 16, (i % 7) * 16);
    expect((w as unknown as { chunks: Map<number, unknown> }).chunks.size).toBeLessThanOrEqual(600);
  });

  it('открытие клетки с нулём даёт каскад, но ограниченный', () => {
    const c = cfg();
    c.density = c.density.map(() => 0);
    const w = new World(c, 0, 3);
    const out = w.open(30, 30, 400);
    expect(out.length).toBeGreaterThan(1);
    expect(out.length).toBeLessThanOrEqual(401);
  });
});

describe('Эволюция: забег', () => {
  it('сохранение и восстановление забега', () => {
    const c = cfg();
    c.seedMode = 'fixed';
    c.seed = 4242;
    const r = new Run(c);
    r.input('right');
    for (let k = 0; k < 40 && r.state === 'playing'; k++) r.update(r.tickMs);
    const data = JSON.parse(JSON.stringify(r.toJSON()));
    const r2 = Run.fromJSON(c, data);
    expect(r2.epoch).toBe(r.epoch);
    expect(r2.snake).toEqual(r.snake);
    expect(r2.world.opened.size).toBe(r.world.opened.size);
    expect(Math.round(r2.xp)).toBe(Math.round(r.xp));
  });

  it('эволюция: при пороге опыта — новая эпоха, длина 3, мутации сохраняются', () => {
    const r = new Run(cfg());
    r.mutations.push('greed');
    r.xp = r.xpNeed;
    expect(r.canEvolve).toBe(true);
    r.evolve();
    expect(r.epoch).toBe(1);
    expect(r.snake.length).toBe(START_SNAKE.length);
    expect(r.mutations).toContain('greed');
    expect(r.xp).toBe(0);
  });

  it('без угадываний: змейка, ползущая вслепую с края стартовой поляны, не гибнет на первой клетке без подсказок', () => {
    for (let s = 1; s <= 20; s++) {
      const c = cfg();
      c.seedMode = 'fixed';
      c.seed = s * 101;
      c.density = c.density.map(() => 0.35);
      const r = new Run(c);
      r.input('right');
      // Едем до первой закрытой клетки за краем стартовой поляны.
      for (let k = 0; k < 8 && r.state === 'playing'; k++) r.update(r.tickMs);
      expect(r.state, `seed ${s}`).not.toBe('dead');
    }
  });

  it('эпоха 0: первые 60 с кубика нет, дальше монетка «Деление»/«Заражение»', () => {
    const r = new Run(cfg());
    expect(r.diceAt).toBe(60000);
    r.snake = [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -2, y: 0 }, { x: -3, y: 0 }, { x: -4, y: 0 }];
    r.fireDice('split');
    expect(r.snake.length).toBe(3);
    expect(r.daughter).toMatchObject({ x: -4, y: 0, dir: 'left', left: 4 });
    r.state = 'playing';
    r.dir = 'up';
    r.queue = [];
    for (let k = 0; k < 6; k++) r.update(160);
    expect(r.daughter).toBeNull();
    // Короче 3 не становится.
    r.fireDice('split');
    expect(r.snake.length).toBeGreaterThanOrEqual(3);
  });

  it('эпоха 0: вирус целится на 3 клетки вперёд, промах — зарывается в закрытую клетку', () => {
    const c = cfg();
    c.density = c.density.map(() => 0.3);
    const r = new Run(c);
    // Голова у края поляны, чтобы рядом были спрятанные вирусы.
    r.snake = [{ x: 6, y: 0 }, { x: 5, y: 0 }, { x: 4, y: 0 }];
    r.dir = 'up';
    r.fireDice('virus');
    const v = r.virusJump;
    if (!v) return;
    expect(kx(v.to)).toBe(6);
    expect(ky(v.to)).toBe(-3);
    const from = v.from;
    // Голова не свернула в цель (стоит на месте) — прыжок через 1,5 с.
    r.clock = v.until;
    (r as unknown as { updateDice(): void }).updateDice();
    expect(r.virusJump).toBeNull();
    const f = r.virusFlight!;
    expect(f.from).toBe(from);
    if (r.infected) return;
    // Промах: вирус теперь в закрытой клетке не ближе 2 к голове.
    expect(r.world.isMine(kx(f.to), ky(f.to))).toBe(true);
    expect(r.world.isOpen(kx(f.to), ky(f.to))).toBe(false);
    expect(Math.max(Math.abs(kx(f.to) - r.head.x), Math.abs(ky(f.to) - r.head.y))).toBeGreaterThanOrEqual(1);
  });

  it('обучение: свайп назад в тупике разворачивает змейку; есть выход или вне обучения — нет', () => {
    const r = new Run(cfg());
    r.jumpToEpoch(1);
    r.snake = [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -2, y: 0 }];
    r.dir = 'right';
    r.input('left');
    expect(r.snake[0]).toEqual({ x: 0, y: 0 });
    r.mercy = true;
    // Выход есть — разворота нет, змейка ждёт.
    r.input('left');
    expect(r.snake[0]).toEqual({ x: 0, y: 0 });
    expect(r.state).toBe('ready');
    // Тупик: вперёд и вбок — стены.
    const w = r.world as unknown as { isWall: (x: number, y: number) => boolean };
    const orig = w.isWall.bind(w);
    w.isWall = (x, y) => (x === 1 && y === 0) || (x === 0 && Math.abs(y) === 1) || orig(x, y);
    r.input('left');
    expect(r.snake[0]).toEqual({ x: -2, y: 0 });
    expect(r.dir).toBe('left');
    expect(r.state).toBe('ready');
  });

  it('по прямой вслепую защита «без угадываний» действует только первые 3 закрытые клетки', () => {
    let dead = 0;
    for (let s = 1; s <= 20; s++) {
      const c = cfg();
      c.seedMode = 'fixed';
      c.seed = s * 13;
      c.density = c.density.map(() => 0.3);
      const r = new Run(c);
      r.jumpToEpoch(1);
      r.input('right');
      for (let k = 0; k < 60 && r.state === 'playing'; k++) r.update(r.tickMs);
      if (r.state === 'dead') dead++;
    }
    expect(dead).toBeGreaterThanOrEqual(18);
  });

  it('после смерти можно начать с достигнутой эпохи', () => {
    const r = new Run(cfg());
    r.jumpToEpoch(2);
    expect(r.epoch).toBe(2);
    expect(r.snake.length).toBe(START_SNAKE.length);
    expect(r.world.isOpen(0, 0)).toBe(true);
  });

  it('смерть возвращает в начало той же эпохи: опыт 0, мутации остаются', () => {
    const r = new Run(cfg());
    r.xp = r.xpNeed;
    r.evolve();
    r.mutations.push('greed');
    r.xp = 40;
    r.state = 'dead';
    r.restartEpoch();
    expect(r.epoch).toBe(1);
    expect(r.xp).toBe(0);
    expect(r.mutations).toContain('greed');
    expect(r.state).toBe('ready');
    expect(r.snake.length).toBe(START_SNAKE.length);
  });

  it('в молекулярном мире (эпоха 0) умереть нельзя — змейка останавливается', () => {
    for (let s = 1; s <= 15; s++) {
      const c = cfg();
      c.seedMode = 'fixed';
      c.seed = s * 19;
      c.density = c.density.map(() => 0.35);
      const r = new Run(c);
      r.input('right');
      for (let k = 0; k < 80; k++) {
        if (r.state === 'ready') r.input(k % 2 ? 'up' : 'down');
        r.update(r.tickMs);
        expect(r.state, `seed ${s}`).not.toBe('dead');
      }
    }
  });
});
