// Обучение «Эволюции» на первом забеге — тот же подход, что на уровнях-обучалках кампании:
// игра на секунду замирает в нужный момент, объект в луче прожектора, рядом облачко ≤ 5 слов.
// Призрак-змейка показывает, куда можно плыть и как обвить мину. Пока обучение идёт — смерти нет
// (змейка просто останавливается). Каждое событие кубика показывается по разу.
import type { Dir, EvoEventKind, FxEvent, Run } from './run';
import type { OverlayCtx } from './view';
import { key, kx, ky } from './world';

const DONE = 'snake-sweeper:evoTutDone';
const DXY: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const N4: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const SAFE = '#9BF0C8';
const DANGER = '#FF8A7A';
const GOAL = '#FFD27A';
const INFO = '#EAF2F8';
const SWIPE = 'Свайпни, чтобы двигаться';

/** Знакомство с событием при первом появлении в забеге: облачко 2–3 слова и где его показать. */
const INTRO: Record<EvoEventKind, [string, string]> = {
  split: ['Деление!', SAFE],
  virus: ['Вирус прыгает!', DANGER],
  bubble: ['Пузырь-щит!', SAFE],
  fry: ['Мальки!', SAFE],
  eel: ['Угорь! Уйди', DANGER],
  puff: ['Фуги раздуваются!', DANGER],
  pilot: ['Лоцман ведёт!', SAFE],
  tentacle: ['Щупальца! Назад', DANGER],
};

interface Caption {
  x: number;
  y: number;
  text: string;
  color: string;
  t0: number;
  until: number;
}

export function tutorialDone(): boolean {
  try {
    return localStorage.getItem(DONE) === '1';
  } catch {
    return true;
  }
}

export class EvoTeach {
  active = !tutorialDone();
  private done = new Set<string>();
  private pauseUntil = 0;
  private caps: Caption[] = [];
  private ghost: { path: { x: number; y: number }[]; t0: number; loop: boolean; mine?: number } | null = null;
  private spot: { x: number; y: number; t0: number; until: number } | null = null;
  private hints = new Map<number, number>();
  private nextGhost = 0;
  private playingSince = -1;
  private seenEvents = new Set<EvoEventKind>();
  private slowUntil = 0;
  private demoAt = Infinity;
  private demoMine = -1;
  private zoomBtn: HTMLElement | null = null;
  private evoBtn: HTMLElement | null = null;

  constructor(private toast: (text: string, color?: string) => void) {}

  bind(zoomBtn: HTMLElement, evoBtn: HTMLElement): void {
    this.zoomBtn = zoomBtn;
    this.evoBtn = evoBtn;
  }

  /** Новый забег: обучение начинается заново, если не пройдено. */
  start(run: Run): void {
    this.run = run;
    this.active = !tutorialDone();
    run.mercy = this.active;
    this.done.clear();
    this.caps = [];
    this.ghost = null;
    this.spot = null;
    this.hints.clear();
    this.pauseUntil = 0;
    this.nextGhost = 0;
    this.playingSince = -1;
    this.seenEvents.clear();
    this.slowUntil = 0;
    this.demoAt = Infinity;
    this.demoMine = -1;
    // Первый кадр обучения: сначала знакомство с вирусами вокруг, потом «Свайпни».
    this.revealPending = this.active;
  }

  finish(run: Run | null): void {
    if (!this.active) return;
    this.active = false;
    if (run) run.mercy = false;
    this.caps = [];
    this.ghost = null;
    this.spot = null;
    this.zoomBtn?.classList.remove('evo-teach-pulse');
    this.evoBtn?.classList.remove('evo-teach-pulse');
    try {
      localStorage.setItem(DONE, '1');
    } catch {
      /* приватный режим */
    }
  }

  /** 0 — игра замерла на момент обучения. */
  frozen(now: number): boolean {
    return this.active && now < this.pauseUntil;
  }

  /** Множитель времени игры: 0 — стоп-кадр обучения, 0.3 — замедление при знакомстве с событием. */
  timeScale(now: number): number {
    if (this.frozen(now) || now < this.holdUntil) return 0;
    return now < this.slowUntil ? 0.3 : 1;
  }

