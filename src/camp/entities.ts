// Патч 2026-12-03: экспериментальные сущности на поле. Появляются только на редких уровнях
// (ручки «Новые сущности» и «Доля уровней с сущностью»), не в обычном спавне — механики на рассмотрении.
// Каждая срабатывает, когда голова заходит в её клетку.
import { cellIndex, startPocket, type LevelLayout } from './level-world';

export type EntityKind = 'cache' | 'shell' | 'spore' | 'vinegar' | 'whirl' | 'current' | 'slime' | 'magnet' | 'key' | 'egg';

/** Имя (тост при срабатывании) и что делает — для настроек и дизайнера. */
export const ENTITY_INFO: Record<EntityKind, { name: string; does: string }> = {
  cache: { name: 'Кладовая', does: 'Спрятана под клеткой: раскопал — вокруг высыпают 4 ягоды.' },
  shell: { name: 'Ракушка', does: 'Щит на 30 с: одна мина не страшна.' },
  spore: { name: 'Гриб-радар', does: 'Показывает все мины в радиусе 3.' },
  vinegar: { name: 'Уксус', does: 'Хвост короче на 3.' },
  whirl: { name: 'Водоворот', does: 'Пара воронок: нырнул в одну — вынырнул из другой.' },
  current: { name: 'Течение', does: 'Разворачивает змейку по стрелке.' },
  slime: { name: 'Слизь', does: 'Липкая: 4 с ползёшь медленнее.' },
  magnet: { name: 'Магнит', does: 'Притягивает и съедает все ягоды на поле.' },
  key: { name: 'Ключ', does: 'Открывает ворота у портала.' },
  egg: { name: 'Яйцо', does: 'Из него вылупляется золотой плод.' },
};

const ORDER: EntityKind[] = ['cache', 'shell', 'spore', 'vinegar', 'whirl', 'current', 'slime', 'magnet', 'key', 'egg'];

const N4: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** Какая сущность на уровне n (или null). Детерминированно от номера. */
export function entityOf(n: number, rate: number, hasWalledExit: boolean): EntityKind | null {
  if (rate <= 0 || n < 3) return null;
  const h = ((Math.imul(n, 2654435761) >>> 0) % 1000) / 1000;
  if (h >= rate) return null;
  let kind = ORDER[(n * 7 + 3) % ORDER.length];
  if (kind === 'key' && !hasWalledExit) kind = 'egg';
  return kind;
}

/**
 * Расставить сущность на готовой раскладке: безопасные клетки подальше от старта.
 * Ключ: щель у портала становится воротами, сам ключ — далеко от портала.
 */
export function placeEntity(L: LevelLayout, kind: EntityKind, rnd: () => number): boolean {
  const mines = new Set(L.mines);
  const walls = new Set(L.walls);
  const pocket = new Set(startPocket(L));
  const crust = new Set(L.crust ?? []);
  const chests = new Set(L.chests);
  const sx = L.start % L.w;
  const sy = Math.floor(L.start / L.w);
  const far = (q: number, d: number) => {
    let dx = Math.abs((q % L.w) - sx);
    let dy = Math.abs(Math.floor(q / L.w) - sy);
    if (L.wrap) {
      dx = Math.min(dx, L.w - dx);
      dy = Math.min(dy, L.h - dy);
    }
    return dx + dy >= d;
  };
  const ok = (q: number) => q >= 0 && !mines.has(q) && !walls.has(q) && !pocket.has(q) && !crust.has(q) && !chests.has(q) && q !== L.exit && !(L.items ?? []).some((it) => it.at === q);
  const cells: number[] = [];
  for (let q = 0; q < L.w * L.h; q++) if (ok(q) && far(q, 3)) cells.push(q);
  const pick = (): number => (cells.length ? cells.splice(Math.floor(rnd() * cells.length), 1)[0] : -1);
  L.items = L.items ?? [];
  if (kind === 'key') {
    if (L.exit < 0) return false;
    const ex = L.exit % L.w;
    const ey = Math.floor(L.exit / L.w);
    const gap = N4.map(([dx, dy]) => cellIndex(L, ex + dx, ey + dy)).find((q) => q >= 0 && !walls.has(q));
    if (gap === undefined) return false;
    const at = pick();
    if (at < 0) return false;
    L.items.push({ at: gap, kind: 'door' }, { at, kind: 'key' });
    return true;
  }
  if (kind === 'whirl') {
    const a = pick();
    const b = pick();
    if (a < 0 || b < 0) return false;
    L.items.push({ at: a, kind, to: b }, { at: b, kind, to: a });
    return true;
  }
  const count = kind === 'current' || kind === 'slime' ? 2 : 1;
  for (let k = 0; k < count; k++) {
    const at = pick();
    if (at < 0) return k > 0;
    // Течение: стрелка в случайную сторону (to — номер стороны 0–3: вверх, вправо, вниз, влево).
    L.items.push(kind === 'current' ? { at, kind, to: Math.floor(rnd() * 4) } : { at, kind });
  }
  return true;
}
