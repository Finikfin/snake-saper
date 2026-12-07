// Живая лента офиса в консоли: npm run farm:watch
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FARM } from './lib.mjs';

const file = join(FARM, 'events.jsonl');
const ICON = { move: '→', work: '⚒', handoff: '⇄', talk: '…', gate_pass: '✔', gate_fail: '✘', approved: '★', rejected: '☠', retro_start: '◎', retro_note: '◎', retro_end: '◎' };
const COLOR = { claude: '\x1b[33m', gemini: '\x1b[36m' };
let seen = 0;

function line(raw) {
  let e;
  try {
    e = JSON.parse(raw);
  } catch {
    return `?? ${raw}`;
  }
  const time = new Date(e.ts).toLocaleTimeString('ru-RU');
  const to = e.targetAgent ? ` → ${e.targetAgent}` : '';
  const task = e.taskId ? ` [${e.taskId}]` : '';
  return `${time} ${ICON[e.type] ?? '·'} ${COLOR[e.engine] ?? ''}${e.agent.padEnd(13)}\x1b[0m ${e.zone.padEnd(12)} ${e.type}${to}${task}  ${e.bubble}`;
}

function poll(first = false) {
  if (!existsSync(file)) return;
  const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
  if (lines.length < seen) seen = 0;
  for (const raw of lines.slice(first ? Math.max(seen, lines.length - 30) : seen)) console.log(line(raw));
  seen = lines.length;
}

console.log('Лента офиса (Ctrl+C — выход)');
poll(true);
if (!process.argv.includes('--once')) setInterval(poll, 500);
