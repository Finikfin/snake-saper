// Играбельный экран аркады (T-207): только вызовы Arena, рендер — EvoView + AltView (src/alt/alt-view.ts).
// HUD — одна полоса «длина → цель». Каждое событие арены уходит в src/arcade/fx (onArenaEvent).
import { drawScatter, scatterOn, SCATTER_SEC } from './scatter';
import '../../evo/evo.css';
import '../arcade.css';
import './tutorial.css';
import { AltView } from '../../alt/alt-view';
import { preloadSprites } from '../../alt/sprites';
import type { Dir } from '../../evo/run';
import { EvoView } from '../../evo/view';
import { feel } from '../../evo/evo-app';
import { loadTune } from '../../camp/tune';
import { storage } from '../../storage/storage';
import { onArenaEvent } from '../fx';
import { sound } from '../../audio/audio';
import { haptic } from '../../ui/haptic';
import type { LevelLayout } from '../../camp/level-world';
import { Arena } from '../sim/arena';
import { arenaRules, seedFor, type ArenaModeId, type ArenaRules } from '../sim/rules';
import { loadMeta, recordRun, saveMeta } from '../sim/meta';
import { todayKey } from './modes-window';
import type { ArenaEvent } from '../sim/metrics';
import { confirmKeyOk, drainArenaEvents, endInfo, formatClock, lengthBar, timeLeftSec, TUTORIAL_TARGET, tutorialEndInfo } from './hud';
import { drawFieldNumbers, fieldNumbers } from './numbers';
import { CARD_MS, discoveryFor, epochStrip } from './discovery';
import { creatureSnapshot, hydrateCreatures, setCreatureVar } from './creature';
import { FORM_COUNT, epochPath, formSrc, homeHtml, loadLevel, saveLevel } from './epoch-path';
import { Tutorial, tutorialLevel, type TutorialFrame } from './tutorial';
import { markTutorialDone } from './launch';
import { IDLE_HINT_MS, resolveCellTap, suggestCell, TAP_HINT_MS, TAP_REJECT_MS } from './tap-hint';

/** Предел строк поля при подгонке под высоту экрана. */
const MAX_FIT_ROWS = 20;
const $ = (root: HTMLElement, sel: string) => root.querySelector(sel) as HTMLElement;

export interface ArcadeHooks {
  showGame(): void;
  toHome(): void;
}

/** «1 ягоды»-ошибок не допускаем: 1 ягода, 2–4 ягоды, 5+ ягод. */
function missWord(n: number): string {
  const m = n % 100;
  if (m >= 11 && m <= 14) return 'ягод';
  const d = n % 10;
  return d === 1 ? 'ягоду' : d >= 2 && d <= 4 ? 'ягоды' : 'ягод';
}

export class ArcadeApp {
  private view: EvoView;
  private arena: Arena | null = null;
  private alt: AltView | null = null;
  private active = false;
  private raf = 0;
  private frameAvg = 16;
  private liteCheck = 0;
  private lastT = 0;
  private logAt = 0;
  private rules: ArenaRules = arenaRules('classic');
  private paused = false;
  private ended = false;
  /** Обучение «Первая минута»; null — обычный уровень. */
  private tutorial: Tutorial | null = null;
  private tutFrame: TutorialFrame | null = null;
  private tutNow = 0;
  /** Номер уровня классики (1…30) для полосы эпохи и карточки открытия. */
  private level = 1;
  /** Режим текущего забега (для меты). */
  private mode: ArenaModeId = 'classic';
  private cardTimer = 0;
  private idleAt = 0;
  private rejectCell: { x: number; y: number } | null = null;
  private rejectUntil = 0;
  private tapHintUntil = 0;

