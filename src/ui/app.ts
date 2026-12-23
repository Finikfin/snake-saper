import { config } from '../config';
import { haptic } from './haptic';
import { sound } from '../audio/audio';
import { chebyshev, closedSafeCount, isSolid, neighbors8 } from '../core/board';
import { Game, type GameOptions } from '../core/game';
import { SPECIAL_TEXT, type LevelDef } from '../core/level';
import { extendTrail } from '../core/trail';
import type { EventKind, Face, GameEvent, Goal, ModeId } from '../core/types';
import { Input } from '../input/input';
import { LAST_TUTORIAL_ID, LEVELS, PLAYABLE_EPOCHS, WORLDS, levelsOfWorld, nextLevelOf } from '../levels/campaign';
import { api, type BoardMode, type Period } from '../net/api';
import { Renderer } from '../render/renderer';
import { drawCreature } from '../render/creatures';
import { PALETTES, SKINS, skinById, type Skin } from '../render/theme';
import {
  WORLD_BG,
  dinoTeaserScene,
  oceanBottomReef,
  oceanCoelacanth,
  oceanCoralRidge,
  oceanFarRidge,
  oceanMapBackdrop,
  oceanMapSurfaceBackdrop,
  oceanMidSpire,
  oceanReefShelf,
  oceanSideReef,
  worldArt,
} from './art';
import { TutorialDirector } from './tutorial';
import { Teach } from './teach';
import { EvoApp } from '../evo/evo-app';
import { CampApp } from '../camp/camp-app';
import { features } from '../camp/config';
import { totalStars as campStars } from '../camp/progress';
import type { ProtoVariant } from '../core/level';
import { ArcadeApp } from '../arcade/ui/arcade-app';
import { loadLevel } from '../arcade/ui/epoch-path';
import { arcadeIntroSeen, isLegacy, launchPlan, markArcadeIntroSeen, setLegacy, type LaunchPlan } from '../arcade/ui/launch';
import { markIntroSeen, playIntro } from '../evo/intro';
import { modesHtml, todayKey } from '../arcade/ui/modes-window';
import { loadMeta } from '../arcade/sim/meta';
import { arenaRules, seedFor, type ArenaModeId } from '../arcade/sim/rules';
import '../arcade/ui/modes.css';
import '../arcade/ui/world-bg';
import { PROTO_LEVELS, VARIANTS, protoDef } from '../proto/levels';
import { ProtoScreen } from '../proto/proto-ui';
import { addAttempt, levelOpen as protoLevelOpen, markPassed, protoSettings, rateSession, type ProtoResult } from '../proto/stats';
import { newTutView } from '../render/oceanfx';
import { DINO_PALETTE, EPOCH_SKINS, LANG, OCEAN_PALETTE } from '../render/theme';
import { OCEAN_EVENTS } from '../core/types';
import { storage, type RecordTable, type Settings } from '../storage/storage';
import { continueLevel, levelOpen, passed, skinOpen, starsNeeded, totalStars, worldOpen, worldPassed, worldStars } from './progress';

type Screen = 'home' | 'howto' | 'settings' | 'game' | 'evo' | 'proto' | 'camp' | 'arcade';
type Tab = 'campaign' | 'modes' | 'rating' | 'profile' | 'evo';

const EVENT_INFO: Record<EventKind, { name: string; kind: 'debuff' | 'buff' | 'none' | 'mixed'; desc: string; icon?: string }> = {
  meteor: { name: 'Метеоритный дождь', kind: 'debuff', desc: 'Уводите хвост и голову из-под красных колец' },
  quake: { name: 'Землетрясение', kind: 'debuff', desc: 'Мины в закрытой зоне перемешаются' },
  reverse: { name: 'Разворот', kind: 'mixed', desc: 'Хвост станет головой — заранее уведите его в безопасную сторону' },
  slow: { name: 'Замедление', kind: 'buff', desc: 'Догоните синий фрукт — 8 секунд можно подумать' },
  xray: { name: 'Рентген', kind: 'buff', desc: 'Мины рядом с головой видны' },
  shield: { name: 'Щит', kind: 'buff', desc: 'Спасёт от одной мины или метеорита' },
  fog: { name: 'Туман', kind: 'debuff', desc: 'Цифры скрыты — едем по памяти' },
  mole: { name: 'Крот', kind: 'debuff', desc: 'Одна мина переползёт на соседнюю клетку' },
  none: { name: 'Пронесло', kind: 'none', desc: 'Ничего не происходит' },
  star: { name: 'Падающая звезда', kind: 'buff', desc: 'Вскроет квадрат 3×3, мины — без укорачивания', icon: '★' },
  eclipse: { name: 'Затмение', kind: 'debuff', desc: '6 секунд видно только поле рядом с головой', icon: '◐' },
  liars: { name: 'Лжецы', kind: 'debuff', desc: 'Три цифры с трещиной врут на единицу', icon: '⚡' },
  // Океан (16.5): строка внизу — название и что делать, не больше 4 слов; облачко при знакомстве.
  bubble: { name: 'Пузырь', kind: 'buff', desc: 'Пузырь-щит на голове', icon: '◯' },
  fry: { name: 'Мальки', kind: 'buff', desc: 'Поверни к песку', icon: '❂' },
  pilot: { name: 'Рыба-лоцман', kind: 'buff', desc: 'Плыви за ней', icon: '➶' },
  eel: { name: 'Электрический угорь', kind: 'debuff', desc: 'Уйди с линии', icon: 'ϟ' },
  puff: { name: 'Фуги раздуваются', kind: 'debuff', desc: 'Держись от игл', icon: '✹' },
  tentacle: { name: 'Щупальце', kind: 'debuff', desc: 'Уведи хвост с полосы', icon: '〰' },
};

/** Облачко над объектом при первом знакомстве с событием (16.5), в цвете смысла. */
export const INTRO_TEXT: Partial<Record<EventKind, string>> = {
  bubble: 'Пузырь-щит',
  fry: 'Мальки копают',
  pilot: 'Плыви за ней',
  eel: 'Угорь! Уйди с линии',
  puff: 'Фуги проснулись',
  tentacle: 'Щупальце!',
};

const PIPS: number[][] = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];

const DEATH_TEXT = {
  mine: 'Наехали на мину',
  wall: 'Врезались в стену',
  self: 'Укусили себя',
  meteor: 'Метеорит попал в голову',
  eel: 'Разряд угря',
  spikes: 'Укололись об иглы фуги',
  tentacle: 'Щупальце',
};

const elCache = new Map<string, HTMLElement>();
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  let el = elCache.get(id);
  if (!el || !el.isConnected) {
    el = document.getElementById(id)!;
    elCache.set(id, el);
  }
  return el as T;
};
const fmtTime = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
// Один форматтер на всё приложение: toLocaleString в каждом кадре создавал его заново и тормозил.
const NUM = new Intl.NumberFormat('ru-RU');
const fmtNum = (n: number) => NUM.format(n);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function goalText(g: Goal): string {
  switch (g.type) {
    case 'clear':
      return 'Расчистка: открыть все безопасные клетки';
    case 'defuse':
      return `Сапёр: обезвредить ${g.count} мин окружением`;
    case 'exit':
      return 'Выход: доехать головой до золотой двери';
    case 'survive':
      return `Выживание: продержаться ${g.count} с (кубик вдвое чаще)`;
    case 'waypoints':
      return 'Собрать все огоньки';
  }
}

/** Тексты полосы обучения: что сделать в этом уроке — коротко и конкретно. */
const TUT_STEPS: Record<string, { title: string; text: string }> = {
  t1: { title: '🎯 Собери 4 огонька ✦', text: 'Свайп или стрелки — поворот. Край поля сквозной: уехал вправо — выедешь слева.' },
  t2: { title: '🎯 Открой все клетки без мин', text: 'Голова открывает клетки. Цифра — сколько мин в 8 клетках вокруг. Головой на мину не наезжай.' },
  t3: { title: '🎯 Обведи мину телом', text: 'Займи телом все подсвеченные клетки вокруг мины — кольцо замкнётся, и мина обезврежена.' },
};

/** Запуск игры. */
interface StartSpec {
  mode: ModeId;
  /** Прототип ядра: вариант и номер микроуровня. */
  proto?: { variant: ProtoVariant; level: number };
  def?: LevelDef;
  endless?: boolean;
  startLevel?: number;
  dailyKey?: string;
}

interface MapNode {
  id: string;
  def?: LevelDef;
  x: number;
  y: number;
  /** Длина пути от начала до узла, px. */
  s: number;
  world: number;
}

export class App {
  private screen: Screen = 'home';
  private tab: Tab = 'campaign';
  private settings: Settings = storage.loadSettings();
  private game: Game | null = null;
  private spec: StartSpec | null = null;
  private renderer: Renderer;
  private input: Input;
  private canvas = $<HTMLCanvasElement>('field');
  private lastFrame = performance.now();
  private zenSize = 10;
  private pendingTimer = 0;
  private shownFaceNum = 0;
  private faceShownAt = -1e9;
  private lastFace: EventKind | null = null;
  private rollPipsAt = 0;
  private boardSizeShown = 0;
  private debug = import.meta.env.DEV || /[?&]debug/.test(location.search);
  /** Обучение 16.8 (режиссёр сцен), если идёт. */
  private tut: TutorialDirector | null = null;
  private teach: Teach | null = null;
  /** Знакомство с событием: до этого момента игра идёт в 5 раз медленнее (16.5). */
  private introSlowUntil = 0;
  private lastInputAt = 0;
  /** Автостарт уровня после отсчёта, мс performance.now(); 0 — выключен. */
  private autoStartAt = 0;
  private hintCell = -1;
  private hintAt = 0;
  private rateMode: BoardMode = 'daily';
  private ratePeriod: Period = 'day';

  // Карта.
  private nodes: MapNode[] = [];
  private snakeS = 0;
  private snakeTarget = 0;
  private selectedId = '';

