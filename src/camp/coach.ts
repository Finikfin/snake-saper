// Подсказчик кампании «Эволюция по уровням»: обучение прямо на первых уровнях, на графике «Эволюции»
// (облачка, призрак-змейка, мигающие мины, прожектор). Каждое правило объясняется один раз —
// когда впервые встречается: свайп, цифры, сквозные края, цели, стенки, впадина, новая эпоха.
// На уровнях 1–3 эпохи 0 смерти нет: змейка останавливается, мина мигает (run.mercy).
import { riskTiers } from '../alt/risk';
import type { FxEvent, Run } from '../evo/run';
import type { EvoTeach } from '../evo/teach';
import { kx, ky } from '../evo/world';
import type { CampMode } from './config';
import type { LevelWorld } from './level-world';
import { LEVELS_PER_EPOCH, type CampLevel } from './levels';
import { loadProgress, saveProgress } from './progress';

const SAFE = '#7FE0E0';
const DANGER = '#FF6B5E';
const GOAL = '#FFC978';
const INFO = '#EAF2F8';
const SWIPE = 'Свайпни — поплывёшь';
const DXY = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
const N4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
type Dir = keyof typeof DXY;

/** Как называть мины эпохи во множественном числе (для знакомства на старте). */
const MINES_PL: Record<number, string> = { 0: 'вирусы', 1: 'фуги', 2: 'яйца-ловушки' };

const BIOME_TIP: Record<string, string> = {
  membrane: 'Стенки — ищи проход',
  acid: 'Кислота: вирусов больше',
  shallows: 'Отмель: фуг мало',
  reef: 'Кораллы — это стены',
  trench: 'Темно: видно лишь рядом',
};

export class CampCoach {
  private run: Run | null = null;
  private lv: CampLevel | null = null;
  private mode: CampMode = 'camp';
  /** Подробные подсказки (призрак, «опасность»): первые уровни эпохи. */
  private guided = false;
  private playingSince = -1;
  private nextGhost = 0;
  private lastOpenAt = 0;
  private warned = new Map<number, number>();
  private nextDemo = 0;
  private said = new Set<string>();
  /** Стартовые подписи: убираются через 2,5 с после первого свайпа. */
  private tips: string[] = [];

  /** Уроки «Альтернативного» ждут очереди: одновременно на поле одна подсказка. show вернёт false, если уже не к месту. */
  private queue: { id: string; show: (now: number) => boolean }[] = [];
  private busyUntil = 0;

  constructor(private teach: EvoTeach) {}

  private later(id: string, show: (now: number) => boolean): void {
    if (this.seen(id) || this.queue.some((q) => q.id === id)) return;
    this.queue.push({ id, show });
  }

  /** Уроки, которые уже показаны (навсегда). */
  private seen(id: string): boolean {
    return (loadProgress(this.mode).coach ?? []).includes(id);
  }

  private markSeen(id: string): void {
    const p = loadProgress(this.mode);
    p.coach = [...(p.coach ?? []), id];
    saveProgress(p, this.mode);
  }

  /** Урок один раз за всю кампанию. true — показан сейчас. */
  private once(id: string, show: () => void): boolean {
    if (this.seen(id)) return false;
    this.markSeen(id);
    this.busyUntil = performance.now() + 3400;
    show();
    return true;
  }

