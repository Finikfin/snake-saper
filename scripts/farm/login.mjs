// Разовый вход в аккаунт Antigravity для профиля: npm run farm:login -- finik
// Откроется agy: войди нужным Google-аккаунтом и выйди (/quit). Основной вход не меняется.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { accountEnv, roster } from './lib.mjs';

const name = process.argv[2];
if (!roster().accounts[name]?.home) {
  console.error(`Укажи профиль со своей папкой: ${Object.entries(roster().accounts).filter(([, p]) => p.home).map(([n]) => n).join(', ')}`);
  process.exit(2);
}
const env = accountEnv(name);
mkdirSync(env.USERPROFILE, { recursive: true });
spawnSync('agy', [], { stdio: 'inherit', env });
spawnSync('agy', ['usage'], { stdio: 'inherit', env, input: '' });
