import { describe, expect, it } from 'vitest';

type BuiltinFs = { readFileSync: (path: URL, encoding: string) => string };
const g = globalThis as unknown as {
  process?: { getBuiltinModule?: (id: string) => BuiltinFs | undefined };
};
const fs = g.process?.getBuiltinModule?.('node:fs');
const readCss = (rel: string): string => fs?.readFileSync(new URL(rel, import.meta.url), 'utf8') ?? '';

const arcadeCss = readCss('../src/arcade/arcade.css');
const worldCss = readCss('../src/arcade/ui/world.css');

describe('экран «Пауза»: плашки вторичных кнопок (T-414)', () => {
  it('в arcade.css у .arc-modal button.ghost есть фон-плашка и высота ≥44px', () => {
    const match = arcadeCss.match(/\.arc-modal\s+button\.ghost\s*\{([^}]*)\}/);
    expect(match).not.toBeNull();
    const block = match![1];
    expect(block).not.toMatch(/background\s*:\s*transparent/);
    expect(block).toMatch(/background\s*:\s*var\(--mid\)/);
    const minH = block.match(/min-height\s*:\s*(\d+)px/);
    expect(Number(minH?.[1] ?? 0)).toBeGreaterThanOrEqual(44);
  });

  it('в world.css у .arcade-screen .arc-modal button.ghost высокая специфичность и плашка-плитка ≥44px', () => {
    const match = worldCss.match(/\.arcade-screen\s+\.arc-modal\s+button\.ghost\s*\{([^}]*)\}/);
    expect(match).not.toBeNull();
    const block = match![1];
    expect(block).toMatch(/background\s*:\s*var\(--tile\)/);
    expect(block).toMatch(/box-shadow\s*:/);
    const minH = block.match(/min-height\s*:\s*(\d+)px/);
    expect(Number(minH?.[1] ?? 0)).toBeGreaterThanOrEqual(44);
  });
});
