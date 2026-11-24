// Минимальный бот для Telegram Mini App «Змейка-сапёр». Без зависимостей, Node 18+.
// Запуск: TELEGRAM_BOT_TOKEN=... GAME_URL=https://... node bot/bot.mjs
// На /start (и любое сообщение) отвечает кнопкой «Играть» и ставит кнопку меню в чате.

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const URL = process.env.GAME_URL;
if (!TOKEN || !URL) {
  console.error('Нужны переменные окружения TELEGRAM_BOT_TOKEN и GAME_URL (https://...)');
  process.exit(1);
}

import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// TG_PROXY=http://127.0.0.1:1080 — ходить в Telegram через HTTP CONNECT-прокси (там, где он заблокирован).
const PROXY = process.env.TG_PROXY ? new globalThis.URL(process.env.TG_PROXY) : null;
class ConnectAgent extends https.Agent {
  createConnection(opts, cb) {
    const req = http.request({ host: PROXY.hostname, port: PROXY.port, method: 'CONNECT', path: `${opts.host}:${opts.port || 443}` });
    req.once('connect', (res, sock) => {
      if (res.statusCode !== 200) return cb(new Error(`прокси ответил ${res.statusCode}`));
      cb(null, tls.connect({ socket: sock, servername: opts.servername || opts.host }));
    });
    req.once('error', cb);
    req.end();
  }
}
const agent = PROXY ? new ConnectAgent({ keepAlive: true }) : null;

const postJson = (url, payload) =>
  new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(payload));
    const req = https.request(url, {
      method: 'POST', agent, timeout: 70_000,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': data.length },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end(data);
  });

const api = async (method, body) => {
  const json = await postJson(`https://api.telegram.org/bot${TOKEN}/${method}`, body ?? {});
  if (!json.ok) console.error(method, json.description);
  return json;
};

const button = { type: 'web_app', text: 'Играть', web_app: { url: URL } };

// Чаты, где уже ставили кнопку меню: при новом адресе игры обновляем её и там.
import { readFileSync, writeFileSync } from 'node:fs';
const CHATS_FILE = new globalThis.URL('./.chats.json', import.meta.url);
let chats = [];
try { chats = JSON.parse(readFileSync(CHATS_FILE, 'utf8')); } catch { /* файла ещё нет */ }
const remember = (id) => {
  if (chats.includes(id)) return;
  chats.push(id);
  try { writeFileSync(CHATS_FILE, JSON.stringify(chats)); } catch { /* не критично */ }
};
// Сообщения бота с кнопкой «Играть» (последние в каждом чате): при новом адресе игры
// переписываем в них кнопку — старые кнопки продолжают работать, /start жать не нужно.
const MSGS_FILE = new globalThis.URL('./.msgs.json', import.meta.url);
let msgs = {};
try { msgs = JSON.parse(readFileSync(MSGS_FILE, 'utf8')); } catch { /* файла ещё нет */ }
const playMarkup = { inline_keyboard: [[{ text: '▶ Играть', web_app: { url: URL } }]] };
const rememberMsg = (chat, id) => {
  msgs[chat] = [...(msgs[chat] ?? []), id].slice(-5);
  try { writeFileSync(MSGS_FILE, JSON.stringify(msgs)); } catch { /* не критично */ }
};
const refreshOldButtons = async () => {
  for (const [chat, ids] of Object.entries(msgs)) {
    for (const id of ids) {
      // «message is not modified» / удалённое сообщение — не страшно, просто пропускаем.
      await api('editMessageReplyMarkup', { chat_id: chat, message_id: id, reply_markup: playMarkup }).catch(() => {});
    }
  }
};

// Настройка при старте; если сети нет — ждём и пробуем снова, а не падаем.
for (;;) {
  try {
    for (const id of chats) await api('setChatMenuButton', { chat_id: id, menu_button: button });
    await refreshOldButtons();
    await api('setChatMenuButton', { menu_button: button });
    await api('setMyCommands', { commands: [{ command: 'start', description: 'Открыть игру' }] });
    await api('setMyDescription', {
      description: 'Змейка-сапёр: голова открывает клетки, тело обезвреживает мины, а кубик всё портит. Жми «Играть».',
    });
    await api('setMyShortDescription', { short_description: 'Змейка + сапёр + кубик событий' });
    break;
  } catch (e) {
    console.error('Нет связи с Telegram, повтор через 5 с:', e.cause?.code ?? e.message);
    await sleep(5000);
  }
}
console.log('Бот запущен, игра:', URL);

let offset = 0;
for (;;) {
  try {
    const upd = await api('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] });
    for (const u of upd.result ?? []) {
      offset = u.update_id + 1;
      const chat = u.message?.chat?.id;
      if (!chat) continue;
      console.log('Сообщение из чата', chat, u.message?.text ?? '');
      remember(chat);
      await api('setChatMenuButton', { chat_id: chat, menu_button: button });
      const sent = await api('sendMessage', {
        chat_id: chat,
        text: '🐍💣 Змейка-сапёр\n\nГолова открывает клетки, тело обезвреживает мины окружением, кубик раз в 20–25 секунд устраивает событие.\n\nСвайп — поворот, долгое нажатие — флажок.',
        reply_markup: playMarkup,
      });
      if (sent.result?.message_id) rememberMsg(chat, sent.result.message_id);
    }
  } catch (e) {
    console.error('Ошибка опроса:', e.message);
    await new Promise((r) => setTimeout(r, 3000));
  }
}
