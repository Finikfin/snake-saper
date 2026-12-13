// Автодиспетчер фермы: берёт задачу → запускает агента → ворота → слияние в локальный main → следующая.
// Не пушит и не деплоит. Запуск: npm run farm:auto. Остановка: npm run farm:stop.
//   --dry-run  только показать, что было бы взято
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { args, FARM, git, readJson, ROOT, roster, worktreeDir } from './lib.mjs';

const a = args();
const LANES = 8;
const DAY_TOKENS = Number(process.env.FARM_DAY_TOKENS ?? 60_000_000);
const COOLDOWN = 10 * 60_000;
const REFILL_EVERY = 30 * 60_000;
/** Подписка пользователя (Claude Code). Пользователь просил расходовать её активно. */
const PRO = { key: 'pro', cli: 'claude', model: 'sonnet', account: 'joann' };
/** Сколько агентов сразу: число в farm/LANES, читается на ходу. */
const proLanes = () => (existsSync(join(FARM, 'LANES')) ? Number(readFileSync(join(FARM, 'LANES'), 'utf8')) || 5 : 5);
const MANAGERS = ['orchestrator', 'office-hr', 'office-product']; // только они на opus
const ART = ['designer', 'office-designer']; // рисуют в Antigravity

const STOP = join(FARM, 'AUTO_STOP');
const LOCK = join(FARM, '.auto.lock');
const RUNS = join(FARM, 'runs');
const BACKLOG = join(FARM, 'backlog.json');
/** Заморозка Claude: в файле время (ISO), до которого не запускаем ни Claude-роли, ни Claude-модели. */
const FREEZE = join(FARM, 'CLAUDE_FROZEN');
const frozen = () => existsSync(FREEZE) && Date.now() < Date.parse(readFileSync(FREEZE, 'utf8').trim());
mkdirSync(RUNS, { recursive: true });

const log = (msg) => {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line);
  appendFileSync(join(RUNS, 'auto.log'), `${line}\n`);
};

const tasks = () => readJson(BACKLOG).tasks;
function update(id, patch) {
  const data = readJson(BACKLOG);
  Object.assign(data.tasks.find((t) => t.id === id), patch);
  writeFileSync(BACKLOG, `${JSON.stringify(data, null, 2)}\n`);
}