  constructor(
    private root: HTMLElement,
    private hooks: ArcadeHooks,
    /** Приёмник событий арены; по умолчанию — заглушка fx. */
    private sink: (e: ArenaEvent) => void = onArenaEvent,
  ) {
    root.innerHTML = `
      <header class="arc-top">
        <div class="arc-bar" id="arc-bar" aria-label="Длина"><div class="arc-fill" id="arc-fill"></div><div class="arc-num" id="arc-num"><span class="arc-lbl">Длина</span><span class="arc-val" id="arc-val"></span></div></div>
        <div class="arc-time" id="arc-time" aria-label="Время"></div>
        <button class="arc-btn" id="arc-pause" aria-label="Пауза"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg></button>
        <button class="arc-btn" id="arc-exit" aria-label="В меню"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M10 19l-7-7 7-7v4.5h10v5H10V19Z"/></svg></button>
      </header>
      <div class="arc-epoch" id="arc-epoch" aria-label="Путь эпохи"><div class="arc-epoch-cells" id="arc-cells"></div><div class="arc-form" id="arc-form"></div></div>
      <div class="arc-play"><div class="arc-box" id="arc-box"><canvas id="arc-canvas"></canvas><canvas class="arc-nums" id="arc-nums"></canvas><canvas class="arc-nums" id="arc-scatter"></canvas></div></div>
      <div class="arc-hint" id="arc-hint" hidden></div><div class="arc-ring" id="arc-ring" hidden></div><div class="arc-reject" id="arc-reject" hidden></div>
      <div class="arc-card" id="arc-card" hidden></div>
      <div class="arc-modal" id="arc-modal"></div>
      <div class="arc-home" id="arc-home" hidden></div>`;
    $(root, '#arc-card').addEventListener('click', () => this.hideCard());
    this.view = new EvoView($(root, '#arc-canvas') as HTMLCanvasElement);
    $(root, '#arc-pause').addEventListener('click', () => this.pause());
    $(root, '#arc-exit').addEventListener('click', () => this.exit());
    if (/[?&]debug/.test(location.search)) (window as unknown as { __arcade: unknown }).__arcade = this;
    this.bindInput();
    window.addEventListener('resize', () => this.active && this.view.resize());
    document.addEventListener('visibilitychange', () => document.hidden && this.active && this.pause());
    // Alt-Tab на десктопе не прячет вкладку: без этого змея ползла в стену, пока игрок в другом окне.
    window.addEventListener('blur', () => this.active && this.pause());
  }

  /** Главный экран аркады (I.10): путь эпохи, следующая форма и «Играть». */
  home(): void {
    this.hooks.showGame();
    this.active = false;
    cancelAnimationFrame(this.raf);
    const h = $(this.root, '#arc-home');
    h.innerHTML = homeHtml(loadLevel());
    hydrateCreatures(h);
    // Подсказка, кольцо и карточка уровня не должны просвечивать сквозь плашку главного экрана.
    this.hideHints();
    $(this.root, '#arc-card').hidden = true;
    h.hidden = false;
    h.querySelector('[data-a="play"]')?.addEventListener('click', () => this.play(undefined, undefined, loadLevel()));
    h.querySelector('[data-a="exit"]')?.addEventListener('click', () => this.exit());
  }

  /** Запустить уровень (по умолчанию — пресет `classic`, высота поля подгоняется под экран). */
  play(rules?: ArenaRules, seed?: number, level = 1, mode: ArenaModeId = 'classic'): void {
    this.hooks.showGame();
    this.hideHome();
    this.level = level;
    this.mode = mode;
    // Испытание дня: поле одинаково у всех, высоту под экран не подгоняем.
    let r = rules && mode === 'daily' ? rules : this.fitHeight(rules ?? arenaRules('classic'));
    if (scatterOn() && mode !== 'daily') r = { ...r, scatterLoss: SCATTER_SEC };
    this.rules = r;
    const s = seed ?? seedFor(r, { date: todayKey(Date.now()), entropy: (Date.now() ^ Math.floor(Math.random() * 4294967296)) >>> 0 });
    this.tutorial = null;
    this.begin(s);
  }

  /** Обучающий уровень «Первая минута»: ручная раскладка, шаги по трекеру понимания. */
  playTutorial(): void {
    this.hooks.showGame();
    this.hideHome();
    const { rules, layout } = tutorialLevel();
    this.rules = rules;
    this.tutorial = new Tutorial(rules.tickMs);
    this.level = 1;
    this.tutFrame = null;
    this.tutNow = 0;
    this.begin(1, layout);
  }

