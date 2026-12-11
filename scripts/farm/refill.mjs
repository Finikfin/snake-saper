// Не даёт ферме простаивать: у каждой рабочей Claude-роли без задачи появляется дежурный обход.
// Запускает Планировщик Windows (SnakeFarmRefill) раз в 10 минут. Пауза: farm/AUTO_STOP.
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const farm = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'farm');
const file = join(farm, 'backlog.json');
const EVERY = 30 * 60_000; // не чаще раза в полчаса на роль

const COMMON = ' Читай farm/CLIENT_DISLIKES.md. Цель — удержание и играбельность. Только headless; свои vite-серверы останови. Каждому новому тикету обязательно ставь owner из farm/agents.json.';
const DUTY = {
  'core-balance': {
    title: 'Дежурный обход играбельности: найти самое скучное или непроходимое место ботами и исправить одно',
    allowedPaths: ['src/arcade/sim/**', 'farm/experiments.md', 'farm/runs/**'],
    metricTarget: 'цифры ботов до и после по исправленному месту',
  },
  'ui-dev': {
    title: 'Дежурный обход: пройти игру как игрок и исправить самый заметный дефект управления, интерфейса или fps',
    allowedPaths: ['src/arcade/ui/**', 'src/alt/**', 'tests/**', 'design/shots/auto/**'],
    metricTarget: 'скрины или замер fps до и после',
  },
  judge: {
    title: 'Дежурный обход судьи: живая игра на 360×640 и 390×844, исправить всё некрасивое, пустое и сломанное',
    allowedPaths: ['src/ui/**', 'src/arcade/arcade.css', 'design/shots/auto/**'],
    metricTarget: 'скрины до и после',
  },
  'juice-audio': {
    title: 'Дежурный обход отклика: найти игровое событие без внятного звука или вибрации и сделать его',
    allowedPaths: ['src/audio/**', 'src/alt/juice.ts', 'src/ui/haptic.ts', 'tests/**'],
    metricTarget: 'названо событие и новый отклик; fps не упал',
  },
  playtester: {
    title: 'Дежурный плейтест: где новый игрок на уровнях 1–10 скучает или сдаётся; до 3 тикетов без дублей',
    allowedPaths: ['farm/runs/**', 'farm/backlog.json', 'farm/experiments.md'],
    metricTarget: 'цифры по уровням и тикеты',
  },
  'mobile-qa': {
    title: 'Дежурный обход мобильного UX на 360×640 и 390×844; до 3 тикетов без дублей',
    allowedPaths: ['farm/runs/**', 'farm/backlog.json'],
    metricTarget: 'скрины и тикеты',
  },
  'mechanic-writer': {
    title: 'R&D: взять одну идею удержания, изучить, как это решено в известных играх, взвесить за и против для нашей; без случайных идей',
    allowedPaths: ['farm/proposals/**', 'farm/runs/**'],
    metricTarget: 'разбор одной идеи с источниками, ценой и риском',
  },
  'office-rust-optimizer': {
    title: 'Ускорить npm test и ворота (под нагрузкой десятки минут) без удаления тестов и без ослабления проверок',
    allowedPaths: ['tests/**', 'farm/runs/**'],
    metricTarget: 'время прогона до и после, число тестов не меньше',
  },
  archivist: {
    title: 'Дежурный архив: сверить farm/CLIENT_DISLIKES.md и design/STYLE.md с отчётами и убрать противоречия',
    allowedPaths: ['farm/CLIENT_DISLIKES.md', 'design/STYLE.md', 'farm/runs/**'],
    metricTarget: 'список правок',
  },
};

if (!existsSync(join(farm, 'AUTO_STOP'))) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  let n = Math.max(...data.tasks.map((t) => Number(t.id.slice(2))).filter(Boolean));
  const added = [];
  for (const [owner, duty] of Object.entries(DUTY)) {
    const mine = data.tasks.filter((t) => t.owner === owner);
    // задачи, которые диспетчер запустить не может (чужой репозиторий, невыполненные зависимости), не в счёт
    const done = new Set(data.tasks.filter((t) => t.status === 'done').map((t) => t.id));
    const busy = (t) => ['in_progress', 'review'].includes(t.status) || (t.status === 'todo' && !t.repo && (t.dependsOn ?? []).every((d) => done.has(d)));
    if (mine.some(busy)) continue;
    const last = Math.max(0, ...mine.map((t) => t.duty ?? 0));
    if (Date.now() - last < EVERY) continue;
    const id = `T-${++n}`;
    data.tasks.push({ id, owner, floor: 'floor-1', status: 'todo', priority: 4, duty: Date.now(), forbiddenPaths: ['server/**'], note: COMMON.trim(), ...duty });
    added.push(`${id} ${owner}`);
  }
  if (added.length) {
    writeFileSync(`${file}.tmp`, `${JSON.stringify(data, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
    console.log('добавил:', added.join(', '));
  }
}
