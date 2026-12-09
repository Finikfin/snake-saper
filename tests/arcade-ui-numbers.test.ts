import { describe, expect, it } from 'vitest';

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
};

const { Arena } = await import('../src/arcade/sim/arena');
const { arenaRules } = await import('../src/arcade/sim/rules');
const { lengthBar, TUTORIAL_TARGET } = await import('../src/arcade/ui/hud');
const { NUM_FILL, NUM_STROKE, numberFontPx, fieldNumbers } = await import('../src/arcade/ui/numbers');
const { tutorialLevel } = await import('../src/arcade/ui/tutorial');

const lum = (hex: string): number => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('аркада: цифры и цель обучения (T-314)', () => {
  it('цифры 1–8 контрастны с обводкой ≥ 4.5:1', () => {
    for (let n = 1; n <= 8; n++) expect(contrast(NUM_FILL[n], NUM_STROKE)).toBeGreaterThanOrEqual(4.5);
  });
  it('цифра не меньше 24 px даже на мелкой клетке', () => {
    expect(numberFontPx(30)).toBeGreaterThanOrEqual(24);
    expect(numberFontPx(40)).toBeGreaterThanOrEqual(24);
    expect(numberFontPx(80)).toBeGreaterThan(24);
  });
  it('в обучении полоса длины показывает цель, а не просто длину', () => {
    const { rules, layout } = tutorialLevel();
    const a = new Arena(rules, 1, layout);
    expect(lengthBar(a).target).toBe(0);
    const b = lengthBar(a, TUTORIAL_TARGET);
    expect(b.target).toBe(TUTORIAL_TARGET);
    expect(b.target).toBeGreaterThan(b.length);
    expect(b.fill).toBeCloseTo(b.length / TUTORIAL_TARGET);
  });
  it('цифры поля: только открытые клетки с n>0, не под змейкой', () => {
    const a = new Arena(arenaRules('classic'), 3);
    for (const p of a.run.snake) a.run.world.open(p.x, p.y, 1, 0);
    const own = new Set(a.run.snake.map((p) => `${p.x},${p.y}`));
    for (const it of fieldNumbers(a.run, a.rules.width, a.rules.height)) {
      expect(it.n).toBeGreaterThan(0);
      expect(own.has(`${it.x},${it.y}`)).toBe(false);
    }
  });
});