  /**
   * Первое появление события в забеге: замедление 1,5 с, подсветка, облачко.
   * true — знакомство показано (тогда обычный тост не нужен).
   */
  introEvent(run: Run, kind: EvoEventKind, now: number): boolean {
    if (this.seenEvents.has(kind)) return false;
    this.seenEvents.add(kind);
    let x = run.head.x;
    let y = run.head.y;
    if (kind === 'split' && run.daughter) ({ x, y } = run.daughter);
    if (kind === 'virus' && run.virusJump) {
      x = kx(run.virusJump.from);
      y = ky(run.virusJump.from);
    }
    const [text, color] = INTRO[kind];
    this.slowUntil = now + 1500;
    this.spot = { x, y, t0: now, until: now + 1700 };
    this.say(x, y - 1, text, color, now, 2200);
    return true;
  }

  // ---------- внешнее управление (подсказчик кампании) ----------

  /** Стоп-кадр без режима обучения (подсказчик кампании). */
  private holdUntil = 0;

  /** Привязать забег (для проверки, жива ли мина под показом обвивания), не включая обучение. */
  attach(run: Run): void {
    this.run = run;
  }

  /** Облачко-подпись у клетки. */
  sayAt(x: number, y: number, text: string, color: string, now: number, ms: number): void {
    this.say(x, y, text, color, now, ms);
  }

  /** Убрать облачка с этим текстом. */
  unsay(text: string): void {
    this.caps = this.caps.filter((c) => c.text !== text);
  }

  /** Прожектор на клетку и стоп-кадр на ms. */
  spotAt(x: number, y: number, now: number, ms: number, hold = true): void {
    this.spot = { x, y, t0: now, until: now + ms + 300 };
    if (hold) this.holdUntil = now + ms;
  }

  /** Мина мигает сквозь плиту ~3 с (ключ клетки). */
  blink(k: number, now: number): void {
    this.hints.set(k, now);
  }

  /** Призрак-змейка: путь (или кольцо обвивания, loop). */
  ghostPath(path: { x: number; y: number }[], now: number, loop = false, mine?: number): void {
    this.ghost = path.length >= 2 ? { path, t0: now, loop, mine } : null;
  }

  get ghostBusy(): boolean {
    return !!this.ghost;
  }

  /** Подсказчик: сбросить подписи, призрак и подсветку (новый уровень). */
  clearAll(): void {
    this.caps = [];
    this.ghost = null;
    this.spot = null;
    this.hints.clear();
    this.holdUntil = 0;
    this.slowUntil = 0;
  }

  private say(x: number, y: number, text: string, color: string, now: number, ms: number): void {
    this.caps = this.caps.filter((c) => c.text !== text);
    this.caps.push({ x, y, text, color, t0: now, until: now + ms });
  }

  private moment(id: string, x: number, y: number, text: string, color: string, now: number, ms = 1500): boolean {
    if (this.done.has(id)) return false;
    this.done.add(id);
    this.pauseUntil = now + ms;
    this.spot = { x, y, t0: now, until: now + ms + 300 };
    this.say(x, y - 1, text, color, now, ms + 600);
    return true;
  }

  frame(run: Run, now: number): void {
    if (!this.active) return;
    const w = run.world;
    const h = run.head;
    if (run.state === 'playing' && this.playingSince < 0) {
      this.playingSince = now;
      this.caps = this.caps.filter((c) => c.text !== SWIPE);
    }
    // Ждёт свайпа: призрак показывает, что в закрытые клетки можно заплыть.
    if (this.revealPending && run.state === 'ready') {
      this.revealPending = false;
      this.reveal(run, now);
    }
    if (run.state === 'ready' && this.playingSince < 0 && now >= this.nextGhost && !this.frozen(now)) {
      this.nextGhost = now + 3200;
      const path = this.pathOut(run).slice(1);
      if (path.length >= 2) this.ghost = { path, t0: now, loop: false };
    }
    if (run.state !== 'playing' || this.frozen(now)) return;

    // Куда плыть: первая поляна (на краю экрана уже горит маяк).
    if (!this.done.has('glade') && now - this.playingSince > 2500) {
      const g = w.firstGlade;
      const dx = g.x - h.x;
      const dy = g.y - h.y;
      const arrow = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? '→' : '←') : dy > 0 ? '↓' : '↑';
      this.done.add('glade');
      this.say(h.x, h.y - 1, `Плыви к поляне ${arrow}`, GOAL, now, 3200);
    }

