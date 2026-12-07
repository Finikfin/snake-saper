// Изолированная копия репозитория под задачу: ветка exp/<id> в ../sdvgsaper-wt/<id>.
// node scripts/farm/worktree.mjs add <id> | remove <id> [--force] | list
import { existsSync, lstatSync, mkdirSync, rmdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { args, git, ROOT, safeId, WORKTREES, worktreeDir } from './lib.mjs';

const a = args();
const [cmd, id] = a._;

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (cmd === 'list') {
  console.log(git(['worktree', 'list'], ROOT));
} else if (cmd === 'add') {
  const branch = `exp/${safeId(id)}`;
  const dir = worktreeDir(id);
  if (existsSync(dir)) fail(`Уже есть: ${dir}`);
  // Копия берётся из HEAD: незакоммиченная игра в неё не попадёт, и агент будет чинить старую версию.
  const dirty = git(['status', '--porcelain', '--', 'src', 'tests', 'server', 'public', 'scripts', 'index.html', 'package.json'], ROOT);
  if (dirty) fail(`В основном репозитории есть незакоммиченные изменения (${dirty.split('\n').length} файлов). Сначала коммит — решает владелец репозитория.`);
  mkdirSync(WORKTREES, { recursive: true });
  const exists = git(['branch', '--list', branch], ROOT) !== '';
  git(exists ? ['worktree', 'add', dir, branch] : ['worktree', 'add', '-b', branch, dir, 'HEAD'], ROOT);
  // Общие node_modules через junction, без повторной установки.
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'junction');
  console.log(dir);
} else if (cmd === 'remove') {
  const dir = worktreeDir(id);
  const link = join(dir, 'node_modules');
  // Сначала снять сам junction, иначе удаление пройдёт внутрь и сотрёт node_modules основного репозитория.
  if (existsSync(link) && lstatSync(link).isSymbolicLink()) rmdirSync(link);
  else if (existsSync(link)) fail(`${link} — не junction. Разберись вручную, ничего не удаляю.`);
  try {
    git(['worktree', 'remove', ...(a.force ? ['--force'] : []), dir], ROOT);
  } catch (e) {
    if (existsSync(dir)) symlinkSync(join(ROOT, 'node_modules'), link, 'junction');
    fail(`git не удалил worktree (есть незакоммиченное? тогда --force):\n${e.stderr ?? e.message}`);
  }
  console.log(`Удалено: ${dir} (ветка exp/${id} осталась)`);
} else {
  fail('Использование: worktree.mjs add <id> | remove <id> [--force] | list');
}
