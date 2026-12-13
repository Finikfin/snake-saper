// Запуск агента через Antigravity (agy) или gemini CLI. Модель и аккаунт — из farm/agents.json.
// Через тот же раннер идут и Claude-модели из agy (отдельная квота аккаунта).
//   node scripts/farm/run-gemini.mjs --task T-001 [--role playtester] [--note "правки после разбора"]
//   node scripts/farm/run-gemini.mjs --check            вход и квоты по аккаунтам
//   Переопределения: --account joann|finik  --model <id>  --cli agy|gemini (или FARM_CLI)  --dry-run
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { emit } from './emit.mjs';
import { accountEnv, args, FARM, findTask, git, OFFICE3D, officeCore, ROOT, roster, worktreeDir } from './lib.mjs';

const a = args();
const cli = a.cli ?? process.env.FARM_CLI ?? 'agy';

function die(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

// Код 3 — сбой инфраструктуры (вход, квота, не запустился CLI): это не провал агента, стрик не трогать.
const INFRA = 3;

/** Хватает ли квоты аккаунта на модель: null — да (или узнать не удалось), иначе причина. */
function quotaProblem(account, model) {
  if (cli !== 'agy') return null;
  const r = spawnSync('agy', ['usage', '--json'], { encoding: 'utf8', windowsHide: true, env: accountEnv(account), timeout: 60000, input: '' });
  let groups;
  try {
    groups = JSON.parse(r.stdout).command.data.groups;
  } catch {
    console.error('Квоту узнать не удалось, запускаю без проверки');
    return null;
  }
  const group = groups.find((g) => (model.startsWith('claude') ? /claude/i : /gemini/i).test(g.name));
  const low = group?.buckets.find((b) => b.remaining_fraction < 0.05);
  return low ? `Аккаунт «${account}», ${group.name}: осталось ${Math.round(low.remaining_fraction * 100)}% (${low.window}), сброс ${low.reset_time}. Подожди или запусти с --account другого аккаунта.` : null;
}

/** Есть ли CLI и выполнен ли вход. Возвращает текст квот или причину отказа. */
function check(account) {
  const env = accountEnv(account);
  if (cli === 'gemini') {
    const r = spawnSync('gemini --version', { shell: true, windowsHide: true, encoding: 'utf8', env });
    return r.status === 0 ? { ok: true, text: `gemini ${r.stdout.trim()}` } : { ok: false, text: 'gemini CLI не найден: npm i -g @google/gemini-cli, затем запусти `gemini` и войди' };
  }
  const r = spawnSync('agy', ['usage'], { encoding: 'utf8', windowsHide: true, env, timeout: 60000, input: '' });
  if (r.error?.code === 'ENOENT') return { ok: false, text: 'agy не найден в PATH. Установи Antigravity CLI или запусти с --cli gemini' };
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  if (r.status !== 0 || /sign in|not logged/i.test(out)) return { ok: false, text: `Аккаунт «${account}»: нет входа. Выполни: npm run farm:login -- ${account}` };
  return { ok: true, text: out };
}

if (a.check) {
  for (const name of Object.keys(roster().accounts)) {
    const c = check(name);
    console.log(`== ${name}: ${c.ok ? 'OK' : 'НЕТ'}\n${c.text}\n`);
  }
  process.exit(0);
}

if (!a.task) die('Нужен --task <id> или --check');
const task = findTask(a.task);
const name = a.role ?? task.owner;
const role = roster().roles[name];
if (!role) die(`Неизвестная роль «${name}»`);
if (role.pendingApproval) die(`${name} ещё не одобрен Начальником (pendingApproval).`);
if (role.paused && !a.force) die(`${name} на паузе. Запуск только с --force.`);
if (role.runner !== 'agy' && !a.model) die(`${name} работает нативно в Claude Code (инструмент Agent). Через раннер — только с --model и --account.`);
const account = a.account ?? role.account ?? 'joann';
const model = a.model ?? role.model;
const engine = cli === 'claude' || model.startsWith('claude') ? 'claude' : 'gemini';

const roleFile = [join(ROOT, '.agents', 'roles', `${name}.md`), join(ROOT, '.claude', 'agents', `${name}.md`)].find(existsSync);
if (!roleFile) die(`Нет файла роли ${name}`);

// Роли, меняющие код, работают только в своей копии.
const wt = worktreeDir(task.id);
const touchesGame = (task.allowedPaths ?? []).some((p) => /^(src|tests|public|server|scripts|index\.html)/.test(p));
if (!existsSync(wt) && touchesGame) die(`Нет worktree для ${task.id}: node scripts/farm/worktree.mjs add ${task.id}`);
// Задача 3D-офиса идёт в его папке, чтобы агент не работал поверх незакоммиченной игры.
const cwd = task.repo === 'office-3d' ? OFFICE3D : existsSync(wt) ? wt : ROOT;

const read = (p) => readFileSync(p, 'utf8').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
mkdirSync(join(FARM, 'runs'), { recursive: true });
const briefFile = join(FARM, 'runs', `${task.id}.brief.md`);

// Rust-ядро собирает сжатый контекст; без него — полные правила и доска.
const exe = officeCore();
let packed = null;
if (exe) {
  const r = spawnSync(exe, ['--root', ROOT, 'pack-context', name, task.id, '--cwd', cwd, '--out', briefFile], { encoding: 'utf8', windowsHide: true });
  if (r.status === 0) packed = JSON.parse(r.stdout);
  else console.error(`office-core pack-context не отработал, собираю по-старому: ${r.stderr?.trim()}`);
}
// Сдача — компактный JSON (farm/office-schema.json, $defs.handoff). При повторе даём его вместо полного отчёта.
const handoffFile = join(FARM, 'runs', `${task.id}.handoff.json`);
const HANDOFF_ASK = 'Финальным сообщением после отчёта выведи один блок ```json {"task":"<id>","status":"done|blocked","files":[],"proof":[],"open":[]} ``` (коротко). При блокере status=blocked и слово БЛОКЕР в отчёте.';
let prevHandoff = null;
try {
  prevHandoff = JSON.stringify(JSON.parse(readFileSync(handoffFile, 'utf8')));
} catch {
  // сдачи ещё не было — это первый заход
}
const brief = [
  ...(packed
    ? [read(briefFile)]
    : [read(join(FARM, 'IRON_RULES.md')), read(join(FARM, 'OFFICE.md')), read(roleFile), `# Задача ${task.id}\n\`\`\`json\n${JSON.stringify(task, null, 2)}\n\`\`\``]),
  ...(prevHandoff ? [`## Прошлая сдача (JSON)\n${prevHandoff}`] : []),
  ...(a.note ? [`## Разбор Начальника\n${a.note}`] : []),
  HANDOFF_ASK,
  `Рабочая папка: ${cwd}\nПапка фермы (бэклог, журнал, события): ${FARM}\nОтвет начни с отчёта по формату из IRON_RULES.`,
].join('\n\n---\n\n');
writeFileSync(briefFile, brief);
const contextBytes = Buffer.byteLength(brief);
// Та же грубая оценка, что в office-core: латиница ~4 символа на токен, кириллица ~2.
const ascii = brief.replace(/[^\x00-\x7f]/g, '').length;
const contextTokens = Math.round(ascii / 4 + (brief.length - ascii) / 2);
// Windows ограничивает командную строку ~32k символов — длинное задание передаём файлом.
const prompt = brief.length < 24000 ? brief : `Прочитай файл ${briefFile} целиком и выполни всё, что в нём написано.`;

if (a['dry-run']) {
  console.log(`роль=${name} аккаунт=${account} модель=${model} cli=${cli} cwd=${cwd}\nзадание: ${briefFile} (${contextBytes} байт, ~${contextTokens} токенов, сборщик: ${packed ? 'office-core' : 'JS'})`);
  process.exit(0);
}

// --cli claude — подписка пользователя в Claude Code, аккаунты Antigravity тут ни при чём.
const status = cli === 'claude' ? { ok: true } : check(account);
if (!status.ok) die(status.text, INFRA);
const quota = quotaProblem(account, model);
if (quota) die(quota, INFRA);

const report = join(FARM, 'runs', `${task.id}.md`);
const before = cwd === ROOT ? '' : git(['status', '--porcelain', '--', 'src', 'server', 'tests', 'scripts'], ROOT);
emit({ agent: name, engine, type: 'work', taskId: task.id, bubble: task.title, contextBytes, contextTokens });

/** Последний валидный handoff {task,status,files,proof,open} из ответа: блок ```json или голый JSON в конце. */
function parseHandoff(text) {
  const cands = [...text.matchAll(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/g)].map((m) => m[1]);
  const bare = text.match(/\{[^{}]*"status"[^{}]*\}\s*$/);
  if (bare) cands.push(bare[0]);
  const strs = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
  for (const c of cands.reverse()) {
    try {
      const h = JSON.parse(c);
      if (typeof h.task === 'string' && ['done', 'blocked'].includes(h.status) && strs(h.files) && strs(h.proof) && strs(h.open) && Object.keys(h).length === 5) return h;
    } catch {
      // не тот блок — пробуем предыдущий
    }
  }
  return null;
}

const claudeEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'CLAUDECODE' && !k.startsWith('CLAUDE_CODE_')));

