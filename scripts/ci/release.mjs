#!/usr/bin/env node
// Локальный CI/CD: берёт закоммиченную версию (HEAD), гоняет typecheck и тесты,
// собирает и публикует на itch.io и на сервер игры вместе со страницей ГДД.
// Запускается задачей Windows «SnakeRelease». Ключи лежат вне проекта, в %LOCALAPPDATA%/snake-cd.
// Флаг --force: выложить заново, даже если ничего не менялось.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const CD = join(process.env.LOCALAPPDATA, 'snake-cd');
const SRC = join(CD, 'src');
const STATE = join(CD, 'state.json');
const LOCK = join(CD, 'release.lock');
const ITCH = 'mikluhamaklaha/snake-saper:html5';
const SERVER = 'root@95.165.175.3';
const PORT = '1339';
const RETRY_AFTER = 60 * 60_000;
const force = process.argv.includes('--force');

const log = (msg) => {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line);
  appendFileSync(join(CD, 'release.log'), `${line}\n`);
};

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26, timeout: 15 * 60_000, ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}: ${`${r.stdout ?? ''}\n${r.stderr ?? ''}${r.error ?? ''}`.trim().slice(-1500)}`);
  return r.stdout;
}
const npm = (line, env = {}) => run(line, [], { cwd: SRC, shell: true, env: { ...process.env, ...env } });
const git = (...args) => run('git', args, { cwd: ROOT }).trim();

const readState = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {});

/** Отпечаток того, что попадает к игроку и клиенту: коммиты фермы вне этих путей выкладку не запускают. */
const fingerprint = () =>
  git('ls-tree', 'HEAD', '--', 'src', 'server', 'public', 'index.html', 'package.json', 'package-lock.json', 'vite.config.ts', 'docs/GDD.md');

function exportHead() {
  mkdirSync(SRC, { recursive: true });
  for (const name of readdirSync(SRC)) if (name !== 'node_modules') rmSync(join(SRC, name), { recursive: true, force: true });
  const tar = join(CD, 'head.tar');
  git('archive', '--format=tar', '-o', tar, 'HEAD');
  run('C:/Windows/System32/tar.exe', ['-xf', tar, '-C', SRC]);
  rmSync(tar);
}

function install(state) {
  const lock = git('rev-parse', 'HEAD:package-lock.json');
  if (state.lock === lock && existsSync(join(SRC, 'node_modules', 'marked'))) return;
  npm('npm ci --no-audit --no-fund');
  npm('npm i --no-save --no-audit --no-fund marked');
  state.lock = lock;
}

function gddPage() {
  if (!existsSync(join(SRC, 'docs', 'GDD.md'))) return;
  mkdirSync(join(SRC, 'dist', 'gdd'), { recursive: true });
  writeFileSync(
    join(SRC, 'render-gdd.mjs'),
    `import { marked } from 'marked';
import { readFileSync, writeFileSync } from 'node:fs';
const body = marked.parse(readFileSync('docs/GDD.md', 'utf8'));
writeFileSync('dist/gdd/index.html', '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Змейка-сапёр — ГДД</title><style>body{max-width:760px;margin:0 auto;padding:24px 16px 64px;font:17px/1.6 system-ui,sans-serif;color:#1d2420;background:#fbfaf6}h1,h2,h3{line-height:1.25;margin-top:1.6em}table{border-collapse:collapse;display:block;overflow-x:auto}td,th{border:1px solid #cfcabb;padding:6px 10px;text-align:left;vertical-align:top}code{background:#efece2;padding:1px 4px;border-radius:4px}</style>' + body + '</html>');
`,
  );
  run(process.execPath, ['render-gdd.mjs'], { cwd: SRC });
}

function toServer() {
  const pack = join(CD, 'release.tgz');
  run('C:/Windows/System32/tar.exe', ['-czf', pack, '-C', SRC, 'dist', 'server/dist']);
  const out = run(
    'C:/Windows/System32/OpenSSH/ssh.exe',
    ['-i', join(CD, 'deploy_key'), '-p', PORT, '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=30', '-o', `UserKnownHostsFile=${join(CD, 'known_hosts')}`, SERVER],
    { input: readFileSync(pack), encoding: 'utf8' },
  );
  if (!out.includes('DEPLOY_OK')) throw new Error(`сервер не подтвердил выкладку: ${out.slice(-500)}`);
  rmSync(pack);
}

function toItch(sha) {
  npm('npx vite build --outDir build-itch', { VITE_API: `https://snake.nezy.ru:${PORT}/api` });
  const env = { ...process.env, BUTLER_API_KEY: readFileSync(join(CD, 'itch.key'), 'utf8').trim() };
  run(join(CD, 'butler', 'butler.exe'), ['push', join(SRC, 'build-itch'), ITCH, '--userversion', sha], { env });
}

function main() {
  const state = readState();
  const print = fingerprint();
  const sha = git('rev-parse', '--short', 'HEAD');
  const due = ['server', 'itch'].filter((t) => force || state[t] !== print);
  if (due.length === 0) return;
  if (!force && state.failed?.print === print && Date.now() - state.failed.at < RETRY_AFTER) return;
  const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2));
  try {
    log(`${sha}: выкладываю (${due.join(', ')})`);
    exportHead();
    install(state);
    save();
    npm('npm run typecheck');
    npm('npm test');
    npm('npx vite build');
    npm('npm run build:server');
    gddPage();
  } catch (e) {
    state.failed = { print, at: Date.now() };
    save();
    log(`${sha}: проверки не прошли, ничего не выложено: ${e.message}`);
    process.exitCode = 1;
    return;
  }
  // Цели независимы: сбой itch не должен задерживать сервер и наоборот.
  delete state.failed;
  for (const target of due) {
    try {
      if (target === 'server') toServer();
      else toItch(sha);
      state[target] = print;
      log(`${sha}: ${target} — выложено`);
    } catch (e) {
      state.failed = { print, at: Date.now() };
      log(`${sha}: ${target} — ошибка: ${e.message}`);
      process.exitCode = 1;
    }
    save();
  }
}

mkdirSync(CD, { recursive: true });
if (existsSync(LOCK) && Date.now() - statSync(LOCK).mtimeMs < 45 * 60_000) process.exit(0);
writeFileSync(LOCK, String(process.pid));
try {
  main();
} finally {
  rmSync(LOCK, { force: true });
}
