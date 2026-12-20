/** T-323: демо «Рассыпанная длина» (T-322). Включается ссылкой ?scatter=1; без параметра ничего не меняется. */
import type { Arena } from '../sim/arena';

/** Сколько секунд живёт рассыпанная ягода (демо). */
export const SCATTER_SEC = 8;
/** Последние секунды, когда ягода мигает. */
export const BLINK_SEC = 3;

export function scatterOn(search: string = location.search): boolean {
  return /[?&]scatter(=1|=true|=on)?(&|$)/.test(search);
}

/** Доля оставшейся жизни (0..1) и признак «мигает сейчас». */
export function scatterPhase(leftSec: number, totalSec: number, nowMs: number): { frac: number; show: boolean } {
  const frac = Math.max(0, Math.min(1, leftSec / totalSec));
  const blinking = leftSec <= BLINK_SEC;
  // Чем меньше осталось, тем чаще: период 400 мс → 180 мс.
  const period = blinking ? 180 + 220 * Math.min(1, leftSec / BLINK_SEC) : 0;
  const show = !blinking || Math.floor(nowMs / (period / 2)) % 2 === 0;
  return { frac, show };
}

/** Кольцо-таймер вокруг каждой тающей ягоды: дуга убывает, в конце кольцо мигает красным. */
export function drawScatter(
  canvas: HTMLCanvasElement,
  arena: Arena,
  toScreen: (x: number, y: number) => { x: number; y: number },
  cell: number,
  nowMs: number,
): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const r = canvas.getBoundingClientRect();
  const bw = Math.round(r.width * dpr);
  const bh = Math.round(r.height * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  const map = (arena as unknown as { scattered: Map<number, number> })['scattered'];
  if (!map || !map.size) return;
  const total = arena.rules.scatterLoss;
  const world = arena.run.world;
  const lw = Math.max(6, cell * 0.15);
  ctx.lineCap = 'round';
  for (const [k, due] of map) {
    const left = ((due - arena.tickCount) * arena.rules.tickMs) / 1000;
    const { frac, show } = scatterPhase(left, total, nowMs);
    if (!show) continue;
    const q = world.near(k, 0, 0);
    const p = toScreen(q.x, q.y);
    const hot = left <= BLINK_SEC;
    const end = -Math.PI / 2 + Math.PI * 2 * frac;
    // Бледный полный круг-«рельса»: видно, сколько дуги уже ушло.
    ctx.strokeStyle = 'rgba(20,16,42,0.55)';
    ctx.lineWidth = lw + 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, cell * 0.5, 0, Math.PI * 2);
    ctx.stroke();
    // Тёмная подложка даёт контраст на любом фоне, поверх — цветная дуга.
    ctx.strokeStyle = 'rgba(20,16,42,0.85)';
    ctx.lineWidth = lw + 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, cell * 0.5, -Math.PI / 2, end);
    ctx.stroke();
    ctx.strokeStyle = hot ? '#ff4a3d' : '#ffe27a';
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(p.x, p.y, cell * 0.5, -Math.PI / 2, end);
    ctx.stroke();
  }
}
