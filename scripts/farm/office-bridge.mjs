// 3D-офис: клиент AgentOfficeHQ (MIT, github.com/enciyo/AgentOfficeHQ) в соседней папке + этот мост.
// Мост отдаёт собранный клиент и переводит farm/events.jsonl в его формат. Их сервер, который сам
// запускает агентов, не включается. Офис только показывает: любые изменяющие запросы отклоняются.
// npm run farm:office  [-- --port 4317]
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { args, backlog, FARM, readJson, ROOT, roster } from './lib.mjs';

const REPO = 'https://github.com/enciyo/AgentOfficeHQ.git';
const PIN = '34aa56c6005bf92f754623b4575f681c6cbcb3da'; // просмотренный коммит
const OFFICE = resolve(ROOT, '..', 'sdvgsaper-office-3d');
const DIST = join(OFFICE, 'dist', 'client');
const PATCH = join(ROOT, 'scripts', 'farm', 'office-3d.patch');
const EVENTS = join(FARM, 'events.jsonl');
const IDLE_AFTER_MS = 20 * 60_000; // молчит дольше — уже не «работает»

function run(command, cwd) {
  console.log(`> ${command}`);
  if (spawnSync(command, { cwd, shell: true, stdio: 'inherit' }).status !== 0) {
    console.error(`Не получилось: ${command}`);
    process.exit(3);
  }
}

// Первая установка. Повторный запуск всё это пропускает.
if (!existsSync(OFFICE)) {
  run(`git clone ${REPO} "${OFFICE}"`, ROOT);
  run(`git checkout ${PIN}`, OFFICE);
  run(`git apply "${PATCH}"`, OFFICE);
}
if (!existsSync(join(OFFICE, 'node_modules'))) run('npm ci --no-audit --no-fund', OFFICE);
if (!existsSync(join(DIST, 'index.html'))) run('npm run build', OFFICE);

const { planOffice } = await import(pathToFileURL(join(OFFICE, 'src', 'shared', 'layout.ts')).href);

const PEOPLE = {
  orchestrator: ['Босс', '#ef4444', ''],
  'core-balance': ['Баланс', '#3b82f6', 'Разработка'],
  'juice-audio': ['Сочность и звук', '#06b6d4', 'Разработка'],
  judge: ['Судья', '#8b5cf6', 'QA'],
  playtester: ['Плейтестер', '#22c55e', 'QA'],
  'mobile-qa': ['Мобильный QA', '#84cc16', 'QA'],
  designer: ['Дизайнер', '#ec4899', 'Арт-лаб'],
  marketer: ['Маркетолог (пауза)', '#94a3b8', 'Арт-лаб'],
  'ui-dev': ['Интерфейс', '#eab308', 'Разработка'],
  'mechanic-writer': ['Писатель механик', '#f97316', 'Разработка'],
  archivist: ['Архивариус', '#f59e0b', ''],
  'office-systems': ['Системный инженер', '#0ea5e9', 'Этаж 0 · Платформа'],
  'office-rust-optimizer': ['Rust-оптимизатор', '#f97316', 'Этаж 0 · Платформа'],
  'office-hr': ['HR', '#d946ef', 'Этаж 0 · Платформа'],
  'office-product': ['Продукт офиса', '#14b8a6', 'Этаж 0 · Платформа'],
  'office-designer': ['Дизайнер офиса', '#fb7185', 'Этаж 0 · Платформа'],
};

const roles = Object.entries(roster().roles);
const team = roles.map(([id, r], i) => {
  const [name, color, group] = PEOPLE[id] ?? [id, '#64748b', ''];
  const claude = /^(claude|opus|sonnet|haiku)/.test(r.model);
  return {
    id, name: r.shame ? `${name} · ПОЗОР` : name, color: r.shame ? '#6b7280' : color, team: group, kind: 'agent', hiredAt: i + 1,
    role: `${claude ? 'Claude' : 'Gemini'} · ${r.account ?? 'Claude Code'}`,
    provider: r.runner === 'agy' ? 'agy' : 'claude',
    model: r.model, prompt: '', cwd: '', permissionMode: 'default', allowedTools: '',
    sessionId: null, totalCost: 0,
    status: 'idle', activity: '', currentTaskId: null, queued: 0, seenAt: 0,
  };
});
const byId = Object.fromEntries(team.map((a) => [a.id, a]));

