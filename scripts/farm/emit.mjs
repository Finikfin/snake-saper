// Событие офиса: строка в farm/events.jsonl и свежий снимок farm/state.json.
// Если собран Rust-бинарник (tools/office-core), пишет он; ниже — запасной путь на JS.
// node scripts/farm/emit.mjs --agent judge --type work --bubble "Смотрю кадры" [--zone qa_room]
//   [--engine claude|gemini] [--task T-001] [--target orchestrator]
//   [--duration-ms N] [--context-bytes N] [--context-tokens N] [--tokens N]
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { args, FARM, officeCore, readJson, ROOT, roster } from './lib.mjs';

const schema = readJson(join(FARM, 'office-schema.json')).properties;

export function emit({ agent, type, zone, engine, targetAgent = null, taskId = null, bubble = '', durationMs, contextBytes, contextTokens, tokens }) {
  const extra = Object.fromEntries(Object.entries({ durationMs, contextBytes, contextTokens, tokens }).filter(([, v]) => v !== undefined).map(([k, v]) => [k, Math.round(Number(v))]));
  const exe = officeCore();
  if (exe) {
    const flags = { agent, type, zone, engine, target: targetAgent, task: taskId, bubble: String(bubble), 'duration-ms': extra.durationMs, 'context-bytes': extra.contextBytes, 'context-tokens': extra.contextTokens, tokens: extra.tokens };
    const argv = Object.entries(flags).flatMap(([k, v]) => (v === undefined || v === null ? [] : [`--${k}`, String(v)]));
    return JSON.parse(execFileSync(exe, ['--root', ROOT, 'emit', ...argv], { encoding: 'utf8', windowsHide: true }));
  }
  const role = roster().roles[agent];
  if (!role) throw new Error(`Неизвестный агент «${agent}». Есть: ${Object.keys(roster().roles).join(', ')}`);
  const ev = {
    ts: new Date().toISOString(),
    agent,
    engine: engine ?? (/^(claude|opus|sonnet|haiku)/.test(role.model) ? 'claude' : 'gemini'),
    type,
    // Ретро всегда в переговорке.
    zone: zone ?? (String(type).startsWith('retro') ? 'meeting_room' : role.zone),
    targetAgent,
    taskId,
    bubble: [...String(bubble).replace(/\s+/g, ' ').trim()].slice(0, 80).join(''),
    ...extra,
  };
  for (const k of ['engine', 'type', 'zone']) {
    if (!schema[k].enum.includes(ev[k])) throw new Error(`${k}=${ev[k]}: допустимо ${schema[k].enum.join('|')}`);
  }
  mkdirSync(FARM, { recursive: true });
  appendFileSync(join(FARM, 'events.jsonl'), JSON.stringify(ev) + '\n');

  const file = join(FARM, 'state.json');
  let state = { updated: '', retro: false, agents: {} };
  if (existsSync(file)) {
    try {
      state = readJson(file);
    } catch {
      console.error('farm/state.json повреждён — собираю заново');
    }
  }
  state.updated = ev.ts;
  if (type === 'retro_start') state.retro = true;
  if (type === 'retro_end') state.retro = false;
  state.agents[agent] = { engine: ev.engine, type, zone: ev.zone, taskId, targetAgent, bubble: ev.bubble, ts: ev.ts };
  const text = JSON.stringify(state, null, 2);
  writeFileSync(`${file}.tmp`, text);
  try {
    renameSync(`${file}.tmp`, file);
  } catch {
    writeFileSync(file, text); // Windows не даёт заменить файл, пока его читают
  }
  return ev;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = args();
  if (!a.agent || !a.type) {
    console.error('Нужны --agent и --type');
    process.exit(2);
  }
  console.log(JSON.stringify(emit({ agent: a.agent, type: a.type, zone: a.zone, engine: a.engine, targetAgent: a.target ?? null, taskId: a.task ?? null, bubble: a.bubble ?? '', durationMs: a['duration-ms'], contextBytes: a['context-bytes'], contextTokens: a['context-tokens'], tokens: a.tokens })));
}
