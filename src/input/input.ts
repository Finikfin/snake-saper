import type { Dir } from '../core/types';
import type { ControlScheme, TouchMode } from '../storage/storage';

export interface InputHandlers {
  dir(d: Dir): void;
  pause(): void;
  restart(): void;
  /** Флажок на клетке под точкой (координаты в пикселях canvas CSS). */
  flagAt(px: number, py: number): void;
  /** Режим трейла: начали вести палец/мышь по полю. */
  trailStart(px: number, py: number): void;
  trailMove(px: number, py: number): void;
  /** Режим трейла: короткое касание без движения — убрать трейл. */
  trailTap(): void;
  debug(n: number): void;
  anyKey(): void;
}

const ARROWS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const WASD: Record<string, Dir> = { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };

/** Смещение по оси, после которого свайп срабатывает сразу (15.15). */
const SWIPE_PX = 16;
/** Сдвиг, после которого касание — рисование, а не тап. */
const DRAG_PX = 8;
const DOUBLE_TAP_MS = 300;

interface Press {
  id: number;
  x: number;
  y: number;
  /** Точка отсчёта свайпа — переносится после каждого поворота. */
  ax: number;
  ay: number;
  last: Dir | null;
  moved: boolean;
  onCanvas: boolean;
  trail: boolean;
  mouse: boolean;
}

/**
 * Ввод: клавиатура по keydown, свайпы по pointermove без ожидания отпускания,
 * свайп можно начинать в любом месте экрана. Флажок — двойное касание (мышь — клик).
 */
export class Input {
  scheme: ControlScheme = 'both';
  mode: TouchMode = 'swipe';
  debugEnabled = false;
  enabled = true;
  private press: Press | null = null;
  private lastTap = { t: -1e9, x: 0, y: 0 };

  constructor(private canvas: HTMLCanvasElement, private h: InputHandlers) {
    window.addEventListener('keydown', (e) => this.onKey(e));
    const area = (canvas.closest('.game-screen') as HTMLElement | null) ?? document.body;
    area.addEventListener('contextmenu', (e) => e.preventDefault());
    area.addEventListener('pointerdown', (e) => this.onDown(e), { passive: false });
    window.addEventListener('pointermove', (e) => this.onMove(e), { passive: false });
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', () => (this.press = null));
    // Без прокрутки и масштабирования страницы жестами в игре.
    area.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    area.addEventListener('touchstart', (e) => {
      if ((e.target as HTMLElement).closest('button, a, input, select, .overlay.show')) return;
      e.preventDefault();
    }, { passive: false });
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.enabled) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    let d: Dir | undefined;
    if (this.scheme !== 'wasd') d = ARROWS[e.code];
    if (!d && this.scheme !== 'arrows') d = WASD[e.code];
    if (d) {
      e.preventDefault();
      this.h.anyKey();
      this.h.dir(d);
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      this.h.pause();
      return;
    }
    if (e.code === 'KeyR') {
      this.h.restart();
      return;
    }
    if (this.debugEnabled && /^Digit[0-9]$/.test(e.code)) this.h.debug(Number(e.code.slice(5)));
  }

  private local(x: number, y: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [x - r.left, y - r.top];
  }

  private onDown(e: PointerEvent): void {
    if (!this.enabled) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, select, label, .overlay.show')) return;
    this.h.anyKey();
    const mouse = e.pointerType === 'mouse';
    const onCanvas = target === this.canvas;
    if (mouse && e.button === 2) {
      if (onCanvas) {
        const [px, py] = this.local(e.clientX, e.clientY);
        this.h.flagAt(px, py);
      }
      return;
    }
    if (mouse && e.button !== 0) return;
    e.preventDefault();
    const trail = this.mode === 'trail' && onCanvas;
    this.press = { id: e.pointerId, x: e.clientX, y: e.clientY, ax: e.clientX, ay: e.clientY, last: null, moved: false, onCanvas, trail, mouse };
    if (trail) {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        /* не критично */
      }
    }
  }

  private onMove(e: PointerEvent): void {
    const p = this.press;
    if (!p || p.id !== e.pointerId || !this.enabled) return;
    if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) >= DRAG_PX) {
      p.moved = true;
      if (p.trail) {
        const [px, py] = this.local(p.x, p.y);
        this.h.trailStart(px, py);
      }
    }
    if (p.trail) {
      if (p.moved) {
        const [px, py] = this.local(e.clientX, e.clientY);
        this.h.trailMove(px, py);
      }
      return;
    }
    // Свайп: направление уходит в очередь сразу, как только смещение превысило порог.
    const dx = e.clientX - p.ax;
    const dy = e.clientY - p.ay;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    e.preventDefault();
    const d: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    p.ax = e.clientX;
    p.ay = e.clientY;
    if (d === p.last) return;
    p.last = d;
    this.h.dir(d);
  }

  private onUp(e: PointerEvent): void {
    const p = this.press;
    this.press = null;
    if (!p || p.id !== e.pointerId || p.moved || !p.onCanvas) return;
    const [px, py] = this.local(e.clientX, e.clientY);
    // Мышь: клик — флажок (в режиме трейла клик стирает путь).
    if (p.mouse) {
      if (p.trail) this.h.trailTap();
      else this.h.flagAt(px, py);
      return;
    }
    // Касание: двойное — флажок, одиночное в режиме трейла — стереть путь.
    const now = performance.now();
    const dbl = now - this.lastTap.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - this.lastTap.x, e.clientY - this.lastTap.y) < 30;
    if (dbl) {
      this.lastTap.t = -1e9;
      this.h.flagAt(px, py);
      navigator.vibrate?.(15);
      return;
    }
    this.lastTap = { t: now, x: e.clientX, y: e.clientY };
    if (p.trail) this.h.trailTap();
  }
}
