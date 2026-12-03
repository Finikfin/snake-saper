// Кампания «Эволюция по уровням»: главный экран с кнопкой следующего уровня, игра на уровне,
// итог со звёздами, сцена эволюции между эпохами, линия эпох, облики и настройки генерации.
// Графика, скины, биомы и анимации — те же, что в режиме «Эволюция» (EvoView, playEvolve).
import '../evo/evo.css';
import './camp.css';
import { AltView } from '../alt/alt-view';
import { sound } from '../audio/audio';
import { loadConfig, type EvoConfig } from '../evo/config';
import { EPOCHS } from '../evo/epochs';
import { applyEpochBg, BAD, DICE_NAME, drawHubHero, drawSkinPreview, feel } from '../evo/evo-app';
import { playEvolve } from '../evo/evolve-anim';
import { introSeen, markIntroSeen, playIntro } from '../evo/intro';
import { playSplash } from '../evo/splash';
import { Run, type Dir } from '../evo/run';
import { SKINS, skinById, unlockBiome } from '../evo/skins';
import { EvoTeach } from '../evo/teach';
import { EvoView } from '../evo/view';
import { storage } from '../storage/storage';
import { haptic } from '../ui/haptic';
import { CampCoach } from './coach';
import { CAMP_DEFAULTS, features, loadCampConfig, saveCampConfig, type CampConfig, type CampMode } from './config';
import { loadTune, saveTune, TUNE_DEFAULTS, TUNE_GROUPS, type Tune } from './tune';
import type { BonusKind } from '../evo/run';
import { ENTITY_INFO, type EntityKind } from './entities';
import { LevelWorld } from './level-world';
import { buildLevel, goalHow, goalText, goalTitle, LEVELS_PER_EPOCH, levelNumber, levelPos, resetLevelCache, runSpec, TOTAL_LEVELS, type CampLevel } from './levels';
import {
  chosenSkin,
  epochOpen,
  epochPassed,
  epochStars,
  formSkin,
  levelPlayable,
  loadMode,
  loadProgress,
  MAX_EPOCH,
  newStarSkins,
  saveMode,
  saveProgress,
  skinStatus,
  totalStars,
} from './progress';

const $ = (id: string) => document.getElementById(id)!;

/** Короткие имена бонусов (тост при выпадении). */
const BONUS_NAME: Record<BonusKind, string> = {
  split: 'Деление',
  bubble: 'Щит',
  fry: 'Прокоп',
  pilot: 'Тропа',
  scan: 'Радар',
  diet: 'Хвост короче',
  golden: 'Золотой плод',
  drill: 'Бур',
  slow: 'Замедление',
  insight: 'Озарение',
};

export interface CampHooks {
  /** Показать экран игры кампании. */
  showGame(): void;
  /** Вернуться на главный экран (вкладка «Кампания»). */
  toHome(): void;
}

type Modal = 'none' | 'pause' | 'result' | 'evolve' | 'newEpoch' | 'final';

export class CampApp {
  private view: EvoView;
  private teach: EvoTeach;
  private coach: CampCoach;
  private evoCfg: EvoConfig = loadConfig();
  private cfg: CampConfig = loadCampConfig();
  private run: Run | null = null;
  /** Обычная кампания или «Альтернативный». */
  private mode: CampMode = loadMode();
  private alt: AltView | null = null;
  private lv: CampLevel | null = null;
  /** Смертей на текущем уровне с момента входа (для 3-й звезды). */
  private deaths = 0;
  private active = false;
  private raf = 0;
  private lastT = 0;
  private hudAt = 0;
  /** Сколько осталось по каждой цели (для «Цель выполнена»). */
  private goalLeft: number[] = [];
  /** Когда убрать карточку цели (0 — пока ждёт свайпа). */
  private bannerOff = 0;
  private modal: Modal = 'none';
  private bgEpoch = -1;
  private pendingRestart = 0;