  /** Новый уровень (или рестарт после смерти). */
  begin(run: Run, lv: CampLevel, now: number, restart: boolean, mode: CampMode = 'camp'): void {
    this.mode = mode;
    this.queue = [];
    this.busyUntil = 0;
    this.run = run;
    this.lv = lv;
    this.teach.clearAll();
    this.teach.attach(run);
    this.guided = (lv.epoch === 0 && lv.i <= 5) || lv.i <= 2;
    // Учебные уровни (1–5 эпохи 0 и первый уровень каждой эпохи) — без смерти, как обучение «Эволюции»:
    // змейка останавливается и ждёт свайпа, а мину, которую нельзя вычислить по цифрам, убирают.
    run.mercy = (lv.epoch === 0 && lv.i <= 5) || lv.i === 1;
    this.playingSince = -1;
    this.nextGhost = now + 900;
    this.lastOpenAt = now;
    this.warned.clear();
    this.nextDemo = now + 4000;
    this.said.clear();
    const h = run.head;
    if (restart) return;
    // Первый уровень эпохи: знакомство — мины вокруг по очереди мигают сквозь плиты (как в «Эволюции»).
    let delay = 0;
    if (lv.i === 1) delay = this.reveal(run, lv, now);
    // Что делать на этом уровне — облачко у головы, пока змейка ждёт свайпа.
    const tips: [string, string][] = [];
    if (lv.n === 1) tips.push([SWIPE, SAFE]);
    const bt = BIOME_TIP[lv.biome.id];
    if (bt && !this.seen(`biome:${lv.biome.id}`)) {
      this.markSeen(`biome:${lv.biome.id}`);
      tips.push([bt, INFO]);
    }
    for (const g of lv.goals) {
      if (this.seen(`goal:${g.type}`)) continue;
      this.markSeen(`goal:${g.type}`);
      if (g.type === 'exit') this.spotGlade(run, 'exit', 'Доплыви до портала', now);
      if (g.type === 'chests') this.spotGlade(run, 'chest', 'Докопайся до сундука', now);
    }
    if (lv.i === LEVELS_PER_EPOCH) tips.push(['Испытание: две цели', GOAL]);
    this.tips = tips.map((t) => t[0]);
    tips.forEach(([text, color], k) => this.teach.sayAt(h.x, h.y - 1 - k, text, color, now + delay + k * 250, 60000));
    this.nextGhost = now + delay + 900;
  }

  /** Знакомство на старте эпохи: мины вокруг мигают, «Вокруг — вирусы» → «Выживи среди них». Возвращает задержку, мс. */
  private reveal(run: Run, lv: CampLevel, now: number): number {
    const w = run.world as LevelWorld;
    const h = run.head;
    const list: { k: number; d: number }[] = [];
    for (let y = 0; y < w.L.h; y++) {
      for (let x = 0; x < w.L.w; x++) {
        if (!w.isMine(x, y)) continue;
        const q = w.near(w.k(x, y), h.x, h.y);
        list.push({ k: w.k(x, y), d: Math.hypot(q.x - h.x, q.y - h.y) });
      }
    }
    list.sort((a, b) => a.d - b.d);
    list.slice(0, 10).forEach((m, i) => this.teach.blink(m.k, now + 500 + i * 180));
    const name = MINES_PL[lv.epoch] ?? 'мины';
    this.teach.sayAt(h.x, h.y - 1, `Вокруг — ${name}`, DANGER, now + 400, 2500);
    this.teach.sayAt(h.x, h.y - 1, 'Выживи среди них', GOAL, now + 3000, 2400);
    return 5400;
  }

  /** Прожектор на сундук/портал при первом знакомстве с целью. */
  private spotGlade(run: Run, type: 'exit' | 'chest', text: string, now: number): void {
    const w = run.world as unknown as { glades?: { type: string; x: number; y: number }[] };
    const g = w.glades?.find((q) => q.type === type);
    if (!g) return;
    this.teach.spotAt(g.x, g.y, now + 600, 1800, false);
    this.teach.sayAt(g.x, g.y - 1, text, GOAL, now + 600, 3600);
  }

