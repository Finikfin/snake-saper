// vite-node scripts/gen-proto.ts — подбор раскладок мин для прототипов ядра.
// Перебирает случайные раскладки, оставляет проходимые без угадываний, печатает лучшие.
// Найденные координаты переносятся вручную в src/proto/levels.ts.
import { PROTO_LEVELS, type ProtoLevel } from '../src/proto/levels';
import { checkLevel } from '../src/proto/check';

let seed = 12345;
const rnd = (n: number) => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return (seed >>> 8) % n;
};
const WANT = [2, 4, 5, 7, 10];

for (const base of PROTO_LEVELS) {
  const want = WANT[base.n - 1];
  const [sx, sy] = base.start;
  const banned = new Set<string>();
  for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 1; dx++) banned.add(`${sx + dx},${sy + dy}`);
  if (base.exit) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) banned.add(`${base.exit[0] + dx},${base.exit[1] + dy}`);
  let best: { l: ProtoLevel; score: number; info: string } | null = null;
  for (let t = 0; t < 6000; t++) {
    const mines: [number, number][] = [];
    const has = (x: number, y: number) => mines.some((m) => m[0] === x && m[1] === y);
    while (mines.length < want) {
      const x = rnd(base.size);
      const y = rnd(base.size);
      if (banned.has(`${x},${y}`) || has(x, y)) continue;
      mines.push([x, y]);
    }
    const adj = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
    const touch = (a: [number, number], b: [number, number]) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) === 1;
    let pairs = 0;
    let touches = 0;
    for (let i = 0; i < mines.length; i++) for (let j = i + 1; j < mines.length; j++) {
      if (adj(mines[i], mines[j])) pairs++;
      if (touch(mines[i], mines[j])) touches++;
    }
    if (base.n === 3 ? pairs !== 1 || touches !== 1 : touches > (base.n >= 4 ? 1 : 0)) continue;
    const l = { ...base, mines };
    const r = checkLevel(l);
    if (!r.ok || r.maxNumber > 3) continue;
    const safeCells = base.size * base.size - want;
    const frac = r.startOpen / safeCells;
    if (frac > (base.n === 1 ? 0.7 : 0.45)) continue;
    const score = r.rounds * 2 - frac * 10 + Math.random() * 0.01;
    if (!best || score > best.score) best = { l, score, info: `rounds ${r.rounds} startOpen ${r.startOpen}/${safeCells} max ${r.maxNumber}` };
  }
  if (!best) {
    console.log(base.n, 'НЕ НАЙДЕНО');
    continue;
  }
  console.log(base.n, best.info, JSON.stringify(best.l.mines));
}
