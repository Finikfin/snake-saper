// Сборка витрины дизайна (https://snake.nezy.ru:1337/lab/): живые страницы из design/lab и листы-скриншоты.
// Список — в design/lab/showcase.json (свежие сверху). Результат — в build-lab/, его выкладывает deploy/lab.sh.
import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'build-lab');
const list = JSON.parse(fs.readFileSync(path.join(root, 'design/lab/showcase.json'), 'utf8'));
if (fs.existsSync(out)) {
  console.error('build-lab/ уже есть — удали его перед сборкой');
  process.exit(1);
}

const pages = list.filter((x) => x.page).map((x) => path.join(root, 'design/lab', x.page));
await build({
  root: path.join(root, 'design/lab'),
  base: './',
  publicDir: path.join(root, 'public'),
  logLevel: 'warn',
  build: { outDir: out, emptyOutDir: false, rollupOptions: { input: pages } },
});

fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
for (const x of list) if (x.image) fs.copyFileSync(path.join(root, x.image), path.join(out, 'shots', path.basename(x.image)));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const cards = list
  .map((x) => {
    const href = x.page ? x.page : `shots/${path.basename(x.image)}`;
    const img = x.image ? `<img src="shots/${esc(path.basename(x.image))}" alt="">` : '';
    return `<a class="card" href="${esc(href)}"><div class="meta"><b>${esc(x.title)}</b><span>${esc(x.date)}${x.page ? ' · живая анимация' : ''}</span></div><p>${esc(x.note)}</p>${img}</a>`;
  })
  .join('\n');
fs.writeFileSync(
  path.join(out, 'index.html'),
  `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Змейка-сапёр — дизайн</title>
<style>
:root{color-scheme:dark}body{margin:0;background:#120a22;color:#ece4ff;font:15px/1.45 system-ui,sans-serif}
main{max-width:760px;margin:0 auto;padding:20px 16px 60px}h1{font-size:22px;margin:0 0 4px}.sub{color:#a99cc8;margin:0 0 20px}
.card{display:block;background:#1c1233;border:1px solid #33245a;border-radius:14px;padding:14px;margin:0 0 14px;color:inherit;text-decoration:none}
.card:hover{border-color:#7a5cc9}.meta{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.meta span{color:#a99cc8;font-size:13px}
.card p{margin:6px 0 10px;color:#cfc4ea}.card img{width:100%;border-radius:8px;display:block}
</style></head><body><main><h1>Змейка-сапёр — варианты дизайна</h1><p class="sub">Свежие сверху. Карточка с пометкой «живая анимация» открывает страницу, где всё движется.</p>
${cards}
</main></body></html>`,
);
console.log('build-lab/ готов:', list.length, 'карточек');
