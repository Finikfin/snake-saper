// vite-node scripts/gen-hand-levels.ts — черновик уровней 1–5 каждой эпохи для src/camp/hand-levels.json.
// Первые уровни — мягкий вход: мин меньше, чем по таблице плотности; уровни 1–3 решаются одним
// правилом одной цифры (без правила подмножества), число раундов вывода растёт от уровня к уровню.
// Раскладка должна проходиться и со сквозными краями, и со стенами. Результат замораживается в JSON
// и дальше правится вручную; скрипт нужен только для первого черновика.
import { writeFileSync } from 'node:fs';
import { CAMP_DEFAULTS } from '../src/camp/config';
import { EPOCH_COUNT, generateLayout, layoutRows, levelGoals, levelNumber, levelParams, parseHand, solveRounds, wrapNeed } from '../src/camp/levels';

/** Мин на уровнях 1–5: эпоха 0, эпоха 1, дальше — доля от таблицы плотности. */
const MINES: Record<number, number[]> = { 0: [2, 3, 3, 3, 4], 1: [3, 3, 4, 4, 5] };
/** Желаемое число раундов вывода (чем больше — тем дольше думать). */
const ROUNDS = [2, 3, 3, 4, 5];

const out: { n: number; rows: string[]; goals: unknown }[] = [];
for (let e = 0; e < EPOCH_COUNT; e++) {
  for (let i = 1; i <= 5; i++) {
    const n = levelNumber(e, i);
    const goals = levelGoals(e, i);
    const { size, density } = levelParams(e, i, CAMP_DEFAULTS);
    const mines = MINES[e]?.[i - 1] ?? Math.max(3, Math.round(size * size * density * (0.55 + i * 0.07)));
    let best: { rows: string[]; score: number } | null = null;
    for (let t = 0; t < 2500; t++) {
      const L = generateLayout(e, i, CAMP_DEFAULTS, (Math.imul(n, 0x2c1b3c6d) ^ Math.imul(t + 7, 0x297a2d39)) | 0, mines);
      if (!L) continue;
      const rows = layoutRows(L);
      if (out.some((o) => o.rows.join() === rows.join())) continue;
      // Первый «сапёр» (уровень 3): одиночная мина в углу — обвить можно сразу, длиной 3.
      if (i === 3) {
        const set = new Set(L.mines);
        const lone = (m: number) => {
          const x = m % L.w;
          const y = Math.floor(m / L.w);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const ax = x + dx;
            const ay = y + dy;
            if ((dx || dy) && ax >= 0 && ay >= 0 && ax < L.w && ay < L.h && set.has(ay * L.w + ax)) return false;
          }
          return true;
        };
        if (!L.mines.some((m) => lone(m) && wrapNeed(L, m) <= 3)) continue;
      }
      const simple = i <= 3;
      const rWrap = solveRounds(parseHand({ n, rows, goals }, true), e, !simple);
      const rWall = solveRounds(parseHand({ n, rows, goals }, false), e, !simple);
      if (rWrap < 0 || rWall < 0) continue;
      const score = Math.abs(Math.max(rWrap, rWall) - ROUNDS[i - 1]);
      if (!best || score < best.score) best = { rows, score };
      if (best.score === 0 && t > 300) break;
    }
    if (!best) throw new Error(`уровень ${n}: не нашёл раскладку`);
    out.push({ n, rows: best.rows, goals });
    console.log(`${n} (эпоха ${e}, ${i}) мин ${mines}\n  ${best.rows.join('\n  ')}`);
  }
}
writeFileSync(new URL('../src/camp/hand-levels.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(`записано уровней: ${out.length}`);
