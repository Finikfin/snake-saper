import { describe, expect, it } from 'vitest';
import { MODE_TABS, lastDays, modesHtml, rankInfo, tabModel, todayKey } from '../src/arcade/ui/modes-window';
import { emptyMeta, recordRun, rewardFor } from '../src/arcade/sim/meta';

describe('аркада: окно «Режимы»', () => {
  it('четыре вкладки в нужном порядке', () => {
    expect(MODE_TABS.map((t) => t.title)).toEqual(['Классика', 'Бесконечный', 'Блиц 90 с', 'Испытание дня']);
  });
  it('ранг: старт — ранг 1, следующая награда за ранг 2', () => {
    const r = rankInfo('classic', 0);
    expect(r.rank).toBe(1);
    expect(r.next).toEqual(rewardFor('classic', 2));
    expect(r.fill).toBe(0);
  });
  it('максимальный ранг: шкала полная, награды нет', () => {
    const r = rankInfo('blitz', 99999);
    expect(r.rank).toBe(10);
    expect(r.next).toBeNull();
    expect(r.fill).toBe(1);
  });
  it('рекорды и забеги берутся из меты', () => {
    const meta = emptyMeta();
    recordRun(meta, 'endless', { length: 17, timeSec: 83 });
    const m = tabModel(meta, 'endless', '2026-12-09');
    expect([m.bestLength, m.bestTimeSec, m.runs]).toEqual([17, 83, 1]);
    expect(m.daily).toBeUndefined();
  });
  it('испытание дня: серия, календарь 7 дней, тренировка после зачёта', () => {
    const meta = emptyMeta();
    recordRun(meta, 'daily', { length: 9, timeSec: 40 }, '2026-12-08');
    recordRun(meta, 'daily', { length: 9, timeSec: 40 }, '2026-12-09');
    const m = tabModel(meta, 'daily', '2026-12-09');
    expect(m.daily!.streak).toBe(2);
    expect(m.daily!.days).toHaveLength(7);
    expect(m.daily!.days.filter((d) => d.done)).toHaveLength(2);
    expect(modesHtml(meta, 'daily', '2026-12-09')).toContain('Тренировка');
  });
  it('lastDays идёт через границу месяца', () => {
    expect(lastDays('2026-03-02', 4)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
  });
  it('HTML: активная вкладка одна, кнопка запуска ≥ одной, старых режимов нет', () => {
    const html = modesHtml(emptyMeta(), 'blitz', '2026-12-09');
    expect(html.match(/mw-tab on/g)).toHaveLength(1);
    expect(html).toContain('data-mw-play="blitz"');
    for (const old of ['Марафон', 'Хаос', 'Охота', 'Дзен', 'Прототипы']) expect(html).not.toContain(old);
  });
  it('todayKey — локальная дата в формате YYYY-MM-DD', () => {
    expect(todayKey(new Date(2026, 11, 9, 12).getTime())).toBe('2026-12-09');
  });
});