const events = () =>
  existsSync(join(FARM, 'events.jsonl'))
    ? readFileSync(join(FARM, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    : [];
const tokensToday = () => {
  const day = new Date().toISOString().slice(0, 10);
  return events().reduce((s, e) => s + (e.ts.startsWith(day) ? (e.tokens ?? 0) : 0), 0);
};
/** Этажу 0 нельзя тратить больше доли от этажа 1 (farm/floors.json), считаем за сегодня. */
function floor0OverBudget() {
  const roles = roster().roles;
  const day = new Date().toISOString().slice(0, 10);
  const spent = { 'floor-0': 0, 'floor-1': 0 };
  for (const e of events()) if (e.ts.startsWith(day) && e.tokens) spent[roles[e.agent]?.floor ?? 'floor-1'] += e.tokens;
  const pct = readJson(join(FARM, 'floors.json')).floor0BudgetPct ?? 20;
  return spent['floor-0'] > (spent['floor-1'] * pct) / 100;
}

const GEMINI_FALLBACK = { key: 'gemini', cli: 'agy', model: 'gemini-4-hydrogen-medium', account: 'joann' };
const family = (model) => (model.startsWith('claude') ? 'claude' : 'gemini');
/** Чем запускать задачу сейчас. Все, кроме художников: подписка Claude → Gemini. null — ждём. */
function engineFor(t) {
  const role = roster().roles[t.owner];
  const claude = role.runner !== 'agy' || family(role.model) === 'claude';
  if (claude && frozen()) return null;
  const gemini = claude ? GEMINI_FALLBACK : { ...GEMINI_FALLBACK, model: role.model, account: role.account };
  const pro = MANAGERS.includes(t.owner) ? { ...PRO, key: 'pro-opus', model: 'opus' } : PRO;
  const order = ART.includes(t.owner) ? [gemini] : [pro, gemini];
  const proBusy = [...running.values()].filter((x) => x.engine?.startsWith('pro')).length;
  const free = order.filter((e) => !(frozen() && e !== gemini) && !(cooldown[e.key] > Date.now()));
  // Подписка занята: Claude-роли ждут места, Gemini-роли работают на своём Gemini.
  if (free[0] === pro && proBusy >= proLanes()) return claude ? null : (free[1] ?? null);
  return free[0] ?? null;
}
const touchesGame = (t) => (t.allowedPaths ?? []).some((p) => /^(src|tests|public|server|scripts|tools|index\.html)/.test(p));

const running = new Map();
const cooldown = {};

/** Сколько задач роль ведёт сразу. Вторая берётся только если правит другие файлы. */
const SLOTS = { 'core-balance': 2 };
const roots = (t) => (t.allowedPaths ?? []).map((p) => p.split('/*')[0]);
const overlap = (a, b) => roots(a).some((x) => roots(b).some((y) => x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`)));
function hasSlot(t) {
  const own = [...running.values()].filter((x) => x.owner === t.owner);
  return own.length < (SLOTS[t.owner] ?? 1) && !own.some((x) => overlap(x, t));
}

function pick() {
  const roles = roster().roles;
  const skip0 = floor0OverBudget();
  const all = tasks();
  const done = new Set(all.filter((t) => t.status === 'done').map((t) => t.id));
  return all
    .filter((t) => t.status === 'todo' && !running.has(t.id) && !t.repo)
    .filter((t) => roles[t.owner] && !roles[t.owner].paused && !roles[t.owner].pendingApproval && hasSlot(t))
    .filter((t) => !(t.floor === 'floor-0' && skip0 && !t.byClient))
    .filter((t) => (t.dependsOn ?? []).every((id) => done.has(id)))
    .filter((t) => engineFor(t))
    .sort((x, y) => (x.priority ?? 5) - (y.priority ?? 5) || (x.floor === y.floor ? 0 : x.floor === 'floor-1' ? -1 : 1))[0];
}

const CORE = join(ROOT, 'tools', 'office-core', 'target', 'release', process.platform === 'win32' ? 'office-core.exe' : 'office-core');
/** Приёмка/отказ → событие approved|rejected и пересчёт доски в farm/OFFICE.md. Без LLM, токенов не стоит. */
function board(task, type, bubble) {
  if (!existsSync(CORE)) return log(`${task.id}: нет ${CORE}, доска не обновлена (cargo build --release в tools/office-core)`);
  for (const cmd of [['emit', '--agent', task.owner, '--type', type, '--task', task.id, '--bubble', bubble], ['board']]) {
    const r = spawnSync(CORE, cmd, { cwd: ROOT, encoding: 'utf8', windowsHide: true });
    if (r.status !== 0) log(`${task.id}: office-core ${cmd[0]} упал: ${(r.stderr || r.error?.message || '').trim().slice(-300)}`);
  }
}
const firstLine = (s) => (s.split('\n').map((l) => l.trim()).find(Boolean) ?? '').slice(0, 80);

/** Состояние фермы в main коммитим отдельно, иначе git не даст влить ветку. */
function commitMain(message) {
  git(['add', '-A', '--', 'farm', '.agents', '.claude/agents'], ROOT);
  if (git(['diff', '--cached', '--name-only'], ROOT)) git(['commit', '-q', '-m', message], ROOT);
}

const GATE_TIMEOUT = Number(process.env.FARM_GATE_TIMEOUT_MS ?? 60 * 60_000);
const gating = new Set(); // задачи, чьи ворота идут или ждут очереди
let gateQueue = Promise.resolve(); // ворота идут по одному, слияния тоже

/** Ворота как отдельный процесс без блокировки диспетчера; по таймауту убиваем всё дерево процессов. */
function runGate(id) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(ROOT, 'scripts', 'farm', 'gate.mjs'), '--task', id], { cwd: ROOT, windowsHide: true });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const cap = (s, chunk) => (s + chunk).slice(-4 * 1024 * 1024);
    child.stdout.on('data', (d) => (stdout = cap(stdout, d)));
    child.stderr.on('data', (d) => (stderr = cap(stderr, d)));
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === 'win32') spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      else child.kill('SIGKILL');
    }, GATE_TIMEOUT);
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ status: 1, stdout, stderr: `${stderr}\n${e.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) stderr += `\nGATE TIMEOUT: ворота сняты через ${Math.round(GATE_TIMEOUT / 60_000)} мин`;
      resolve({ status: timedOut ? 1 : (code ?? 1), stdout, stderr });
    });
  });
}

function accept(task) {
  if (gating.has(task.id)) return;
  gating.add(task.id);
  gateQueue = gateQueue.then(() => acceptNow(task)).catch((e) => log(`${task.id}: ошибка ворот: ${e.message}`)).finally(() => gating.delete(task.id));
}

