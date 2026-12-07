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
 * Патч 2: на каких уровнях эпохи какой предмет (эпоха → номер уровня → предмет).
 * Течения и водовороты — там, где есть перегородки и сквозные края; ключ — на уровнях с порталом.
 */
const PLAN: Record<number, EntityKind>[] = [
  { 3: 'shell', 6: 'cache', 9: 'whirl', 11: 'spore' },
  { 2: 'current', 5: 'whirl', 8: 'magnet', 10: 'spore' },
  { 3: 'egg', 6: 'current', 10: 'key' },
  { 4: 'vinegar', 8: 'slime', 11: 'shell' },
  { 3: 'current', 7: 'magnet', 10: 'whirl' },
  { 3: 'cache', 7: 'key', 10: 'vinegar' },
  { 2: 'spore', 6: 'slime', 9: 'current' },
  { 4: 'whirl', 8: 'egg', 11: 'magnet' },
  { 3: 'current', 7: 'key', 10: 'whirl' },
];

export function plannedEntity(epoch: number, i: number, hasWalledExit: boolean): EntityKind | null {
  const kind = PLAN[epoch]?.[i] ?? null;
  return kind === 'key' && !hasWalledExit ? 'egg' : kind;
}

/**
 * Расставить сущность на готовой раскладке: безопасные клетки подальше от старта.
 * Ключ: щель у портала становится воротами, сам ключ — далеко от портала.
 */
export function placeEntity(L: LevelLayout, kind: EntityKind, rnd: () => number, smart = false): boolean {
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
  // Расстояние между клетками (по сторонам, с учётом сквозных краёв).
  const dist = (a: number, b: number) => {
    let dx = Math.abs((a % L.w) - (b % L.w));
    let dy = Math.abs(Math.floor(a / L.w) - Math.floor(b / L.w));
    if (L.wrap) {
      dx = Math.min(dx, L.w - dx);
      dy = Math.min(dy, L.h - dy);
    }
    return dx + dy;
  };
  const count_ = (q: number, r: number, set: Set<number>) => {
    let n = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const i = cellIndex(L, (q % L.w) + dx, Math.floor(q / L.w) + dy);
      if (i >= 0 ? set.has(i) : set === walls) n++;
    }
    return n;
  };
  // Куда смотрит течение: сторона с самым длинным прямым путём без мин и стен.
  const run = (q: number, d: number) => {
    let n = 0;
    while (n < 5) {
      const i = cellIndex(L, (q % L.w) + N4[d][0] * (n + 1), Math.floor(q / L.w) + N4[d][1] * (n + 1));
      if (i < 0 || walls.has(i) || mines.has(i)) break;
      n++;
    }
    return n;
  };
  const bestDir = (q: number) => [0, 1, 2, 3].reduce((a, d) => (run(q, d) > run(q, a) ? d : a), 0);
  const goalCells = [...L.chests, ...(L.exit >= 0 ? [L.exit] : [])];
  // Чем выше оценка, тем уместнее предмет в клетке.
  const score = (q: number): number => {
    switch (kind) {
      case 'shell':
      case 'spore':
        return count_(q, 2, mines); // перед самым густым скоплением мин
      case 'cache':
        return count_(q, 1, mines); // клад в окружении мин
      case 'vinegar':
        return count_(q, 1, walls) + count_(q, 1, mines); // в тесном месте, где хвост мешает
      case 'slime':
        return goalCells.length ? -Math.min(...goalCells.map((c) => dist(q, c))) : count_(q, 1, mines); // сторожит подход к цели
      case 'current':
        return run(q, bestDir(q)) + count_(q, 1, mines) * 0.5; // разгон по коридору мимо мин
      case 'key':
        return L.exit >= 0 ? dist(q, L.exit) : 0; // ключ — в другом конце поля от портала
      case 'whirl': {
        const first = (L.items ?? []).find((it) => it.kind === 'whirl_a');
        return first ? dist(q, first.at) + count_(q, 1, walls) : count_(q, 1, walls) - dist(q, L.start) * 0.2; // пара — по разные стороны перегородок
      }
      default:
        return dist(q, L.start); // яйцо и магнит — награда за дальний поход
    }
  };
  const pick = (): number => {
    if (!cells.length) return -1;
    if (!smart) return cells.splice(Math.floor(rnd() * cells.length), 1)[0];
    let best = 0;
    let top = -Infinity;
    cells.forEach((q, j) => {
      const v = score(q) + rnd() * 0.5;
      if (v > top) {
        top = v;
        best = j;
      }
    });
    const [q] = cells.splice(best, 1);
    // Два одинаковых предмета не ставим вплотную.
    if (kind === 'current' || kind === 'slime') for (let j = cells.length - 1; j >= 0; j--) if (dist(cells[j], q) < 3) cells.splice(j, 1);
    return q;
  };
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
    if (a >= 0) L.items.push({ at: a, kind: 'whirl_a' });
    const b = pick();
    if (a >= 0) L.items.pop();
    if (a < 0 || b < 0) return false;
    L.items.push({ at: a, kind, to: b }, { at: b, kind, to: a });
    return true;
  }
  const count = kind === 'current' || kind === 'slime' ? 2 : 1;
  for (let k = 0; k < count; k++) {
    const at = pick();
    if (at < 0) return k > 0;
    // Течение: стрелка в случайную сторону (to — номер стороны 0–3: вверх, вправо, вниз, влево).
    L.items.push(kind === 'current' ? { at, kind, to: smart ? bestDir(at) : Math.floor(rnd() * 4) } : { at, kind });
  }
  return true;
}