  frame(now: number): void {
    const r = this.run;
    const lv = this.lv;
    if (!r || !lv || !r.level) return;
    const w = r.world;
    const h = r.head;
    // Ждёт свайпа: призрак показывает, что в закрытые клетки можно заплыть.
    if (r.state === 'ready' && this.playingSince < 0) {
      if (this.guided && now >= this.nextGhost) {
        this.nextGhost = now + 3400;
        this.teach.ghostPath(this.pathOut(), now);
      }
      return;
    }
    if (r.state !== 'playing') return;
    if (this.playingSince < 0) {
      this.playingSince = now;
      this.teach.unsay(SWIPE);
    }
    if (this.tips.length && now - this.playingSince > 2500) {
      for (const t of this.tips) this.teach.unsay(t);
      this.tips = [];
    }

    // «Альтернативный»: безопасная раскраска стены рядом с нулём.
    if (r.level.alt && !this.said.has('alt-safe') && now - this.playingSince > 1500) {
      this.said.add('alt-safe');
      const safe = [...riskTiers(w as LevelWorld)].filter(([, t]) => t === 'safe').map(([k]) => w.near(k, h.x, h.y));
      safe.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y));
      const q = safe[0];
      if (q) {
        this.later('alt-safe', (t) => {
          if (w.isOpen(q.x, q.y)) return false;
          this.teach.spotAt(q.x, q.y, t, 1600);
          this.teach.sayAt(q.x, q.y - 1, 'Светлые — без мин', SAFE, t, 3200);
          return true;
        });
      }
      // Клетку успели открыть до урока — попробуем другую.
      if (!this.seen('alt-safe')) window.setTimeout(() => this.said.delete('alt-safe'), 2000);
    }
    if (this.queue.length && !this.tips.length && now >= this.busyUntil) {
      const q = this.queue.shift()!;
      if (q.show(now)) {
        this.markSeen(q.id);
        this.busyUntil = now + 3600;
      }
    }

    // Цифры: первая открытая цифра рядом с головой.
    if (!this.said.has('num')) {
      for (const [dx, dy] of N4) {
        const x = h.x + dx;
        const y = h.y + dy;
        const n = w.isOpen(x, y) && !w.isWall(x, y) ? w.number(x, y) : 0;
        if (n > 0) {
          this.said.add('num');
          this.once('numbers', () => {
            this.teach.spotAt(x, y, now, 1600);
            this.teach.sayAt(x, y - 1, `${n} — мин вокруг`, INFO, now, 3200);
          });
          break;
        }
      }
    }

    // Сквозные края: голова у края поля и плывёт наружу.
    const P = w.period;
    if (P && !this.said.has('wrap')) {
      const [ddx, ddy] = DXY[r.dir as Dir];
      const out = (h.x === P.w - 1 && ddx > 0) || (h.x === 0 && ddx < 0) || (h.y === P.h - 1 && ddy > 0) || (h.y === 0 && ddy < 0);
      if (out) {
        this.said.add('wrap');
        this.once('wrap', () => this.teach.sayAt(h.x, h.y - 1, 'Край сквозной!', SAFE, now, 3200));
      }
    }

    // Опасность впереди: следующая клетка — вычислимая мина. Мигает, прожектор, «Сверни».
    if (this.guided || !this.seen('danger')) {
      const d = (r.queue[0] ?? r.dir) as Dir;
      const nx = h.x + DXY[d][0];
      const ny = h.y + DXY[d][1];
      const nk = w.k(nx, ny);
      if (!w.isOpen(nx, ny) && w.isMine(nx, ny) && now - (this.warned.get(nk) ?? -1e9) > 6000 && this.deduced(nx, ny)) {
        this.warned.set(nk, now);
        if (!this.seen('danger')) this.markSeen('danger');
        this.teach.blink(nk, now);
        this.teach.spotAt(nx, ny, now, 1700);
        this.teach.sayAt(nx, ny - 1, 'Опасность! Сверни', DANGER, now, 2400);
        // Следом — показ, как её обвить (если длины хватает).
        if (this.guided) this.nextDemo = Math.min(this.nextDemo, now + 2500);
      }
    }

    // Обвивание: на уровне с целью «сапёр» призрак показывает, как обвить ближнюю вычислимую мину.
    const defuse = lv.goals.find((g) => g.type === 'defuse');
    if ((defuse ? r.goalLeft(defuse) > 0 : this.guided) && now >= this.nextDemo && !this.teach.ghostBusy && (this.guided || !this.seen('wrapdemo'))) {
      this.nextDemo = now + 12000;
      const plan = this.wrapPlan();
      if (plan) {
        if (!this.seen('wrapdemo')) this.markSeen('wrapdemo');
        this.teach.ghostPath(plan.ring, now, true, plan.mine);
        this.teach.blink(plan.mine, now);
        this.teach.sayAt(kx(plan.mine), ky(plan.mine) - 2, 'Обвей её кругом', GOAL, now, 3400);
      }
    }

    // Застрял: 6 с без новой клетки — призрак ведёт к вычислимо безопасной клетке.
    if (this.guided && now >= this.nextGhost && now - this.lastOpenAt > 6000 && !this.teach.ghostBusy) {
      this.nextGhost = now + 7000;
      const path = this.pathToSafe().slice(1);
      if (path.length >= 1) {
        const full = [{ x: h.x, y: h.y }, ...path];
        this.teach.ghostPath(full.slice(1).length >= 2 ? full.slice(1) : full, now);
        const t = path[path.length - 1];
        if (!this.said.has('safe')) {
          this.said.add('safe');
          this.teach.sayAt(t.x, t.y - 1, 'Сюда можно', SAFE, now, 2200);
        }
      }
    }
  }

  onFx(list: FxEvent[], now: number): void {
    const r = this.run;
    if (!r) return;
    for (const e of list) {
      if (e.t === 'open' && e.head) this.lastOpenAt = now;
      if (e.t === 'berrySpawn') {
        const k = e.keys[0];
        this.later('alt-berry', (t) => {
          if (!r.level?.alt?.berries.has(k)) return false;
          this.teach.spotAt(kx(k), ky(k), t, 1600);
          this.teach.sayAt(kx(k), ky(k) - 1, 'Съешь ягоду', GOAL, t, 3200);
          return true;
        });
      }
      if (e.t === 'berry' && e.xp < e.need) {
        this.later('alt-xp', (t) => {
          const A = r.level!.alt!;
          this.teach.sayAt(r.head.x, r.head.y - 1, `Ещё ${A.rules.xpNeed - A.xp} — событие`, GOAL, t, 2800);
          return true;
        });
      }
      if (e.t === 'found') {
        this.later('alt-found', (t) => {
          if (!r.level?.alt?.found.has(e.at)) return false;
          this.teach.sayAt(kx(e.at), ky(e.at) - 1, 'Обвей его!', DANGER, t, 3200);
          return true;
        });
      }
      if (e.t === 'mercy') {
        // Первые уровни: вместо смерти — остановка, мина мигает.
        if (e.at >= 0) {
          this.teach.blink(e.at, now);
          this.teach.sayAt(kx(e.at), ky(e.at) - 1, 'Ай! Там мина', DANGER, now, 2400);
        } else this.teach.sayAt(r.head.x, r.head.y - 1, e.cause === 'себя' ? 'Не кусай себя' : 'Ай! Осторожно', DANGER, now, 1800);
        this.lastOpenAt = now - 4000;
      }
      if (e.t === 'defuse' && e.mines.length) {
        const k = e.mines[0];
        this.teach.ghostPath([], now);
        this.teach.sayAt(kx(k), ky(k) - 1, 'Обезврежено!', GOAL, now, 1800);
      }
    }
  }

  /** Мина вычисляется по цифрам (не случайная подсказка). */
  private deduced(x: number, y: number): boolean {
    const r = this.run!;
    const mines = r.world.solveLocal(r.head.x, r.head.y, 6).mines;
    return mines.has(r.world.k(x, y));
  }

  /** Путь из кармана в закрытые клетки без мин (2–3 клетки) — показ, куда можно плыть. */
  private pathOut(): { x: number; y: number }[] {
    const r = this.run!;
    const w = r.world;
    const h = r.head;
    for (const d of ['right', 'down', 'up', 'left'] as Dir[]) {
      if (r.snake[1] && r.snake[1].x === h.x + DXY[d][0] && r.snake[1].y === h.y + DXY[d][1]) continue;
      const path: { x: number; y: number }[] = [];
      let closed = 0;
      for (let k = 1; k < 8 && closed < 3; k++) {
        const x = h.x + DXY[d][0] * k;
        const y = h.y + DXY[d][1] * k;
        if (w.isWall(x, y) || (!w.isOpen(x, y) && w.isMine(x, y))) break;
        path.push({ x, y });
        if (!w.isOpen(x, y)) closed++;
      }
      if (closed >= 2) return path;
    }
    return [];
  }

  /** Кратчайший путь к ближайшей вычислимо безопасной закрытой клетке. */
  private pathToSafe(): { x: number; y: number }[] {
    const r = this.run!;
    const w = r.world;
    const h = r.head;
    const solved = w.solveLocal(h.x, h.y, 8).safe;
    const isSafe = (x: number, y: number) => solved.has(w.k(x, y));
    const body = r.occupancy();
    const prev = new Map<number, { x: number; y: number; from: number }>();
    const k0 = w.k(h.x, h.y);
    prev.set(k0, { x: h.x, y: h.y, from: -1 });
    const q = [k0];
    for (let i = 0; i < q.length && i < 400; i++) {
      const cur = prev.get(q[i])!;
      if (q[i] !== k0 && !w.isOpen(cur.x, cur.y)) {
        const path: { x: number; y: number }[] = [];
        for (let c = q[i]; c !== -1; c = prev.get(c)!.from) path.unshift({ x: prev.get(c)!.x, y: prev.get(c)!.y });
        return path.length <= 10 ? path : [];
      }
      for (const [dx, dy] of N4) {
        const x = cur.x + dx;
        const y = cur.y + dy;
        const n = w.k(x, y);
        if (prev.has(n) || body.has(n) || w.isWall(x, y)) continue;
        if (!w.isOpen(x, y) && !isSafe(x, y)) continue;
        prev.set(n, { x, y, from: q[i] });
        q.push(n);
      }
    }
    return [];
  }

  /** Кольцо обвивания вокруг одиночной вычислимой мины, если длины змейки хватает. */
  private wrapPlan(): { mine: number; ring: { x: number; y: number }[] } | null {
    const r = this.run!;
    const w = r.world as LevelWorld;
    const h = r.head;
    const mines = w.solveLocal();
    let best: { mine: number; ring: { x: number; y: number }[]; d: number } | null = null;
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const x = h.x + dx;
        const y = h.y + dy;
        if (!mines.mines.has(w.k(x, y)) || w.isOpen(x, y) || !w.isMine(x, y)) continue;
        const c = w.canon(x, y);
        if (!c) continue;
        const [cx, cy] = c;
        // Одиночная: стороны внутри поля открыты или стены (край поля — граница, как стена).
        if (!w.nbrs4(cx, cy).every(([ex, ey]) => w.isOpen(ex, ey) || w.isWall(ex, ey))) continue;
        const ring: { x: number; y: number }[] = [];
        for (const [ox, oy] of [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]) {
          if (w.inField(cx + ox, cy + oy) && !w.isWall(cx + ox, cy + oy)) ring.push({ x: cx + ox, y: cy + oy });
        }
        // Достаточно закрыть 4 стороны: углы кольца нужны только чтобы проползти вокруг.
        if (r.snake.length < Math.min(ring.length, 7)) continue;
        const d = Math.abs(dx) + Math.abs(dy);
        // Обход по кругу; у края — дуга (кольцо не замыкается через край).
        const full = ring.length === 8 ? [...ring, ring[0]] : ring;
        if (!best || d < best.d) best = { mine: w.k(x, y), ring: full, d };
      }
    }
    return best ? { mine: best.mine, ring: best.ring } : null;
  }
}
