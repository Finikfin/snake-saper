/**
 * Быстрая проверка правила окна (T-300): тот же ответ, что у `cluesHold` из src/alt/clues.ts,
 * но без выделения массивов соседей на каждую клетку — таблицы соседей считаются один раз на размер поля.
 * Арена зовёт проверку по нескольку раз за тик, когда подбирает клетку для зарастания.
 */
import type { ClueGrid } from '../../alt/clues';

export interface Tables {
  /** Соседи по кругу внутри поля: ndx[start[i] .. start[i + 1]). */
  start: Int32Array;
  ndx: Int32Array;
  /** Соседи по сторонам (4) со сквозными краями или без них: q4[i * 4 + d], -1 — нет клетки. */
  q4: Int32Array;
}

const cache = new Map<string, Tables>();

/** Рабочие массивы одного размера поля: проверка синхронная, поэтому переиспользуем их, а не выделяем заново. */
interface Scratch {
  num: Uint8Array;
  glade: Uint8Array;
  V: Uint8Array;
  covered: Uint8Array;
  q: Int32Array;
}
const scratch = new Map<number, Scratch>();

function scratchFor(n: number): Scratch {
  let s = scratch.get(n);
  if (!s) {
    s = { num: new Uint8Array(n), glade: new Uint8Array(n), V: new Uint8Array(n), covered: new Uint8Array(n), q: new Int32Array(n) };
    scratch.set(n, s);
  }
  return s;
}

export function tables(w: number, h: number, wrap: boolean): Tables {
  const id = `${w}x${h}${wrap ? 'w' : ''}`;
  let t = cache.get(id);
  if (t) return t;
  const n = w * h;
  const start = new Int32Array(n + 1);
  const list: number[] = [];
  const q4 = new Int32Array(n * 4).fill(-1);
  for (let i = 0; i < n; i++) {
    const x = i % w;
    const y = (i - x) / w;
    start[i] = list.length;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h) list.push((y + dy) * w + x + dx);
      }
    }
    [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dy], d) => {
      let nx = x + dx;
      let ny = y + dy;
      if (wrap) {
        nx = (nx + w) % w;
        ny = (ny + h) % h;
      } else if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
      q4[i * 4 + d] = ny * w + nx;
    });
  }
  start[n] = list.length;
  t = { start, ndx: Int32Array.from(list), q4 };
  cache.set(id, t);
  return t;
}

/** То же, что `cluesHold(g, from)`: окно будет всегда, пока остаются закрытые безопасные клетки. */
export function cluesHoldFast(g: ClueGrid, from: number): boolean {
  const { w, h } = g;
  const n = w * h;
  const { start, ndx, q4 } = tables(w, h, g.wrap);
  const { wall, mine, open } = g;

  const { num, glade, V, covered, q } = scratchFor(n);
  num.fill(0);
  glade.fill(0);
  V.fill(0);
  covered.fill(0);
  for (let i = 0; i < n; i++) if (mine[i]) for (let p = start[i]; p < start[i + 1]; p++) num[ndx[p]]++;

  // Поляна змейки: открытые клетки, до которых можно доползти от from по сторонам.
  let qn = 0;
  if (from >= 0 && from < n && open[from] && !wall[from]) {
    glade[from] = 1;
    q[qn++] = from;
    for (let hd = 0; hd < qn; hd++) {
      const b = q[hd] * 4;
      for (let d = 0; d < 4; d++) {
        const j = q4[b + d];
        if (j < 0 || glade[j] || !open[j] || wall[j]) continue;
        glade[j] = 1;
        q[qn++] = j;
      }
    }
  }

  // V — нули, до которых можно дойти по нулям от поляны; covered — их соседи, куда можно ступить.
  const zero = (i: number) => num[i] === 0 && !mine[i] && !wall[i];
  qn = 0;
  for (let i = 0; i < n; i++) {
    if (glade[i] && zero(i)) {
      V[i] = 1;
      q[qn++] = i;
    }
  }
  for (let hd = 0; hd < qn; hd++) {
    const i = q[hd];
    const x = i % w;
    const y = (i - x) / w;
    for (let p = start[i]; p < start[i + 1]; p++) {
      const j = ndx[p];
      if (wall[j]) continue;
      const jx = j % w;
      const jy = (j - jx) / w;
      if (!(jx === x || jy === y || !wall[y * w + jx] || !wall[jy * w + x])) continue;
      covered[j] = 1;
      if (!V[j] && zero(j)) {
        V[j] = 1;
        q[qn++] = j;
      }
    }
  }
  for (let i = 0; i < n; i++) if (!open[i] && !wall[i] && !mine[i] && !covered[i]) return false;
  return true;
}