  constructor(
    private root: HTMLElement,
    private hooks: CampHooks,
  ) {
    root.innerHTML = `
      <div class="bg-fx" id="camp-bg" aria-hidden="true"></div>
      <header class="hud evo-hud camp-hud">
        <div class="hud-top">
          <div class="hud-level evo-level">
            <span id="camp-num">Уровень 1</span>
            <span class="hud-dot">·</span>
            <b id="camp-biome"></b>
          </div>
          <div class="hud-actions">
            <button class="hud-btn" id="camp-pause" aria-label="Пауза">
              <svg viewBox="0 0 24 24" width="17" height="17"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>
            </button>
            <button class="hud-btn" id="camp-exit" aria-label="В меню">
              <svg viewBox="0 0 24 24" width="17" height="17"><path d="M10 19l-7-7 7-7v4.5h10v5H10V19Z"/></svg>
            </button>
          </div>
        </div>
        <div class="alt-xp" id="alt-xp" hidden><small>XP</small><div class="alt-xp-bar" id="alt-xp-bar"></div></div>
        <div class="camp-goals" id="camp-goals"></div>
      </header>
      <div class="play evo-play camp-play">
        <div class="camp-banner" id="camp-banner" hidden></div>
        <div class="field-wrap evo-field-wrap" id="camp-wrap">
          <div class="field-box evo-field-box" id="camp-box">
            <canvas class="evo-canvas" id="camp-canvas"></canvas>
            <div class="evo-toasts" id="camp-toasts"></div>
          </div>
        </div>
        <aside class="dice-zone evo-bottom camp-bottom" id="camp-bottom">
          <div class="camp-dice"><small id="camp-dice-label">кубик</small><b id="camp-dice">—</b></div>
          <div class="camp-stars-now" id="camp-starsnow"></div>
        </aside>
      </div>
      <div class="evo-modal" id="camp-modal"></div>`;
    this.view = new EvoView($('camp-canvas') as HTMLCanvasElement);
    this.teach = new EvoTeach((t, c) => this.toast(t, c));
    if (/[?&]debug/.test(location.search)) (window as unknown as { __camp: unknown }).__camp = this;
    this.view.overlay = (v) => this.teach.draw(v);
    this.coach = new CampCoach(this.teach);
    $('camp-pause').addEventListener('click', () => this.pause());
    $('camp-exit').addEventListener('click', () => this.exit());
    this.bindInput();
    window.addEventListener('resize', () => this.active && this.layout());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.active) this.pause();
    });
  }

  // ---------------- главный экран ----------------

  /** Главный экран кампании во вкладке: эпоха, прогресс, герой, кнопка «Уровень N», «Эпохи», «Облик». */
  renderHub(host: HTMLElement): void {
    this.mode = loadMode();
    const p = loadProgress(this.mode);
    const n = p.current;
    const { epoch, i } = levelPos(n);
    const ep = EPOCHS[epoch];
    const passed = epochPassed(p, epoch);
    const stars = epochStars(p, epoch);
    const allDone = n >= TOTAL_LEVELS && (p.stars[TOTAL_LEVELS] ?? 0) > 0;
    host.innerHTML = `
      <div class="camp-hub" style="--hub-accent:${ep.pal.head};--hub-body:${ep.pal.body}">
        ${features.classic ? `<div class="seg camp-mode" role="group" aria-label="Режим">
          <button data-mode="camp" class="${this.mode === 'camp' ? 'on' : ''}">Классика</button>
          <button data-mode="alt" class="${this.mode === 'alt' ? 'on' : ''}">Альтернативный</button>
        </div>` : ''}
        <div class="camp-hub-ep">Эпоха ${epoch} · ${ep.name}</div>
        <div class="camp-hub-prog">${passed} из ${LEVELS_PER_EPOCH} · ★ ${stars}/${LEVELS_PER_EPOCH * 3}</div>
        <div class="camp-hub-bar"><i style="width:${(passed / LEVELS_PER_EPOCH) * 100}%"></i></div>
        <div class="camp-hub-hero-wrap"><canvas class="camp-hub-hero" id="camp-hub-hero" width="560" height="360"></canvas></div>
        <div class="camp-hub-hint">${allDone ? 'Все эпохи пройдены — переигрывай ради звёзд' : `${i === LEVELS_PER_EPOCH ? 'Испытание эпохи' : `Уровень ${i} эпохи`} · ${buildGoalPreview(n, this.mode)}`}</div>
        <button class="btn btn-primary camp-big" data-a="play">Уровень ${n}</button>
        <div class="camp-hub-row">
          <button class="btn ghost" data-a="epochs">Эпохи</button>
          <button class="btn ghost" data-a="skin">Облик</button>
        </div>
      </div>`;
    host.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) =>
      b.addEventListener('click', () => {
        saveMode(b.dataset.mode as CampMode);
        this.renderHub(host);
      }),
    );
    host.querySelector('[data-a="play"]')!.addEventListener('click', () => {
      sound.unlock();
      this.play(n);
    });
    host.querySelector('[data-a="epochs"]')!.addEventListener('click', () => this.showEpochs(host));
    host.querySelector('[data-a="skin"]')!.addEventListener('click', () => this.showSkins(host, epoch));
    const cv = host.querySelector<HTMLCanvasElement>('#camp-hub-hero');
    if (cv) drawHubHero(cv, epoch, chosenSkin(p, epoch));
  }

  /** Всплывающее окно поверх главного экрана. */
  private pop(host: HTMLElement, html: string): HTMLElement {
    let el = document.getElementById('camp-pop');
    if (!el) {
      el = document.createElement('div');
      el.id = 'camp-pop';
      el.className = 'overlay modal camp-pop';
      document.getElementById('screen-home')!.appendChild(el);
    }
    el.innerHTML = `<div class="panel camp-pop-panel"><button class="camp-pop-x" data-a="close" aria-label="Закрыть">✕</button>${html}</div>`;
    el.classList.add('show');
    const close = () => {
      el!.classList.remove('show');
      this.renderHub(host);
    };
    el.querySelector('[data-a="close"]')!.addEventListener('click', close);
    el.onclick = (e) => {
      if (e.target === el) close();
    };
    return el;
  }

  /** Линия времени эпох: пройденные, текущая, закрытые силуэтом; у открытых — 20 уровней со звёздами. */
  private showEpochs(host: HTMLElement, openEpoch = levelPos(loadProgress(this.mode).current).epoch): void {
    const p = loadProgress(this.mode);
    const cur = levelPos(p.current).epoch;
    const items = EPOCHS.map((ep, e) => {
      const open = epochOpen(p, e);
      const done = e < cur;
      const cls = open ? (done ? 'done' : e === cur ? 'current' : '') : 'locked';
      const head = `<button class="camp-ep ${cls}" data-ep="${e}" ${open ? '' : 'disabled'} style="--ep-c:${ep.pal.head}">
          <i class="camp-ep-dot"></i>
          <span class="camp-ep-name">${open ? `${e}. ${ep.name}` : `${e}. ???`}</span>
          <span class="camp-ep-meta">${open ? `${epochPassed(p, e)}/${LEVELS_PER_EPOCH} · ★ ${epochStars(p, e)}` : 'закрыто'}</span>
        </button>`;
      if (!open || e !== openEpoch) return head;
      const grid = Array.from({ length: LEVELS_PER_EPOCH }, (_, k) => {
        const n = levelNumber(e, k + 1);
        const st = p.stars[n] ?? 0;
        const ok = levelPlayable(p, n);
        return `<button class="camp-lv${n === p.current ? ' now' : ''}${st ? ' passed' : ''}" data-n="${n}" ${ok ? '' : 'disabled'}><b>${ok ? n : '🔒'}</b><small>${'★'.repeat(st)}${'☆'.repeat(st ? 3 - st : 0)}</small></button>`;
      }).join('');
      return head + `<div class="camp-lv-grid">${grid}</div>`;
    }).join('');
    const el = this.pop(host, `<h2>Эпохи</h2><p class="evo-sub">★ ${totalStars(p)}</p><div class="camp-timeline">${items}</div>`);
    el.querySelectorAll<HTMLElement>('[data-ep]').forEach((b) => b.addEventListener('click', () => this.showEpochs(host, Number(b.dataset.ep))));
    el.querySelectorAll<HTMLElement>('[data-n]').forEach((b) =>
      b.addEventListener('click', () => {
        el.classList.remove('show');
        sound.unlock();
        this.play(Number(b.dataset.n));
      }),
    );
    el.querySelector('.camp-ep.current, .camp-lv.now')?.scrollIntoView({ block: 'center' });
  }

  /** Облики эпохи: открытые можно выбрать, закрытые — с подсказкой, как открыть. */
  private showSkins(host: HTMLElement, epoch: number): void {
    const p = loadProgress(this.mode);
    const all = SKINS.filter((s) => s.epoch === epoch);
    if (!all.length) {
      this.pop(host, `<h2>Облик</h2><p class="evo-sub">У эпохи «${EPOCHS[epoch].name}» пока одна форма.</p>`);
      return;
    }
    const cur = chosenSkin(p, epoch);
    const el = this.pop(
      host,
      `<h2>Облик</h2><p class="evo-sub">${EPOCHS[epoch].name} · ★ ${epochStars(p, epoch)}. Облики открываются за эволюцию, биомы и звёзды.</p>
      <div class="evo-skins">${all
        .map((sk) => {
          const st = skinStatus(p, sk);
          return `<button class="evo-skin${sk.id === cur ? ' on' : ''}${st.open ? '' : ' locked'}" data-id="${sk.id}" ${st.open ? '' : 'disabled'}><canvas width="132" height="72" data-skin="${sk.id}"></canvas><b>${st.open ? sk.name : '???'}</b><small>${st.open ? '' : st.how}</small></button>`;
        })
        .join('')}</div>`,
    );
    el.querySelectorAll<HTMLCanvasElement>('canvas[data-skin]').forEach((cv) => drawSkinPreview(cv, skinById(cv.dataset.skin!)!, epoch));
    el.querySelectorAll<HTMLElement>('[data-id]').forEach((b) =>
      b.addEventListener('click', () => {
        const pp = loadProgress(this.mode);
        pp.skin[epoch] = b.dataset.id!;
        saveProgress(pp, this.mode);
        el.classList.remove('show');
        this.renderHub(host);
      }),
    );
  }

  // ---------------- уровень ----------------

  /** Начать уровень n (по умолчанию — следующий непройденный). */
  play(n?: number, mode: CampMode = this.mode): void {
    this.mode = mode;
    this.start(n ?? loadProgress(mode).current);
  }

  private start(n: number): void {
    this.cfg = loadCampConfig();
    this.evoCfg = loadConfig();
    this.deaths = 0;
    this.hooks.showGame();
    // Первый уровень впервые: заставка игры и мультик «метеорит → первая амёба» (можно пропустить).
    if (n === 1 && !introSeen()) {
      markIntroSeen();
      this.active = false;
      this.setBg(0);
      void playSplash(this.root)
        .then(() => playIntro(this.root))
        .then(() => this.begin(n));
      return;
    }
    this.begin(n);
  }

  private begin(n: number): void {
    this.active = true;
    this.startLevel(n);
    this.layout();
    requestAnimationFrame(() => this.active && this.layout());
    this.lastT = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private startLevel(n: number): void {
    window.clearTimeout(this.pendingRestart);
    const p = loadProgress(this.mode);
    const lv = buildLevel(n, this.cfg, this.mode);
    this.lv = lv;
    const att = p.attempts[n] ?? 0;
    p.attempts[n] = att + 1;
    saveProgress(p, this.mode);
    // Эпоха 0 и ручные уровни — всегда первая раскладка; иначе каждая попытка берёт следующую.
    const L = lv.epoch === 0 || lv.hand ? lv.layouts[0] : lv.layouts[att % lv.layouts.length];
    const seed = (n * 7919 + att * 104729) | 0;
    const world = new LevelWorld(this.evoCfg, lv.epoch, seed, L, lv.biome);
    this.run = Run.forLevel(this.evoCfg, lv.epoch, world, runSpec(lv, L, this.mode), chosenSkin(p, lv.epoch), seed);
    this.alt = this.mode === 'alt' ? new AltView(this.run, storage.loadSettings().reduceMotion) : null;
    this.view.alt = this.alt;
    this.view.reduce = storage.loadSettings().reduceMotion;
    this.view.deathAt = -1;
    this.view.golden = -1;
    this.later = [];
    $('alt-xp').hidden = !this.alt;
    this.setXp(0);
    this.view.darkRadius = this.cfg.darkRadius + 0.3;
    this.view.fixedField = { w: L.w, h: L.h };
    this.view.snapCamera(this.run);
    this.setBg(lv.epoch);
    this.closeModal();
    this.hud();
    this.coach.begin(this.run, lv, performance.now(), this.deaths > 0, this.mode);
    this.goalLeft = lv.goals.map((g) => this.run!.goalLeft(g));
    this.showBanner(lv, this.deaths > 0);
    // На учебных уровнях говорит подсказчик — тосты не перекрывают его облачка (облик — после знакомства).
    const taught = lv.i === 1 || (lv.epoch === 0 && lv.i <= 5);
    const skins = unlockBiome(lv.biome.id);
    window.setTimeout(() => {
      if (this.lv === lv) for (const sk of skins) this.toast(`Новый облик: ${sk.name}`, '#FFD27A');
    }, taught ? 6500 : 0);
    if (this.deaths === 0 && !taught && lv.i === LEVELS_PER_EPOCH) this.toast('Испытание эпохи');
  }

  private setBg(epoch: number): void {
    if (this.bgEpoch === epoch) return;
    this.bgEpoch = epoch;
    applyEpochBg(this.root, $('camp-bg'), epoch);
  }

  private layout(): void {
    const wrap = $('camp-wrap');
    const box = $('camp-box');
    const padX = window.innerWidth <= 600 ? 16 : 24;
    const padY = window.innerWidth <= 600 ? 14 : 20;
    const availW = Math.max(200, wrap.clientWidth - padX);
    const availH = Math.max(200, wrap.clientHeight - padY);
    const boxW = Math.min(availW, 460);
    // Поле уровня квадратное — коробка тоже квадратная (если влезает по высоте).
    const boxH = Math.round(Math.min(availH, Math.max(200, boxW)));
    box.style.width = `${boxW}px`;
    box.style.height = `${boxH}px`;
    this.view.resize();
    const scrRect = this.root.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    if (scrRect.height > 0 && boxRect.height > 0) this.root.style.setProperty('--field-top', `${Math.max(80, Math.round(boxRect.top - scrRect.top))}px`);
  }

  private exit(): void {
    window.clearTimeout(this.pendingRestart);
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.closeModal();
    this.run = null;
    this.hooks.toHome();
  }

  private pause(): void {
    const r = this.run;
    if (!r || this.modal !== 'none' || r.state === 'dead' || r.state === 'won') return;
    if (r.state === 'playing' || r.state === 'ready') r.state = 'paused';
    const lv = this.lv!;
    this.showModal('pause', `
      <h2>Пауза</h2>
      <p class="evo-sub">Уровень ${lv.n} · ${EPOCHS[lv.epoch].name} · ${lv.biome.name}</p>
      <div class="evo-btns">
        <button class="btn btn-primary" data-a="resume">Продолжить</button>
        <button class="btn ghost" data-a="again">Заново</button>
        <button class="btn ghost" data-a="walls">Стены: ${loadTune().brothWalls ? 'бульон' : 'старые'}</button>
        <button class="btn ghost" data-a="exit">В меню</button>
      </div>`);
  }

  // ---------------- ввод ----------------

  private bindInput(): void {
    let sx = 0;
    let sy = 0;
    let tracking = false;
    const area = this.root;
    area.addEventListener('touchstart', (e) => {
      if (this.modal !== 'none' || (e.target as HTMLElement).closest('button')) return;
      tracking = true;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    area.addEventListener('touchmove', (e) => {
      if (!tracking) return;
      const dx = e.touches[0].clientX - sx;
      const dy = e.touches[0].clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
      this.dirInput(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    area.addEventListener('touchend', () => (tracking = false));
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      const map: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
      if (map[e.code] && this.modal === 'none') {
        e.preventDefault();
        this.dirInput(map[e.code]);
      } else if (e.code === 'Escape') {
        if (this.modal === 'pause') this.resume();
        else this.pause();
      } else if (/[?&]debug/.test(location.search) && this.run && /^Digit[1-8]$/.test(e.code)) {
        // Отладка: 1 деление, 2 вирус, 3 пузырь, 4 мальки, 5 угорь, 6 фуги, 7 лоцман, 8 щупальца; 0 — победа.
        const kinds = ['split', 'virus', 'bubble', 'fry', 'eel', 'puff', 'pilot', 'tentacle'] as const;
        this.run.fireDice(kinds[Number(e.code.slice(5)) - 1]);
      } else if (/[?&]debug/.test(location.search) && this.run && e.code === 'Digit0' && this.run.level) {
        this.run.level.won = true;
        this.run.state = 'won';
        this.run.fx.push({ t: 'win' });
      }
    });
  }

  private dirInput(d: Dir): void {
    if (!this.run || this.modal !== 'none') return;
    this.run.input(d);
  }

  private resume(): void {
    const r = this.run;
    this.closeModal();
    if (r && r.state === 'paused') r.state = 'ready';
  }

  // ---------------- цикл ----------------

  private frame(t: number): void {
    if (!this.active) return;
    const dt = Math.min(100, t - this.lastT);
    this.lastT = t;
    // Слабый телефон: если кадры долго идут дольше 24 мс, отключаем мелкие анимации (бурление, пузырьки).
    this.frameAvg += (dt - this.frameAvg) * 0.05;
    if (!this.view.lite && this.frameAvg > 24 && t - this.liteCheck > 2000) this.view.lite = true;
    if (this.frameAvg <= 24) this.liteCheck = t;
    const r = this.run;
    if (r) {
      const ts = this.teach.timeScale(t);
      if (ts > 0) r.update(dt * ts);
      this.coach.frame(t);
      this.handleFx(r, t);
      this.bannerTick(r, t);
      this.view.draw(r, t, dt);
      this.capture(t);
      if (t - this.hudAt > 120) {
        this.hudAt = t;
        this.hud();
      }
    }
    this.raf = requestAnimationFrame((tt) => this.frame(tt));
  }

  /** Отладка: ?debug&capture=N — N кадров поля для гифки (кладутся в <pre id="cap">). */
  private capFrames: string[] = [];
  private capAt = 0;
  private capture(t: number): void {
    const m = /[?&]debug/.test(location.search) ? /[?&]capture=(\d+)/.exec(location.search) : null;
    if (!m || this.capFrames.length >= Number(m[1])) return;
    if (!this.capAt) this.capAt = t + 1500;
    if (t < this.capAt) return;
    this.capAt = t + 80;
    const cv = $('camp-canvas') as HTMLCanvasElement;
    this.capFrames.push(cv.toDataURL('image/png'));
    if (this.capFrames.length >= Number(m[1])) {
      const pre = document.createElement('pre');
      pre.id = 'cap';
      pre.textContent = this.capFrames.join('\n');
      document.body.appendChild(pre);
    }
  }

  private frameAvg = 16;
  private liteCheck = 0;

  /** Отложенные события: сундук, портал, обезвреживание срабатывают, когда голова доехала до клетки. */
  private later: { at: number; e: Run['fx'][number] }[] = [];

  private handleFx(r: Run, now: number): void {
    const fresh = r.fx.splice(0);
    this.coach.onFx(fresh, now);
    const arrive = loadTune().arriveFull;
    const wait = r.tickMs * (1 - r.tickProgress);
    const list: Run['fx'] = [];
    for (const e of fresh) {
      if (arrive && wait > 30 && (e.t === 'glade' || e.t === 'defuse' || e.t === 'win' || e.t === 'goldenEat')) this.later.push({ at: now + wait, e });
      else list.push(e);
    }
    this.later = this.later.filter((d) => (d.at <= now ? (list.push(d.e), false) : true));
    for (const e of list) {
      feel(e);
      this.alt?.onFx(e, now);
      switch (e.t) {
        case 'glade':
          this.toast(e.text, '#FFC978');
          break;
        case 'note':
          this.toast(e.text, '#9CF7C8');
          break;
        case 'open':
          if (this.alt && e.head) sound.bite();
          break;
        case 'berry':
          this.flyBerry(r, e.at, e.xp, e.need);
          break;
        case 'defuse':
          if (this.alt && e.mines.length) {
            for (const d of this.alt.boomsIn(now)) {
              window.setTimeout(() => {
                if (this.run !== r) return;
                sound.meteorBoom();
                haptic.impact('heavy');
              }, d);
            }
          }
          
          break;
        case 'dice': {
          // Знакомство с событием — один раз за всю кампанию: замедление, подсветка, облачко.
          const p = loadProgress(this.mode);
          if (!p.introSeen.includes(e.kind) && this.teach.introEvent(r, e.kind, now)) {
            p.introSeen.push(e.kind);
            saveProgress(p, this.mode);
          } else this.toast(DICE_NAME[e.kind], BAD.has(e.kind) ? '#FF6B5E' : '#7FE0E0');
          break;
        }
        case 'infect':
          this.toast('Заражение', '#9BE870');
          break;
        case 'virusMiss':
          this.toast('Промах', '#EAF2F8');
          break;
        case 'splitPop':
          this.view.addSplitPop(e.x, e.y, now);
          break;
        case 'bump':
          this.view.flash = 0.4;
          break;
        case 'mercy':
          this.view.flash = 0.6;
          break;
        case 'bubblePop':
          this.toast('Пузырь лопнул', '#8FC9FF');
          break;
        case 'death': {
          // Смерть: пауза (ручка «Пауза после смерти»), чтобы было видно, что пошло не так, потом рестарт уровня.
          this.view.flash = 1;
          this.deaths++;
          const n = this.lv!.n;
          this.view.deathAt = now;
          this.pendingRestart = window.setTimeout(() => this.active && this.startLevel(n), Math.max(700, loadTune().deathPauseMs));
          break;
        }
        case 'bonus':
          this.toast(BONUS_NAME[e.kind], e.tier >= 3 ? '#FFD27A' : '#7FE0E0');
          this.view.levelUp(now, e.tier);
          break;
        case 'crust':
          this.toast('Корка лопнула', '#FFC978');
          sound.meteorBoom();
          haptic.impact('heavy');
          break;
        case 'golden':
          this.view.golden = e.at;
          break;
        case 'goldenEat':
          this.view.golden = -1;
          sound.fruit();
          break;
        case 'drill':
          haptic.impact('medium');
          break;
        case 'item': {
          const info = ENTITY_INFO[e.kind as EntityKind];
          if (info) this.toast(e.kind === 'key' ? 'Ворота открыты' : info.name, '#FFC978');
          haptic.impact('light');
          break;
        }
        case 'win':
          // В «Альтернативном» окно итога ждёт, пока доиграет взрыв мины.
          this.pendingRestart = window.setTimeout(() => this.win(), Math.max(500, (this.alt?.busyFor(now) ?? 0) + 250));
          break;
        default:
          break;
      }
    }
  }

  private hud(): void {
    const r = this.run;
    const lv = this.lv;
    if (!r || !lv || !r.level) return;
    $('camp-num').textContent = lv.i === LEVELS_PER_EPOCH ? `Уровень ${lv.n} · испытание` : `Уровень ${lv.n}`;
    $('camp-biome').textContent = lv.biome.name;
    $('camp-goals').innerHTML = lv.goals
      .map((g, k) => {
        const left = r.goalLeft(g);
        if (left === 0 && (this.goalLeft[k] ?? 0) > 0 && lv.goals.length > 1 && r.state !== 'won') this.toast(`✓ ${goalTitle(g)}`, '#9CF7C8');
        this.goalLeft[k] = left;
        return `<span class="camp-goal${left === 0 ? ' done' : ''}">${goalText(g, left)}</span>`;
      })
      .join('');
    const A = r.level.alt;
    $('camp-dice-label').textContent = A ? 'до бонуса' : 'кубик';
    const diceLeft = r.diceAt - r.clock;
    if (A) $('camp-dice').textContent = A.events ? '★' : String(A.rules.xpNeed - A.xp);
    else $('camp-dice').textContent = !lv.events.length ? 'нет' : Number.isFinite(diceLeft) ? (r.state === 'playing' ? `${Math.max(0, Math.ceil(diceLeft / 1000))} с` : 'ждёт') : '—';
    const t = r.level.timeMs;
    const two = t <= lv.parMs;
    $('camp-starsnow').innerHTML = `<span title="Пройти">★</span><span class="${two ? '' : 'off'}" title="Быстрее ${Math.round(lv.parMs / 1000)} с">★</span><span class="${this.deaths === 0 ? '' : 'off'}" title="Без смертей">★</span><small>${Math.floor(t / 1000)} / ${Math.round(lv.parMs / 1000)} с</small>`;
  }

  /** Полоска XP: сколько делений закрашено; full — вспышка полной полоски. */
  private setXp(n: number, full = false): void {
    const need = this.run?.level?.alt?.rules.xpNeed ?? 0;
    const bar = $('alt-xp-bar');
    bar.innerHTML = Array.from({ length: need }, (_, k) => `<i class="${k < n ? 'on' : ''}${k === n - 1 ? ' new' : ''}"></i>`).join('');
    bar.classList.toggle('full', full);
  }

  /** Съеденная ягода летит в полоску XP, полоска растёт, а полная — вспыхивает и обнуляется. */
  private flyBerry(r: Run, at: number, xp: number, need: number): void {
    const q = r.world.near(at, this.view.camX - 0.5, this.view.camY - 0.5);
    const p = this.view.toScreen(q.x, q.y);
    const from = $('camp-canvas').getBoundingClientRect();
    const host = this.root.getBoundingClientRect();
    const fly = 480;
    const fill = () => {
      if (this.run !== r) return;
      this.setXp(xp, xp >= need);
      if (xp >= need) window.setTimeout(() => this.run === r && this.setXp(Math.min(r.level?.alt?.xp ?? 0, need - 1)), 700);
    };
    window.setTimeout(() => {
      if (this.run !== r) return;
      const to = ($('alt-xp-bar').children[xp - 1] ?? $('alt-xp-bar')).getBoundingClientRect();
      if (storage.loadSettings().reduceMotion || !('animate' in HTMLElement.prototype)) return fill();
      const x0 = from.left + p.x - host.left;
      const y0 = from.top + p.y - host.top;
      const x1 = to.left + to.width / 2 - host.left;
      const y1 = to.top + to.height / 2 - host.top;
      const el = document.createElement('div');
      el.className = 'alt-fly';
      this.root.appendChild(el);
      const tr = (x: number, y: number, k: number) => `translate(${x}px, ${y}px) scale(${k})`;
      el.animate([{ transform: tr(x0, y0, 1) }, { transform: tr((x0 + x1) / 2 + 24, (y0 + y1) / 2, 1.25) }, { transform: tr(x1, y1, 0.6) }], { duration: fly, easing: 'cubic-bezier(0.5, 0, 0.6, 1)', fill: 'forwards' });
      window.setTimeout(() => {
        el.remove();
        fill();
      }, fly);
    }, this.alt?.eatDelay ?? 0);
  }

  /** Карточка цели на старте уровня: крупно «что сделать», мелко «как». Уходит после первого свайпа. */
  private showBanner(lv: CampLevel, restart: boolean): void {
    const el = $('camp-banner');
    const head = lv.i === LEVELS_PER_EPOCH ? 'Испытание эпохи' : `Уровень ${lv.n}`;
    el.innerHTML =
      `<small>${head} · цель</small>` +
      lv.goals.map((g) => `<b>${goalTitle(g)}</b>${restart ? '' : `<span>${goalHow(g)}</span>`}`).join('');
    el.hidden = false;
    el.classList.remove('out');
    this.bannerOff = 0;
  }

  private bannerTick(r: Run, now: number): void {
    const el = $('camp-banner');
    if (el.hidden) return;
    if (r.state === 'playing' && !this.bannerOff) this.bannerOff = now + 1200;
    if (this.bannerOff && now >= this.bannerOff) {
      el.classList.add('out');
      if (now >= this.bannerOff + 400) el.hidden = true;
    }
  }

  private toast(text: string, color = '#EAF2F8'): void {
    const el = document.createElement('div');
    el.className = 'evo-toast';
    el.style.color = color;
    el.textContent = text;
    const box = $('camp-toasts');
    box.appendChild(el);
    while (box.children.length > 3) box.firstElementChild!.remove();
    window.setTimeout(() => el.remove(), 2200);
  }

  // ---------------- итог, эволюция ----------------

  private win(): void {
    const r = this.run;
    const lv = this.lv;
    if (!r || !lv || !r.level) return;
    sound.win();
    haptic.notify('success');
    const p = loadProgress(this.mode);
    const stars = 1 + (r.level.timeMs <= lv.parMs ? 1 : 0) + (this.deaths === 0 ? 1 : 0);
    const before = epochStars(p, lv.epoch);
    p.stars[lv.n] = Math.max(p.stars[lv.n] ?? 0, stars);
    const firstPass = lv.n === p.current;
    if (firstPass) p.current = Math.min(TOTAL_LEVELS, lv.n + 1);
    saveProgress(p, this.mode);
    const fresh = newStarSkins(lv.epoch, before, epochStars(p, lv.epoch));
    const evolveNext = firstPass && lv.i === LEVELS_PER_EPOCH && lv.epoch < MAX_EPOCH;
    const finalDone = firstPass && lv.n === TOTAL_LEVELS;
    this.showModal('result', `
      <h2>Уровень ${lv.n} пройден</h2>
      <div class="camp-res-stars">${[0, 1, 2].map((k) => `<span class="${k < stars ? 'on' : ''}">★</span>`).join('')}</div>
      <dl class="stats evo-stats">
        <dt>Время</dt><dd>${(r.level.timeMs / 1000).toFixed(1)} с <small>(норматив ${Math.round(lv.parMs / 1000)} с)</small></dd>
        <dt>Смертей</dt><dd>${this.deaths}</dd>
        <dt>Раскопано</dt><dd>${r.level.dug}</dd>
        <dt>Лучший результат</dt><dd>${'★'.repeat(p.stars[lv.n])}</dd>
      </dl>
      ${fresh.map((s) => `<p class="camp-newskin">Новый облик за звёзды: ${s.name}</p>`).join('')}
      <div class="evo-btns">
        <button class="btn btn-primary evo-big" data-a="${evolveNext ? 'evolve' : finalDone ? 'final' : 'next'}">${evolveNext ? 'Эволюционировать' : finalDone ? 'Финал' : `Уровень ${Math.min(TOTAL_LEVELS, lv.n + 1)}`}</button>
        <button class="btn ghost" data-a="again">Ещё раз</button>
        <button class="btn ghost" data-a="exit">В меню</button>
      </div>`);
  }

  /** Сцена эволюции (3 с): форма новой эпохи и её скин открываются, затем экран «Новая эпоха». */
  private evolve(): void {
    const lv = this.lv;
    if (!lv) return;
    const from = lv.epoch;
    const to = from + 1;
    const p = loadProgress(this.mode);
    if (!p.evolved.includes(to)) p.evolved.push(to);
    const form = formSkin(to);
    if (form) p.skin[to] = p.skin[to] ?? form.id;
    saveProgress(p, this.mode);
    this.closeModal();
    this.modal = 'evolve';
    sound.fanfare();
    haptic.notify('success');
    void playEvolve(this.root, from, to).then(() => {
      const ep = EPOCHS[to];
      this.setBg(to);
      this.showModal('newEpoch', `
        <h2>Новая эпоха</h2>
        <p class="camp-newep">${to}. ${ep.name}</p>
        <p class="evo-sub">Теперь ты — ${ep.hero}. ${form ? `Открыт облик «${form.name}».` : ''} Мины здесь — ${ep.mineName}.</p>
        <canvas class="camp-hub-hero camp-newep-hero" id="camp-newep-hero" width="560" height="360"></canvas>
        <div class="evo-btns">
          <button class="btn btn-primary evo-big" data-a="next">Уровень ${lv.n + 1}</button>
          <button class="btn ghost" data-a="exit">В меню</button>
        </div>`);
      const cv = document.getElementById('camp-newep-hero') as HTMLCanvasElement | null;
      if (cv) drawHubHero(cv, to, chosenSkin(loadProgress(this.mode), to));
    });
  }

  private showModal(kind: Modal, html: string): void {
    this.modal = kind;
    const m = $('camp-modal');
    m.innerHTML = `<div class="panel evo-panel">${html}</div>`;
    m.classList.add('show');
    m.querySelectorAll<HTMLElement>('[data-a]').forEach((b) => b.addEventListener('click', () => this.action(b.dataset.a!)));
  }

  private closeModal(): void {
    this.modal = 'none';
    $('camp-modal').classList.remove('show');
    $('camp-modal').innerHTML = '';
  }

  private action(a: string): void {
    const lv = this.lv;
    switch (a) {
      case 'walls': {
        // Переключить стены «старые» ↔ «бульон» прямо из паузы (сравнить в игре).
        const tt = loadTune();
        saveTune({ ...tt, brothWalls: !tt.brothWalls });
        this.modal = 'none';
        this.pause();
        break;
      }
      case 'resume':
        this.resume();
        break;
      case 'again':
        if (lv) {
          this.deaths = 0;
          this.startLevel(lv.n);
        }
        break;
      case 'next':
        if (lv) {
          this.deaths = 0;
          this.startLevel(Math.min(TOTAL_LEVELS, lv.n + 1));
        }
        break;
      case 'evolve':
        this.evolve();
        break;
      case 'final':
        this.showModal('final', `<h2>Эволюция завершена</h2><p class="evo-sub">Все ${TOTAL_LEVELS} уровней пройдены</p><div class="evo-btns"><button class="btn btn-primary" data-a="exit">В меню</button></div>`);
        break;
      case 'exit':
        this.exit();
        break;
      default:
        break;
    }
  }

  // ---------------- настройки генерации ----------------

  /** Раздел «Генерация уровней» в настройках игры. */
  mountSettings(host: HTMLElement): void {
    const tuneHost = document.createElement('div');
    const genHost = document.createElement('div');
    host.replaceChildren(tuneHost, genHost);
    this.mountTune(tuneHost);
    this.mountGen(genHost);
  }

  /** «Механики»: каждая новая механика — галочка или шкала; сохраняется сразу. */
  private mountTune(host: HTMLElement): void {
    const t = loadTune();
    const field = (f: (typeof TUNE_GROUPS)[number]['fields'][number]) => {
      const v = t[f.k];
      if (f.kind === 'bool') return `<label class="tune-row tune-bool"><input type="checkbox" data-t="${f.k}" ${v ? 'checked' : ''}><span>${f.label}</span></label>`;
      return `<label class="tune-row"><span>${f.label} <b data-v="${f.k}">${v}</b></span><input type="range" data-t="${f.k}" min="${f.min}" max="${f.max}" step="${f.step}" value="${v}"></label>`;
    };
    host.innerHTML = `
      <h3 class="sub">Механики</h3>
      <p class="muted small">Новые механики патча. Снимай галочки и двигай шкалы — уровни пересоберутся при следующем запуске.</p>
      ${TUNE_GROUPS.map((g) => `<div class="tune-group"><div class="tune-title">${g.title}</div>${g.fields.map(field).join('')}</div>`).join('')}
      <div class="camp-set-btns"><button class="btn ghost" data-a="tune-defaults">Механики по умолчанию</button></div>
      <p class="muted small" data-tmsg></p>`;
    const msg = host.querySelector<HTMLElement>('[data-tmsg]')!;
    host.querySelectorAll<HTMLInputElement>('[data-t]').forEach((el) => {
      const k = el.dataset.t as keyof Tune;
      el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
        const cur = { ...loadTune() } as unknown as Record<string, unknown>;
        cur[k] = el.type === 'checkbox' ? el.checked : Number(el.value);
        saveTune(cur as unknown as Tune);
        const out = host.querySelector<HTMLElement>(`[data-v="${k}"]`);
        if (out) out.textContent = el.value;
        msg.textContent = k === 'levelsPerEpoch' ? 'Сохранено. Число уровней в эпохе изменилось.' : 'Сохранено.';
      });
    });
    host.querySelector('[data-a="tune-defaults"]')!.addEventListener('click', () => {
      saveTune({ ...TUNE_DEFAULTS });
      this.mountTune(host);
    });
  }

  /** Раздел «Генерация уровней» (базовые числа кампании). */
  private mountGen(host: HTMLElement): void {
    const c = loadCampConfig();
    const num = (k: string, label: string, v: number, step = 1) => `<label>${label}<input type="number" step="${step}" data-k="${k}" value="${v}"></label>`;
    host.innerHTML = `
      <h3 class="sub">Генерация уровней</h3>
      <p class="muted small">Кампания «Эволюция по уровням». Изменения действуют на уровни, которые ещё не в кеше; «Сбросить кеш уровней» — чтобы применить ко всем.</p>
      <div class="camp-set">
        <label>Размер поля (эпоха 0 / 1 / 2+)<input type="text" data-arr="sizeFrom" value="${c.sizeFrom.join(', ')}"></label>
        ${num('sizeEvery', '+1 клетка каждые N уровней', c.sizeEvery)}
        <label>Плотность эп. 0: от, до<input type="text" data-pair="density.0" value="${c.density[0].join(', ')}"></label>
        <label>Плотность эп. 1: от, до<input type="text" data-pair="density.1" value="${c.density[1].join(', ')}"></label>
        ${num('densityBase', 'Плотность 2+: база', c.densityBase, 0.01)}
        ${num('densityCap', 'Плотность 2+: потолок', c.densityCap, 0.01)}
        ${num('densityRise', 'Плотность 2+: рост к концу', c.densityRise, 0.01)}
        <label>Тик эп. 0: от, до (мс)<input type="text" data-pair="tick.0" value="${c.tick[0].join(', ')}"></label>
        <label>Тик эп. 1: от, до (мс)<input type="text" data-pair="tick.1" value="${c.tick[1].join(', ')}"></label>
        ${num('tickBase', 'Тик 2+: база', c.tickBase)}
        ${num('tickPerEpoch', 'Тик 2+: −мс за эпоху', c.tickPerEpoch)}
        ${num('tickDrop', 'Тик 2+: −мс к концу', c.tickDrop)}
        ${num('diceFrom', 'Кубик с уровня', c.diceFrom)}
        ${num('diceSec', 'Интервал кубика, с', c.diceSec)}
        ${num('diceSecCalm', 'Интервал в «Цитоплазме»/«Отмели», с', c.diceSecCalm)}
        ${num('wallShare', 'Доля стен в лабиринтах (0–1)', c.wallShare, 0.1)}
        ${num('darkRadius', 'Обзор во впадине, клеток', c.darkRadius, 0.5)}
        ${num('layouts', 'Раскладок на уровень', c.layouts)}
        ${num('parPerCell', 'Норматив, с на клетку', c.parPerCell, 0.1)}
        <label>Края поля<select data-k="edges"><option value="wrap" ${c.edges === 'wrap' ? 'selected' : ''}>сквозные</option><option value="walls" ${c.edges === 'walls' ? 'selected' : ''}>стены</option></select></label>
      </div>
      <div class="camp-set-btns">
        <button class="btn ghost" data-a="reset-cache">Сбросить кеш уровней</button>
        <button class="btn ghost" data-a="defaults">Значения по умолчанию</button>
      </div>
      <p class="muted small" data-msg></p>`;
    const msg = host.querySelector<HTMLElement>('[data-msg]')!;
    const save = () => {
      const cfg = loadCampConfig();
      const rec = cfg as unknown as Record<string, unknown>;
      host.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]').forEach((el) => {
        const k = el.dataset.k!;
        rec[k] = k === 'edges' ? el.value : Number(el.value);
      });
      host.querySelectorAll<HTMLInputElement>('[data-arr]').forEach((el) => {
        const v = el.value.split(',').map((x) => Number(x.trim())).filter((x) => Number.isFinite(x));
        if (v.length) rec[el.dataset.arr!] = v;
      });
      host.querySelectorAll<HTMLInputElement>('[data-pair]').forEach((el) => {
        const [k, idx] = el.dataset.pair!.split('.');
        const v = el.value.split(',').map((x) => Number(x.trim()));
        if (v.length === 2 && v.every(Number.isFinite)) (rec[k] as number[][])[Number(idx)] = v;
      });
      saveCampConfig(cfg);
      msg.textContent = 'Сохранено.';
    };
    host.querySelectorAll('input, select').forEach((el) => el.addEventListener('change', save));
    host.querySelector('[data-a="reset-cache"]')!.addEventListener('click', () => {
      resetLevelCache();
      msg.textContent = 'Кеш уровней сброшен — раскладки найдутся заново при запуске уровня.';
    });
    host.querySelector('[data-a="defaults"]')!.addEventListener('click', () => {
      saveCampConfig({ ...CAMP_DEFAULTS, density: CAMP_DEFAULTS.density.map((d) => [...d] as [number, number]), tick: CAMP_DEFAULTS.tick.map((d) => [...d] as [number, number]), sizeFrom: [...CAMP_DEFAULTS.sizeFrom] });
      resetLevelCache();
      this.mountGen(host);
    });
  }
}

/** Короткое описание целей следующего уровня для главного экрана. */
function buildGoalPreview(n: number, mode: CampMode): string {
  try {
    const lv = buildLevel(n, undefined, mode);
    return lv.goals.map((g) => (g.type === 'clear' ? 'расчистка' : g.type === 'defuse' ? `сапёр ×${g.n}` : g.type === 'exit' ? 'выход' : `сокровища ×${g.n}`)).join(' + ') + ` · ${lv.biome.name}`;
  } catch {
    return '';
  }
}
