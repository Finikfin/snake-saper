import { describe, expect, it } from 'vitest';
import { FORM_COUNT, epochPath, formSrc, loadLevel, pathHtml, saveLevel } from '../src/arcade/ui/epoch-path';

function store(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('аркада: путь эпохи на главном экране', () => {
  it('уровень 1: текущая форма 0, следующая 1, шаг 1/10', () => {
    const p = epochPath(1);
    expect(p.nodes.map((n) => n.state)).toEqual(['cur', 'next', 'next']);
    expect(p.nextForm).toBe(1);
    expect([p.step, p.total]).toEqual([1, 10]);
  });
  it('вторая эпоха: первая форма пройдена', () => {
    const p = epochPath(11);
    expect(p.nodes.map((n) => n.state)).toEqual(['done', 'cur', 'next']);
    expect(p.nextForm).toBe(2);
  });
  it('на последней эпохе следующая форма не выходит за кит', () => {
    const p = epochPath(30);
    expect(p.nextForm).toBe(FORM_COUNT - 1);
    expect(formSrc(99)).toBe('sprites/ui/evo-2.png');
  });
  it('текста на панели не больше трёх надписей', () => {
    const html = pathHtml(epochPath(1));
    const texts = [...html.matchAll(/<(span|b)[^>]*>([^<]+)<\/\1>/g)].map((m) => m[2]);
    expect(texts.length).toBeLessThanOrEqual(3);
  });
  it('сохранение уровня только растёт, мусор даёт 1', () => {
    const s = store();
    expect(loadLevel(s)).toBe(1);
    saveLevel(5, s);
    saveLevel(3, s);
    expect(loadLevel(s)).toBe(5);
    expect(loadLevel(store({ 'arcade.level.v1': 'abc' }))).toBe(1);
  });
});
