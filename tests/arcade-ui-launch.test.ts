import { describe, expect, it } from 'vitest';
import { LEGACY_KEY, TUTORIAL_KEY, isLegacy, launchPlan, markTutorialDone, setLegacy, tutorialDone } from '../src/arcade/ui/launch';

function store(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('аркада: запуск без промежуточных экранов', () => {
  it('новый игрок — сразу «Первая минута»', () => {
    expect(launchPlan(store())).toBe('tutorial');
  });
  it('после обучения — экран «Играть» (уровень 1 одним тапом)', () => {
    const s = store();
    markTutorialDone(s);
    expect(tutorialDone(s)).toBe(true);
    expect(launchPlan(s)).toBe('home');
  });
  it('старый режим из настроек обходит аркаду и обратно', () => {
    const s = store({ [TUTORIAL_KEY]: '1' });
    setLegacy(true, s);
    expect(isLegacy(s)).toBe(true);
    expect(launchPlan(s)).toBe('legacy');
    setLegacy(false, s);
    expect(launchPlan(s)).toBe('home');
    expect(LEGACY_KEY).toBeTruthy();
  });
  it('хранилище недоступно — новый игрок всё равно в обучении', () => {
    expect(launchPlan(null)).toBe('tutorial');
    expect(() => markTutorialDone(null)).not.toThrow();
  });
});