  constructor() {
    this.renderer = new Renderer(this.canvas);
    this.input = new Input(this.canvas, {
      dir: (d) => {
        if (this.screen !== 'game' || !this.game) return;
        if (this.tut?.tap(performance.now())) return;
        if (this.tut && this.tut.speed(performance.now()) === 0) return;
        this.lastInputAt = performance.now();
        if (this.protoRun && (this.game.state === 'playing' || this.game.state === 'ready')) this.protoRun.swipes++;
        const wasReady = this.game.state === 'ready';
        this.game.input(d);
        if (wasReady && this.game.state === 'playing') this.onStarted();
      },
      pause: () => this.togglePause(),
      restart: () => {
        if (this.screen === 'game') this.restart();
      },
      trailStart: (px, py) => {
        const g = this.game;
        if (!g || this.screen !== 'game' || (g.state !== 'playing' && g.state !== 'ready')) return;
        this.lastInputAt = performance.now();
        const cell = this.renderer.cellAt(px, py);
        const end = g.trail.length ? g.trail[g.trail.length - 1] : g.snake.head;
        if (!cell || Math.max(Math.abs(cell.x - end.x), Math.abs(cell.y - end.y)) > 1) g.clearTrail();
        if (g.state === 'ready') {
          g.begin();
          this.onStarted();
        }
      },
      trailMove: (px, py) => {
        const g = this.game;
        if (!g || this.screen !== 'game' || g.state !== 'playing') return;
        this.lastInputAt = performance.now();
        const cell = this.renderer.cellAt(px, py, true);
        if (cell) extendTrail(g.trail, g.snake.head, g.snake.segs[1], cell, g.board.size);
      },
      trailTap: () => {
        if (this.game && this.game.trail.length) {
          this.game.clearTrail();
          sound.click();
        }
      },
      flagAt: (px, py) => {
        if (!this.game || this.screen !== 'game') return;
        if (this.tut?.tap(performance.now())) return;
        const cell = this.renderer.cellAt(px, py);
        if (cell && this.game.toggleFlag(cell.x, cell.y)) sound.click();
      },
      debug: (n) => {
        const g = this.game;
        if (!g || this.screen !== 'game' || !g.dice) return;
        if (g.state !== 'playing' && g.state !== 'ready') return;
        const faces = g.def?.ocean ? (OCEAN_EVENTS as EventKind[]) : g.dice.setup.faces;
        const ev: EventKind = n >= 1 && n <= 6 ? faces[n - 1] : n === 7 ? 'star' : n === 8 ? 'eclipse' : n === 9 ? 'liars' : 'reverse';
        if (g.state === 'ready') this.onStarted();
        g.debugFace(ev);
        this.shownFaceNum = n >= 1 && n <= 6 ? n : 0;
      },
      anyKey: () => sound.unlock(),
    });
    this.input.debugEnabled = this.debug;
    this.setupProfile();
    this.bindNav();
    this.mountArcadeButton();
    this.bindSettings();
    this.bindGameUi();
    this.bindRating();
    this.buildCube();
    this.applySettings();
    window.addEventListener('resize', () => {
      this.layout();
      if (this.screen === 'home' && this.tab === 'campaign') this.campApp().renderHub($('camp-hub'));
    });
    window.addEventListener('blur', () => this.autoPause());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.autoPause();
    });
    window.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('pointerdown', () => sound.unlock());
    void api.ping();

    // Первый запуск: выбор — пройти обучение или сразу играть.
    this.show('home');
    // T-225: новый игрок сразу в «Первую минуту», вернувшийся — на экран «Играть»; старый режим — из настроек.
    const plan = launchPlan();
    if (plan !== 'legacy') void this.launchArcade(plan);
    $('welcome-tutorial').addEventListener('click', () => {
      sound.unlock();
      $('welcome-modal').classList.remove('show');
      this.startGame({ mode: 'campaign', def: LEVELS[0] });
    });
    $('welcome-skip').addEventListener('click', () => {
      $('welcome-modal').classList.remove('show');
      storage.saveProfile({ ...storage.profile(), tutorialSeen: true });
      this.show('home');
    });
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---------------- экраны и вкладки ----------------

  private show(screen: Screen): void {
    this.screen = screen;
    document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('active', el.id === 'screen-' + screen));
    if (screen === 'home') {
      this.refreshHome();
      if (this.tab === 'campaign') this.campApp().renderHub($('camp-hub'));
      if (features.oldMap) requestAnimationFrame(() => this.buildMap());
    }
    if (screen === 'settings') {
      if (this.debug) this.campApp().mountSettings($('camp-settings'));
      else $('camp-settings').innerHTML = '';
    }
    if (screen === 'game') requestAnimationFrame(() => this.layout());
  }

  private evo: EvoApp | null = null;
  /** Кампания «Эволюция по уровням» (вместо карты уровней). */
  private camp: CampApp | null = null;

  private campApp(): CampApp {
    if (!this.camp)
      this.camp = new CampApp($('screen-camp'), {
        showGame: () => this.show('camp'),
        toHome: () => {
          this.show('home');
          this.setTab('campaign');
        },
      });
    return this.camp;
  }
  private arcade: ArcadeApp | null = null;

  /** Первый запуск: мультик приземления метеорита (можно пропустить), потом обучение или «Играть». */
  private async launchArcade(plan: LaunchPlan): Promise<void> {
    if (!arcadeIntroSeen()) {
      await playIntro($('app'));
      markArcadeIntroSeen();
      markIntroSeen();
    }
    if (plan === 'tutorial') this.arcadeApp().playTutorial();
    else this.arcadeApp().home();
  }

  /** Аркада (прототип): свой экран создаётся при первом запуске. */
  private arcadeApp(): ArcadeApp {
    if (!this.arcade) {
      let el = document.getElementById('screen-arcade');
      if (!el) {
        el = document.createElement('section');
        el.id = 'screen-arcade';
        el.className = 'screen arcade-screen';
        $('screen-camp').after(el);
      }
      this.arcade = new ArcadeApp(el, {
        showGame: () => this.show('arcade'),
        toHome: () => {
          this.show('home');
          this.setTab('campaign');
        },
      });
    }
    return this.arcade;
  }

  /** Кнопка «Аркада (прототип)» на главной (вкладка «Кампания»), вне перерисовки хаба. */
  private mountArcadeButton(): void {
    if (document.getElementById('arcade-menu-btn')) return;
    const b = document.createElement('button');
    b.id = 'arcade-menu-btn';
    b.className = 'btn btn-primary arc-menu-btn';
    b.textContent = 'Играть';
    b.addEventListener('click', () => {
      sound.unlock();
      this.arcadeApp().home();
    });
    $('camp-hub').after(b);
  }

  private protoUi: ProtoScreen | null = null;
  /** Сессия прототипа: заход на уровень до победы или 3-й смерти. */
  private protoRun: { variant: ProtoVariant; level: number; session: string; deaths: number; swipes: number; totalMs: number; totalDug: number; won: boolean } | null = null;

  /** Раздел «Прототипы ядра». */
  private openProto(): void {
    if (!this.protoUi)
      this.protoUi = new ProtoScreen($('screen-proto'), {
        play: (v, n) => {
          sound.unlock();
          this.startProto(v, n, true);
        },
        back: () => {
          this.show('home');
          this.setTab('modes');
        },
      });
    this.protoRun = null;
    this.protoUi.open();
    this.show('proto');
  }

  /** Запуск микроуровня прототипа; fresh — новая сессия (счётчик смертей с нуля). */
  private startProto(v: ProtoVariant, n: number, fresh: boolean): void {
    const l = PROTO_LEVELS.find((x) => x.n === n);
    if (!l) return;
    const set = protoSettings();
    if (fresh || !this.protoRun)
      this.protoRun = { variant: v, level: n, session: `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`, deaths: 0, swipes: 0, totalMs: 0, totalDug: 0, won: false };
    this.startGame({ mode: 'campaign', def: protoDef(v, l, { hunger: set.hunger, sense: set.sense }), proto: { variant: v, level: n } });
  }

  /** Попытка прототипа закончилась: запись в статистику. */
  private protoRecord(g: Game, result: ProtoResult): void {
    const r = this.protoRun;
    if (!r) return;
    r.totalMs += g.levelElapsedMs;
    r.totalDug += g.dug;
    addAttempt({
      session: r.session, variant: r.variant, level: r.level, at: Date.now(), timeMs: Math.round(g.levelElapsedMs), result, dug: g.dug, swipes: r.swipes,
      ...(r.variant === 'A' ? { stallMs: Math.round(g.stallMs) } : {}),
    });
    r.swipes = 0;
  }

  /** Строка цели прототипа сверху: вариант, уровень, цель со счётчиком, попытка. */
  private protoGoalText(g: Game): string {
    const r = this.protoRun;
    const l = r && PROTO_LEVELS.find((x) => x.n === r.level);
    if (!r || !l) return '';
    let cnt = '';
    if (g.goal.type === 'clear') cnt = `осталось ${closedSafeCount(g.board)}`;
    else if (g.goal.type === 'defuse') cnt = `${Math.min(g.defusedThisLevel, g.goal.count ?? 1)}/${g.goal.count ?? 1}`;
    else if (g.goal.type === 'exit') cnt = 'выход в углу';
    return `${l.goalText} — ${cnt} · попытка ${Math.min(3, r.deaths + 1)}/3`;
  }

  /** Итог сессии прототипа: время, смерти, раскопано, опрос 1–5, «Дальше» и «Ещё раз». */
  private showProtoSummary(won: boolean): void {
    const r = this.protoRun;
    if (!r) return;
    const l = PROTO_LEVELS.find((x) => x.n === r.level)!;
    const vt = VARIANTS.find((x) => x.id === r.variant)!.title;
    $('level-title').textContent = won ? `${l.name} — пройдено` : `${l.name} — три попытки`;
    $('result-stars').innerHTML = `<div class="proto-sum-sub">${vt} · уровень ${l.n}</div>`;
    $('level-stats').innerHTML = `
      <dt>Время</dt><dd>${fmtTime(r.totalMs)}</dd>
      <dt>Смерти</dt><dd>${r.deaths}</dd>
      <dt>Раскопано клеток</dt><dd>${r.totalDug}</dd>`;
    const ask = (key: 'fun' | 'clear', q: string) =>
      `<div class="proto-q" data-q="${key}"><span>${q}</span><div class="proto-rate">${[1, 2, 3, 4, 5].map((k) => `<button data-v="${k}">${k}</button>`).join('')}</div></div>`;
    $('level-net').innerHTML = ask('fun', 'Было интересно?') + ask('clear', 'Было понятно, что делать?');
    $('level-net').querySelectorAll<HTMLElement>('.proto-q').forEach((row) =>
      row.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
        b.addEventListener('click', () => {
          rateSession(r.session, row.dataset.q as 'fun' | 'clear', Number(b.dataset.v));
          row.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        }),
      ),
    );
    const btns = $('level-btns');
    btns.innerHTML = '<button class="btn btn-primary" data-act="pnext">Дальше</button><button class="btn" data-act="pagain">Ещё раз</button>';
    btns.querySelector('[data-act="pnext"]')!.addEventListener('click', () => {
      $('level-net').innerHTML = '';
      const next = r.level + 1;
      if (next <= PROTO_LEVELS.length && protoLevelOpen(r.variant, next)) this.startProto(r.variant, next, true);
      else this.toMenu();
    });
    btns.querySelector('[data-act="pagain"]')!.addEventListener('click', () => {
      $('level-net').innerHTML = '';
      this.startProto(r.variant, r.level, true);
    });
    $('level-overlay').classList.add('show');
  }

  /** Режим «Эволюция» — отдельный экран со своим циклом. */
  private openEvo(): void {
    if (!this.evo) this.evo = new EvoApp($('screen-evo'), () => this.show('home'));
    this.show('evo');
    this.evo.open();
  }

  private setTab(tab: Tab): void {
    if (tab === 'evo') {
      sound.unlock();
      this.openEvo();
      return;
    }
    this.tab = tab;
    if (tab !== 'rating') $('nick-modal').classList.remove('show');
    document.getElementById('camp-pop')?.classList.remove('show');
    document.querySelectorAll<HTMLElement>('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + tab));
    if (tab === 'campaign') this.campApp().renderHub($('camp-hub'));
    if (tab === 'modes') this.renderModes();
    if (tab === 'rating') {
      if (!storage.profile().nick) this.askNick();
      void this.renderRating();
    }
    if (tab === 'profile') this.renderProfile();
  }

  private bindNav(): void {
    document.querySelectorAll<HTMLElement>('[data-go]').forEach((b) =>
      b.addEventListener('click', () => {
        sound.unlock();
        this.show(b.dataset.go as Screen);
      }),
    );
    document.querySelectorAll<HTMLElement>('#tabbar button').forEach((b) => b.addEventListener('click', () => this.setTab(b.dataset.tab as Tab)));
    $('continue-btn').addEventListener('click', () => {
      sound.unlock();
      const def = continueLevel();
      this.selectNode(def.id, false);
      this.startGame({ mode: 'campaign', def });
    });
    $('card-close').addEventListener('click', () => $('level-card').classList.remove('show'));
    $('level-card').addEventListener('click', (e) => {
      if (e.target === $('level-card')) $('level-card').classList.remove('show');
    });
    $('nick-btn').addEventListener('click', () => this.setTab('profile'));
    $('replay-tutorial').addEventListener('click', () => this.startGame({ mode: 'campaign', def: LEVELS[0] }));
    // Отладка/скриншоты: ?debug&level=e1-2 — сразу открыть уровень.
    const want = this.debug ? new URLSearchParams(location.search).get('level') : null;
    const wantDef = want ? LEVELS.find((l) => l.id === want) : undefined;
    if (wantDef) window.setTimeout(() => this.startGame({ mode: 'campaign', def: wantDef }), 400);
    if (this.debug && /[?&]evo/.test(location.search) && features.evoEndless) window.setTimeout(() => this.openEvo(), 400);
    const campAt = this.debug ? new URLSearchParams(location.search).get('camp') : null;
    if (campAt) window.setTimeout(() => this.campApp().play(Number(campAt) || undefined, new URLSearchParams(location.search).has('classic') ? 'camp' : 'alt'), 400);
    // Бесконечный режим «Эволюция» убран из меню (код за флагом features.evoEndless).
    const evoTab = document.querySelector<HTMLElement>('#tabbar [data-tab="evo"]');
    if (evoTab && !features.evoEndless) evoTab.style.display = 'none';
  }

  private refreshHome(): void {
    const starsNow = campStars();
    $('star-total').textContent = String(starsNow);
    ($('star-total').parentElement as HTMLElement).hidden = starsNow === 0;
    const nick = storage.profile().nick || 'Игрок';
    $('nick-label').textContent = nick;
    $('avatar').textContent = nick.slice(0, 1).toUpperCase();
    if (this.tab === 'modes') this.renderModes();
    if (this.tab === 'profile') this.renderProfile();
  }

  // ---------------- профиль и ник ----------------

  private setupProfile(): void {
    const p = storage.profile();
    if (!p.nick) {
      const tg = (window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { first_name?: string } } } } }).Telegram?.WebApp;
      const name = tg?.initDataUnsafe?.user?.first_name;
      if (name) storage.saveProfile({ ...p, nick: name.slice(0, 16) });
    }
    const inp = $<HTMLInputElement>('nick-input');
    inp.value = storage.profile().nick;
    inp.addEventListener('change', () => {
      const v = inp.value.trim().slice(0, 16);
      storage.saveProfile({ ...storage.profile(), nick: v });
      this.refreshHome();
    });
    const closeNick = (): void => $('nick-modal').classList.remove('show');
    $('nick-later').addEventListener('click', closeNick);
    $('nick-modal').addEventListener('click', (e) => {
      if (e.target === $('nick-modal')) closeNick();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && $('nick-modal').classList.contains('show')) closeNick();
    });
    $('nick-save').addEventListener('click', () => {
      const v = $<HTMLInputElement>('nick-modal-input').value.trim().slice(0, 16);
      if (!v) return;
      storage.saveProfile({ ...storage.profile(), nick: v });
      $('nick-modal').classList.remove('show');
      $<HTMLInputElement>('nick-input').value = v;
      this.refreshHome();
      void this.renderRating();
    });
  }

  private askNick(): void {
    $<HTMLInputElement>('nick-modal-input').value = '';
    $('nick-modal').classList.add('show');
    setTimeout(() => $('nick-modal-input').focus(), 50);
  }

  private renderProfile(): void {
    const box = $('skins');
    box.innerHTML = '';
    // Коллекция (16.6): «Скин эпохи» и сетка по эпохам; закрытые — силуэтом и строкой, как получить.
    const auto = document.createElement('button');
    auto.className = 'skin auto' + (this.settings.skin === 'auto' || !this.isEpochSkin(this.settings.skin) ? ' on' : '');
    auto.innerHTML = 'Скин эпохи';
    auto.addEventListener('click', () => {
      this.settings.skin = 'auto';
      storage.saveSettings(this.settings);
      this.renderProfile();
    });
    box.appendChild(auto);
    for (let ep = 1; ep <= 2; ep++) {
      const h = document.createElement('div');
      h.className = 'epoch-head';
      h.textContent = `Эпоха ${ep} · ${WORLDS[ep]?.name ?? ''}`;
      box.appendChild(h);
      for (const s of EPOCH_SKINS.filter((k) => k.epoch === ep)) {
        const open = this.epochSkinOpen(s.id);
        const b = document.createElement('button');
        b.className = 'skin' + (this.settings.skin === s.id ? ' on' : '') + (open ? '' : ' locked');
        const cv = document.createElement('canvas');
        cv.width = 160;
        cv.height = 60;
        this.drawSkinPreview(cv, open ? s : { ...s, body: '#1E242C', head: '#29303A' });
        b.appendChild(cv);
        const label = document.createElement('span');
        label.innerHTML = open ? s.name : `${s.name}<small>${s.how ?? ''}</small>`;
        b.appendChild(label);
        if (open) {
          b.addEventListener('click', () => {
            this.settings.skin = s.id;
            storage.saveSettings(this.settings);
            this.renderProfile();
          });
        }
        box.appendChild(b);
      }
    }
    const st = storage.stats();
    $('profile-stats').innerHTML = `
      <dt>Звёзды кампании</dt><dd>${totalStars()} / ${LEVELS.filter((l) => l.world > 0).length * 3}</dd>
      <dt>Пройдено уровней</dt><dd>${st.levels}</dd>
      <dt>Обезврежено мин</dt><dd>${st.mines}</dd>
      <dt>Лучшее комбо</dt><dd>×${st.bestCombo.toFixed(1)}</dd>
      <dt>Лучший марафон</dt><dd>${fmtNum(st.bestMarathon)}</dd>
      <dt>Забегов</dt><dd>${st.runs}</dd>`;
  }

  private drawSkinPreview(cv: HTMLCanvasElement, s: Skin): void {
    const ctx = cv.getContext('2d')!;
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (s.shape === 'catfish') {
      const locked = s.body === '#1E242C';
      const c = 32;
      const pts = [
        { x: 118, y: 31 },
        { x: 88, y: 34 },
        { x: 56, y: 26 },
        { x: 24, y: 33 },
      ];
      drawCreature({
        ctx,
        variant: s.variant ?? 'catboss',
        chunks: [pts],
        hx: pts[0].x,
        hy: pts[0].y,
        headAng: -0.06,
        c,
        emotion: 'normal',
        now: 0,
        reduceMotion: true,
        blink: false,
        silhouette: locked,
        staticWave: true,
      });
      return;
    }
    ctx.lineCap = 'round';
    ctx.strokeStyle = s.body;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(18, 38);
    ctx.quadraticCurveTo(60, 8, 100, 30);
    ctx.quadraticCurveTo(120, 42, 134, 30);
    ctx.stroke();
    ctx.fillStyle = s.head;
    ctx.beginPath();
    ctx.arc(138, 28, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F1A14';
    ctx.beginPath();
    ctx.arc(144, 22, 3.5, 0, Math.PI * 2);
    ctx.arc(144, 34, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---------------- карта миров ----------------

  /** Палитра эпохи на карте: обучение и океан — вода, динозавры — джунгли на закате. */
  private mapPal(w: number) {
    return w <= 1 ? OCEAN_PALETTE : DINO_PALETTE;
  }

  /** Набор картинок и дорог карты: океан — подводный, динозавры — вулкан и лава. */
  private mapArt(w: number): number {
    return w <= 1 ? 4 : 6;
  }

  /**
   * Карта сверху вниз: обучение, миры 1–5, бесконечный режим. Каждый мир — карточка
   * в своей палитре, уровни в ней — ровной змейкой по 3 в ряд, ряды соединены плавной дугой.
   */
  private buildMap(): void {
    const map = $('map');
    const W = map.clientWidth || Math.min(520, window.innerWidth);
    // Цельная карта: миры — сплошные полосы во всю ширину, соседние перетекают друг в друга,
    // а уровни стоят на одной змеящейся дороге.
    const stepY = W < 400 ? 86 : 92;
    const head = 108;
    const blend = 120;
    const cur = continueLevel().id;
    const nodes: MapNode[] = [];
    let html = '';
    let y = 0;
    let n = 0;
    const last = WORLDS.length - 1;
    for (let w = 0; w <= last; w++) {
      const levels = levelsOfWorld(w);
      // Эпоха без уровней — закрытый силуэт с призом (16.7).
      const teaser = w >= PLAYABLE_EPOCHS;
      if (!teaser && !levels.length) continue;
      const h = teaser ? 300 : head + levels.length * stepY + 130;
      const pal = this.mapPal(w);
      const art = this.mapArt(w);
      const open = !teaser && worldOpen(w);
      const title = `<span class="ws-name">${w === 0 ? 'Обучение' : WORLDS[w].name}</span>`;
      const prize = teaser ? EPOCH_SKINS.find((k) => k.epoch === w && k.source === 'epoch') : undefined;
      const badge = teaser
        ? `<div class="ws-meta ws-locked"><span class="ws-star">★</span> 12${prize ? `<span class="ws-sep">·</span><span>Приз: «${prize.name}»</span>` : ''}</div>`
        : !open ? `<div class="ws-meta ws-locked">Нужно ещё ${starsNeeded(w)} <span class="ws-star">★</span></div>` : w > 0 ? `<div class="ws-meta"><span class="ws-star">★</span> ${worldStars(w)} / ${levels.length * 3}</div>` : '';
      // Плавная змейка дороги: синус по номеру узла через всю карту.
      const prevNode = nodes[nodes.length - 1];
      levels.forEach((def) => {
        const x = W * (0.5 + 0.3 * Math.sin(n * 0.95 + 0.6));
        nodes.push({ id: def.id, def, x, y: y + head + (def.index - 1) * stepY + stepY / 2, s: 0, world: w });
        n++;
      });
      const nextX = W * (0.5 + 0.3 * Math.sin(n * 0.95 + 0.6));
      const road = [...(prevNode ? [prevNode] : []), ...nodes.slice(nodes.length - levels.length), { x: nextX, y: y + h + head }];
      // Полоса выходит за свои границы на blend и затухает — так миры смешиваются.
      const top = y - (w ? blend / 2 : 0);
      const bh = h + (w ? blend / 2 : 0) + (w < last ? blend / 2 : 0);
      const bg = w === 0
        ? 'radial-gradient(85% 65% at 50% 0%, rgba(160, 228, 246, 0.34), rgba(68, 158, 192, 0.14) 52%, transparent 82%), linear-gradient(180deg, #1E5E7C 0%, #154B68 62%, #0E3852 100%)'
        : w === 1
          ? 'radial-gradient(96% 24% at 50% 0%, rgba(136, 214, 236, 0.30), rgba(46, 128, 162, 0.15) 48%, transparent 80%), radial-gradient(88% 22% at 50% 24%, rgba(52, 132, 166, 0.14), transparent 74%), linear-gradient(180deg, #17506D 0%, #113D58 20%, #0C2F47 42%, #092438 66%, #071C2E 85%, #051624 100%)'
          : w === 2
            ? 'linear-gradient(180deg, #051624 0%, #121721 26%, #281917 55%, #1A0F0C 82%, #0E0807 100%)'
            : WORLD_BG[art];
      const scene = w <= 1
        ? this.oceanMapScene(w === 0)
        : w === 2
          ? `<div class="isl-deco isl-map-teaser">${dinoTeaserScene()}</div>`
          : `${this.islandDeco(art, W, bh)}${this.placeArt(art, W, top, bh, w ? blend : 0, w < last ? blend : 0, head, road)}`;
      const cls = `island isl-w${art}${w <= 1 ? ' isl-map-ocean' : ''}${w === 0 ? ' isl-map-surface' : ''}${open ? '' : ' locked'}${teaser ? ' teaser' : ''}`;
      html += `<div class="${cls}" style="top:${top}px;height:${bh}px;--glow:${pal.light};--fade-top:${w ? blend : 0}px;--fade-bottom:${w < last ? blend : 0}px;background:${bg}">${scene}</div>`;
      html += `<div class="world-sign${teaser ? ' teaser' : ''}" style="top:${y + 20}px;color:${pal.light}">${title}${badge}</div>`;
      y += h;
    }
    // Закрытая эпоха — последняя остановка на карте: силуэт и скин-приз.
    nodes.push({ id: 'endless', x: W / 2, y: y - 150, s: 0, world: last });
    const total = y + 40;
    map.style.height = total + 'px';

    // Дорога: гладкая кривая через все узлы (касательные по соседям — Catmull-Rom → Безье).
    const P = nodes.map((q) => [q.x, q.y] as [number, number]);
    let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
    const byWorld: string[] = Array(WORLDS.length).fill('');
    for (let k = 0; k < P.length - 1; k++) {
      const p0 = P[Math.max(0, k - 1)];
      const p1 = P[k];
      const p2 = P[k + 1];
      const p3 = P[Math.min(P.length - 1, k + 2)];
      const c1x = p1[0] + (p2[0] - p0[0]) / 6;
      const c1y = p1[1] + (p2[1] - p0[1]) / 6;
      const c2x = p2[0] - (p3[0] - p1[0]) / 6;
      const c2y = p2[1] - (p3[1] - p1[1]) / 6;
      const seg = ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
      d += seg;
      byWorld[nodes[k + 1].world] += `M${p1[0].toFixed(1)},${p1[1].toFixed(1)}` + seg;
    }
    html += `<svg class="path" viewBox="0 0 ${W} ${total}" width="${W}" height="${total}">${byWorld.map((wd, w) => (wd ? this.roadStyle(this.mapArt(w), wd) : '')).join('')}<path id="map-path" d="${d}" fill="none" stroke="none"/></svg>`;
    html += `<svg class="map-snake" viewBox="0 0 ${W} ${total}" width="${W}" height="${total}"><path id="ms-body" fill="none" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><circle id="ms-head" r="9"/></svg>`;

    for (const nd of nodes) {
      if (nd.id === 'endless') {
        html += `<button class="node boss locked silhouette" data-node="endless" style="left:${nd.x}px;top:${nd.y}px;--node-c:${this.mapPal(nd.world).light}">${WORLDS[nd.world].icon}<span class="stars">скоро</span></button>`;
        continue;
      }
      const def = nd.def!;
      const open = levelOpen(def);
      const best = storage.progress()[def.id];
      const stars = best ? best.stars : [false, false, false];
      const cls = ['node', def.index === 6 ? 'boss' : '', best ? 'done' : '', !open ? 'locked' : '', def.id === cur ? 'current' : ''].join(' ');
      const label = def.world === 0 ? `О${def.index}` : String(def.index);
      const starHtml = def.world === 0 ? '' : `<span class="stars">${stars.map((on) => `<span class="${on ? 'on' : ''}">★</span>`).join('')}</span>`;
      html += `<button class="${cls}" data-node="${def.id}" style="left:${nd.x}px;top:${nd.y}px;--node-c:${this.mapPal(def.world).light}">${open ? label : '🔒'}${starHtml}</button>`;
    }
    map.innerHTML = html;

    // Длина пути до каждого узла — по реальной кривой SVG.
    const pathEl = document.getElementById('map-path') as unknown as SVGPathElement;
    this.mapPath = pathEl;
    const totalLen = pathEl.getTotalLength();
    let s = 0;
    for (const nd of nodes) {
      let best = s;
      let bd = Infinity;
      for (let L = s; L <= totalLen; L += 4) {
        const p = pathEl.getPointAtLength(L);
        const dd = Math.hypot(p.x - nd.x, p.y - nd.y);
        if (dd < bd) {
          bd = dd;
          best = L;
        }
        if (dd > bd + 40) break;
      }
      nd.s = best;
      s = best;
    }
    this.nodes = nodes;

    map.querySelectorAll<HTMLElement>('[data-node]').forEach((el) =>
      el.addEventListener('click', () => {
        sound.unlock();
        const id = el.dataset.node!;
        if (id === 'endless') return;
        const def = LEVELS.find((l) => l.id === id)!;
        if (!levelOpen(def)) return;
        this.selectNode(id, true);
        this.openCard(def);
      }),
    );
    if (!this.selectedId) this.selectedId = cur;
    const target = this.nodes.find((n) => n.id === this.selectedId) ?? this.nodes[0];
    this.snakeTarget = Math.max(0, target.s - 30);
    if (!this.snakeS || this.snakeS > totalLen) this.snakeS = Math.max(0, this.snakeTarget - 80);
    const sc = $('map-scroll');
    sc.scrollTop = target.y - sc.clientHeight * 0.45;
  }

/**
   * Объекты мира на полосе карты: по краям (дорога вьётся посередине), часть — где угодно,
   * плывущие (рыбы, черепаха) пересекают всю ширину. Под надписью мира и в зонах перехода — пусто.
   */
  private placeArt(w: number, W: number, top: number, h: number, fadeTop: number, fadeBottom: number, head: number, road: { x: number; y: number }[]): string {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const items = worldArt(w);
    // Где проходит дорога на высоте y (абсолютная координата карты).
    const roadX = (yy: number): number => {
      if (yy <= road[0].y) return road[0].x;
      for (let k = 1; k < road.length; k++) {
        if (yy <= road[k].y) {
          const t = (yy - road[k - 1].y) / Math.max(1, road[k].y - road[k - 1].y);
          return road[k - 1].x + (road[k].x - road[k - 1].x) * t;
        }
      }
      return road[road.length - 1].x;
    };
    const y0 = fadeTop * 0.5 + head + 6;
    const y1 = h - fadeBottom * 0.6 - 20;
    const still = items.filter((it) => !it.swim);
    const swim = items.filter((it) => it.swim);
    const gap = 38; // половина дороги и узла + зазор
    let html = '';
    still.forEach((it, k) => {
      const yc = y0 + ((k + 0.5) / still.length) * Math.max(60, y1 - y0);
      const rx = roadX(top + yc);
      const leftSpace = rx - gap;
      const rightSpace = W - rx - gap;
      const onLeft = leftSpace >= rightSpace;
      const space = Math.max(leftSpace, rightSpace) - 6;
      const size = Math.min(it.size, space);
      if (size < 34) return;
      const x = onLeft ? 3 + (space - size) * rnd(0.15, 0.6) : rx + gap + 3 + (space - size) * rnd(0.4, 0.85);
      html += `<div class="art-item" style="top:${(yc - size / 2).toFixed(0)}px;left:${x.toFixed(0)}px;width:${size.toFixed(0)}px;animation-delay:-${rnd(0, 4).toFixed(1)}s">${it.html}</div>`;
    });
    swim.forEach((it, k) => {
      const yc = y0 + ((k + rnd(0.2, 0.8)) / swim.length) * Math.max(60, y1 - y0);
      const dir = Math.random() < 0.5 ? 1 : -1;
      html += `<div class="swimmer${dir < 0 ? ' rev' : ''}" style="top:${(yc - it.size / 2).toFixed(0)}px;width:${it.size}px;animation-duration:${rnd(14, 26).toFixed(1)}s;animation-delay:-${rnd(0, 26).toFixed(1)}s">${it.html}</div>`;
    });
    return `<div class="isl-art">${html}</div>`;
  }

  /** Дорога мира: кладка, тропинка, дорожка микросхемы — никакой автомобильной разметки. */
  private roadStyle(w: number, d: string): string {
    const p = (stroke: string, width: number, extra = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
    switch (w) {
      case 2: // Средневековье: каменная кладка
        return p('#24180f', 28) + p('#9c866a', 21, 'stroke-dasharray="9 5" stroke-linecap="butt"') + p('#c4ad88', 6, 'stroke-dasharray="9 5" stroke-linecap="butt" opacity=".6" transform="translate(-2 -2)"');
      case 3: // Лес: земляная тропинка с камешками
        return p('rgba(40,26,12,.55)', 26) + p('#6e4a28', 18) + p('#8a6038', 10, 'opacity=".7"') + p('#c2a07a', 4, 'stroke-dasharray="1 15"');
      case 4: // Подводный: песчаная дорожка
        return p('rgba(216,195,138,.26)', 22) + p('#c9b27a', 13, 'opacity=".78"') + p('#efe2bc', 3.5, 'stroke-dasharray="0 11 0 17" opacity=".8"') + p('#fff7dc', 2.5, 'stroke-dasharray="0 23" opacity=".6"');
      case 5: // Космос: звёздный след
        return p('rgba(192,139,255,.22)', 22) + p('rgba(192,139,255,.5)', 6) + p('#ffffff', 4, 'stroke-dasharray="0 16" class="road-glow"');
      case 6: // Тизер эпохи 2: приглушённая береговая тропа, уходящая в дымку
        return p('rgba(20,12,10,.55)', 22) + p('#453126', 13, 'opacity=".65"') + p('#7d5742', 3, 'stroke-dasharray="2 12" opacity=".55"');
      default: // Цифровой и обучение: светящаяся дорожка микросхемы
        return p('rgba(59,245,201,.16)', 18) + p('#3bf5c9', 3, 'class="road-glow"') + p('#3bf5c9', 8, 'stroke-dasharray="0 26" class="road-glow"');
    }
  }

  /** Сцена карты эпох 0–1 (Alto's Odyssey underwater): свет сверху, лучи, слои рифов в дымке, латимерия, морской снег. */
  private oceanMapScene(surfaceOnly: boolean): string {
    const seed = (k: number, a: number, b: number) => a + ((Math.sin(k * 9301 + 49297) + 1) / 2) * (b - a);
    let html = '<div class="o-surface"></div>';
    html += '<div class="o-rays"><i></i><i></i><i></i><i></i><i></i></div>';
    if (surfaceOnly) {
      html += oceanMapSurfaceBackdrop();
    } else {
      html += `<div class="om-ancient">${oceanCoelacanth()}</div>`;
      html += oceanMapBackdrop();
      html += '<div class="om-calm"></div>';
    }
    const snowCount = surfaceOnly ? 8 : 26;
    for (let k = 0; k < snowCount; k++) {
      const sz = seed(k + (surfaceOnly ? 11 : 41), 1.4, 2.6);
      const left = ((k * 17.3 + seed(k + 51, 2, 13)) % 95) + 2.5;
      const top = ((k * 13.9 + seed(k + 61, 3, 11)) % 90) + 4;
      const dx = seed(k + 71, -12, 12);
      const dy = seed(k + 81, 16, 38);
      const op = seed(k + 91, 0.24, 0.54);
      const dur = seed(k + 101, 10, 18);
      const del = seed(k + 111, 0, 16);
      html += `<b class="o-snow" style="left:${left.toFixed(1)}%;top:${top.toFixed(1)}%;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;--dx:${dx.toFixed(1)}px;--dy:${dy.toFixed(1)}px;opacity:${op.toFixed(2)};animation-duration:${dur.toFixed(1)}s;animation-delay:-${del.toFixed(1)}s"></b>`;
    }
    return `<div class="isl-deco">${html}</div>`;
  }

  /** Тематическая подложка острова: лёгкие CSS/SVG-элементы, без картинок. */
  private islandDeco(w: number, W: number, h: number): string {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const iw = W * 0.9;
    let d = '';
    switch (w) {
      case 1: {
        // Падающие нули и единицы.
        for (let k = 0; k < 9; k++) {
          const col = Array.from({ length: 8 }, () => (Math.random() < 0.5 ? '0' : '1')).join('<br>');
          d += `<span class="bits" style="left:${rnd(3, 95)}%;animation-duration:${rnd(6, 12)}s;animation-delay:-${rnd(0, 12)}s;font-size:${rnd(9, 13)}px">${col}</span>`;
        }
        break;
      }
      case 2: {
        // Факелы по краям острова.
        for (let k = 0; k < 4; k++) {
          const left = k % 2 === 0 ? rnd(2, 6) : rnd(91, 95);
          d += `<span class="torch" style="left:${left}%;top:${rnd(25, 85)}%;animation-delay:-${rnd(0, 1)}s"></span>`;
        }
        break;
      }
      case 3: {
        // Ели внизу и светлячки.
        let trees = '';
        for (let x = -10; x < iw + 20; x += rnd(18, 34)) {
          const th = rnd(34, 72);
          trees += `<polygon points="${x},${h} ${x + th * 0.32},${h - th} ${x + th * 0.64},${h}" />`;
        }
        d += `<svg class="trees" viewBox="0 0 ${iw} ${h}" preserveAspectRatio="none">${trees}</svg>`;
        for (let k = 0; k < 14; k++) {
          d += `<span class="ffly" style="left:${rnd(3, 97)}%;top:${rnd(15, 85)}%;animation-duration:${rnd(6, 11)}s,${rnd(1.5, 3)}s;animation-delay:-${rnd(0, 10)}s,-${rnd(0, 3)}s;--dx:${rnd(-40, 40)}px;--dy:${rnd(-30, 30)}px"></span>`;
        }
        break;
      }
      case 4: {
        // Волны, водоросли, пузырьки.
        d += `<div class="waves"></div>`;
        for (let k = 0; k < 10; k++) {
          d += `<span class="kelp" style="left:${rnd(1, 97)}%;height:${rnd(30, 70)}px;animation-duration:${rnd(3, 5)}s;animation-delay:-${rnd(0, 4)}s"></span>`;
        }
        for (let k = 0; k < 10; k++) {
          d += `<span class="bub" style="left:${rnd(3, 97)}%;width:${rnd(4, 8)}px;height:${rnd(4, 8)}px;animation-duration:${rnd(5, 10)}s;animation-delay:-${rnd(0, 10)}s"></span>`;
        }
        break;
      }
      case 5: {
        // Звёзды и планета.
        for (let k = 0; k < 40; k++) {
          d += `<span class="star" style="left:${rnd(0, 100)}%;top:${rnd(0, 100)}%;width:${rnd(1, 3)}px;height:${rnd(1, 3)}px;animation-duration:${rnd(1.5, 4)}s;animation-delay:-${rnd(0, 4)}s"></span>`;
        }
        d += `<span class="planet" style="left:${rnd(65, 80)}%;top:${rnd(55, 70)}%"></span>`;
        break;
      }
      case 6: {
        // Трещины лавы и искры.
        let cracks = '';
        for (let k = 0; k < 6; k++) {
          let x = rnd(0, iw);
          let y = rnd(h * 0.2, h);
          let pts = `${x.toFixed(0)},${y.toFixed(0)}`;
          for (let q = 0; q < 5; q++) {
            x += rnd(-30, 30);
            y += rnd(-24, 10);
            pts += ` ${x.toFixed(0)},${y.toFixed(0)}`;
          }
          cracks += `<polyline points="${pts}" />`;
        }
        d += `<svg class="cracks" viewBox="0 0 ${iw} ${h}" preserveAspectRatio="none">${cracks}</svg>`;
        for (let k = 0; k < 16; k++) {
          d += `<span class="ember" style="left:${rnd(2, 98)}%;animation-duration:${rnd(3, 7)}s;animation-delay:-${rnd(0, 7)}s;--dx:${rnd(-30, 30)}px"></span>`;
        }
        break;
      }
      default:
        break;
    }
    return `<div class="isl-deco">${d}</div>`;
  }

  /** Змейка ползёт к узлу (останавливается у его края), камера плавно летит следом. */
  private selectNode(id: string, smooth: boolean): void {
    this.selectedId = id;
    const nd = this.nodes.find((n) => n.id === id);
    if (!nd) return;
    this.snakeTarget = Math.max(0, nd.s - 30);
    const sc = $('map-scroll');
    sc.scrollTo({ top: nd.y - sc.clientHeight * 0.45, behavior: smooth && !this.settings.reduceMotion ? 'smooth' : 'auto' });
  }

  private mapPath: SVGPathElement | null = null;

  private pointAt(s: number): { x: number; y: number } {
    const p = this.mapPath;
    if (!p || !p.isConnected) return { x: 0, y: 0 };
    const pt = p.getPointAtLength(Math.max(0, s));
    return { x: pt.x, y: pt.y };
  }

  private updateMapSnake(dt: number): void {
    const body = document.getElementById('ms-body');
    const headEl = document.getElementById('ms-head');
    if (!body || !headEl || !this.mapPath || !this.nodes.length) return;
    const d = this.snakeTarget - this.snakeS;
    if (Math.abs(d) > 0.5 || !body.getAttribute('d')) {
      const speed = Math.max(140, Math.abs(d) * 2.5);
      this.snakeS += Math.sign(d) * Math.min(Math.abs(d), (speed * dt) / 1000);
      const len = 64;
      const pts: string[] = [];
      for (let k = 0; k <= 16; k++) {
        const p = this.pointAt(this.snakeS - len * (1 - k / 16));
        pts.push(`${k ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      }
      body.setAttribute('d', pts.join(' '));
      const h = this.pointAt(this.snakeS);
      headEl.setAttribute('cx', String(h.x));
      headEl.setAttribute('cy', String(h.y));
    }
    const nd = [...this.nodes].reverse().find((n) => n.s <= this.snakeS + 31) ?? this.nodes[0];
    const skin = SKINS[Math.max(1, Math.min(6, nd.world))];
    body.setAttribute('stroke', skin.body);
    headEl.setAttribute('fill', skin.head);
    document.documentElement.style.setProperty('--map-bg', this.mapPal(nd.world).bg);
  }

  private openCard(def: LevelDef): void {
    $('card-world').textContent = def.world === 0 ? `Обучение · урок ${def.index}` : `${WORLDS[def.world].icon} Мир ${def.world} · ${WORLDS[def.world].name} · уровень ${def.index} — ${WORLDS[def.world].light.toLowerCase()}`;
    $('card-name').textContent = def.name;
    $('card-goal').textContent = goalText(def.goal);
    const best = storage.progress()[def.id];
    const st = best?.stars ?? [false, false, false];
    const par = def.stars.timeSec ? `${def.stars.timeSec} с` : 'норматива';
    $('card-stars').innerHTML = def.world === 0
      ? '<li class="on">Пройти урок — откроется следующий</li>'
      : `<li class="${st[0] ? 'on' : ''}">Пройти уровень</li><li class="${st[1] ? 'on' : ''}">Быстрее ${par}</li><li class="${st[2] ? 'on' : ''}">${SPECIAL_TEXT[def.stars.special]}</li>`;
    $('card-best').innerHTML = best ? `<dt>Лучшие очки</dt><dd>${fmtNum(best.score)}</dd><dt>Лучшее время</dt><dd>${fmtTime(best.timeMs)}</dd>` : '';
    $('card-play').onclick = () => {
      $('level-card').classList.remove('show');
      this.startGame({ mode: 'campaign', def });
    };
    $('level-card').classList.add('show');
  }

  // ---------------- режимы ----------------

  private modesActive: ArenaModeId = 'classic';

  /** Окно «Режимы» (II.0): 4 вкладки с инфографикой меты; запуск — через аркаду. */
  private renderModes(): void {
    const box = $('mode-list');
    const today = todayKey(Date.now());
    box.innerHTML = modesHtml(loadMeta(localStorage), this.modesActive, today);
    box.querySelectorAll<HTMLButtonElement>('[data-mw-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        this.modesActive = b.dataset.mwTab as ArenaModeId;
        this.renderModes();
      }),
    );
    box.querySelector<HTMLButtonElement>('[data-mw-play]')!.addEventListener('click', () => {
      sound.unlock();
      const mode = this.modesActive;
      const rules = arenaRules(mode);
      const level = mode === 'classic' ? loadLevel() : 1;
      const seed = seedFor(rules, { date: today, entropy: (Date.now() ^ Math.floor(Math.random() * 4294967296)) >>> 0 });
      this.arcadeApp().play(rules, seed, level, mode);
    });
  }

  // ---------------- рейтинг ----------------

  private bindRating(): void {
    // Фильтры совпадают с окном «Режимов»: Марафон/Хаос/Охота больше не запускаются из интерфейса.
    // Классика и бесконечный идут в одну таблицу сервера (campaign); Блиц в рейтинг не идёт.
    $('rate-mode').innerHTML = '<button data-m="daily" class="on">Поле дня</button><button data-m="campaign">Классика</button>';
    $('rate-mode').querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.addEventListener('click', () => {
        this.rateMode = b.dataset.m as BoardMode;
        $('rate-mode').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        this.ratePeriod = this.rateMode === 'daily' ? 'day' : this.rateMode === 'campaign' ? 'all' : 'week';
        void this.renderRating();
      }),
    );
    $('rate-period').querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.addEventListener('click', () => {
        this.ratePeriod = b.dataset.p as Period;
        void this.renderRating();
      }),
    );
  }

  private async renderRating(): Promise<void> {
    const m = this.rateMode;
    const allowed: Period[] = m === 'daily' ? ['day'] : m === 'campaign' ? ['all'] : ['week', 'all'];
    if (!allowed.includes(this.ratePeriod)) this.ratePeriod = allowed[0];
    $('rate-period').querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      const p = b.dataset.p as Period;
      b.disabled = !allowed.includes(p);
      b.classList.toggle('on', p === this.ratePeriod);
    });
    $('rate-period').style.display = allowed.length < 2 ? 'none' : '';
    const list = $('rate-list');
    const me = $('rate-me');
    const note = $('rate-note');
    list.innerHTML = '';
    me.innerHTML = '';
    note.textContent = 'Загрузка…';
    const prof = storage.profile();
    try {
      const res = await api.leaderboard(m, this.ratePeriod, prof.deviceId);
      note.textContent = m === 'campaign' ? 'Сумма звёзд, затем очков. Забеги проверяются сервером по реплею.' : 'Забеги проверяются сервером по реплею.';
      if (!res.rows.length) list.innerHTML = '<li class="empty"><b>Пока никого</b>Сыграйте забег — ваш результат станет первой строкой.</li>';
      list.innerHTML += res.rows
        .map((r) => `<li class="${r.me ? 'me' : ''}"><span class="pl">${r.place}</span><span class="nm">${esc(r.nickname)}</span><span class="sc">${m === 'campaign' ? `★${r.stars ?? 0} · ` : ''}${fmtNum(r.score)}</span></li>`)
        .join('');
      if (res.mine) me.innerHTML = `<span class="pl">${res.mine.place}</span><span class="nm">${esc(prof.nick || 'Вы')}</span><span class="sc">${m === 'campaign' ? `★${res.mine.stars ?? 0} · ` : ''}${fmtNum(res.mine.score)}</span>`;
    } catch {
      // Бэкенд недоступен — локальный рейтинг (раздел 9).
      note.textContent = 'Сервер рейтинга недоступен — показан локальный рейтинг.';
      if (m === 'campaign') {
        list.innerHTML = `<li class="me"><span class="pl">—</span><span class="nm">${esc(prof.nick || 'Вы')}</span><span class="sc">★${totalStars()}</span></li>`;
        return;
      }
      const recs = storage.records(m as RecordTable);
      list.innerHTML = recs.length
        ? recs.map((r, k) => `<li><span class="pl">${k + 1}</span><span class="nm">${new Date(r.date).toLocaleDateString('ru-RU')}</span><span class="sc">${fmtNum(r.score)}</span></li>`).join('')
        : '<li class="empty"><b>Пока пусто</b>Сыграйте забег в этом режиме — рекорды появятся здесь.</li>';
    }
  }

  // ---------------- настройки ----------------

  private bindSettings(): void {
    const s = this.settings;
    const sndEl = $<HTMLInputElement>('set-sound');
    const volEl = $<HTMLInputElement>('set-volume');
    const ctlEl = $<HTMLSelectElement>('set-controls');
    const touchEl = $<HTMLSelectElement>('set-touch');
    const gridEl = $<HTMLInputElement>('set-grid');
    const motEl = $<HTMLInputElement>('set-motion');
    const unlockEl = $<HTMLInputElement>('set-unlock');
    const hintsEl = $<HTMLInputElement>('set-hints');
    this.mountLegacyToggle(unlockEl);
    hintsEl.checked = s.hints;
    unlockEl.checked = s.unlockAll;
    sndEl.checked = s.sound;
    volEl.value = String(s.volume);
    ctlEl.value = s.controls;
    touchEl.value = s.touchMode;
    gridEl.checked = s.showGrid;
    motEl.checked = s.reduceMotion;
    const save = () => {
      s.sound = sndEl.checked;
      s.volume = Number(volEl.value);
      s.controls = ctlEl.value as Settings['controls'];
      s.touchMode = touchEl.value as Settings['touchMode'];
      s.showGrid = gridEl.checked;
      s.reduceMotion = motEl.checked;
      s.unlockAll = unlockEl.checked;
      s.hints = hintsEl.checked;
      storage.saveSettings(s);
      this.applySettings();
    };
    [sndEl, volEl, ctlEl, touchEl, gridEl, motEl, unlockEl, hintsEl].forEach((el) => el.addEventListener('input', save));
    volEl.addEventListener('change', () => sound.open());
  }

  /** «Старый режим» в настройках: при запуске вместо аркады открывается прежнее меню и кампания. */
  private mountLegacyToggle(after: HTMLInputElement): void {
    if (document.getElementById('set-legacy')) return;
    const row = document.createElement('label');
    row.className = 'set-row';
    row.innerHTML = '<span>Старый режим<small>при запуске — прежнее меню и кампания</small></span><input type="checkbox" id="set-legacy" />';
    const box = row.querySelector('input') as HTMLInputElement;
    box.checked = isLegacy();
    box.addEventListener('input', () => setLegacy(box.checked));
    after.closest('label')?.after(row);
  }

  private updateModeButton(): void {
    const trail = this.settings.touchMode === 'trail';
    const btn = $('btn-mode');
    btn.classList.toggle('on', trail);
    btn.title = trail ? 'Управление: трейл (нажмите — свайпы)' : 'Управление: свайпы (нажмите — трейл)';
    $('mode-label').textContent = trail ? 'Трейл' : 'Свайп';
    $('ready-hint').textContent = trail ? 'Проведите путь от головы змейки' : 'Нажмите стрелку или свайпните, чтобы поехать';
    $<HTMLSelectElement>('set-touch').value = this.settings.touchMode;
  }

  private applySettings(): void {
    sound.enabled = this.settings.sound;
    haptic.enabled = this.settings.sound;
    sound.volume = this.settings.volume;
    sound.applyVolume();
    this.input.scheme = this.settings.controls;
    this.input.mode = this.settings.touchMode;
    this.updateModeButton();
    document.body.classList.toggle('reduce-motion', this.settings.reduceMotion);
  }

  // ---------------- игра ----------------

  private bindGameUi(): void {
    $('btn-pause').addEventListener('click', () => this.togglePause());
    $('btn-mode').addEventListener('click', () => {
      this.settings.touchMode = this.settings.touchMode === 'trail' ? 'swipe' : 'trail';
      storage.saveSettings(this.settings);
      this.game?.clearTrail();
      this.applySettings();
      this.toast(this.settings.touchMode === 'trail' ? 'Трейл: ведите пальцем путь, тап — стереть' : 'Свайпы: поворот движением пальца', 'small');
    });
    $('btn-resume').addEventListener('click', () => this.togglePause());
    $('skip-tutorial').addEventListener('click', () => {
      storage.saveProfile({ ...storage.profile(), tutorialSeen: true });
      this.toMenu();
    });
    document.querySelectorAll<HTMLElement>('[data-action]').forEach((b) =>
      b.addEventListener('click', () => {
        if (b.dataset.action === 'restart') this.restart();
        if (b.dataset.action === 'menu') this.toMenu();
      }),
    );
  }

  private startGame(spec: StartSpec): void {
    window.clearTimeout(this.pendingTimer);
    this.spec = spec;
    const seed = (Math.random() * 0xffffffff) >>> 0;
    const opts: GameOptions = { mode: spec.mode, seed, level: spec.def, endless: spec.endless, startLevel: spec.startLevel, zenSize: this.zenSize };
    this.game = new Game(opts);
    this.game.drainEvents();
    if (this.debug) Object.assign(window, { __game: this.game, __renderer: this.renderer });
    // Палитра и окрас: в кампании — мира, в режимах — выбранный окрас.
    const world = this.game.lightWorld;
    const palIdx = spec.def?.world === 0 ? 0 : world;
    const ocean = !!spec.def?.ocean;
    const campaignSkin = spec.mode === 'campaign' && !spec.endless;
    const chosen = skinOpen(skinById(this.settings.skin).world) ? this.settings.skin : 'digital';
    // Скин эпохи (16.6): по умолчанию змейка сама надевает скин текущей эпохи; выбранный игроком — закрепляется.
    const skinId = ocean || this.isEpochSkin(this.settings.skin) ? this.epochSkinFor() : campaignSkin ? SKINS[Math.max(1, spec.def?.world ?? 1)].id : chosen;
    // Прототипы: голая механика — без тьмы мира, всё поле видно.
    const pal = ocean ? OCEAN_PALETTE : spec.proto ? { ...PALETTES[0], darkness: 0 } : PALETTES[palIdx];
    if (!spec.proto) this.protoRun = null;
    this.input.mode = spec.proto ? 'swipe' : this.settings.touchMode;
    $('screen-game').classList.toggle('proto', !!spec.proto);
    this.setText('proto-goal', '');
    this.renderer.setTheme(pal, skinById(skinId));
    this.setBackgroundFx(ocean ? 7 : world);
    $('screen-game').style.background = pal.bg;
    $('screen-game').classList.toggle('ocean', ocean);
    $('screen-game').classList.toggle('tut-ocean', !!spec.def?.bounce);
    document.documentElement.style.setProperty('--body', skinById(skinId).body);
    document.documentElement.style.setProperty('--head', skinById(skinId).head);
    this.hideOverlays();
    this.show('game');
    this.renderFacesLegend();
    this.tut = null;
    this.renderer.ocean.resetTeach();
    this.renderer.ocean.teachGhost = !!spec.def?.mercy;
    this.lastProgressAt = performance.now();
    this.introSlowUntil = 0;
    this.renderer.ocean.tut = ocean ? newTutView() : null;
    // Обучалки: Teach ставит свой вид (облачка) — после общего, чтобы его не затёрли.
    this.teach = spec.def?.mercy && this.game ? new Teach(this.game, this.renderer) : null;
    this.renderer.ocean.help = false;
    this.renderer.ocean.scaredCell = -1;
    this.renderer.emotion = 'normal';
    $('tut-goal').textContent = '';
    this.onNewBoard(true);
    if (spec.def?.bounce) {
      // Обучение 16.8: режиссёр сцен поверх обычной игры.
      this.tut = new TutorialDirector(this.game, this.renderer, {
        relayout: (at) => {
          this.onNewBoard(false);
          this.renderer.reset(this.game!.board.size, at, this.game!, !this.settings.reduceMotion);
        },
        setGoal: (text) => this.setText('tut-goal', text),
        finish: () => this.finishTutorial(),
      }, performance.now());
      if (this.debug) Object.assign(window, { __tut: this.tut });
    }
    storage.bumpStats((s) => s.runs++);
  }

  /** Обучение пройдено: экран итога «Головастик готов к океану». */
  private finishTutorial(): void {
    const g = this.game;
    if (!g?.def) return;
    storage.saveLevel(g.def.id, { stars: [true, true, true], score: 0, timeMs: g.levelElapsedMs });
    storage.saveProfile({ ...storage.profile(), tutorialSeen: true });
    $('level-title').textContent = 'Головастик готов к океану';
    $('result-stars').innerHTML = '';
    $('level-stats').innerHTML = '';
    $('level-net').textContent = '';
    const btns = $('level-btns');
    btns.innerHTML = '<button class="btn btn-primary" data-act="next1">Дальше</button><button class="btn" data-act="again">Ещё раз</button>';
    btns.querySelector('[data-act="next1"]')!.addEventListener('click', () => {
      // После обучения — сразу уровень 1 кампании «Эволюция по уровням».
      this.game = null;
      this.hideOverlays();
      this.campApp().play(1, 'camp');
    });
    btns.querySelector('[data-act="again"]')!.addEventListener('click', () => this.restart());
    $('level-overlay').classList.add('show');
  }

  private isEpochSkin(id: string): boolean {
    return id === 'auto' || EPOCH_SKINS.some((s) => s.id === id);
  }

  /** Открыт ли скин эпохи (16.6): эпоха — за вход, звёзды — 18 из 18, испытание — 20 лопнутых пузырей. */
  private epochSkinOpen(id: string): boolean {
    const s = EPOCH_SKINS.find((k) => k.id === id);
    if (!s) return false;
    if (this.settings.unlockAll && s.epoch === 1) return true;
    if (s.epoch !== 1) return false;
    if (s.source === 'epoch') return true;
    if (s.source === 'stars') return worldStars(1) >= levelsOfWorld(1).length * 3;
    if (s.source === 'challenge') return storage.stats().bubbles >= 20;
    if (s.source === 'levels2') return passed('e1-2');
    if (s.source === 'stars6') return worldStars(1) >= 6;
    if (s.source === 'stars12') return worldStars(1) >= 12;
    if (s.source === 'pass') return worldPassed(1);
    return false;
  }

  /** Обучалки: если 8 с нет прогресса (ничего не раскопано), ближайшая фуга мигает сквозь плиту. */
  private lastProgressAt = 0;
  private stuckHint(now: number): void {
    const g = this.game;
    if (!g?.def?.mercy || g.state !== 'playing') {
      this.lastProgressAt = Math.max(this.lastProgressAt, now - 4000);
      return;
    }
    if (now - this.lastProgressAt < 8000) return;
    this.lastProgressAt = now;
    const b = g.board;
    let best = -1;
    let bd = 1e9;
    for (let i = 0; i < b.cells.length; i++) {
      if (!b.cells[i].mine || b.cells[i].open) continue;
      const d = chebyshev(b, i, g.headIndex);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    // Подсказка только рядом: фуга мигает, когда игрок подошёл (≤ 2 клеток), а не через всё поле.
    if (best >= 0 && bd <= 2) {
      if (this.teach) this.teach.showFugu(best, now, 'Опасность!');
      else this.renderer.ocean.hint(best, now);
    }
  }

  /** Скины эпохи, открытые с прошлого показа: плашка «Новый скин» на экране итога с кнопкой «Надеть». */
  private announceNewSkins(): void {
    const key = 'snake-sweeper:skinsSeen';
    let seen: string[] | null = null;
    try {
      seen = JSON.parse(localStorage.getItem(key) ?? 'null');
    } catch {
      /* без хранилища — без плашки */
    }
    const open = EPOCH_SKINS.filter((s) => s.epoch === 1 && this.epochSkinOpen(s.id)).map((s) => s.id);
    // Первый запуск: стартовые скины уже «видены», плашка — только для заработанных позже.
    const fresh = seen ? open.filter((id) => !seen!.includes(id)) : [];
    try {
      localStorage.setItem(key, JSON.stringify(open));
    } catch {
      /* ignore */
    }
    document.getElementById('new-skin')?.remove();
    if (!fresh.length || this.settings.unlockAll) return;
    const s = skinById(fresh[0]);
    const box = document.createElement('div');
    box.id = 'new-skin';
    box.className = 'new-skin';
    const cv = document.createElement('canvas');
    cv.width = 160;
    cv.height = 60;
    this.drawSkinPreview(cv, s);
    const txt = document.createElement('span');
    txt.innerHTML = `Новый скин<b>${s.name}</b>`;
    const btn = document.createElement('button');
    btn.className = "btn ghost";
    btn.textContent = 'Надеть';
    btn.addEventListener('click', () => {
      this.settings.skin = s.id;
      storage.saveSettings(this.settings);
      btn.textContent = 'Надет';
      btn.disabled = true;
    });
    box.append(cv, txt, btn);
    $('level-stats').before(box);
  }

  /** Скин для игры: выбранный (если открыт) или скин текущей эпохи. */
  private epochSkinFor(): string {
    const id = this.settings.skin;
    if (id !== 'auto' && this.epochSkinOpen(id)) return id;
    return 'noodle';
  }

  /**
   * Знакомство с событием (16.5): при первом появлении за всю игру — замедление в 5 раз на 1,5 с,
   * поле чуть темнеет, объект события в луче прожектора, над ним облачко в цвете смысла.
   */
  private introduceEvent(face: EventKind, now: number): void {
    const g = this.game!;
    const key = 'snake-sweeper:seenEvents';
    let seen: string[] = [];
    try {
      seen = JSON.parse(localStorage.getItem(key) ?? '[]');
    } catch {
      /* без хранилища — каждый раз знакомим */
    }
    if (seen.includes(face)) return;
    try {
      localStorage.setItem(key, JSON.stringify([...seen, face]));
    } catch {
      /* не критично */
    }
    const cell = this.eventTargetCell(g, face);
    const info = EVENT_INFO[face];
    this.introSlowUntil = now + config.ocean.introMs;
    this.renderer.ocean.spot(cell, now);
    const view = this.renderer.ocean.tut;
    if (view) view.captions.push({ cell, text: INTRO_TEXT[face] ?? info.name, color: info.kind === 'debuff' ? LANG.danger : LANG.safe, t0: now, until: now + 2600 });
  }

  /** Фон эпохи «Первичный океан» (Alto's Odyssey underwater): свечение поверхности, лучи, 5 слоёв рифов в дымке, латимерия, морской снег. */
  private oceanFx(): string {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    let html = '<div class="o-surface"></div>';
    html += '<div class="o-rays"><i></i><i></i><i></i><i></i><i></i></div>';
    html += oceanFarRidge();
    html += '<div class="o-haze o-haze-far"></div>';
    html += `<div class="o-ancient">${oceanCoelacanth()}</div>`;
    html += oceanMidSpire();
    html += '<div class="o-haze o-haze-mid"></div>';
    html += oceanCoralRidge();
    html += oceanReefShelf();
    html += '<div class="o-field-calm"></div>';
    html += oceanSideReef('left') + oceanSideReef('right') + oceanBottomReef();
    // Редкий морской снег: тихо дрейфует в толще воды.
    for (let k = 0; k < 20; k++) {
      const sz = rnd(1.4, 2.6);
      html += `<b class="o-snow" style="left:${rnd(2, 98).toFixed(1)}%;top:${rnd(4, 92).toFixed(1)}%;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;--dx:${rnd(-14, 14).toFixed(1)}px;--dy:${rnd(18, 42).toFixed(1)}px;opacity:${rnd(0.24, 0.52).toFixed(2)};animation-duration:${rnd(10, 18).toFixed(1)}s;animation-delay:-${rnd(0, 16).toFixed(1)}s"></b>`;
    }
    return html;
  }

  /** Фон экрана игры: в Лесу светлячков — летающие светлячки вокруг поля. */
  private setBackgroundFx(world: number): void {
    const box = $('bg-fx');
    box.innerHTML = '';
    box.className = 'bg-fx';
    if (world === 7) {
      box.classList.add('ocean');
      box.style.background =
        'radial-gradient(96% 36% at 50% 0%, rgba(136, 214, 236, 0.38), rgba(46, 128, 162, 0.20) 48%, transparent 80%), radial-gradient(88% 28% at 50% 22%, rgba(52, 132, 166, 0.16), transparent 74%), linear-gradient(180deg, #1E5E7C 0%, #144662 18%, #0D334B 38%, #0A253A 60%, #082033 82%, #051624 100%)';
      box.innerHTML = this.oceanFx();
      return;
    }
    box.style.background = WORLD_BG[world] ?? WORLD_BG[1];
    const objects = this.gameArt(world);
    if (this.settings.reduceMotion) {
      box.innerHTML = objects;
      return;
    }
    if (world === 4) {
      box.classList.add('sea');
      box.innerHTML = this.seaFx() + objects;
      return;
    }
    if (world !== 3) {
      box.innerHTML = objects;
      return;
    }
    let html = objects;
    for (let k = 0; k < 28; k++) {
      const x = Math.random() * 100;
      const y = Math.random() * 100;
      const dur = 9 + Math.random() * 12;
      const blink = 1.6 + Math.random() * 2.4;
      const dx = (Math.random() - 0.5) * 140;
      const dy = (Math.random() - 0.5) * 140;
      const size = 3 + Math.random() * 3;
      html += `<i style="left:${x}%;top:${y}%;width:${size}px;height:${size}px;--dx:${dx}px;--dy:${dy}px;animation-duration:${dur}s,${blink}s;animation-delay:-${Math.random() * dur}s,-${Math.random() * blink}s"></i>`;
    }
    box.innerHTML = html;
  }

/** Объекты мира вокруг поля во время игры: по углам сверху и снизу, плывущие — поперёк экрана. */
  private gameArt(world: number): string {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const items = worldArt(world);
    const spots = [
      'top:7%;left:2%', 'top:7%;right:2%', 'bottom:15%;left:2%', 'bottom:15%;right:2%',
      'top:16%;left:30%', 'bottom:22%;right:28%', 'top:42%;left:-2%', 'top:48%;right:-2%',
    ];
    let k = 0;
    let html = '';
    for (const it of items) {
      if (it.swim) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        html += `<div class="swimmer${dir < 0 ? ' rev' : ''}" style="top:${rnd(8, 85).toFixed(0)}%;width:${it.size}px;animation-duration:${rnd(16, 30).toFixed(1)}s;animation-delay:-${rnd(0, 30).toFixed(1)}s">${it.html}</div>`;
        continue;
      }
      if (k >= spots.length) break;
      html += `<div class="art-item" style="${spots[k++]};width:${Math.round(it.size * 0.9)}px;animation-delay:-${rnd(0, 4).toFixed(1)}s">${it.html}</div>`;
    }
    return html;
  }

  /** Подводный фон: медузы всплывают, водоросли колышутся у дна, поднимаются пузырьки. */
  private seaFx(): string {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    let html = '';
    // Медузы: купол и щупальца, медленно всплывают снизу вверх и покачиваются.
    for (let k = 0; k < 7; k++) {
      const size = rnd(26, 52);
      const tent = Array.from({ length: 4 }, (_, q) => `<b style="left:${18 + q * 20}%;animation-delay:-${rnd(0, 2)}s"></b>`).join('');
      html += `<div class="jelly" style="left:${rnd(2, 92)}%;width:${size}px;--sway:${rnd(20, 60)}px;animation-duration:${rnd(18, 32)}s,${rnd(3, 5)}s;animation-delay:-${rnd(0, 30)}s,-${rnd(0, 4)}s;--hue:${rnd(-25, 25)}deg"><i class="dome"></i>${tent}</div>`;
    }
    // Водоросли у дна: стебли из нескольких звеньев, каждое качается чуть позже предыдущего.
    for (let k = 0; k < 16; k++) {
      const h = rnd(70, 170);
      const segs = 5;
      let inner = '';
      for (let q = segs - 1; q >= 0; q--) inner = `<span style="height:${h / segs}px;animation-delay:-${(q * 0.35 + rnd(0, 0.3)).toFixed(2)}s">${inner}</span>`;
      html += `<div class="weed" style="left:${rnd(-2, 98)}%;--w:${rnd(5, 10)}px;--c:${Math.random() < 0.5 ? '#1f8f6e' : '#2a7f8f'};animation-duration:${rnd(3.5, 6)}s">${inner}</div>`;
    }
    // Пузырьки.
    for (let k = 0; k < 14; k++) {
      html += `<em style="left:${rnd(0, 100)}%;width:${rnd(4, 9)}px;height:${rnd(4, 9)}px;animation-duration:${rnd(7, 14)}s;animation-delay:-${rnd(0, 14)}s"></em>`;
    }
    return html;
  }

  private restart(): void {
    if (!this.spec) return;
    if (this.spec.proto && this.protoRun) return this.startProto(this.spec.proto.variant, this.spec.proto.level, false);
    this.startGame(this.spec);
  }

  private toMenu(): void {
    window.clearTimeout(this.pendingTimer);
    if (this.protoRun) {
      this.hideCube();
      this.hideRare();
      this.game = null;
      this.hideOverlays();
      $('level-net').innerHTML = '';
      $('screen-game').classList.remove('proto');
      this.applySettings();
      this.openProto();
      return;
    }
    this.hideCube();
    this.hideRare();
    this.game = null;
    this.hideOverlays();
    document.documentElement.style.removeProperty('--body');
    document.documentElement.style.removeProperty('--head');
    this.show('home');
  }

  private hideOverlays(): void {
    ['pause-overlay', 'level-overlay', 'over-overlay', 'level-card'].forEach((id) => $(id).classList.remove('show'));
  }

  private togglePause(): void {
    if (this.screen !== 'game' || !this.game) return;
    const g = this.game;
    if (g.state === 'playing') {
      g.pause();
      $('pause-overlay').classList.add('show');
    } else if (g.state === 'paused') {
      g.resume();
      $('pause-overlay').classList.remove('show');
      this.lastFrame = performance.now();
    }
  }

  private autoPause(): void {
    if (this.game?.state === 'playing') this.togglePause();
  }

  private onKey(e: KeyboardEvent): void {
    if (this.screen !== 'game') {
      if (e.code === 'Escape' && this.screen !== 'home') this.show('home');
      return;
    }
    if (e.code === 'Enter' || e.code === 'Space') {
      const btn = document.querySelector<HTMLButtonElement>('.overlay.show .btn-primary');
      if (btn) {
        e.preventDefault();
        btn.click();
      }
    }
  }

  private onStarted(): void {
    this.autoStartAt = 0;
    $('ready-hint').classList.add('hidden');
  }

  /** Отсчёт перед автостартом: змейка поедет сама, нажимать ничего не нужно. */
  private updateAutoStart(g: Game, now: number): void {
    if (!this.autoStartAt || g.state !== 'ready') return;
    const left = this.autoStartAt - now;
    if (left <= 0) {
      g.begin();
      this.onStarted();
      return;
    }
    // Цель уровня — компактная строка под полем, не перекрывающая клетки.
    const goal = g.def && g.mode === 'campaign' && g.def.world !== 0 ? `🎯 ${goalText(g.def.goal)} · ` : '';
    this.setText('ready-hint', `${goal}Старт через ${Math.ceil(left / 1000)}…`);
  }

  /** Новое поле: размеры canvas, сброс эффектов, подсказка уровня. */
  private onNewBoard(intro: boolean): void {
    const g = this.game!;
    this.boardSizeShown = g.board.size;
    this.lastScore = -1;
    this.lastClassKey = '';
    this.layout();
    this.renderer.reset(g.board.size, performance.now(), g, intro && !this.settings.reduceMotion);
    $('ready-hint').classList.toggle('hidden', g.state !== 'ready');
    delete this.hudCache['ready-hint'];
    this.autoStartAt = g.state === 'ready' && !g.def?.bounce && !g.def?.mercy && !g.def?.proto ? performance.now() + config.anim.boardIntroMs + 2000 : 0;
    if (g.def?.bounce) $('ready-hint').classList.add('hidden');
    this.lastFace = null;
    this.shownFaceNum = 0;
    this.hideCube();
    this.hideRare();
    this.lastInputAt = performance.now();
    this.hintCell = -1;
    this.goalIconKey = '';
    this.minesDotsKey = -1;
    this.safeBoard = null;
    const lbl =
      g.mode === 'marathon' || g.mode === 'hunt'
        ? 'Поле'
        : g.mode === 'zen'
          ? 'Дзен'
          : g.def?.proto
            ? `Прототип ${g.def.proto}`
            : g.def
            ? g.def.world === 0
              ? 'Обучение'
              : (WORLDS[g.def.world]?.name ?? `Мир ${g.def.world}`)
            : 'Уровень';
    $('hud-level-label').textContent = lbl;
    $('hud-dice').classList.toggle('off', !g.dice);
    $('dice-zone').classList.toggle('disabled', !g.dice);
    // Полоса обучения вместо всплывающей подсказки: номер урока, прогресс и что делать.
    const tutDef = g.def?.world === 0 && !g.def.proto ? g.def : undefined;
    $('tut-bar').classList.toggle('on', !!tutDef);
    $('tut-bar').classList.toggle('skip-only', !!tutDef?.bounce);
    $('tut-goal').classList.toggle('on', !!tutDef?.bounce);
    if (tutDef && !tutDef.bounce) {
      const lessons = levelsOfWorld(0);
      const k = lessons.findIndex((l) => l.id === tutDef.id);
      const step = TUT_STEPS[tutDef.id];
      $('tut-step').textContent = `Обучение · урок ${k + 1} из ${lessons.length}`;
      $('tut-progress').innerHTML = lessons.map((_, j) => `<span class="${j < k ? 'done' : j === k ? 'cur' : ''}"></span>`).join('');
      $('tut-title').textContent = step?.title ?? tutDef.name;
      $('tut-text').textContent = step?.text ?? tutDef.hint ?? '';
    }
    // Одноразовая подсказка уровня (в обучении её заменяет полоса).
    const hint = tutDef ? undefined : g.def?.hint;
    const seenKey = 'hint:' + (g.def?.id ?? '');
    let seen = false;
    try {
      seen = localStorage.getItem('snake-sweeper:' + seenKey) === '1';
    } catch {
      /* без хранилища — показываем */
    }
    if (hint && (g.tutorial || !seen)) {
      this.showHint(hint);
      try {
        localStorage.setItem('snake-sweeper:' + seenKey, '1');
      } catch {
        /* не критично */
      }
    }
  }

  private showHint(text: string): void {
    const el = $('hint-bubble');
    el.textContent = text;
    el.classList.add('show');
    window.setTimeout(() => el.classList.remove('show'), 3200);
  }

  private layout(): void {
    if (!this.game) return;
    const wrap = $('field-wrap');
    const hint = $('ready-hint');
    const hintH = hint.offsetHeight ? hint.offsetHeight + 6 : 0;
    const padX = window.innerWidth <= 600 ? 16 : 24;
    const padY = (window.innerWidth <= 600 ? 10 : 16) + hintH;
    const w = wrap.clientWidth - padX;
    const h = wrap.clientHeight - padY;
    const cap = 0.935 * Math.min(window.innerWidth, window.innerHeight);
    const size = Math.max(120, Math.min(w, h, cap));
    this.renderer.resize(size, this.game.board.size);
    const scr = $('screen-game').getBoundingClientRect();
    const box = $('field-box').getBoundingClientRect();
    if (scr.height > 0 && box.height > 0) {
      $('screen-game').style.setProperty('--field-top', `${Math.max(80, Math.round(box.top - scr.top))}px`);
    }
  }

  private frame(now: number): void {
    const dt = now - this.lastFrame;
    this.lastFrame = now;
    const g = this.game;
    if (this.screen === 'home') this.updateMapSnake(dt);
    if (g && this.screen === 'game') {
      const k = this.tut ? this.tut.speed(now) : this.teach && this.teach.speed(now) === 0 ? 0 : now < this.introSlowUntil ? 1 / config.ocean.introSlow : 1;
      g.update(dt * k);
      sound.rate = g.slowOn ? 0.6 : 1;
      const events = g.drainEvents();
      if (events.length) {
        this.renderer.handle(events, now, g, this.settings);
        this.tut?.onEvents(events, now);
        this.teach?.onEvents(events, now);
        this.onEvents(this.tut ? events.filter((e) => !this.tut!.consumes(e)) : events, now);
      }
      this.teach?.frame(now);
      this.tut?.frame(now);
      this.stuckHint(now);
      if (!this.tut && g.def?.ocean) {
        // Помощь (16.3): 1-1 и 1-2 — всегда, 1-3 — если 4 с не открыта новая клетка, дальше — по настройке.
        const h = g.def.help ?? 'off';
        this.renderer.ocean.help = h === 'always' || (h === 'idle' && g.sinceNewMs >= 4000 && g.state === 'playing') || (h === 'off' && this.settings.hints);
      }
      if (g.board.size !== this.boardSizeShown) this.onNewBoard(false);
      this.updateIdleHint(g, now);
      this.updateAutoStart(g, now);
      this.updateCube(g, now);
      this.renderer.draw(g, now, this.settings, { hintCell: this.hintCell });
      this.updateHud(g, now);
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  /** Обучение «Цифры»: 4 с без нажатий — подсветить безопасную закрытую клетку у открытой зоны. */
  private updateIdleHint(g: Game, now: number): void {
    if (!g.def?.idleHint || g.state !== 'playing') {
      this.hintCell = -1;
      return;
    }
    if (now - this.lastInputAt < 4000) {
      this.hintCell = -1;
      return;
    }
    if (this.hintCell >= 0 && !g.board.cells[this.hintCell].open && now - this.hintAt < 1500) return;
    this.hintAt = now;
    const b = g.board;
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < b.cells.length; i++) {
      const c = b.cells[i];
      if (c.open || c.mine || isSolid(c)) continue;
      if (!neighbors8(b, i).some((n) => b.cells[n].open && !isSolid(b.cells[n]))) continue;
      const d = chebyshev(b, i, g.headIndex);
      if (d < bd && d > 0) {
        bd = d;
        best = i;
      }
    }
    this.hintCell = best;
  }

  private onEvents(events: GameEvent[], now: number): void {
    const g = this.game!;
    let cascade = 0;
    let headOpen = false;
    for (const e of events) {
      if ((e.type === 'cellOpened' && e.by === 'head') || e.type === 'areaDefused') this.lastProgressAt = now;
      switch (e.type) {
        case 'cellOpened':
          if (e.by === 'head') headOpen = true;
          else if (e.by === 'cascade') cascade++;
          break;
        case 'areaDefused':
          if (e.mines.length) {
            sound.defuse();
            haptic.notify('success');
            this.toast(e.mines.length > 1 ? `Скопление ×${e.mines.length}! +${fmtNum(e.points)}` : `Обезврежено! +${fmtNum(e.points)}`);
            storage.bumpStats((s) => (s.mines += e.mines.length));
          } else sound.emptyDefuse();
          break;
        case 'grow':
          sound.grow();
          haptic.impact('light');
          break;
        case 'mercy':
          sound.mercy();
          haptic.impact('medium');
          this.toast('Осторожно!', 'debuff');
          break;
        case 'combo':
          sound.combo(e.mult);
          this.bumpCombo();
          break;
        case 'hungry':
          sound.hungry();
          break;
        case 'melt':
          sound.melt();
          break;
        case 'diceRoll':
          if (g.def?.ocean) {
            // Океан: никаких карточек и кубиков поверх поля — только кубик внизу.
            sound.dice();
            haptic.impact('light');
            break;
          }
          if (e.rare) {
            sound.rare();
            this.showRare(g.dice!.face!);
          } else {
            sound.dice();
            haptic.impact('light');
            this.shownFaceNum = this.faceNumber(g.dice!.face!);
            this.startCubeRoll();
          }
          break;
        case 'diceFace': {
          const info = EVENT_INFO[e.face];
          this.lastFace = e.face;
          this.faceShownAt = now;
          if (g.dice?.rare) {
            this.showRare(e.face, true);
            break;
          }
          // Номер грани — по списку граней текущего кубика (не от прошлого броска).
          this.shownFaceNum = this.faceNumber(e.face);
          sound.face(info.kind === 'none' ? null : info.kind === 'buff');
          if (g.def?.ocean) {
            const debuff = info.kind === 'debuff';
            this.flyIcon(info.icon ?? '•', debuff ? LANG.danger : LANG.safe, this.eventTargetCell(g, e.face), debuff ? 'debuff' : 'buff');
            break;
          }
          if (e.face === 'quake') sound.quake();
          this.landCube(e.face, now);
          $('die').classList.remove('land');
          void $('die').offsetWidth;
          $('die').classList.add('land');
          break;
        }
        case 'meteorTargets':
          sound.meteorWhistle();
          break;
        case 'meteorStrike':
          sound.meteorBoom();
          haptic.impact('heavy');
          if (e.lost > 0) this.toast(`−${e.lost} сегм.  ${config.score.meteorSegment * e.lost}`, 'small');
          break;
        case 'quake':
          if (!e.ok) this.toast('Толчки стихли', 'small');
          break;
        case 'mole':
          this.toast(e.ok ? 'Крот прокопал ход' : 'Крот не нашёл пути', 'small');
          break;
        case 'reversed':
          sound.reverse();
          this.toast('Разворот!', 'debuff');
          break;
        case 'fruitSpawn':
          sound.fruit();
          break;
        case 'fruitEaten':
          sound.slow();
          this.toast('Замедление 8 с', 'buff');
          break;
        case 'fruitGone':
          this.toast('Фрукт исчез', 'small');
          break;
        case 'starStrike':
          sound.star();
          haptic.notify('success');
          this.toast(`Звезда! +${fmtNum(Math.floor((e.cells.length * config.score.starCell + e.mines * config.score.starMine) * g.modeCfg.scoreMult))}`, 'buff');
          break;
        case 'eclipse':
          sound.eclipse();
          break;
        case 'liars':
          this.toast('Три цифры врут!', 'debuff');
          break;
        case 'shieldGained':
          sound.shield();
          if (e.bonus) this.toast(`Щит уже есть: +${Math.floor(config.score.extraShield * g.modeCfg.scoreMult)}`, 'small');
          break;
        case 'shieldUsed':
          sound.shieldBreak();
          haptic.impact('heavy');
          this.toast('Щит спас!', 'buff');
          break;
        case 'waypoint':
          sound.waypoint();
          break;
        case 'bugSpawn':
          this.toast('Жук!', 'small');
          break;
        case 'minerSpawn':
          this.toast('Минёр под полем', 'small');
          break;
        case 'bugBite':
          sound.bite();
          this.toast(`Жук отгрыз ${e.lost} сегм.`, 'debuff');
          break;
        case 'enemyKilled':
          sound.kill();
          haptic.impact('medium');
          this.toast(e.kind === 'bug' ? 'Жук съеден! +1 сегмент' : 'Минёр пойман!', 'buff');
          break;
        case 'minerCarry':
          this.toast('Минёр перетащил мину', 'small');
          break;
        case 'death':
          sound.death();
          haptic.notify('error');
          storage.bumpStats((s) => s.deaths++);
          if (this.protoRun && g.def?.proto) {
            // Прототип: мгновенный рестарт уровня, после 3-й смерти — итог и опрос.
            const pr = this.protoRun;
            this.protoRecord(g, e.cause === 'mine' || e.cause === 'self' || e.cause === 'wall' ? e.cause : 'mine');
            pr.deaths++;
            this.pendingTimer = window.setTimeout(() => {
              if (this.game !== g) return;
              if (pr.deaths >= 3) this.showProtoSummary(false);
              else {
                g.restartLevel();
                g.drainEvents();
                this.onNewBoard(false);
              }
            }, config.anim.deathMs);
          } else if (g.tutorial) {
            // Обучение: уровень мгновенно перезапускается.
            this.pendingTimer = window.setTimeout(() => {
              if (this.game !== g) return;
              g.restartLevel();
              g.drainEvents();
              this.onNewBoard(false);
            }, config.anim.deathMs);
          } else {
            this.pendingTimer = window.setTimeout(() => this.showGameOver(), config.anim.deathMs + 500);
          }
          break;
        case 'levelComplete':
          sound.win();
          haptic.notify('success');
          if (this.protoRun && g.def?.proto) {
            const pr = this.protoRun;
            this.protoRecord(g, 'win');
            pr.won = true;
            markPassed(pr.variant, pr.level);
            this.pendingTimer = window.setTimeout(() => this.showProtoSummary(true), config.anim.winRevealMs + 300);
            break;
          }
          this.pendingTimer = window.setTimeout(() => this.showLevelResult(), config.anim.winRevealMs + 300);
          break;
        case 'fieldCleared':
          sound.win();
          haptic.notify('success');
          this.toast(`Поле ${e.field}`);
          break;
        case 'press':
          sound.press();
          haptic.impact('light');
          break;
        case 'sense':
          sound.knock();
          break;
        case 'bump':
          // Обучение на практике: остановка + мигание, игра ждёт свайпа.
          this.renderer.blinkUntil = now + 900;
          // Экран сам говорит «плохо»: красная вспышка по краям поля.
          {
            const fb = $('field-box');
            fb.classList.remove('hit');
            void fb.offsetWidth;
            fb.classList.add('hit');
          }
          this.renderer.setEmotion('hurt', now, 900);
          if (!this.settings.reduceMotion) this.renderer.shakeFor(now, 200, 5);
          if (e.cause === 'mine') {
            sound.fuguBump();
            haptic.impact('heavy');
          }
          else sound.rollback();
          break;
        case 'eventIntro':
          this.introduceEvent(e.face, now);
          break;
        case 'bubbleGained':
          sound.bubble();
          if (e.refresh) this.toast(`Пузырь обновлён +${config.ocean.bubbleBonus}`, 'buff');
          break;
        case 'bubblePop':
          sound.bubblePop();
          storage.bumpStats((s) => (s.bubbles = (s.bubbles ?? 0) + 1));
          break;
        case 'fryOut':
        case 'pilotPath':
          sound.swish();
          break;
        case 'eelStrike':
          sound.zap();
          break;
        case 'puffUp':
          sound.fuguBump();
          haptic.impact('heavy');
          break;
        case 'tentacleStrike':
          sound.slurp();
          break;
        case 'tailCut':
          this.toast(`−${e.lost} сегм.`, 'small');
          break;
        default:
          break;
      }
    }
    if (headOpen) sound.open();
    if (cascade >= 3) {
      sound.cascade(cascade);
      haptic.impact('light');
    }
  }

  private bumpCombo(): void {
    const el = $('combo');
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
    window.setTimeout(() => el.classList.remove('bump'), 150);
  }

  // ---------------- редкое событие: золотая карта ----------------

  private rareTimer = 0;

  private showRare(face: EventKind, landed = false): void {
    const info = EVENT_INFO[face];
    $('rc-icon').textContent = info.icon ?? '★';
    $('rc-name').textContent = info.name;
    $('rc-desc').textContent = info.desc;
    const st = $('rare-stage');
    if (!landed) {
      st.className = 'rare-stage show' + (this.settings.reduceMotion ? ' reduce' : '');
      void st.offsetWidth;
    }
    window.clearTimeout(this.rareTimer);
    this.rareTimer = window.setTimeout(() => {
      st.classList.add('out');
      this.rareTimer = window.setTimeout(() => this.hideRare(), 400);
    }, landed ? 1400 : 2600);
  }

  private hideRare(): void {
    window.clearTimeout(this.rareTimer);
    $('rare-stage').className = 'rare-stage';
  }

  // ---------------- 3D-кубик над полем ----------------

  private static CUBE_ROT: Record<number, [number, number]> = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
  private cubeRoll: { rx0: number; ry0: number; rx1: number; ry1: number; side: number } | null = null;
  private cubeLandAt = -1e9;
  private cubeVisible = false;

  private buildCube(): void {
    const cube = $('cube');
    cube.innerHTML = '';
    for (let n = 1; n <= 6; n++) {
      const f = document.createElement('div');
      f.className = `cube-face f${n}`;
      for (let k = 0; k < 9; k++) {
        const sp = document.createElement('span');
        if (PIPS[n].includes(k)) sp.className = 'p';
        f.appendChild(sp);
      }
      cube.appendChild(f);
    }
  }

  private placeCube(st: HTMLElement): void {
    st.style.setProperty('--s', this.cubeSize() + 'px');
    const g = this.game;
    if (!g) return;
    const headTop = g.snake.head.y < g.board.size / 2;
    st.style.setProperty('--cy', headTop ? '64%' : '24%');
  }

  private cubeSize(): number {
    return Math.round(Math.max(56, Math.min(112, this.renderer.cssSize * 0.2)));
  }

  private startCubeRoll(): void {
    const [rx1, ry1] = App.CUBE_ROT[this.shownFaceNum] ?? [0, 0];
    const side = Math.random() < 0.5 ? -1 : 1;
    this.cubeRoll = {
      rx1, ry1, side,
      rx0: rx1 - 360 * (2 + Math.floor(Math.random() * 2)) - Math.random() * 180,
      ry0: ry1 + side * (360 * (1 + Math.floor(Math.random() * 2)) + Math.random() * 180),
    };
    const st = $('dice-stage');
    this.placeCube(st);
    st.className = 'dice-stage show';
    this.cubeVisible = true;
    this.cubeLandAt = -1e9;
  }

  private landCube(face: EventKind, now: number): void {
    const info = EVENT_INFO[face];
    const [rx, ry] = App.CUBE_ROT[this.shownFaceNum] ?? [0, 0];
    this.cubeRoll = null;
    const st = $('dice-stage');
    this.placeCube(st);
    this.setCube(0, 0, 1, rx, ry, 0);
    const kind = info.kind === 'debuff' ? 'debuff' : face === 'shield' ? 'shieldface' : info.kind === 'buff' ? 'buff' : 'neutral';
    st.className = 'dice-stage show';
    void st.offsetWidth;
    st.className = `dice-stage show landed ${kind}`;
    $('db-name').textContent = `${this.shownFaceNum} · ${info.name}`;
    $('db-desc').textContent = info.desc;
    this.cubeVisible = true;
    this.cubeLandAt = now;
  }

  private hideCube(): void {
    this.cubeRoll = null;
    this.cubeVisible = false;
    this.cubeLandAt = -1e9;
    $('dice-stage').className = 'dice-stage';
  }

  private setCube(x: number, y: number, scale: number, rx: number, ry: number, lift: number): void {
    $('cube-pos').style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    $('cube').style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    const s = this.cubeSize();
    const sh = $('dice-shadow');
    sh.style.transform = `translate(${x}px, ${s * 0.55}px) scale(${(1 - lift * 0.5) * scale})`;
    sh.style.opacity = String(0.9 - lift * 0.6);
  }

  private updateCube(g: Game, now: number): void {
    if (!this.cubeVisible) return;
    if (g.state === 'gameOver' || g.state === 'levelComplete') return this.hideCube();
    const dice = g.dice;
    if (this.cubeRoll && dice?.phase === 'rolling') {
      const r = this.cubeRoll;
      const p = clamp01(1 - (dice.timer - g.tickProgress * g.tickMs) / config.dice.rollAnimMs);
      if (this.settings.reduceMotion) {
        this.setCube(0, 0, 1, r.rx1, r.ry1, 0);
        return;
      }
      const e = 1 - Math.pow(1 - p, 3);
      const W = this.renderer.cssSize;
      const x = r.side * -0.55 * W * (1 - e);
      const bounce = Math.abs(Math.sin(p * Math.PI * 3)) * Math.pow(1 - p, 1.5);
      const y = 0.25 * W * (1 - e) - bounce * 0.3 * W;
      this.setCube(x, y, 0.55 + 0.45 * e, r.rx0 + (r.rx1 - r.rx0) * e, r.ry0 + (r.ry1 - r.ry0) * e, Math.min(1, bounce * 2));
      return;
    }
    const since = now - this.cubeLandAt;
    const st = $('dice-stage');
    if (since > 1500 && !st.classList.contains('out')) st.classList.add('out');
    if (since > 1900) this.hideCube();
  }

  private faceNumber(face: EventKind): number {
    const faces = this.game?.dice?.setup.faces ?? config.dice.faces;
    const k = faces.indexOf(face as Face);
    return k >= 0 ? k + 1 : 1 + Math.floor(Math.random() * 6);
  }

  private toast(text: string, cls = ''): void {
    const el = document.createElement('div');
    el.className = 'toast ' + cls;
    el.textContent = text;
    if (cls === 'debuff') el.style.color = 'var(--mine)';
    if (cls === 'buff') el.style.color = 'var(--xray)';
    const box = $('toasts');
    box.appendChild(el);
    while (box.children.length > 3) box.firstElementChild!.remove();
    window.setTimeout(() => el.remove(), 1700);
  }

  // ---------------- HUD ----------------

  private hudCache: Record<string, string> = {};

  private setText(id: string, v: string): void {
    if (this.hudCache[id] === v) return;
    this.hudCache[id] = v;
    $(id).textContent = v;
  }

  private goalIconKey = '';
  private minesDotsKey = -1;
  private safeBoard: unknown = null;
  private safeTotal = 0;

  private static GOAL_SVG: Record<string, string> = {
    clear: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/></svg>',
    defuse: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8" cy="8" r="5.5" stroke-dasharray="2.5 1.8"/><circle cx="8" cy="8" r="2.2" fill="currentColor" stroke="none"/></svg>',
    exit: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 13.5V6.5a4 4 0 0 1 8 0v7"/><circle cx="10" cy="9" r="0.9" fill="currentColor" stroke="none"/></svg>',
    survive: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="8" cy="8.5" r="5"/><path d="M8 5.8V8.5l2 1.2M6.2 2h3.6"/></svg>',
    waypoints: '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M8 1.5 9.6 6.4 14.5 8 9.6 9.6 8 14.5 6.4 9.6 1.5 8 6.4 6.4Z"/></svg>',
  };

  private goalProgress(g: Game): { icon: string; text: string } {
    if (g.def?.bounce) return { icon: '', text: '' };
    switch (g.goal.type) {
      case 'defuse':
        return { icon: 'defuse', text: `${Math.min(g.defusedThisLevel, g.goal.count ?? 0)}/${g.goal.count}` };
      case 'exit':
        return { icon: 'exit', text: 'выход' };
      case 'survive':
        return { icon: 'survive', text: fmtTime(g.surviveLeftMs + 999) };
      case 'waypoints':
        return { icon: 'waypoints', text: `${g.waypoints.size}` };
      default: {
        if (g.mode === 'marathon' || g.mode === 'hunt' || g.mode === 'zen') return { icon: '', text: '' };
        if (this.safeBoard !== g.board) {
          this.safeBoard = g.board;
          this.safeTotal = g.board.cells.reduce((n, c) => n + (!c.mine && !isSolid(c) ? 1 : 0), 0);
        }
        const left = closedSafeCount(g.board);
        return { icon: 'clear', text: `${Math.max(0, this.safeTotal - left)}/${this.safeTotal}` };
      }
    }
  }

  private lastScore = -1;
  private lastClassKey = '';

  private updateHud(g: Game, now: number): void {
    // Тяжёлое (форматирование чисел, классы) — только когда значение изменилось.
    if (g.score !== this.lastScore) {
      this.lastScore = g.score;
      this.setText('hud-score', fmtNum(g.score));
    }
    const ck = `${g.shield > 0}|${g.combo > 1}|${g.hungry && g.state === 'playing'}|${g.sinceNewMs >= config.hunger.meltAfterMs}|${g.slowOn}`;
    if (ck !== this.lastClassKey) {
      this.lastClassKey = ck;
      $('hud-shield').classList.toggle('on', g.shield > 0);
      $('combo').classList.toggle('on', g.combo > 1);
      $('hunger').classList.toggle('on', g.hungry && g.state === 'playing');
      $('hunger').classList.toggle('melt', g.sinceNewMs >= config.hunger.meltAfterMs);
      $('slow-chip').classList.toggle('on', g.slowOn);
    }
    const lvl = g.mode === 'marathon' || g.mode === 'hunt' ? String(g.field) : g.mode === 'zen' ? `${g.board.size}²` : g.def ? (g.def.world === 0 ? `О${g.def.index}` : `${g.def.world}-${g.def.index}`) : String(g.level);
    this.setText('hud-level', g.def?.proto ? String(g.def.index) : lvl);
    this.setText('hud-mines', String(g.minesLeft));
    const dotsCount = g.minesLeft > 0 && g.minesLeft <= 5 ? g.minesLeft : 0;
    if (dotsCount !== this.minesDotsKey) {
      this.minesDotsKey = dotsCount;
      $('mines-dots').innerHTML = '<i></i>'.repeat(dotsCount);
    }
    this.setText('hud-length', String(g.snake.length));
    const gp = this.goalProgress(g);
    if (gp.icon !== this.goalIconKey) {
      this.goalIconKey = gp.icon;
      $('goal-ic').innerHTML = App.GOAL_SVG[gp.icon] ?? '';
      $('goal-chip').classList.toggle('empty', !gp.text);
    }
    this.setText('goal-txt', gp.text);
    if (this.protoRun) this.setText('proto-goal', this.protoGoalText(g));
    this.setText('combo', `×${g.combo.toFixed(1)}`);
    const dice = g.dice;
    const ring = $('hud-dice');
    if (dice) {
      const frac = dice.phase === 'idle' ? dice.idleFraction : 0;
      const off = (94.25 * (1 - frac)).toFixed(1);
      if (off !== this.hudCache['dice-bar']) {
        this.hudCache['dice-bar'] = off;
        ($('hud-dice-bar') as unknown as SVGCircleElement).style.strokeDashoffset = off;
      }
      this.setText('hud-dice-sec', dice.phase === 'idle' ? String(Math.ceil(dice.timer / 1000)) : '!');
      const pulse = g.state === 'playing' && dice.phase === 'idle' && dice.timer <= config.dice.pulseBeforeMs;
      if (ring.classList.contains('pulse') !== pulse) ring.classList.toggle('pulse', pulse);
    }
    this.updateDiceZone(g, now);
  }

  /** Место действия события океана (индекс клетки на поле). */
  private eventTargetCell(g: Game, face: EventKind): number {
    const o = g.ocean;
    if (face === 'eel' && o.eel.length) return o.eel[Math.floor(o.eel.length / 2)];
    if (face === 'puff' && o.puff.length) return o.puff[0];
    if (face === 'tentacle' && o.tentacle.length) return o.tentacle[Math.floor(o.tentacle.length / 2)];
    if (face === 'pilot' && o.pilot.length) return o.pilot[0];
    return g.headIndex;
  }

  /** Выпавший значок дугой летит от кубика к месту действия (16.5). */
  private flyIcon(icon: string, color: string, cell?: number, kind?: 'buff' | 'debuff'): void {
    const from = $('die').getBoundingClientRect();
    const to = $('field').getBoundingClientRect();
    const S = this.game?.board.size ?? 10;
    const tx = cell !== undefined && cell >= 0 ? to.left + ((cell % S) + 0.5) * (to.width / S) : to.left + to.width / 2;
    const ty = cell !== undefined && cell >= 0 ? to.top + (Math.floor(cell / S) + 0.5) * (to.height / S) : to.top + to.height * 0.35;
    const el = document.createElement('div');
    el.className = 'fly-icon' + (kind ? ` ${kind}` : '');
    el.textContent = icon;
    el.style.color = color;
    el.style.left = `${from.left + from.width / 2}px`;
    el.style.top = `${from.top + from.height / 2}px`;
    el.style.setProperty('--dx', `${tx - (from.left + from.width / 2)}px`);
    el.style.setProperty('--dy', `${ty - (from.top + from.height / 2)}px`);
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 1050);
  }

  /**
   * Растущий кубик океана (16.4): форма растёт с числом событий — метка → монетка → треугольник →
   * тетраэдр → кубик. За 2 с до броска он крутится и показывает значки всех своих граней.
   */
  private updateOceanDie(g: Game, now: number): void {
    const dice = g.dice!;
    const die = $('die');
    const n = Math.max(1, dice.setup.faces.length);
    const shape = ['mark', 'mark', 'coin', 'tri', 'tetra', 'tetra', 'cube'][Math.min(6, n)];
    let ic = die.querySelector<HTMLElement>('.odie-ic');
    if (!ic) {
      ic = document.createElement('i');
      ic.className = 'odie-ic';
      die.appendChild(ic);
    }
    const spinning = dice.phase === 'rolling' || (dice.phase === 'idle' && g.state === 'playing' && dice.timer < 2000);
    let icon = '•';
    let tone = '';
    if (spinning) icon = EVENT_INFO[dice.setup.faces[Math.floor(now / 160) % n]].icon ?? '•';
    else if (dice.phase !== 'idle' && dice.face) {
      const info = EVENT_INFO[dice.face];
      icon = info.icon ?? '•';
      tone = info.kind === 'debuff' ? ' debuff' : info.kind === 'buff' ? ' buff' : '';
    } else if (this.lastFace && now - this.faceShownAt < 2200) {
      const info = EVENT_INFO[this.lastFace];
      icon = info.icon ?? '•';
      tone = info.kind === 'debuff' ? ' debuff' : info.kind === 'buff' ? ' buff' : '';
    }
    const cls = `die-big odie ${shape}${spinning ? ' spin' : ''}${tone}`;
    if (die.className !== cls) die.className = cls;
    if (ic.textContent !== icon) ic.textContent = icon;
  }

  private updateDiceZone(g: Game, now: number): void {
    const dice = g.dice;
    const die = $('die');
    const count = $('dice-count');
    if (g.def?.ocean && dice) this.updateOceanDie(g, now);
    else if (die.classList.contains('odie')) {
      die.className = 'die-big';
      die.querySelector('.odie-ic')?.remove();
      this.pipsKey = '';
    }
    const dz = $('dice-zone');
    const setDzTone = (tone: string) => {
      dz.classList.remove('idle', 'debuff', 'buff', 'shieldface');
      if (tone) dz.classList.add(tone);
    };
    if (!dice) {
      this.setText('dice-title', 'Кубик выключен');
      this.setText('dice-sub', g.tutorial ? 'Урок без событий' : 'Режим без событий');
      this.setText('dice-count', '');
      setDzTone('');
      this.setPips(die, 6, 'idle');
      return;
    }
    if (g.state === 'gameOver' || g.state === 'levelComplete') {
      this.setText('dice-title', 'Кубик');
      this.setText('dice-sub', g.state === 'gameOver' ? 'Забег окончен' : 'Уровень пройден');
      this.setText('dice-count', '');
      setDzTone('idle');
      this.highlightFace(null);
      this.setPips(die, this.shownFaceNum || 6, 'idle');
      return;
    }
    const recent = now - this.faceShownAt < 2200 && this.lastFace;
    if (dice.phase === 'rolling') {
      if (now - this.rollPipsAt > 90) {
        this.rollPipsAt = now;
        this.setPips(die, 1 + Math.floor(Math.random() * 6), 'rolling');
      }
      this.setText('dice-title', dice.rare ? 'Редкое событие!' : 'Бросок…');
      this.setText('dice-sub', '');
      this.setText('dice-count', '');
      setDzTone('');
      this.highlightFace(null);
      return;
    }
    if (dice.phase === 'warning' || dice.phase === 'active' || recent) {
      const face = (dice.phase === 'idle' ? this.lastFace : dice.face) as EventKind;
      const info = EVENT_INFO[face];
      const cls = info.kind === 'debuff' ? 'debuff' : face === 'shield' ? 'shieldface' : info.kind === 'buff' ? 'buff' : '';
      this.setText('dice-title', info.name);
      let sub = info.desc;
      if (face === 'slow' && dice.phase === 'active') sub = g.slowOn ? 'Змейка медленнее — думайте' : 'Догоните синий фрукт';
      this.setText('dice-sub', sub);
      let cnt = '';
      if (dice.phase === 'warning') cnt = `через ${(dice.timer / 1000).toFixed(1)} с`;
      else if (dice.phase === 'active') cnt = `${(dice.timer / 1000).toFixed(1)} с`;
      this.setText('dice-count', cnt);
      count.className = 'dice-count ' + (info.kind === 'debuff' ? 'debuff' : 'buff');
      setDzTone(cls);
      this.highlightFace(this.shownFaceNum || null);
      this.setPips(die, this.shownFaceNum || 6, cls);
    } else {
      this.setText('dice-title', 'Кубик');
      this.setText('dice-sub', g.state === 'ready' ? 'Ждёт первого хода' : 'Следующий бросок');
      this.setText('dice-count', `${Math.ceil(dice.timer / 1000)} с`);
      count.className = 'dice-count';
      setDzTone('idle');
      this.highlightFace(null);
      this.setPips(die, this.shownFaceNum || 6, 'idle');
    }
  }

  private pipsKey = '';

  private setPips(die: HTMLElement, n: number, cls: string): void {
    if (die.classList.contains('odie')) return;
    const key = n + cls;
    if (this.pipsKey === key) return;
    this.pipsKey = key;
    const on = PIPS[n] ?? [];
    Array.from(die.children).forEach((s, k) => s.classList.toggle('p', on.includes(k)));
    die.classList.remove('idle', 'rolling', 'debuff', 'buff', 'shieldface');
    if (cls) die.classList.add(cls);
  }

  private renderFacesLegend(): void {
    const g = this.game!;
    const box = $('faces');
    if (!g.dice) {
      box.innerHTML = '';
      return;
    }
    const faces = g.dice.setup.script && !g.dice.setup.faces.length ? g.dice.setup.script : g.dice.setup.faces;
    box.innerHTML = faces
      .map((f, k) => {
        const info = EVENT_INFO[f];
        return `<li class="${info.kind === 'mixed' ? 'debuff' : info.kind}" data-n="${k + 1}"><b>${k + 1}</b>${info.name}</li>`;
      })
      .join('') + (g.dice.setup.rareChance > 0 ? `<li class="buff" data-n="0"><b>★</b>Редкое: ${Math.round(g.dice.setup.rareChance * 100)}%</li>` : '');
  }

  private highlightKey = -1;

  private highlightFace(n: number | null): void {
    const v = n ?? -1;
    if (v === this.highlightKey) return;
    this.highlightKey = v;
    $('faces').querySelectorAll('li').forEach((li) => li.classList.toggle('on', Number((li as HTMLElement).dataset.n) === v));
  }

  // ---------------- итоги ----------------

  private recordTable(g: Game): RecordTable | null {
    if (g.mode === 'zen') return null;
    if (g.mode === 'campaign') return g.endless ? 'endless' : null;
    return g.mode as RecordTable;
  }

  /** Отправка забега на сервер: счёт пересчитывается реплеем. */
  private async submit(g: Game, noteId: string): Promise<void> {
    const spec = this.spec;
    if (!spec || g.tainted || g.tutorial || g.mode === 'zen') return;
    const note = $(noteId);
    const prof = storage.profile();
    if (spec.mode === 'daily') {
      if (storage.dailyPlayed(spec.dailyKey!)) {
        note.textContent = 'Тренировка: в рейтинг идёт только первая попытка дня.';
        return;
      }
      storage.markDaily(spec.dailyKey!);
    }
    note.textContent = 'Отправляем результат…';
    try {
      const res = await api.submit({
        mode: g.mode,
        levelId: spec.def && spec.mode === 'campaign' ? spec.def.id : undefined,
        dailyKey: spec.dailyKey,
        seed: g.runSeed,
        startLevel: spec.startLevel,
        endless: spec.endless,
        inputs: g.log,
        clientScore: g.score,
        nickname: prof.nick || 'Игрок',
        deviceId: prof.deviceId,
      });
      note.textContent = res.accepted ? 'Результат принят в рейтинг ✓' : `Сервер не принял забег: ${res.reason ?? 'несовпадение реплея'}`;
    } catch {
      note.textContent = 'Рейтинг недоступен — результат сохранён локально.';
    }
  }

  private showLevelResult(): void {
    const g = this.game;
    if (!g || g.state !== 'levelComplete' || !g.lastResult) return;
    const r = g.lastResult;
    const def = g.def;
    const campaign = g.mode === 'campaign' && !!def;
    $('level-net').textContent = '';
    storage.bumpStats((s) => {
      s.levels++;
      s.bestCombo = Math.max(s.bestCombo, g.maxCombo);
    });
    if (campaign) {
      storage.saveLevel(def!.id, { stars: r.stars, score: r.levelScore, timeMs: r.timeMs });
      if (def!.id === LAST_TUTORIAL_ID) storage.saveProfile({ ...storage.profile(), tutorialSeen: true });
    }
    this.announceNewSkins();
    $('level-title').textContent = g.mode === 'zen' ? 'Поле расчищено!' : def ? (def.world === 0 ? `Урок «${def.name}» пройден` : `${def.name} — пройдено`) : `Уровень ${r.level} пройден`;
    $('result-stars').innerHTML = campaign && def!.world > 0 ? r.stars.map((on) => `<span class="${on ? 'on' : ''}">★</span>`).join('') : '';
    $('level-stats').innerHTML = `
      <dt>Очки за уровень</dt><dd>${fmtNum(r.levelScore)}</dd>
      <dt>Время</dt><dd>${fmtTime(r.timeMs)}</dd>
      <dt>Обезврежено мин</dt><dd>${r.defused}</dd>
      <dt>Лучшее комбо</dt><dd>×${g.maxCombo.toFixed(1)}</dd>
      <dt>Бонус за уровень</dt><dd>+${fmtNum(r.clearBonus)}</dd>
      <dt>Бонус за время</dt><dd>+${fmtNum(r.timeBonus)}</dd>
      <dt>Сид</dt><dd class="seed">${r.seed.toString(16).toUpperCase()}</dd>`;
    const btns = $('level-btns');
    const next = campaign ? nextLevelOf(def!.id) : undefined;
    const nextOpen = next && levelOpen(next);
    if (g.mode === 'zen' || g.mode === 'daily') {
      btns.innerHTML = `<button class="btn btn-primary" data-act="restart">Заново</button><button class="btn ghost" data-act="menu">Меню</button>`;
    } else if (campaign) {
      btns.innerHTML = `${nextOpen ? '<button class="btn btn-primary" data-act="nextdef">Дальше →</button>' : ''}<button class="btn ${nextOpen ? '' : 'btn-primary'}" data-act="restart">Заново</button><button class="btn ghost" data-act="menu">Карта</button>`;
    } else {
      btns.innerHTML = `<button class="btn btn-primary" data-act="next">Дальше →</button><button class="btn ghost" data-act="menu">Меню</button>`;
    }
    btns.querySelectorAll<HTMLElement>('[data-act]').forEach((b) =>
      b.addEventListener('click', () => {
        const a = b.dataset.act;
        if (a === 'restart') this.restart();
        else if (a === 'menu') this.toMenu();
        else if (a === 'nextdef' && next) {
          this.selectedId = next.id;
          this.startGame({ mode: 'campaign', def: next });
        } else this.nextLevel();
      }),
    );
    $('level-overlay').classList.add('show');
    if (campaign || g.mode === 'daily') void this.submit(g, 'level-net');
  }

  private nextLevel(): void {
    const g = this.game;
    if (!g) return;
    g.nextLevel();
    g.drainEvents();
    $('level-overlay').classList.remove('show');
    this.onNewBoard(true);
  }

  private showGameOver(): void {
    const g = this.game;
    if (!g || g.state !== 'gameOver') return;
    const table = this.recordTable(g);
    let place = 0;
    let best = 0;
    $('over-net').textContent = '';
    if (table) {
      place = storage.addRecord(table, {
        score: g.score,
        level: g.mode === 'marathon' || g.mode === 'hunt' ? g.field : g.level,
        fields: g.mode === 'marathon' || g.mode === 'hunt' ? g.field - 1 : undefined,
        seed: g.levelSeed,
        date: new Date().toISOString(),
      });
      best = storage.best(table);
      if (g.mode === 'marathon') storage.bumpStats((s) => (s.bestMarathon = Math.max(s.bestMarathon, g.score)));
    }
    $('over-cause').textContent = g.def?.ocean && (g.deathCause ?? 'mine') === 'mine' ? 'Разбудили фугу' : DEATH_TEXT[g.deathCause ?? 'mine'];
    const lvlLabel = g.mode === 'marathon' || g.mode === 'hunt' ? 'Расчищено полей' : 'Уровень';
    const lvlVal = g.mode === 'marathon' || g.mode === 'hunt' ? g.field - 1 : g.mode === 'zen' ? `${g.board.size}×${g.board.size}` : g.def ? g.def.name : g.level;
    $('over-stats').innerHTML = `
      <dt>Счёт</dt><dd class="total">${fmtNum(g.score)}</dd>
      <dt>${lvlLabel}</dt><dd>${lvlVal}</dd>
      <dt>Обезврежено мин</dt><dd>${g.defusedTotal}</dd>
      ${table ? `<dt>Рекорд</dt><dd>${fmtNum(best)}</dd>` : ''}
      <dt>Сид</dt><dd class="seed">${g.levelSeed.toString(16).toUpperCase()}</dd>
      ${place === 1 && g.score > 0 ? '<dt class="new-record">Новый рекорд!</dt><dd></dd>' : place > 1 ? `<dt>Место в таблице</dt><dd>${place}</dd>` : ''}`;
    $('over-overlay').classList.add('show');
    if (g.mode !== 'campaign' || g.endless) void this.submit(g, 'over-net');
  }
}