async function acceptNow(task) {
  const gate = await runGate(task.id);
  appendFileSync(join(RUNS, `${task.id}.gate.log`), gate.stdout + gate.stderr);
  if (gate.status !== 0) {
    const why = gate.stdout.split('GATE FAIL')[1]?.trim().slice(0, 900) || gate.stderr.slice(-900);
    const attempts = (task.attempts ?? 0) + 1;
    log(`${task.id}: ворота не пройдены (попытка ${attempts})`);
    update(task.id, { attempts, status: attempts < 2 ? 'todo' : 'blocked', note: `Ворота отклонили, исправь:\n${why}` });
    board(task, 'rejected', firstLine(why));
    return;
  }
  const dir = worktreeDir(task.id);
  git(['add', '-A'], dir);
  if (git(['diff', '--cached', '--name-only'], dir)) git(['commit', '-q', '-m', `${task.id}: ${task.title}`], dir);
  commitMain(`Ферма: состояние перед слиянием ${task.id}`);
  try {
    git(['merge', '--no-ff', '-q', '-m', `Слияние ${task.id}: ${task.title}`, `exp/${task.id}`], ROOT);
  } catch (e) {
    git(['merge', '--abort'], ROOT);
    log(`${task.id}: конфликт слияния`);
    update(task.id, { status: 'blocked', note: `Конфликт слияния с main: ${String(e.stderr ?? e.message).slice(0, 400)}` });
    return;
  }
  update(task.id, { status: 'done' });
  board(task, 'approved', task.title);
  const removed = spawnSync(process.execPath, [join(ROOT, 'scripts', 'farm', 'worktree.mjs'), 'remove', task.id], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
  if (removed.status !== 0) log(`${task.id}: копию не удалил: ${removed.stderr.trim()}`);
  log(`${task.id}: принято и влито`);
}

const reportOf = (id) => {
  const file = join(RUNS, `${id}.md`);
  return existsSync(file) ? readFileSync(file, 'utf8').split(/\n(?=## \d{4}-)/).at(-1) : '';
};
const changed = (dir) => git(['status', '--porcelain', '--', '.', ':!node_modules'], dir) + git(['log', '--oneline', 'main..HEAD'], dir);

function finished(task, code) {
  running.delete(task.id);
  if (code === 3) {
    const infra = (task.infra ?? 0) + 1;
    cooldown[task.engine] = Date.now() + COOLDOWN;
    log(`${task.id}: сбой запуска или квота, ${task.engine} отдыхает 10 минут`);
    update(task.id, { infra, status: 'todo' }); // обрыв сети или квота — не вина задачи
    return;
  }
  const report = reportOf(task.id);
  const dir = worktreeDir(task.id);
  if (code !== 0 || /БЛОКЕР/.test(report)) {
    const attempts = (task.attempts ?? 0) + 1;
    log(`${task.id}: агент не сдал (попытка ${attempts})`);
    update(task.id, { attempts, status: attempts < 2 ? 'todo' : 'blocked', note: 'Прошлый заход кончился блокером. Доведи сам: недостающие проверки сделай, решения принимай в пределах allowedPaths.' });
    board(task, 'rejected', firstLine(report.split('БЛОКЕР')[1] ?? '') || 'агент не сдал: блокер');
  } else if (!existsSync(dir)) {
    update(task.id, { status: 'done' });
    board(task, 'approved', task.title);
    log(`${task.id}: отчёт сдан`);
  } else if (!changed(dir)) {
    update(task.id, { status: 'blocked', note: 'Агент сдал работу без единого изменения.' });
    log(`${task.id}: изменений нет`);
  } else {
    accept(task);
  }
}

function start(task) {
  const dir = worktreeDir(task.id);
  if (touchesGame(task) && !existsSync(dir)) {
    commitMain('Ферма: состояние перед новой задачей');
    const wt = spawnSync(process.execPath, [join(ROOT, 'scripts', 'farm', 'worktree.mjs'), 'add', task.id], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
    if (wt.status !== 0) {
      log(`${task.id}: нет рабочей копии: ${wt.stderr.trim().slice(-300)}`);
      update(task.id, { status: 'blocked', note: wt.stderr.trim().slice(-300) });
      return;
    }
  }
  const engine = engineFor(task);
  const extra = ['--cli', engine.cli, '--model', engine.model, '--account', engine.account];
  const note = task.note ? ['--note', task.note] : [];
  update(task.id, { status: 'in_progress' });
  running.set(task.id, task);
  task.engine = engine.key;
  log(`${task.id}: запускаю ${task.owner} на ${engine.model}`);
  const out = openSync(join(RUNS, `${task.id}.log`), 'a');
  const child = spawn(process.execPath, [join(ROOT, 'scripts', 'farm', 'run-gemini.mjs'), '--task', task.id, ...extra, ...note], { cwd: ROOT, stdio: ['ignore', out, out], windowsHide: true });
  child.on('close', (code) => {
    try {
      finished(task, code);
    } catch (e) {
      log(`${task.id}: ошибка приёмки: ${e.message}`);
      update(task.id, { status: 'blocked', note: `Ошибка приёмки: ${e.message.slice(0, 300)}` });
    }
  });
}

/** Очередь пуста — даём аудиторам новый обход, они сами заводят тикеты. */
function refill() {
  const stamp = join(RUNS, 'auto.refill');
  if (existsSync(stamp) && Date.now() - statSync(stamp).mtimeMs < REFILL_EVERY) return;
  writeFileSync(stamp, '');
  const data = readJson(BACKLOG);
  let n = Math.max(...data.tasks.map((t) => Number(t.id.slice(2))).filter((x) => x < 100));
  for (const [owner, title, metricTarget] of [
    ['playtester', 'Новый обход: скучные и непроходимые места', 'Плейтест всех уровней; на каждую новую проблему тикет в farm/backlog.json (status todo, owner из farm/agents.json), не больше 3 тикетов, без дублей'],
    ['mobile-qa', 'Новый обход мобильного UX', 'Скриншоты 360×640 и 390×844; на каждый новый дефект тикет (status todo, owner ui-dev или designer), не больше 3, без дублей'],
  ]) {
    n += 1;
    const id = `T-${String(n).padStart(3, '0')}`;
    data.tasks.push({ id, title, owner, floor: 'floor-1', branch: null, allowedPaths: ['farm/runs/**', 'farm/backlog.json', 'farm/experiments.md'], forbiddenPaths: ['src/**', 'server/**', 'tests/**'], metricTarget, status: 'todo', artifacts: [] });
    log(`${id}: добавил в пустую очередь (${owner})`);
  }
  writeFileSync(BACKLOG, `${JSON.stringify(data, null, 2)}\n`);
}

if (a['dry-run']) {
  const t = pick();
  console.log(`токенов сегодня: ${tokensToday()} из ${DAY_TOKENS}; этаж 0 сверх доли: ${floor0OverBudget()}; следующая: ${t ? `${t.id} ${t.owner}` : 'нет'}`);
  console.log(`на приёмке с копией: ${tasks().filter((x) => x.status === 'review' && existsSync(worktreeDir(x.id))).map((x) => x.id).join(', ') || 'нет'}`);
  process.exit(0);
}

if (existsSync(LOCK)) {
  const pid = Number(readFileSync(LOCK, 'utf8'));
  let alive = true;
  try {
    process.kill(pid, 0);
  } catch {
    alive = false;
  }
  if (alive) {
    console.error(`Диспетчер уже работает (pid ${pid})`);
    process.exit(1);
  }
}
writeFileSync(LOCK, String(process.pid));
rmSync(STOP, { force: true });
process.on('exit', () => rmSync(LOCK, { force: true }));

// Задачи, оставшиеся «в работе» от прошлого запуска, возвращаем в очередь.
for (const t of tasks()) if (t.status === 'in_progress' && !t.repo) update(t.id, { status: 'todo' });
log('диспетчер запущен');

let paused = '';
const HEARTBEAT = join(RUNS, 'auto.heartbeat');
function tick() {
  writeFileSync(HEARTBEAT, String(Date.now())); // сторож по нему узнаёт, что цикл не завис
  if (existsSync(STOP)) {
    if (running.size === 0 && gating.size === 0) {
      log('остановлен по farm/AUTO_STOP');
      process.exit(0);
    }
    return;
  }
  for (const t of tasks()) if (t.status === 'review' && !t.repo && existsSync(worktreeDir(t.id))) accept(t);
  if (tokensToday() >= DAY_TOKENS) {
    if (paused !== 'tokens') log(`дневной лимит ${DAY_TOKENS} токенов исчерпан, жду завтра`);
    paused = 'tokens';
    return;
  }
  paused = '';
  while (running.size < Math.min(LANES, proLanes())) {
    const t = pick();
    if (!t) break;
    start(t);
  }
  if (running.size === 0 && !tasks().some((t) => t.status === 'todo' && t.floor !== 'floor-0' && roster().roles[t.owner] && engineFor(t))) refill();
}
function loop() {
  try {
    tick();
  } catch (e) {
    log(`ошибка цикла: ${e.message}`);
  }
  setTimeout(loop, 60_000);
}
loop();