const plan = planOffice(team, (key) => ({
  'zone.ceo': 'Заказчик', 'zone.workspace': 'Босс и архив', 'zone.coffee': 'Кофе', 'zone.meetingRoom': 'Переговорка',
  'zone.meetingCorner': 'Переговорка', 'zone.lounge': 'Лаундж', 'zone.dining': 'Столовая', 'zone.games': 'Игры', 'zone.sleep': 'Сон',
})[key] ?? key);
for (const a of team) a.deskId = plan.desks[a.id];
const office = { name: 'ИИ-офис «Змейка-сапёр»', width: plan.width, depth: plan.depth, tier: plan.tier, items: plan.items, floorColor: '#e9e4da', wallColor: '#cfd6e0' };

const settings = {
  language: 'en', binaries: {}, defaultProvider: 'claude', defaultModels: {}, modelOverrides: {}, defaultCwd: ROOT,
  worktrees: false, approveMerges: false, journalFile: false, resumeInterrupted: false, github: false,
  approvalPolicy: '', officeNotes: '', playerName: 'Заказчик', playerColor: '#ff7a59',
  limits: { taskTimeoutMin: 0, silenceTimeoutMin: 0, maxConcurrent: 0, dailyBudgetUsd: 0, agentDailyBudgetUsd: 0, dailyRunMinutes: 0, chainMaxTurns: 0, chainBudgetUsd: 0 },
};
const providers = [['claude', 'Claude Code'], ['agy', 'Antigravity']].map(([id, label]) => ({ id, label, models: [], delegation: false, available: true, health: 'ok', path: null }));

const STATUS = { todo: 'queued', in_progress: 'running', review: 'running', approved: 'done', rejected: 'cancelled', blocked: 'cancelled' };
const started = Date.now();
function tasks() {
  try {
    return backlog().map((t) => ({
      id: t.id, agentId: t.owner, prompt: `${t.id} · ${t.title}`, from: 'user', parentId: null, depth: 0, kind: 'task',
      status: STATUS[t.status] ?? 'queued', createdAt: started, startedAt: null, endedAt: null, result: t.metricTarget ?? '', cost: null,
    }));
  } catch {
    return []; // backlog.json в этот момент переписывают
  }
}

// Кто сейчас занят и сколько у кого в очереди — по доске, а не по последнему событию: агент
// может работать долго и ничего не писать в журнал, но задача у него уже в работе.
const WORKING = new Set(['in_progress']); // review — ждёт приёмки, агент над ней уже не сидит
function boardState() {
  let all;
  try {
    all = backlog();
  } catch {
    return []; // backlog.json в этот момент переписывают
  }
  const changed = [];
  for (const a of team) {
    const mine = all.filter((t) => t.owner === a.id);
    const active = mine.find((t) => WORKING.has(t.status));
    const queued = mine.filter((t) => t.status === 'todo').length;
    const next = {
      queued,
      status: active ? 'working' : a.status === 'working' && Date.now() - a.seenAt <= IDLE_AFTER_MS ? 'working' : 'idle',
      currentTaskId: active ? active.id : a.currentTaskId,
      activity: active && (!a.activity || a.currentTaskId !== active.id) ? `${active.id} · ${active.title}` : a.activity || (a.name.endsWith('ПОЗОР') ? 'Стыдится. Без премии.' : a.activity),
    };
    if (Object.keys(next).some((k) => a[k] !== next[k])) {
      Object.assign(a, next);
      changed.push(a);
    }
  }
  return changed;
}

const history = []; // все события фермы по порядку
let retro = false;
const clients = new Set();
const send = (event) => {
  for (const res of clients) res.write(`data: ${JSON.stringify(event)}\n\n`);
};
const publicAgent = (a) => {
  const { seenAt, ...rest } = a;
  // На ретро все свободны, иначе клиент не уведёт их в переговорку.
  return retro ? { ...rest, status: 'idle' } : rest;
};
const update = (a) => send({ type: 'agent', agent: publicAgent(a) });

const ICON = { gate_pass: '✅ ', gate_fail: '⛔ ', approved: '👍 ', rejected: '👎 ', retro_note: '📝 ', retro_start: '🔔 ', retro_end: '🏁 ' };

