// Общее для скриптов фермы. Все пути считаются от ОСНОВНОГО репозитория, даже из worktree.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export const git = (args, cwd) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd, encoding: 'utf8', windowsHide: true }).trim();

export const ROOT = dirname(resolve(here, git(['rev-parse', '--git-common-dir'], here)));
export const FARM = join(ROOT, 'farm');
export const WORKTREES = resolve(ROOT, '..', 'sdvgsaper-wt');

export const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
export const backlog = () => readJson(join(FARM, 'backlog.json')).tasks;
export const roster = () => readJson(join(FARM, 'agents.json'));
export const OFFICE3D = resolve(ROOT, '..', 'sdvgsaper-office-3d');
const EXE = join(ROOT, 'tools', 'office-core', 'target', 'release', process.platform === 'win32' ? 'office-core.exe' : 'office-core');
/** Путь к Rust-ядру офиса или null, если не собрано (тогда работает JS). FARM_NO_RUST=1 — принудительно JS. */
export const officeCore = () => (!process.env.FARM_NO_RUST && existsSync(EXE) ? EXE : null);
export const worktreeDir = (id) => join(WORKTREES, safeId(id));

export function safeId(id) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id ?? '')) throw new Error(`Плохой id задачи: ${id}`);
  return id;
}

export function findTask(id) {
  const t = backlog().find((x) => x.id === id);
  if (!t) throw new Error(`Задачи ${id} нет в farm/backlog.json`);
  return t;
}

/** `--key value` и `--flag` в объект. */
export function args(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) out._.push(a);
    else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) out[a.slice(2)] = argv[++i];
    else out[a.slice(2)] = true;
  }
  return out;
}

/**
 * Окружение для agy под нужный аккаунт. У профиля без home — основной вход из диспетчера Windows.
 * Со своим home и признаком SSH-сессии agy хранит токен в файле внутри профиля и основной вход не трогает.
 */
export function accountEnv(name) {
  const p = roster().accounts[name];
  if (!p) throw new Error(`Нет аккаунта «${name}» в farm/agents.json`);
  if (!p.home) return { ...process.env };
  const home = resolve(p.home.replace(/^~/, homedir()));
  const gitconfig = join(homedir(), '.gitconfig');
  return {
    ...process.env,
    USERPROFILE: home,
    HOME: home,
    SSH_CONNECTION: '127.0.0.1 1 127.0.0.1 22',
    ...(existsSync(gitconfig) ? { GIT_CONFIG_GLOBAL: gitconfig } : {}),
  };
}