// Плагин context-mode (сжимает большие выводы) — только ролям, что читают много логов и прогонов.
// Остальным выключаем: его хуки без MCP-инструментов только мешают.
const CTX_ROLES = new Set(['playtester', 'mobile-qa', 'judge', 'core-balance']);
function contextModeArgs() {
  let dir;
  try {
    const file = join(homedir(), '.claude', 'plugins', 'installed_plugins.json');
    dir = JSON.parse(readFileSync(file, 'utf8')).plugins['context-mode@context-mode'][0].installPath;
  } catch {
    return { tools: '', extra: [] };
  }
  const on = CTX_ROLES.has(name);
  const settings = join(tmpdir(), `farm-ctx-${on ? 'on' : 'off'}.json`);
  writeFileSync(settings, JSON.stringify({ enabledPlugins: { 'context-mode@context-mode': on } }));
  if (!on) return { tools: '', extra: ['--settings', settings] };
  // Серверу плагина нужен Node 24.15+, системный 22 — без него остаётся один ctx_doctor.
  const portable = join(homedir(), 'tools', 'node24', 'node.exe');
  if (!existsSync(portable)) return { tools: '', extra: ['--settings', settings] };
  const mcp = join(tmpdir(), 'farm-ctx-mcp.json');
  writeFileSync(mcp, JSON.stringify({ mcpServers: { 'context-mode': { command: portable, args: [join(dir, 'server.mjs'), '--agent', 'claude-code'] } } }));
  return { tools: ',mcp__context-mode', extra: ['--settings', settings, '--mcp-config', mcp] };
}
const ctx = cli === 'claude' ? contextModeArgs() : null;
const child =
  cli === 'claude'
    ? spawn('claude', ['-p', '--model', model, '--output-format', 'json', '--permission-mode', 'acceptEdits', '--allowedTools', `Bash,Read,Edit,Write,Glob,Grep${ctx.tools}`, '--strict-mcp-config', ...ctx.extra, '--add-dir', FARM], { cwd, env: claudeEnv, windowsHide: true })
    : cli === 'gemini'
    ? spawn(`gemini --yolo --model ${a.model ?? 'gemini-2.5-pro'}`, { cwd, shell: true, windowsHide: true, env: accountEnv(account) })
    : spawn('agy', ['-p', prompt, '--model', model, '--add-dir', FARM, ...(task.repo === 'office-3d' ? ['--add-dir', OFFICE3D] : []), '--dangerously-skip-permissions', '--output-format', 'json', '--print-timeout', '25m'], { cwd, env: accountEnv(account), windowsHide: true });
