import type { LevelDef } from './level';
import { proceduralMap, type ProcFeatures } from './level';
import { Rng } from './rng';
import type { Face } from './types';

/** Дата поля дня по Москве (UTC+3) — вызывается снаружи ядра, время в ядро не попадает. */
export function dailyKey(nowMs: number): string {
  const d = new Date(nowMs + 3 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export function dailySeed(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Шаблоны поля дня: миры 1–4 (Цифровой — Подводный) со своим светом. */
const TEMPLATES: { name: string; world: number; f: ProcFeatures }[] = [
  { name: 'Цифровой', world: 1, f: {} },
  { name: 'Средневековье', world: 2, f: { walls: 9, torches: 5 } },
  { name: 'Лес светлячков', world: 3, f: { walls: 3, fog: 4 } },
  { name: 'Подводный', world: 4, f: { walls: 3, ice: 4 } },
];

const FACE_POOL: Face[] = ['meteor', 'quake', 'reverse', 'slow', 'xray', 'shield', 'fog', 'mole'];

/** Карта в ASCII (для LevelDef). */
function toLayout(spec: ReturnType<typeof proceduralMap>): string[] {
  const b = spec.base;
  const rows: string[] = [];
  for (let y = 0; y < b.size; y++) {
    let r = '';
    for (let x = 0; x < b.size; x++) {
      const i = y * b.size + x;
      const c = b.cells[i];
      if (i === spec.start) r += 'S';
      else if (c.terrain === 'wall') r += spec.torches.includes(i) ? 't' : '#';
      else if (c.terrain === 'ice') r += '~';
      else if (c.terrain === 'fog') r += '?';
      else if (c.terrain === 'portal') r += i < c.pair ? 'A' : 'a';
      else r += '.';
    }
    rows.push(r);
  }
  return rows;
}

/** Поле дня: сид и параметры одинаковы у всех игроков (клиент и сервер считают их одной функцией). */
export function dailyLevel(key: string): LevelDef & { template: string; faces: Face[] } {
  const seed = dailySeed(key);
  const rng = new Rng(seed);
  const t = TEMPLATES[rng.int(TEMPLATES.length)];
  const size = 14;
  const map = proceduralMap(size, rng, t.f);
  const layout = toLayout(map);
  // Шесть граней: хотя бы два бафа, чтобы поле было честным.
  let faces: Face[] = [];
  for (let g = 0; g < 50; g++) {
    faces = rng.shuffle(FACE_POOL.slice()).slice(0, 6);
    const buffs = faces.filter((f) => f === 'xray' || f === 'shield' || f === 'slow').length;
    if (buffs >= 2) break;
  }
  let free = 0;
  for (const c of map.base.cells) if (c.terrain !== 'wall' && c.terrain !== 'portal') free++;
  return {
    id: 'daily-' + key,
    world: 0,
    index: 1,
    name: `Поле дня · ${t.name}`,
    goal: { type: 'clear' },
    mines: Math.round(free * 0.15),
    tickMs: 320,
    diceSec: 20,
    seed,
    stars: { special: 'allMines' },
    layout,
    script: faces,
    lightWorld: t.world,
    template: t.name,
    faces,
  };
}
