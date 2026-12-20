import { describe, expect, it } from 'vitest';

type BuiltinFs = { readFileSync: (path: URL, encoding: string) => string };
const g = globalThis as unknown as {
  process?: { getBuiltinModule?: (id: string) => BuiltinFs | undefined };
};
const fs = g.process?.getBuiltinModule?.('node:fs');
const css = (fs?.readFileSync(new URL('../src/ui/v2.css', import.meta.url), 'utf8') ?? '').replace(/\/\*[\s\S]*?\*\//g, '');

/** Склеивает тела всех правил, чей селектор в точности равен sel. */
const block = (sel: string): string => {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const open = css.indexOf('{', from);
    if (open < 0) break;
    const close = css.indexOf('}', open);
    const head = css.slice(from, open).split('}').pop()!.trim();
    if (head === sel) out.push(css.slice(open + 1, close));
    from = close + 1;
  }
  return out.join('\n');
};

describe('вкладка «Профиль»: карточки коллекции на мобильном (T-464)', () => {
  it('у панели есть нижний отступ прокрутки, чтобы последний ряд не прятался за навигацией', () => {
    const b = block('#tab-profile');
    expect(css.length).toBeGreaterThan(0);
    expect(Number(b.match(/padding-bottom\s*:\s*(\d+)px/)?.[1] ?? 0)).toBeGreaterThanOrEqual(24);
    expect(b).toMatch(/mask-image/);
  });
  it('карточка скина не ниже 44px', () => {
    const b = block('#tab-profile .skin');
    expect(Number(b.match(/min-height\s*:\s*(\d+)px/)?.[1] ?? 0)).toBeGreaterThanOrEqual(44);
  });
});