function apply(ev, live) {
  const a = byId[ev.agent];
  if (!a) return;
  history.push(ev);
  const at = Date.parse(ev.ts) || Date.now();
  a.seenAt = at;
  a.activity = ev.bubble || '';
  a.currentTaskId = ev.taskId || null;
  const resting = ev.zone === 'lounge' || ev.zone === 'meeting_room';
  if (ev.type === 'work' || ev.type === 'move') a.status = resting ? 'idle' : 'working';
  else if (ev.type !== 'talk') a.status = 'idle';
  if (a.status === 'working' && Date.now() - at > IDLE_AFTER_MS) a.status = 'idle';

  const wasRetro = retro;
  if (ev.type === 'retro_start') retro = true;
  if (ev.type === 'retro_end') retro = false;
  if (!live) return;

  if (wasRetro !== retro) team.forEach(update);
  else update(a);
  const text = (ICON[ev.type] ?? '') + (ev.bubble || ev.type);
  if (retro) {
    send({ type: 'standup', lines: [{ agentId: a.id, text }] });
    return;
  }
  if (byId[ev.targetAgent] && ev.targetAgent !== a.id) {
    send({ type: ev.type === 'handoff' ? 'delegate' : 'report', from: a.id, to: ev.targetAgent });
  }
  if (ev.bubble || ICON[ev.type]) send({ type: 'flash', agentId: a.id, text });
}

// Дочитываем только целые новые строки; если файл обрезали, начинаем сначала.
let offset = 0;
function pull(live) {
  let chunk;
  try {
    const size = statSync(EVENTS).size;
    if (size < offset) offset = 0;
    if (size === offset) return;
    chunk = readFileSync(EVENTS).subarray(offset);
  } catch {
    return; // файла ещё нет или Windows держит его занятым — прочитаем на следующем тике
  }
  const end = chunk.lastIndexOf('\n');
  if (end < 0) return;
  offset += end + 1;
  for (const line of chunk.subarray(0, end).toString('utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      apply(JSON.parse(line), live);
    } catch {
      console.error(`Битая строка в events.jsonl: ${line.slice(0, 80)}`);
    }
  }
}
pull(false);
// state.json главнее в вопросе «идёт ли ретро» (журнал могли обрезать).
try {
  retro = Boolean(readJson(join(FARM, 'state.json')).retro);
} catch {}

setInterval(() => pull(true), 500);
// Клиент держит людей в переговорке 20 с после каждого сигнала — повторяем, пока идёт ретро.
setInterval(() => retro && send({ type: 'standup', lines: [] }), 15_000);
setInterval(() => {
  for (const a of team) {
    if (a.status === 'working' && Date.now() - a.seenAt > IDLE_AFTER_MS) {
      a.status = 'idle';
      update(a);
    }
  }
  for (const res of clients) res.write(': ping\n\n');
}, 30_000);
let board = JSON.stringify(tasks());
boardState();
setInterval(() => {
  boardState().forEach(update);
  const next = tasks();
  if (!next.length || JSON.stringify(next) === board) return;
  board = JSON.stringify(next);
  for (const task of next) send({ type: 'task', task });
}, 3000);

const logs = (match) => history.filter(match).map((e) => ({ ts: Date.parse(e.ts), kind: 'text', text: `${e.type}: ${e.bubble}`, taskId: e.taskId }));

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };

const port = Number(args().port) || 4317;
const server = createServer((req, res) => {
  const json = (data, code = 200) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  };
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) return json({ error: 'only localhost' }, 403);
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  if (req.method !== 'GET') return json({ error: 'Офис только показывает. Задачи ставит Босс в Claude Code.' }, 405);

  if (path === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(': hello\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (path === '/api/state') {
    boardState();
    json({ office, settings, providers, agents: team.map(publicAgent), tasks: tasks(), presets: [], schedules: [], approvals: [], visitors: [], notes: [], providerHolds: {} });
    if (retro) setTimeout(() => send({ type: 'standup', lines: [] }), 2000);
    return;
  }
  const agentLog = path.match(/^\/api\/agents\/([^/]+)\/logs$/);
  if (agentLog) return json(logs((e) => e.agent === agentLog[1]).slice(-200));
  const taskLog = path.match(/^\/api\/tasks\/([^/]+)\/logs$/);
  if (taskLog) {
    const entries = logs((e) => e.taskId === taskLog[1]);
    return json({ entries: entries.slice(-500), total: entries.length, limit: 500 });
  }
  if (path === '/api/kpi') {
    try {
      return json(readJson(join(FARM, 'kpi.json')));
    } catch {
      return json({ error: 'farm/kpi.json ещё не посчитан: npm run farm:kpi' }, 404);
    }
  }
  if (path === '/api/files') return json({ root: '', files: [] });
  if (path.startsWith('/api/')) return json({ error: 'нет в режиме просмотра' }, 404);

  let file = resolve(DIST, '.' + path);
  if (file !== DIST && !file.startsWith(DIST + sep)) return json({ error: 'forbidden' }, 403);
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Порт ${port} занят. Запусти: npm run farm:office -- --port ${port + 1}` : e.message);
  process.exit(3);
});
server.listen(port, '127.0.0.1', () => console.log(`3D-офис: http://localhost:${port}  (Ctrl+C — закрыть)`));
