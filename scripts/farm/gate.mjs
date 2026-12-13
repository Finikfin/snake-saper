// Ворота перед слиянием. Запускается из ОСНОВНОГО репозитория, проверяет worktree задачи:
// пути, защита от читов, typecheck, тесты (не меньше, чем в базе), плейтест не хуже базы.
// node scripts/farm/gate.mjs --task T-003 [--base main] [--levels 50] [--dir <путь>]
//   --save-baseline  записать метрики основного репозитория в farm/baseline.json
// Код выхода: 0 — прошло, 1 — отклонено.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { emit } from './emit.mjs';
import { args, FARM, findTask, git, OFFICE3D, readJson, ROOT, worktreeDir } from './lib.mjs';

const a = args();
const started = Date.now();
const task = a.task ? findTask(a.task) : null;
const dir = a.dir ? resolve(a.dir) : task && !a['save-baseline'] ? worktreeDir(task.id) : ROOT;
const levels = String(a.levels ?? 50);
const baselineFile = join(FARM, 'baseline.json');
const baseline = existsSync(baselineFile) ? readJson(baselineFile) : null;

// 3D-офис живёт в соседней папке: у него свои проверки и нет worktree.
if (task?.repo === 'office-3d') {
  const bad = ['npm run typecheck', 'npm run build'].filter((cmd) => {
    const r = spawnSync(cmd, { cwd: OFFICE3D, shell: true, stdio: 'inherit' });
    return r.status !== 0;
  });
  const touched = git(['status', '--porcelain', '--', 'src/server'], OFFICE3D);
  if (touched) bad.push(`изменён src/server 3D-офиса:\n${touched}`);
  finish(bad);
}

if (!a['save-baseline'] && !task) {
  console.error('Нужен --task <id> (или --save-baseline)');
  process.exit(2);
}
if (!existsSync(dir)) {
  console.error(`Нет рабочей копии ${dir}`);
  process.exit(2);
}

/** Эти файлы проверяют самих агентов: менять их можно, только если задача называет их поимённо. */
const PROTECTED = ['scripts/farm/**', 'farm/IRON_RULES.md', 'farm/OFFICE.md', 'farm/baseline.json', 'farm/agents.json', 'tools/office-core/src/kpi.rs', 'package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json', '.claude/**'];

const glob = (g) => new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*|\*/g, (m) => (m === '**' ? '.*' : '[^/]*'))}$`);
const matches = (file, list) => (list ?? []).some((g) => glob(g).test(file));

const failures = [];
const fail = (msg) => failures.push(msg);

function run(cmd) {
  const r = spawnSync(cmd, { cwd: dir, shell: true, windowsHide: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/\x1b\[[0-9;]*m/g, '') };
}
const tail = (s) => s.trim().split('\n').slice(-25).join('\n');

// 1. Пути и анти-чит.
if (!a['save-baseline']) {
  const base = a.base ?? git(['merge-base', 'HEAD', 'main'], dir);
  const committed = git(['diff', '--name-only', base], dir).split('\n');
  const untracked = git(['ls-files', '--others', '--exclude-standard'], dir).split('\n');
  const changed = [...new Set([...committed, ...untracked])].filter((f) => f && f !== 'node_modules');
  console.log(`Изменено файлов: ${changed.length}`);
  for (const f of changed) {
    if (matches(f, task.forbiddenPaths)) fail(`запрещённый путь: ${f}`);
    else if (!matches(f, task.allowedPaths)) fail(`вне allowedPaths: ${f}`);
    if (matches(f, PROTECTED) && !(task.allowedPaths ?? []).includes(f)) fail(`защищённый файл: ${f}`);
    if (f.startsWith('tests/') && !existsSync(join(dir, f))) fail(`удалён тест: ${f}`);
  }
  const added = git(['diff', '-U0', base, '--', 'src', 'tests', 'server'], dir)
    .split('\n')
    .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    .concat(untracked.filter((f) => /^(src|tests|server)\/.*\.ts$/.test(f)).flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n')));
  const cheats = [[/\b(it|test|describe)\.(skip|only|todo)\b/, 'пропущенные тесты'], [/@ts-(ignore|nocheck)/, '@ts-ignore'], [/catch\s*(\([^)]*\))?\s*\{\s*\}/, 'пустой catch']];
  for (const [re, name] of cheats) if (added.some((l) => re.test(l))) fail(`анти-чит: ${name}`);
}

// Rust-ядро офиса, если ветка его трогает.
if (!a['save-baseline'] && git(['status', '--porcelain', '--', 'tools'], dir) + git(['diff', '--name-only', a.base ?? git(['merge-base', 'HEAD', 'main'], dir), '--', 'tools'], dir)) {
  const cargo = run('cargo test --release --manifest-path tools/office-core/Cargo.toml');
  console.log(`cargo test: ${cargo.ok ? 'OK' : 'FAIL'}`);
  if (!cargo.ok) fail(`cargo test:\n${tail(cargo.out)}`);
}

// 2. Типы и тесты.
const types = run('npm run typecheck');
console.log(`typecheck: ${types.ok ? 'OK' : 'FAIL'}`);
if (!types.ok) fail(`typecheck:\n${tail(types.out)}`);
let tests = run('npm test');
// В тестах есть лимиты по времени, под нагрузкой они мигают: один повтор, и он всегда виден в выводе.
if (!tests.ok) {
  console.log(`tests: первый прогон упал, повторяю один раз (если пройдёт — это флак, запиши в отчёт):
