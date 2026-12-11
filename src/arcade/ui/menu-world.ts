/** Живой мир за меню (T-398): настоящая арена, тот же рендер, что в уровне (EvoView + AltView, бульон-стены, существо), а играет за меню бот.
 * Он ползёт, копает, ест ягоды; кончился забег — начинается новый. Ничего не рисуем своё и не подменяем картинкой.
 * Лёгкость: половинное разрешение (холст растянут CSS), не больше 30 кадров/с, пауза, когда вкладка скрыта или меню не на экране. */
import { preloadSprites } from '../../alt/sprites';
import { AltView } from '../../alt/alt-view';
import { EvoView } from '../../evo/view';
import { storage } from '../../storage/storage';
import { loadTune } from '../../camp/tune';
import { Arena } from '../sim/arena';
import { ArenaBot } from '../sim/bot';
import { arenaRules, type ArenaRules } from '../sim/rules';

/** Кадров в секунду (меню на слабом телефоне не должно просаживаться). */
export const MENU_FPS = 30;
/** Во сколько раз холст меньше экрана. */
export const MENU_SCALE = 2;
/** Целевой размер клетки в пикселях холста (на экране вдвое больше). */
const CELL_PX = 22;

/** Правила фона: обычная классика, но без времени, охотников и гнёзд — бот должен спокойно жить и есть. */
export function menuRules(w: number, h: number): ArenaRules {
  const base = arenaRules('classic');
  return {
    ...base, width: w, height: h, tickMs: 330, durationSec: 0, hatchSec: 0, maxHunters: 0,
    threats: [], elements: [], valves: null, nest: null, blight: null, bush: null, scatterLoss: 0, mineGraceSec: 8, regrowMineChance: 0,
  };
}

/** Размер поля под холст W×H (пиксели холста): клетка ≈ CELL_PX. */
export function menuField(W: number, H: number): { w: number; h: number } {
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  return { w: clamp(Math.floor(W / CELL_PX - 0.7), 7, 14), h: clamp(Math.floor(H / CELL_PX - 0.7), 8, 20) };
}

/** Какие экраны сейчас показывают мир (а не игру): главный, настройки и главный экран аркады. */
export function menuShown(doc: Document = document): boolean {
  const on = (id: string) => doc.getElementById(id)?.classList.contains('active');
  if (on('screen-home') || on('screen-settings')) return true;
  const home = doc.getElementById('arc-home');
  return !!on('screen-arcade') && !!home && !home.hidden;
}

export class MenuWorld {
  private view: EvoView;
  private arena: Arena | null = null;
  private alt: AltView | null = null;
  private bot: ArenaBot | null = null;
  private raf = 0;
  private last = 0;
  private endAt = 0;
  private runs = 0;
  private live = false;
  private W = 0;
  private H = 0;

  constructor(cv: HTMLCanvasElement) {
    this.view = new EvoView(cv);
    this.view.lite = true;
    // EvoView берёт размер из getBoundingClientRect, а холст растянут CSS вдвое: отдаём ему размер самого холста.
    cv.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: this.W, bottom: this.H, width: this.W, height: this.H, toJSON() { return this; } }) as DOMRect;
    document.addEventListener('visibilitychange', () => this.sync());
    window.addEventListener('resize', () => {
      this.fit();
      if (this.live) this.begin();
    });
    this.fit();
    this.sync();
  }

  private fit(): void {
    this.W = Math.max(100, Math.round(window.innerWidth / MENU_SCALE));
    this.H = Math.max(160, Math.round(window.innerHeight / MENU_SCALE));
  }

  /** Новый забег бота. */
  private begin(): void {
    const f = menuField(this.W, this.H);
    const rules = menuRules(f.w, f.h);
    const seed = ((Date.now() ^ Math.floor(Math.random() * 4294967296)) >>> 0) + this.runs++;
    const arena = new Arena(rules, seed);
    loadTune().bonusShow = 'bar';
    for (const p of arena.run.snake) arena.run.world.open(p.x, p.y, 1, 0);
    this.arena = arena;
    this.bot = new ArenaBot(2, seed);
    const reduce = storage.loadSettings().reduceMotion;
    this.alt = new AltView(arena.run, reduce);
    Object.assign(this.alt, { numAlpha: 0 });
    this.view.alt = this.alt;
    this.view.reduce = reduce;
    this.view.deathAt = -1;
    this.view.golden = -1;
    this.view.darkRadius = 99;
    this.view.fixedField = { w: f.w, h: f.h };
    preloadSprites();
    this.view.resize();
    this.view.snapCamera(arena.run);
    this.endAt = 0;
  }

  /** Запустить или остановить цикл по состоянию страницы (зовёт наблюдатель за классами экранов). */
  sync(): void {
    const want = !document.hidden && menuShown();
    if (want && !this.raf) {
      this.live = true;
      if (!this.arena) this.begin();
      this.last = performance.now();
      this.raf = requestAnimationFrame((t) => this.frame(t));
    } else if (!want && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    document.body.classList.toggle('menu-live', want && !!this.arena);
  }

  private frame(t: number): void {
    this.raf = 0;
    // Экран сменился (игра началась): снимаем цикл и ждём, пока меню вернётся.
    if (document.hidden || !menuShown()) {
      document.body.classList.remove('menu-live');
      return;
    }
    this.raf = requestAnimationFrame((tt) => this.frame(tt));
    if (t - this.last < 1000 / MENU_FPS - 2) return;
    const dt = Math.min(100, t - this.last);
    this.last = t;
    const a = this.arena;
    if (!a) return;
    const r = a.run;
    if (a.outcome === 'playing' && r.state === 'ready') {
      // Забег ждёт первого движения (как у игрока): бот делает его сам.
      a.input(this.bot!.choose(a));
    } else if (a.outcome === 'playing' && r.state === 'playing') {
      const left = r.tickMs * (1 - r.tickProgress);
      if (dt < left - 1) r.update(dt);
      else {
        a.input(this.bot!.choose(a));
        a.tick();
      }
    } else {
      r.update(dt);
      if (!this.endAt) this.endAt = t;
      if (t - this.endAt > 1200) this.begin();
    }
    for (const e of r.fx.splice(0)) this.alt?.onFx(e, t);
    this.view.draw(r, t, dt);
  }
}

let world: MenuWorld | null = null;

/** Положить холст мира и вуаль в #app (один раз). Не получилось (тесты, нет 2D) — меню остаётся на запасной картинке. */
export function mountMenuWorld(): MenuWorld | null {
  if (world || typeof document === 'undefined') return world;
  const app = document.getElementById('app');
  if (!app) return null;
  try {
    const cv = document.createElement('canvas');
    cv.className = 'menu-world';
    cv.setAttribute('aria-hidden', 'true');
    const veil = document.createElement('div');
    veil.className = 'menu-veil';
    app.prepend(veil);
    app.prepend(cv);
    world = new MenuWorld(cv);
    if (/[?&]debug/.test(location.search)) (window as unknown as { __menu: unknown }).__menu = world;
    // Экраны переключаются классами: следим за ними без опроса каждый кадр.
    const mo = new MutationObserver(() => world?.sync());
    mo.observe(app, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    return world;
  } catch {
    return null;
  }
}