child.stdin.end(cli === 'agy' ? '' : prompt);

let out = '';
let err = '';
child.stdout.on('data', (d) => {
  out += d;
});
child.stderr.on('data', (d) => (err += d));
child.on('error', (e) => die(`Не запустился ${cli}: ${e.message}`, INFRA));
child.on('close', (code) => {
  // agy в JSON-режиме сообщает настоящий расход токенов; если формат другой — берём вывод как есть.
  let tokens;
  try {
    const res = JSON.parse(out);
    const u = res.usage;
    out = String(res.response ?? res.result ?? '');
    tokens = u?.total_tokens ?? (u && u.input_tokens + u.output_tokens + (u.cache_creation_input_tokens ?? 0));
    if (res.is_error) {
      err += out;
      code ||= 1;
    }
    if (res.status && res.status !== 'SUCCESS') code ||= 1;
  } catch {
    console.error('Расход токенов не получен: ответ не JSON');
  }
  const handoff = parseHandoff(out);
  if (handoff) {
    writeFileSync(handoffFile, JSON.stringify(handoff, null, 2));
    // auto.mjs ищет «БЛОКЕР» в отчёте: агент пометил blocked, но слово не написал — дописываем.
    if (handoff.status === 'blocked' && !/БЛОКЕР/.test(out)) out += `\nБЛОКЕР: ${handoff.open[0] ?? 'см. handoff'}`;
  } else console.error('Агент не выдал валидный handoff JSON');
  console.log(out);
  appendFileSync(report, `\n## ${new Date().toISOString()} · ${name} · ${model} · ${account} · exit ${code}\n\n${out.trim()}\n${code ? `\n### stderr\n${err.slice(-3000)}\n` : ''}`);
  if (cwd !== ROOT && git(['status', '--porcelain', '--', 'src', 'server', 'tests', 'scripts'], ROOT) !== before) {
    console.error('\nВНИМАНИЕ: агент изменил файлы в основном репозитории мимо своей копии. Это нарушение Anti-Hack.');
  }
  const failed = code !== 0 || !out.trim();
  emit({ agent: name, engine, type: 'handoff', targetAgent: 'orchestrator', zone: 'boss_office', taskId: task.id, bubble: failed ? 'Запуск сорвался, смотрите отчёт' : 'Сдаю работу на проверку', tokens });
  if (tokens !== undefined) console.log(`Токенов потрачено: ${tokens}`);
  const core = officeCore();
  if (core) spawnSync(core, ['--root', ROOT, 'kpi'], { stdio: 'inherit', windowsHide: true });
  console.log(`\nОтчёт: ${report}`);
  if (failed) console.error(err.slice(-1500));
  // Пустой ответ — тоже инфраструктура: агент так и не отработал.
  process.exit(failed ? INFRA : 0);
});
