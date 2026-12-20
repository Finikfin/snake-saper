// Режим «Альтернативный»: правило «окна» — на границе поляны всегда есть открытая клетка с цифрой 0.
//
// Почему это работает при ЛЮБОМ порядке копания. Пусть V — клетки с УО 0, до которых можно дойти по нулям
// от нуля на поляне змейки. Если каждая закрытая безопасная клетка соседствует с какой-то клеткой из V, то
// пока такая клетка осталась, цепочка нулей от поляны до неё где-то переходит из открытого в закрытое —
// там и стоит открытый ноль с закрытым соседом. Клетка без соседа-нуля, наоборот, может остаться последней,
// и окна не будет, поэтому условие не только достаточное, но и необходимое.

/** Поле в виде массивов (индекс y*w + x). */
export interface ClueGrid {
  w: number;
  h: number;
  /** Сквозные края: змейка через них проходит, но цифры через край не считают. */
  wrap: boolean;
  wall: Uint8Array;
  mine: Uint8Array;
  open: Uint8Array;
}

/** Соседи по кругу внутри поля. */
export function around(g: { w: number; h: number }, i: number): number[] {
  const x = i % g.w;
  const y = (i - x) / g.w;
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      if (x + dx >= 0 && y + dy >= 0 && x + dx < g.w && y + dy < g.h) out.push((y + dy) * g.w + x + dx);
    }
  }
  return out;
}

/**
 * Соседи, до которых от нуля можно доползти: по стороне или по диагонали, если хотя бы одна из двух
 * общих клеток — не стена (обе общие клетки — соседи нуля, значит безопасны).
 */
function steps(g: ClueGrid, i: number): number[] {
  const x = i % g.w;
  const y = (i - x) / g.w;
  return around(g, i).filter((j) => {
    if (g.wall[j]) return false;
    const jx = j % g.w;
    const jy = (j - jx) / g.w;
    return jx === x || jy === y || !g.wall[y * g.w + jx] || !g.wall[jy * g.w + x];
  });
}

export function numbersOf(g: ClueGrid): Uint8Array {
  const out = new Uint8Array(g.w * g.h);
  for (let i = 0; i < out.length; i++) if (g.mine[i]) for (const j of around(g, i)) out[j]++;
  return out;
}

/** Куда змейка может доползти от from, если ходить только по клеткам ok (по сторонам, с учётом сквозных краёв). */
export function flood(g: ClueGrid, from: number, ok: (i: number) => boolean): Uint8Array {
  const seen = new Uint8Array(g.w * g.h);
  if (!ok(from)) return seen;
  seen[from] = 1;
  const q = [from];
  for (let h = 0; h < q.length; h++) {
    const x = q[h] % g.w;
    const y = (q[h] - x) / g.w;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      let nx = x + dx;
      let ny = y + dy;
      if (g.wrap) {
        nx = (nx + g.w) % g.w;
        ny = (ny + g.h) % g.h;
      } else if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
      const j = ny * g.w + nx;
      if (seen[j] || !ok(j)) continue;
      seen[j] = 1;
      q.push(j);
    }
  }
  return seen;
}

/** Открытые клетки, по которым змейка может ползать от from (её поляна). */
export function gladeOf(g: ClueGrid, from: number): Uint8Array {
  return flood(g, from, (i) => !!g.open[i] && !g.wall[i]);
}

/** Окна: нули на поляне змейки, рядом с которыми есть закрытая клетка (она точно безопасна). */
export function windows(g: ClueGrid, from: number): number[] {
  const num = numbersOf(g);
  const glade = gladeOf(g, from);
  const out: number[] = [];
  for (let i = 0; i < num.length; i++) if (glade[i] && num[i] === 0 && steps(g, i).some((j) => !g.open[j])) out.push(i);
  return out;
}

/** Окно будет всегда, пока остаются закрытые безопасные клетки, — как бы игрок ни копал. */
export function cluesHold(g: ClueGrid, from: number): boolean {
  const num = numbersOf(g);
  const glade = gladeOf(g, from);
  const zero = (i: number) => num[i] === 0 && !g.mine[i] && !g.wall[i];
  const V = new Uint8Array(num.length);
  const covered = new Uint8Array(num.length);
  const q: number[] = [];
  for (let i = 0; i < num.length; i++) {
    if (glade[i] && zero(i)) {
      V[i] = 1;
      q.push(i);
    }
  }
  for (let h = 0; h < q.length; h++) {
    for (const j of steps(g, q[h])) {
      covered[j] = 1;
      if (!V[j] && zero(j)) {
        V[j] = 1;
        q.push(j);
      }
    }
  }
  for (let i = 0; i < num.length; i++) if (!g.open[i] && !g.wall[i] && !g.mine[i] && !covered[i]) return false;
  return true;
}
