// npm run bake: для каждой карты кампании перебирает сиды и записывает первый,
// на котором раскладка мин проходит проверки 15.6 с первой попытки и с полным числом мин.
import { writeFileSync } from 'node:fs';
import { Game } from '../src/core/game';
import { LEVELS } from '../src/levels/campaign';

function hashId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// На карту — пул из POOL сидов: каждая попытка уровня берёт случайный, поле каждый раз разное.
const POOL = 24;
const out: Record<string, number[]> = {};
for (const def of LEVELS) {
  let seed = hashId(def.id);
  let tries = 0;
  const pool: number[] = [];
  while (pool.length < POOL) {
    tries++;
    const g = new Game({ mode: 'campaign', seed: 1, level: { ...def, seed, seeds: undefined }, probe: true });
    if (g.genAttempts === 1 && g.minesOnField === def.mines) pool.push(seed);
    seed = (seed + 0x9e3779b9) >>> 0;
    if (tries > 200000) throw new Error(`${def.id}: не найдено ${POOL} проходимых сидов для ${def.mines} мин`);
  }
  out[def.id] = pool;
  console.log(`${def.id.padEnd(6)} ${def.name.padEnd(24)} мин ${String(def.mines).padStart(3)}  сидов ${pool.length}  (попыток ${tries})`);
}

const body = Object.entries(out).map(([k, v]) => `  '${k}': [${v.join(', ')}],`).join('\n');
writeFileSync(
  new URL('../src/levels/baked.ts', import.meta.url),
  `// Файл создаётся командой npm run bake: для каждой карты — пул сидов, прошедших проверки 15.6.\nexport const BAKED: Record<string, number[]> = {\n${body}\n};\n`,
);
console.log(`Запечено карт: ${Object.keys(out).length}`);