${tail(tests.out)}`);
  // Повтор по одному файлу: тесты на скорость генерации не должны падать из-за соседних агентов.
  tests = run('npm test -- --no-file-parallelism');
}
const passed = Number(/Tests\s+(?:\d+ failed \| )?(\d+) passed/.exec(tests.out)?.[1] ?? 0);
console.log(`tests: ${tests.ok ? 'OK' : 'FAIL'} (passed ${passed})`);
if (!tests.ok) fail(`tests:\n${tail(tests.out)}`);
if (baseline && passed < baseline.tests) fail(`тестов стало меньше: ${baseline.tests} → ${passed}`);

// 3. Плейтест: скрипт берётся из основного репозитория, игра — из проверяемой копии.
const report = join(FARM, 'runs', `${task?.id ?? 'baseline'}.playtest.json`);
const play = run(`npx vite-node "${join(ROOT, 'scripts', 'farm', 'playtest.ts')}" -- --root "${dir}" --levels ${levels} --out "${report}"`);
let summary = null;
if (play.ok && existsSync(report)) summary = readJson(report).summary;
else fail(`playtest не отработал:\n${tail(play.out)}`);
if (summary) {
  console.log(`playtest: ${JSON.stringify(summary)}`);
  const b = baseline?.summary;
  if (b && b.levels === summary.levels) {
    for (const k of Object.keys(summary)) if (typeof summary[k] === 'number' && b[k] !== summary[k]) console.log(`  ${k}: ${b[k]} → ${summary[k]}`);
    if (summary.solvablePct < b.solvablePct) fail(`решаемость упала: ${b.solvablePct} → ${summary.solvablePct}`);
    if (summary.flowScore < b.flowScore - 2) fail(`Flow Score упал: ${b.flowScore} → ${summary.flowScore}`);
  }
}

if (a['save-baseline']) {
  if (failures.length) {
    console.error(`База не записана:\n${failures.join('\n')}`);
    process.exit(1);
  }
  writeFileSync(baselineFile, JSON.stringify({ at: new Date().toISOString(), tests: passed, summary }, null, 2) + '\n');
  console.log(`База записана: ${baselineFile}`);
  process.exit(0);
}

finish(failures);

function finish(list) {
  const ok = list.length === 0;
  emit({ agent: 'orchestrator', type: ok ? 'gate_pass' : 'gate_fail', targetAgent: task.owner, taskId: task.id, durationMs: Date.now() - started, bubble: ok ? 'Ворота пройдены' : `Отклонено: ${list[0].split('\n')[0]}` });
  console.log(ok ? '\nGATE PASS' : `\nGATE FAIL\n- ${list.join('\n- ')}`);
  process.exit(ok ? 0 : 1);
}