  /** Поле на всю свободную высоту: та же ширина, клеток по высоте столько, сколько влезает (вид рисует клетку по ширине), не больше 14. */
  private fitHeight(base: ArenaRules): ArenaRules {
    const box = $(this.root, '#arc-box').getBoundingClientRect();
    if (box.width < 50 || box.height < 50) return base;
    const c = box.width / (base.width + 0.7);
    let rows = Math.floor(box.height / c - 0.7);
    // Лишняя строка, если клетка от неё сжимается не больше чем на 5%: пустые полосы вокруг поля становятся тоньше.
    if (box.height / (rows + 1.7) >= c * 0.95) rows += 1;
    return { ...base, height: Math.max(base.height, Math.min(MAX_FIT_ROWS, rows)) };
  }

  private begin(seed: number, layout?: LevelLayout): void {
    this.active = true;
    this.ended = false;
    this.paused = false;
    this.logAt = 0;
    // Кадр обучения не должен переезжать в следующий забег: его done=true заканчивал уровень сразу после старта.
    this.tutFrame = null;
    const arena = new Arena(this.rules, seed, layout);
    // В аркаде «зёрна в теле» не нужны (HUD — только длина), а при xpNeed=Infinity (бонусов нет в BONUS_TIER) drawPearls зацикливается.
    // Меняем только кэш настройки в памяти, в хранилище не пишем.
    loadTune().bonusShow = 'bar';
    this.arena = arena;
    // Стартовый карман 3×3 короче змейки: хвост лежал бы на закрытых клетках. Раскрываем клетки под телом (мин там нет: сим держит зону чистой), без каскада.
    for (const p of arena.run.snake) arena.run.world.open(p.x, p.y, 1, 0);
    const reduce = storage.loadSettings().reduceMotion;
    this.alt = new AltView(arena.run, reduce);
    this.view.alt = this.alt;
    // Родные цифры вида мелкие и серые: рисуем свои поверх (numbers.ts), родные гасим.
    Object.assign(this.alt, { numAlpha: 0 });
    this.view.reduce = reduce;
    this.view.deathAt = -1;
    this.view.golden = -1;
    this.view.darkRadius = 99;
    this.view.fixedField = { w: this.rules.width, h: this.rules.height };
    preloadSprites();
    this.closeModal();
    this.afterCard = null;
    this.hideCard();
    this.hideHints();
    this.strip();
    this.view.resize();
    this.view.snapCamera(arena.run);
    this.hud();
    requestAnimationFrame(() => this.active && this.view.resize());
    this.lastT = performance.now();
    this.idleAt = this.lastT;
    this.rejectCell = null;
    this.rejectUntil = 0;
    this.tapHintUntil = 0;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private bindInput(): void {
    let sx = 0;
    let sy = 0;
    let tracking = false;
    let swiped = false;
    this.root.addEventListener('touchstart', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      tracking = true;
      swiped = false;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    this.root.addEventListener('touchmove', (e) => {
      if (!tracking) return;
      const dx = e.touches[0].clientX - sx;
      const dy = e.touches[0].clientY - sy;
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      if (Math.max(ax, ay) < 16) return;
      swiped = true;
      this.dir(ax > ay ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    this.root.addEventListener('touchend', () => {
      if (tracking && !swiped) this.handleTap(sx, sy);
      tracking = false;
    });
    // Системный жест или звонок отменяет касание: без этого свайп «залипал» и змея поворачивала сама.
    this.root.addEventListener('touchcancel', () => (tracking = false));
    // Мышь и перо: тот же «свайп» зажатой кнопкой (раньше на ПК без клавиатурных стрелок управления не было вовсе).
    // Касание остаётся на touch-событиях выше, чтобы повороты не удваивались.
    let dragId = -1;
    let dragMoved = false;
    this.root.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
      e.preventDefault(); // без выделения текста при протяжке
      dragId = e.pointerId;
      dragMoved = false;
      sx = e.clientX;
      sy = e.clientY;
    });
    this.root.addEventListener('pointermove', (e) => {
      if (e.pointerId !== dragId) return;
      if (e.buttons === 0) { dragId = -1; return; }
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      if (Math.max(ax, ay) < 16) return;
      dragMoved = true;
      this.dir(ax > ay ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
      sx = e.clientX;
      sy = e.clientY;
    });
    this.root.addEventListener('pointerup', (e) => {
      if (e.pointerId !== dragId) return;
      dragId = -1;
      if (!dragMoved) this.handleTap(e.clientX, e.clientY);
    });
    this.root.addEventListener('pointercancel', (e) => {
      if (e.pointerId === dragId) dragId = -1;
    });
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      // Ctrl/Cmd/Alt+W/A/S/D — это сочетания браузера (сохранить, найти...), а не повороты.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const map: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
      if (this.ended && (e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
        // Итог забега: Пробел/Enter = первая кнопка («Ещё раз» / «Играть»), мышь не нужна. Фокус на кнопке — её родной клик.
        const m = $(this.root, '#arc-modal');
        const first = confirmKeyOk(m.classList.contains('show'), performance.now() - this.modalAt) ? m.querySelector<HTMLElement>('[data-a]') : null;
        if (first && !(e.target as HTMLElement | null)?.closest?.('button')) {
          e.preventDefault();
          first.click();
        }
        return;
      }
      if (map[e.code]) {
        e.preventDefault();
        this.dir(map[e.code]);
      } else if ((e.code === 'Escape' || e.code === 'Space' || e.code === 'KeyP') && !e.repeat) {
        e.preventDefault();
        if (this.paused) this.resume();
        else this.pause();
      }
    });
  }

  private dir(d: Dir): void {
    if (!this.arena || this.paused || this.ended) return;
    this.arena.input(d);
    this.idleAt = performance.now();
    this.rejectUntil = 0;
    this.tapHintUntil = 0;
  }

  private handleTap(clientX: number, clientY: number): void {
    if (!this.active || !this.arena || this.paused || this.ended) return;
    const cv = $(this.root, '#arc-canvas').getBoundingClientRect();
    if (clientX < cv.left || clientX > cv.right || clientY < cv.top || clientY > cv.bottom) return;
    const cell = Math.min(cv.width / (this.rules.width + 0.7), cv.height / (this.rules.height + 0.7));
    if (cell <= 0) return;
    const o = this.view.toScreen(0, 0);
    const gx = Math.round((clientX - cv.left - o.x) / cell);
    const gy = Math.round((clientY - cv.top - o.y) / cell);
    const res = resolveCellTap(this.arena, gx, gy);
    if (res.kind === 'move') {
      this.dir(res.dir);
      return;
    }
    const now = performance.now();
    this.rejectCell = res.cell;
    this.rejectUntil = now + TAP_REJECT_MS;
    this.tapHintUntil = now + TAP_HINT_MS;
    if (!storage.loadSettings().reduceMotion) haptic.tap();
  }

  private frame(t: number): void {
    if (!this.active) return;
    const dt = Math.min(100, t - this.lastT);
    this.lastT = t;
    // Слабый телефон (как в кампании): если кадры долго идут дольше 24 мс, рисуем стены без бурления и в меньшем разрешении.
    this.frameAvg += (dt - this.frameAvg) * 0.05;
    if (!this.view.lite && this.frameAvg > 24 && t - this.liteCheck > 2000) {
      this.view.lite = true;
      this.view.resize();
    }
    if (this.frameAvg <= 24) this.liteCheck = t;
    const a = this.arena;
    if (a) {
      if (!this.paused) {
        this.stepTutorial(a, dt);
        this.advance(a, dt * (this.tutFrame?.timeScale ?? 1));
      }
      this.flush(a, t);
      this.view.draw(a.run, t, dt);
      this.numbers(a);
      if (this.rules.scatterLoss > 0) this.scatterFx(a, t);
      this.hud();
      this.hint();
      if (!this.ended && (a.outcome !== 'playing' || this.tutFrame?.done)) {
        this.ended = true;
        window.setTimeout(() => this.arena === a && this.result(a), 900);
      }
    }
    this.raf = requestAnimationFrame((tt) => this.frame(tt));
  }

  /** Обучение: часы идут по реальному времени, кадр подсказки обновляется каждый кадр. */
  private stepTutorial(a: Arena, dt: number): void {
    if (!this.tutorial) return;
    this.tutNow += dt;
    this.tutFrame = this.tutorial.update(a, this.tutNow);
  }

  /** Цифры сапёра: свой слой поверх поля, размер ≥24 px и контраст ≥4.5:1. */
  private numbers(a: Arena): void {
    const cv = $(this.root, '#arc-canvas');
    const cell = cv.getBoundingClientRect().width / (this.rules.width + 0.7);
    // Список цифр меняется только на ходу; холст перерисовываем, лишь когда сдвинулась камера, размер или список.
    const stamp = `${a.tickCount}|${a.run.state}|${a.run.snake.length}`;
    if (this.numsStamp !== stamp || this.numsArena !== a) {
      this.numsList = fieldNumbers(a.run, this.rules.width, this.rules.height);
      this.numsStamp = stamp;
      this.numsArena = a;
      this.numsDrawn = '';
    }
    const o = this.view.toScreen(0, 0);
    const sig = `${this.numsStamp}|${o.x.toFixed(1)},${o.y.toFixed(1)}|${cell.toFixed(1)}|${cv.getBoundingClientRect().width}x${cv.getBoundingClientRect().height}`;
    if (sig === this.numsDrawn) return;
    this.numsDrawn = sig;
    drawFieldNumbers($(this.root, '#arc-nums') as HTMLCanvasElement, this.numsList, (x, y) => this.view.toScreen(x, y), cell, { w: this.rules.width, h: this.rules.height });
  }
  private numsStamp = '';
  private numsArena: Arena | null = null;
  private numsList: ReturnType<typeof fieldNumbers> = [];
  private numsDrawn = '';

  /** T-323: кольца-таймеры тающих ягод (только при ?scatter=1). */
  private scatterFx(a: Arena, t: number): void {
    const cv = $(this.root, '#arc-canvas');
    const cell = cv.getBoundingClientRect().width / (this.rules.width + 0.7);
    drawScatter($(this.root, '#arc-scatter') as HTMLCanvasElement, a, (x, y) => this.view.toScreen(x, y), cell, t);
  }

  private placeRing(ring: HTMLElement, cell: { x: number; y: number }): void {
    const canvas = $(this.root, '#arc-canvas').getBoundingClientRect();
    const host = this.root.getBoundingClientRect();
    const p = this.view.toScreen(cell.x, cell.y);
    const size = Math.min(canvas.width / (this.rules.width + 0.7), canvas.height / (this.rules.height + 0.7));
    ring.hidden = false;
    ring.style.width = ring.style.height = `${Math.round(size)}px`;
    ring.style.left = `${Math.round(canvas.left - host.left + p.x - size / 2)}px`;
    ring.style.top = `${Math.round(canvas.top - host.top + p.y - size / 2)}px`;
  }

  /** Облачко (≤4 слов), кольцо подсветки клетки и отклик на тап по недоступной клетке. */
  private hint(): void {
    const el = $(this.root, '#arc-hint');
    const ring = $(this.root, '#arc-ring');
    const reject = $(this.root, '#arc-reject');
    const now = performance.now();

    let text: string | null = null;
    let ringCell: { x: number; y: number } | null = null;
    let soft = false;
    let slow = false;

    if (this.tutorial) {
      const f = this.tutFrame;
      text = f && !this.ended ? f.text : null;
      ringCell = f && f.ring && text ? f.ring : null;
      slow = !!f && f.timeScale < 1;
      reject.hidden = true;
    } else if (this.arena && !this.ended && !this.paused) {
      if (this.rejectCell && now < this.rejectUntil) {
        this.placeRing(reject, this.rejectCell);
      } else {
        reject.hidden = true;
      }
      const showSoft = now < this.tapHintUntil || (this.arena.run.state === 'ready' && now - this.idleAt >= IDLE_HINT_MS);
      if (showSoft) {
        const s = suggestCell(this.arena);
        if (s) {
          text = s.text;
          ringCell = { x: s.x, y: s.y };
          soft = true;
        }
      }
    } else {
      reject.hidden = true;
    }

    el.hidden = !text;
    el.classList.toggle('slow', slow);
    el.classList.toggle('soft', soft);
    if (text && el.textContent !== text) el.textContent = text;
    if (text && this.arena) {
      // Облачко уходит в ту половину поля, где нет головы змейки.
      const cvr = $(this.root, '#arc-canvas').getBoundingClientRect();
      const hd = this.view.toScreen(this.arena.run.head.x, this.arena.run.head.y);
      const top = hd.y > cvr.height / 2;
      el.classList.toggle('top', top);
      el.style.top = top ? `${Math.round(cvr.top - this.root.getBoundingClientRect().top + 6)}px` : '';
    }
    ring.classList.toggle('soft', soft);
    if (!ringCell || !text) {
      ring.hidden = true;
      return;
    }
    this.placeRing(ring, ringCell);
  }

  /** Время идёт плавно (для интерполяции вида); ход, который заканчивается в этом кадре, делает arena.tick(). */
  private advance(a: Arena, dt: number): void {
    const r = a.run;
    if (a.outcome !== 'playing' || r.state !== 'playing') {
      r.update(dt);
      return;
    }
    const left = r.tickMs * (1 - r.tickProgress);
    if (dt < left - 1) r.update(dt);
    else if (a.tick()) this.idleAt = performance.now();
  }

  /** События Run — в слой вида, журнал арены — в fx. */
  private flush(a: Arena, now: number): void {
    for (const e of a.run.fx.splice(0)) {
      feel(e);
      this.alt?.onFx(e, now);
    }
    this.logAt = drainArenaEvents(a, this.logAt, this.sink);
  }

  private hud(): void {
    const a = this.arena;
    if (!a) return;
    const b = lengthBar(a, this.tutorial ? TUTORIAL_TARGET : 0);
    $(this.root, '#arc-fill').style.width = `${Math.round(b.fill * 100)}%`;
    // Обучение без давления: ни часов, ни красной полосы, ни «5 / 8» — просто длина.
    $(this.root, '#arc-bar').classList.toggle('danger', b.danger && !this.tutorial);
    $(this.root, '#arc-val').textContent = b.target && !this.tutorial ? `${b.length} / ${b.target}` : String(b.length);
    const left = timeLeftSec(a);
    const tm = $(this.root, '#arc-time');
    tm.hidden = left === null;
    if (left !== null) {
      const txt = formatClock(left);
      if (tm.textContent !== txt) tm.textContent = txt;
      tm.classList.toggle('low', left <= 10);
    }
  }

  /** Спрятать главный экран и снять холст героя: цикл анимации тогда останавливается и не ест кадры в игре. */
  private hideHome(): void {
    const h = $(this.root, '#arc-home');
    h.hidden = true;
    h.innerHTML = '';
  }

  private showModal(html: string): void {
    setCreatureVar(this.root, Math.min(epochPath(this.level).epoch, FORM_COUNT - 1));
    const m = $(this.root, '#arc-modal');
    m.innerHTML = html;
    m.classList.add('show');
    this.modalAt = performance.now();
    this.root.querySelectorAll<HTMLElement>('#arc-modal [data-a]').forEach((b) =>
      b.addEventListener('click', () => {
        const act = b.dataset.a;
        if (act === 'resume') this.resume();
        else if (act === 'again') {
          if (this.tutorial) this.playTutorial();
          else this.play(this.rules, undefined, this.level, this.mode);
        } else if (act === 'play') this.play();
        else this.exit();
      }),
    );
  }

  private closeModal(): void {
    $(this.root, '#arc-modal').classList.remove('show');
  }

  private pause(): void {
    if (!this.arena || this.paused || this.ended) return;
    this.paused = true;
    this.showModal(`<h2>Пауза</h2><div class="row"><button data-a="resume">Дальше</button><button class="ghost" data-a="again">Заново</button><button class="ghost" data-a="exit">Меню</button></div>`);
  }

  private resume(): void {
    this.paused = false;
    this.closeModal();
    this.lastT = performance.now();
    this.idleAt = this.lastT;
    this.rejectCell = null;
    this.rejectUntil = 0;
    this.tapHintUntil = 0;
  }

  /** Полоса пути эпохи: 10 клеток и силуэт следующей формы (силуэты — кит sprites/ui/evo-N.png). */
  private strip(): void {
    const el = $(this.root, '#arc-epoch');
    el.hidden = !!this.tutorial;
    if (this.tutorial) return;
    const s = epochStrip(this.level);
    $(this.root, '#arc-cells').innerHTML = s.cells.map((c) => `<i class="${c}"></i>`).join('');
    const f = $(this.root, '#arc-form');
    f.dataset.form = String(s.nextForm);
    f.innerHTML = '<span>?</span>';
    f.title = `Форма ${s.nextForm + 1}`;
    const im = new Image();
    im.onload = () => {
      f.innerHTML = '';
      f.appendChild(im);
    };
    im.alt = '';
    im.src = creatureSnapshot(s.nextForm) ?? formSrc(s.nextForm);
  }

  private hideHints(): void {
    for (const id of ['#arc-hint', '#arc-ring', '#arc-reject']) $(this.root, id).hidden = true;
    this.rejectUntil = 0;
    this.tapHintUntil = 0;
  }

  private hideCard(): void {
    window.clearTimeout(this.cardTimer);
    $(this.root, '#arc-card').hidden = true;
    const cb = this.afterCard;
    this.afterCard = null;
    cb?.();
  }
  private afterCard: (() => void) | null = null;
  private modalAt = 0;

  /** Карточка «Новое!» (иконка + ≤4 слова) на ≤2 с, тап пропускает; затем cb. */
  private showCard(level: number, cb: () => void): void {
    const c = discoveryFor(level);
    if (!c) return cb();
    const el = $(this.root, '#arc-card');
    const ic = c.sprite ? `<img src="${c.sprite}" alt="">` : c.glyph;
    el.innerHTML = `<div class="arc-card-ic">${ic}</div><div><small>${c.title}</small>${c.label}</div>`;
    el.hidden = false;
    this.afterCard = cb;
    window.clearTimeout(this.cardTimer);
    this.cardTimer = window.setTimeout(() => this.hideCard(), CARD_MS);
  }

  private result(a: Arena): void {
    if (!this.tutorial && a.outcome === 'won') saveLevel(this.level + 1);
    if (!this.tutorial && a.outcome === 'won' && discoveryFor(this.level)) {
      this.showCard(this.level, () => this.arena === a && this.result2(a));
      return;
    }
    this.result2(a);
  }

  /** Звук и вибрация итога; reduceMotion гасит вибрацию (звук остаётся). */
  private runEndFeedback(won: boolean): void {
    const calm = storage.loadSettings().reduceMotion;
    haptic.setReducedMotion(calm);
    sound.runEnd(won);
    haptic.runEnd(won);
  }

  private result2(a: Arena): void {
    this.runEndFeedback(a.outcome === 'won');
    if (this.tutorial && a.outcome !== 'dead') {
      const timedOut = a.outcome === 'timeout' || !!this.tutFrame?.timedOut;
      if (!timedOut) markTutorialDone();
      const e = tutorialEndInfo(a, timedOut);
      const act = timedOut ? 'again' : 'play';
      const label = timedOut ? 'Ещё раз' : 'Играть';
      this.showModal(
        `<h2>${e.title}</h2>${e.reason ? `<div class="arc-reason" id="arc-reason">${e.reason}</div>` : ''}<div id="arc-len">Длина: ${e.length}</div><div class="row"><button data-a="${act}">${label}</button><button class="ghost" data-a="exit">Меню</button></div>`,
      );
      return;
    }
    const e = endInfo(a);
    this.recordMeta(a);
    this.showModal(
      `<h2>${e.title}</h2>${e.reason ? `<div class="arc-reason" id="arc-reason">${e.reason}</div>` : ''}${e.missing ? `<div class="arc-miss" id="arc-miss">Не хватило ${e.missing} ${missWord(e.missing)}</div>` : ''}<div id="arc-len">Длина: ${e.length}</div>${e.best ? `<div class="arc-best">Максимум за забег: ${e.best}</div>` : ''}<div class="row"><button data-a="again">Ещё раз</button><button class="ghost" data-a="exit">Меню</button></div>`,
    );
  }

  /** Результат забега — в мету режимов (рекорды, ранг, серия). Хранилище недоступно — молча без меты. */
  private recordMeta(a: Arena): void {
    const store = typeof localStorage !== 'undefined' ? localStorage : null;
    const meta = loadMeta(store);
    recordRun(meta, this.mode, { length: a.maxLength, timeSec: Math.round((a.tickCount * this.rules.tickMs) / 1000), won: a.outcome === 'won' }, todayKey(Date.now()));
    saveMeta(store, meta);
  }

  private exit(): void {
    // T-402: «←» из обучения ведёт на экран «Играть» аркады, а не на старую главную (новичок её не знает).
    const fromTutorial = !!this.tutorial;
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.closeModal();
    this.afterCard = null;
    this.hideCard();
    this.hideHints();
    this.arena = null;
    this.hideHome();
    this.tutorial = null;
    if (fromTutorial) this.home();
    else this.hooks.toHome();
  }

  /** Для отладки и тестов. */
  get current(): Arena | null {
    return this.arena;
  }
}
