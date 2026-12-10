/** Существо на экранах аркады — тот же игровой рендер, что и в уровне (drawHubHero → drawAmoeba / drawCreature / drawLizard). Свои спрайты не рисуем. */
import { drawHubHero } from '../../evo/evo-app';

const cache = new Map<number, string>();

/** Живой холст героя: анимирует drawHubHero, пока холст в документе (отсоединили — цикл сам остановится). */
export function mountHero(cv: HTMLCanvasElement, form: number): void {
  drawHubHero(cv, form, undefined);
}

/** Статичный снимок существа формы `form` (PNG data-URL, прозрачный фон, обрезан по телу). null — холст недоступен (тесты). */
export function creatureSnapshot(form: number): string | null {
  if (typeof document === 'undefined') return null;
  const hit = cache.get(form);
  if (hit) return hit;
  try {
    // Холст вне документа: drawHubHero рисует один кадр и не запускает цикл анимации — в игру ничего не стоит.
    const src = document.createElement('canvas');
    drawHubHero(src, form, undefined);
    const ctx = src.getContext('2d');
    if (!ctx || !src.width) return null;
    const { width: w, height: h } = src;
    const d = ctx.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return null;
    const pad = Math.round(w * 0.02);
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
    x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 1;
    out.height = y1 - y0 + 1;
    out.getContext('2d')!.drawImage(src, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    const url = out.toDataURL('image/png');
    cache.set(form, url);
    return url;
  } catch {
    return null;
  }
}

/** Подставить снимки в <img data-creature="N"> внутри `root`; пока снимка нет — остаётся запасной src из кита. */
export function hydrateCreatures(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>('img[data-creature]').forEach((im) => {
    const url = creatureSnapshot(Number(im.dataset.creature));
    if (url) im.src = url;
  });
}

/** Кладёт снимок в CSS-переменную `--creature` (для фонов в arcade.css). */
export function setCreatureVar(el: HTMLElement, form: number): void {
  const url = creatureSnapshot(form);
  if (url) el.style.setProperty('--creature', `url("${url}")`);
}
