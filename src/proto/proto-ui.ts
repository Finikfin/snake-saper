// Раздел «Прототипы ядра»: вкладки A / B / C, 5 микроуровней, настройки и статистика.
import type { ProtoVariant } from '../core/level';
import { PROTO_LEVELS, VARIANTS } from './levels';
import { attempts, clearStats, levelOpen, passedLevels, protoSettings, saveProtoSettings, summary } from './stats';

export interface ProtoUiHooks {
  play(v: ProtoVariant, level: number): void;
  back(): void;
}

const K_TAB = 'snake-sweeper:protoTab';

const fmtSec = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)} с`);
const fmtAvg = (v: number | null) => (v === null ? '—' : v.toFixed(1));

export class ProtoScreen {
  private tab: ProtoVariant = 'A';
  private view: 'levels' | 'stats' = 'levels';

  constructor(private host: HTMLElement, private hooks: ProtoUiHooks) {
    try {
      const t = localStorage.getItem(K_TAB);
      if (t === 'A' || t === 'B' || t === 'C') this.tab = t;
    } catch {
      /* нет хранилища */
    }
  }

  get variant(): ProtoVariant {
    return this.tab;
  }

  open(view: 'levels' | 'stats' = 'levels'): void {
    this.view = view;
    this.render();
  }

  private setTab(t: ProtoVariant): void {
    this.tab = t;
    try {
      localStorage.setItem(K_TAB, t);
    } catch {
      /* нет хранилища */
    }
    this.render();
  }

  private render(): void {
    if (this.view === 'stats') return this.renderStats();
    const v = VARIANTS.find((x) => x.id === this.tab)!;
    const passed = passedLevels(this.tab);
    const set = protoSettings();
    const opt =
      this.tab === 'A'
        ? `<label class="proto-opt"><input type="checkbox" data-opt="hunger" ${set.hunger ? 'checked' : ''}> Голод: после 8 с в упоре хвост тает</label>`
        : this.tab === 'B'
          ? `<label class="proto-opt"><input type="checkbox" data-opt="sense" ${set.sense ? 'checked' : ''}> Голова-сенсор: пульсирует и стучит рядом с миной</label>`
          : '';
    this.host.innerHTML = `
      <div class="page proto-page">
        <header class="page-head"><button class="btn ghost back" data-act="back">← Назад</button><h2>Прототипы ядра</h2></header>
        <div class="proto-tabs">${VARIANTS.map((x) => `<button class="${x.id === this.tab ? 'on' : ''}" data-tab="${x.id}">${x.title}</button>`).join('')}</div>
        <div class="proto-rule"><b>${v.title}</b><p>${v.rule}</p></div>
        ${opt}
        <div class="proto-levels">
          ${PROTO_LEVELS.map((l) => {
            const open = levelOpen(this.tab, l.n);
            const done = passed.includes(l.n);
            return `<button class="proto-level${done ? ' done' : ''}" data-level="${l.n}" ${open ? '' : 'disabled'}>
              <span class="pl-n">${open ? l.n : '🔒'}</span>
              <span class="pl-body"><b>${l.name}</b><small>${l.size}×${l.size} · мин ${l.mines.length} · ${l.goalText.toLowerCase()}</small></span>
              ${done ? '<span class="pl-ok">✓</span>' : ''}
            </button>`;
          }).join('')}
        </div>
        <button class="btn ghost proto-stats-btn" data-act="stats">Статистика</button>
      </div>`;
    this.host.querySelector('[data-act="back"]')!.addEventListener('click', () => this.hooks.back());
    this.host.querySelector('[data-act="stats"]')!.addEventListener('click', () => this.open('stats'));
    this.host.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => this.setTab(b.dataset.tab as ProtoVariant)));
    this.host.querySelectorAll<HTMLElement>('[data-level]').forEach((b) => b.addEventListener('click', () => this.hooks.play(this.tab, Number(b.dataset.level))));
    this.host.querySelectorAll<HTMLInputElement>('[data-opt]').forEach((inp) =>
      inp.addEventListener('change', () => {
        const s = protoSettings();
        if (inp.dataset.opt === 'hunger') s.hunger = inp.checked;
        if (inp.dataset.opt === 'sense') s.sense = inp.checked;
        saveProtoSettings(s);
      }),
    );
  }

  private renderStats(): void {
    const rows = summary();
    const json = JSON.stringify({ exportedAt: new Date().toISOString(), summary: rows, attempts: attempts() }, null, 1);
    const table = rows.length
      ? `<div class="proto-table-wrap"><table class="proto-table">
          <thead><tr><th>Вар.</th><th>Ур.</th><th>Сессий</th><th>Прошли</th><th>Время</th><th>Смертей</th><th>Интерес</th><th>Понятно</th><th>Упор</th></tr></thead>
          <tbody>${rows
            .map(
              (r) =>
                `<tr><td>${r.variant}</td><td>${r.level}</td><td>${r.sessions}</td><td>${Math.round(r.passRate * 100)}%</td><td>${fmtSec(r.avgWinMs)}</td><td>${r.avgDeaths.toFixed(1)}</td><td>${fmtAvg(r.avgFun)}</td><td>${fmtAvg(r.avgClear)}</td><td>${r.variant === 'A' ? fmtSec(r.avgStallMs) : '—'}</td></tr>`,
            )
            .join('')}</tbody></table></div>
          <p class="proto-note">Время — среднее по победным попыткам. Смертей — в среднем за сессию (до победы или 3 смертей). Упор — среднее время в упоре за попытку.</p>`
      : '<p class="proto-note">Пока нет ни одной попытки.</p>';
    this.host.innerHTML = `
      <div class="page proto-page">
        <header class="page-head"><button class="btn ghost back" data-act="back">← Назад</button><h2>Статистика прототипов</h2></header>
        ${table}
        <div class="proto-stat-btns">
          <button class="btn btn-primary" data-act="copy">Скопировать JSON</button>
          <button class="btn ghost" data-act="clear">Очистить</button>
        </div>
        <p class="proto-note" data-msg></p>
        <textarea class="proto-json" readonly hidden></textarea>
      </div>`;
    const msg = this.host.querySelector<HTMLElement>('[data-msg]')!;
    const area = this.host.querySelector<HTMLTextAreaElement>('.proto-json')!;
    area.value = json;
    this.host.querySelector('[data-act="back"]')!.addEventListener('click', () => this.open('levels'));
    this.host.querySelector('[data-act="copy"]')!.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(json);
        msg.textContent = 'JSON скопирован.';
      } catch {
        // Буфер недоступен (старый WebView, нет разрешения) — выделяем текст для ручного копирования.
        area.hidden = false;
        area.focus();
        area.select();
        msg.textContent = 'Не получилось скопировать автоматически — текст выделен, скопируй вручную.';
      }
    });
    this.host.querySelector('[data-act="clear"]')!.addEventListener('click', () => {
      if (!window.confirm('Удалить всю статистику прототипов?')) return;
      clearStats();
      this.renderStats();
    });
  }
}