    // Опасность впереди: мина вычислима — мигает сквозь плиту и прячется, змейка замирает.
    const d = run.queue[0] ?? run.dir;
    const nx = h.x + DXY[d][0];
    const ny = h.y + DXY[d][1];
    const nk = key(nx, ny);
    if (!w.isOpen(nx, ny) && w.isMine(nx, ny) && now - (this.hints.get(nk) ?? -1e9) > 6000 && w.solveLocal(h.x, h.y, 6).mines.has(nk)) {
      this.hints.set(nk, now);
      this.moment('danger', nx, ny, 'Опасность! Сверни', DANGER, now, 1700);
      // Показ «обвей» — только про ту мину, на которую хватает длины (иначе просто «Опасность»).
      if (!this.done.has('demo') && this.wrapPlan(run, nk)) {
        this.demoMine = nk;
        this.demoAt = now + 2500;
      }
    }
    this.demo(run, now);

    // Когда безопасная клетка вычислима — призрак ведёт к ней (раз в 7 с, пока не нашли поляну).
    if (w.visited.size === 0 && now >= this.nextGhost && now - this.playingSince > 6000) {
      this.nextGhost = now + 7000;
      // Призрак начинается со следующей клетки — не закрывает голову.
      const path = this.pathToSafe(run).slice(1);
      if (path.length >= 2) {
        this.ghost = { path, t0: now, loop: false };
        const t = path[path.length - 1];
        if (!this.done.has('safe')) {
          this.done.add('safe');
          this.say(t.x, t.y - 1, 'Сюда можно', SAFE, now, 2200);
        }
      }
    }

