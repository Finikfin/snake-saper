// Страница игры для публикации на claude.ai: node scripts/build-web.mjs <папка>
// Берёт готовую сборку dist/ и убирает то, что там не нужно: обёртку документа (её добавляет хостинг)
// и скрипт Telegram (внешние скрипты там заблокированы, игра работает и без него).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2];
if (!out) throw new Error('Укажи папку для результата');
if (existsSync(out)) throw new Error(`Папка уже есть, укажи новую: ${out}`);
mkdirSync(out, { recursive: true });
// Not cpSync: on Windows it crashes when the path has Cyrillic letters.
for (const dir of ['assets', 'fonts']) {
  mkdirSync(join(out, dir));
  for (const f of readdirSync(`dist/${dir}`)) copyFileSync(`dist/${dir}/${f}`, join(out, dir, f));
}

const html = readFileSync('dist/index.html', 'utf8');
const body = html.match(/<body>([\s\S]*)<\/body>/)[1].trim();
const js = readdirSync('dist/assets').find((f) => f.endsWith('.js'));
const css = readdirSync('dist/assets').find((f) => f.endsWith('.css'));
writeFileSync(
  join(out, 'game.html'),
  `<title>Змейка-сапёр</title>
<link rel="stylesheet" href="fonts/fonts.css">
<link rel="stylesheet" href="assets/${css}">
<style>
:root { color-scheme: dark; }
html, body { height: 100%; background: #14161A; }
</style>
${body}
<script type="module" src="assets/${js}"></script>
`,
);
console.log('ok', js, css);