    // Через 30 с игры — кнопка «Зоркость».
    if (now - this.playingSince > 30000 && !this.done.has('zoom')) {
      this.done.add('zoom');
      this.zoomBtn?.classList.add('evo-teach-pulse');
      this.toast('Зоркость — осмотреться вокруг', GOAL);
    }
    if (run.canEvolve && !this.done.has('evolve')) {
      this.done.add('evolve');
      this.evoBtn?.classList.add('evo-teach-pulse');
      this.toast('Опыт набран — эволюционируй!', GOAL);
    }
  }

  onFx(run: Run, events: FxEvent[], now: number): void {
    if (!this.active) return;
    for (const e of events) {
      if (e.t === 'reverse') {
        this.say(run.head.x, run.head.y - 1, 'Развернулась!', SAFE, now, 1600);
        continue;
      }
      if (e.t === 'mercy' || e.t === 'bump') {
        // Тупик: все выходы — тело, стена или вычислимая мина. Подсказываем разворот.
        if (this.trapped(run)) {
          const t = run.snake[run.snake.length - 1];
          this.say(t.x, t.y - 1, 'Тупик — свайпни назад', GOAL, now, 4000);
        }
      }
      if (e.t === 'mercy') {
        const h = run.head;
        if (e.at >= 0) {
          this.hints.set(e.at, now);
          // Долго ехал по прямой вслепую — защиты от угадывания больше нет.
          this.say(kx(e.at), ky(e.at) - 1, run.blindStreak > 3 ? 'Не плыви вслепую — смотри на цифры' : 'Ай! Туда нельзя', DANGER, now, 2200);
          if (this.demoMine < 0 && this.wrapPlan(run, e.at)) {
            this.demoMine = e.at;
            this.demoAt = now + 2500;
          }
        } else this.say(h.x, h.y - 1, e.cause === 'себя' ? 'Не кусай себя' : 'Ай! Осторожно', DANGER, now, 1800);
      } else if (e.t === 'defuse' && this.ghost?.loop) {
        // Обвил — показ больше не нужен.
        this.ghost = null;
      }
      if (e.t === 'defuse' && e.mines.length) {
        const k = e.mines[0];
        this.say(kx(k), ky(k) - 1, `Обезврежено! +${e.xp}`, GOAL, now, 1800);
      } else if (e.t === 'glade' && !this.done.has('reward')) {
        this.done.add('reward');
        this.moment('reward', e.glade.x, e.glade.y, 'Поляна — награда', GOAL, now, 1400);
      }
    }
  }

  /** Вне обучения (эпоха 0 без смерти): мина, в которую ткнулись, мигает и прячется, подпись у неё. */
  onSafeHit(run: Run, at: number, now: number): void {
    if (this.active) return;
    if (at >= 0) {
      this.hints.set(at, now);
      this.say(kx(at), ky(at) - 1, run.blindStreak > 3 ? 'Не плыви вслепую' : 'Ай! Туда нельзя', DANGER, now, 1800);
    } else this.say(run.head.x, run.head.y - 1, 'Ай! Осторожно', DANGER, now, 1600);
  }

  onZoom(): void {
    this.zoomBtn?.classList.remove('evo-teach-pulse');
  }

  onEvolve(run: Run): void {
    this.finish(run);
  }

  /** Через несколько секунд после «Сверни» — призрак обвивает эту мину. */
  private demo(run: Run, now: number): void {
    if (this.demoMine < 0 || now < this.demoAt || this.done.has('demo')) return;
    const w = run.world;
    const mx = kx(this.demoMine);
    const my = ky(this.demoMine);
    const h = run.head;
    const ring = w.isOpen(mx, my) || !w.isMine(mx, my) || Math.max(Math.abs(h.x - mx), Math.abs(h.y - my)) > 6 ? null : this.wrapPlan(run, this.demoMine);
    if (!ring) {
      this.demoMine = -1;
      return;
    }
    this.done.add('demo');
    this.hints.set(this.demoMine, now);
    this.ghost = { path: ring, t0: now, loop: true, mine: this.demoMine };
    this.pauseUntil = now + 2800;
    this.spot = { x: mx, y: my, t0: now, until: now + 3100 };
    this.say(mx, my - 2, 'Обвей телом — обезвредишь', GOAL, now, 3400);
  }

  /**
   * Кольцо вокруг закрытой области с миной (по 8 соседям, без стен), если змейка достаточно длинная,
   * чтобы его обвить. null — область слишком большая или длины не хватает.
   */
  private wrapPlan(run: Run, mine: number): { x: number; y: number }[] | null {
    const w = run.world;
    const closed = (x: number, y: number) => !w.isOpen(x, y) && !w.isWall(x, y);
    const area = new Set([mine]);
    const q = [mine];
    for (let i = 0; i < q.length; i++) {
      for (const [dx, dy] of N4) {
        const x = kx(q[i]) + dx;
        const y = ky(q[i]) + dy;
        const k = key(x, y);
        if (area.has(k) || !closed(x, y)) continue;
        area.add(k);
        q.push(k);
        if (area.size > 12) return null;
      }
    }
    const ring = new Map<number, { x: number; y: number }>();
    let cx = 0;
    let cy = 0;
    for (const k of area) {
      cx += kx(k) / area.size;
      cy += ky(k) / area.size;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = kx(k) + dx;
        const y = ky(k) + dy;
        const n = key(x, y);
        if (!area.has(n) && !w.isWall(x, y)) ring.set(n, { x, y });
      }
    }
    if (run.snake.length < ring.size) return null;
    const pts = [...ring.values()].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
    return [...pts, pts[0]];
  }

  private run: Run | null = null;
  private revealPending = false;

  /**
   * Амёба на поле: ближайшие спрятанные вирусы по очереди мигают сквозь плиты,
   * подписи «Вокруг — вирусы» → «Выживи среди них», затем «Свайпни, чтобы двигаться».
   */
  private reveal(run: Run, now: number): void {
    const w = run.world;
    const h = run.head;
    const near: { k: number; d: number }[] = [];
    // Камера отъезжает (как «Зоркость»), пока змейка ждёт; при старте вернётся к голове.
    run.zoomUntil = run.clock + 1;
    for (let dy = -12; dy <= 12; dy++) for (let dx = -9; dx <= 9; dx++) {
      const x = h.x + dx;
      const y = h.y + dy;
      if (!w.isOpen(x, y) && w.isMine(x, y)) near.push({ k: key(x, y), d: Math.hypot(dx, dy) });
    }
    near.sort((a, b) => a.d - b.d);
    near.slice(0, 10).forEach((m, i) => this.hints.set(m.k, now + 500 + i * 180));
    const at = (t0: number, until: number, text: string, color: string) =>
      this.caps.push({ x: h.x, y: h.y - 1, text, color, t0: now + t0, until: now + until });
    at(400, 2900, 'Вокруг — вирусы', DANGER);
    at(3000, 5400, 'Выживи среди них', GOAL);
    this.caps.push({ x: h.x, y: h.y - 1, text: SWIPE, color: SAFE, t0: now + 5500, until: Infinity });
    this.nextGhost = now + 5800;
  }

  /** Нет ни одного хода вперёд/вбок, кроме как в тело, стену или вычислимую мину. */
  private trapped(run: Run): boolean {
    return run.stuck();
  }
  private mineAlive(k: number): boolean {
    const w = this.run?.world;
    return !!w && !w.isOpen(kx(k), ky(k)) && w.isMine(kx(k), ky(k));
  }

  /** Путь от головы в закрытые клетки (до 3 закрытых), в сторону первой поляны, если можно. */
  private pathOut(run: Run): { x: number; y: number }[] {
    const w = run.world;
    const h = run.head;
    const g = w.firstGlade;
    const dirs = (Object.keys(DXY) as Dir[]).filter((d) => run.snake.length < 2 || DXY[d][0] !== -DXY[run.dir][0] || DXY[d][1] !== -DXY[run.dir][1]);
    dirs.sort((a, b) => (g.x - h.x) * (DXY[b][0] - DXY[a][0]) + (g.y - h.y) * (DXY[b][1] - DXY[a][1]));
    for (const d of dirs) {
      const path = [{ x: h.x, y: h.y }];
      let closed = 0;
      for (let k = 1; k < 14 && closed < 3; k++) {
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

  /** Кратчайший путь к ближайшей вычислимо безопасной закрытой клетке (по открытым и безопасным). */
  private pathToSafe(run: Run): { x: number; y: number }[] {
    const w = run.world;
    const h = run.head;
    const safe = w.solveLocal(h.x, h.y, 6).safe;
    if (!safe.size) return [];
    const body = run.occupancy();
    const start = key(h.x, h.y);
    const prev = new Map<number, number>([[start, -1]]);
    const q = [start];
    for (let i = 0; i < q.length && i < 400; i++) {
      const k = q[i];
      const x = kx(k);
      const y = ky(k);
      if (k !== start && safe.has(k) && !w.isOpen(x, y)) {
        const path: { x: number; y: number }[] = [];
        for (let c = k; c !== -1; c = prev.get(c)!) path.unshift({ x: kx(c), y: ky(c) });
        return path.length <= 9 ? path : [];
      }
      for (const [dx, dy] of N4) {
        const n = key(x + dx, y + dy);
        if (prev.has(n) || body.has(n) || w.isWall(x + dx, y + dy)) continue;
        if (!w.isOpen(x + dx, y + dy) && !safe.has(n)) continue;
        prev.set(n, k);
        q.push(n);
      }
    }
    return [];
  }

  // ---------- рисование ----------

  draw(v: OverlayCtx): void {
    const { ctx, sx, sy, c, W, H, now } = v;
    // Прожектор: поле притухает, нужная клетка — в круге света.
    if (this.spot && now < this.spot.until) {
      const s = this.spot;
      const a = Math.min(1, (now - s.t0) / 200, (s.until - now) / 250) * 0.55;
      const px = sx(s.x + 0.5);
      const py = sy(s.y + 0.5);
      const g = ctx.createRadialGradient(px, py, c * 0.9, px, py, c * 2.6);
      g.addColorStop(0, 'rgba(2,10,18,0)');
      g.addColorStop(1, `rgba(2,10,18,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    // Подсказки-мины: мигают сквозь плиту ~2,4 с и прячутся.
    for (const [k, t0] of this.hints) {
      const t = now - t0;
      if (t < 0 || t > 3200) continue;
      ctx.save();
      ctx.globalAlpha = (0.3 + 0.65 * Math.abs(Math.sin((t / 400) * Math.PI))) * Math.min(1, (3200 - t) / 400);
      v.drawMine(kx(k), ky(k), true);
      ctx.restore();
    }
    // Призрак-змейка.
    // Показ обвивания: максимум 3 круга и пока мина ещё на месте.
    const lg = this.ghost;
    if (lg?.loop && (now - lg.t0 > ((lg.path.length + 1) / 0.0075) * 3 || (lg.mine !== undefined && !this.mineAlive(lg.mine)))) this.ghost = null;
    const gh = this.ghost;
    if (gh) {
      const speed = 0.0075; // клеток в мс
      const len = gh.path.length - 1;
      let u = (now - gh.t0) * speed;
      if (gh.loop) u %= len + 2;
      if (u > len + 4 && !gh.loop) this.ghost = null;
      else {
        for (let s = 4; s >= 0; s--) {
          const p = Math.max(0, Math.min(len, u - s * 0.75));
          const i = Math.min(len - 1, Math.floor(p));
          const f = p - i;
          const a = gh.path[i];
          const b = gh.path[i + 1] ?? a;
          const x = sx(a.x + 0.5 + (b.x - a.x) * f);
          const y = sy(a.y + 0.5 + (b.y - a.y) * f);
          const fade = Math.min(1, (now - gh.t0) / 250) * (!gh.loop && u > len ? Math.max(0, 1 - (u - len) / 4) : 1);
          ctx.fillStyle = `rgba(200,255,235,${(s === 0 ? 0.45 : 0.25) * fade})`;
          ctx.beginPath();
          ctx.arc(x, y, c * (s === 0 ? 0.36 : 0.3 - s * 0.03), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Облачка-подписи.
    this.caps = this.caps.filter((q) => now < q.until);
    ctx.save();
    const fs = Math.max(12, Math.min(16, c * 0.36));
    ctx.font = `600 ${fs}px Unbounded, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const q of this.caps) {
      const t = now - q.t0;
      const pop = Math.min(1, Math.max(0, t) / 180);
      const out = Number.isFinite(q.until) ? Math.min(1, (q.until - now) / 250) : 1;
      const tw = ctx.measureText(q.text).width;
      const bw = tw + fs * 1.3;
      const bh = fs * 2;
      let x = sx(q.x + 0.5);
      x = Math.max(bw / 2 + 6, Math.min(W - bw / 2 - 6, x));
      let y = sy(q.y + 0.5) - (1 - pop) * 6;
      y = Math.max(bh / 2 + 6, Math.min(H - bh / 2 - 6, y));
      // Не налезать на уже нарисованные облачка: сдвигаем вверх.
      for (let guard = 0; guard < 6; guard++) {
        const hit = placed.find((r) => Math.abs(r.x - x) < (r.w + bw) / 2 + 4 && Math.abs(r.y - y) < (r.h + bh) / 2 + 3);
        if (!hit) break;
        y = hit.y - (hit.h + bh) / 2 - 4;
      }
      placed.push({ x, y, w: bw, h: bh });
      ctx.globalAlpha = pop * out;
      ctx.fillStyle = 'rgba(4,16,26,0.82)';
      ctx.beginPath();
      ctx.roundRect(x - bw / 2, y - bh / 2, bw, bh, bh / 2);
      ctx.fill();
      ctx.strokeStyle = q.color;
      ctx.globalAlpha = pop * out * 0.6;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = pop * out;
      ctx.fillStyle = q.color === INFO ? INFO : q.color;
      ctx.fillText(q.text, x, y + 1);
    }
    ctx.restore();
  }
}
