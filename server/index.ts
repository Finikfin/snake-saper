// Сервер рейтинга (15.14). Без зависимостей: Node http + JSON-файл.
// Клиент присылает не счёт, а сид и лог ввода; сервер проигрывает забег тем же ядром и считает очки сам.
// Сборка: npm run build:server, запуск: npm run server (PORT, DATA_FILE — переменные окружения).

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { GAME_VERSION } from '../src/config';
import { dailyKey, dailyLevel } from '../src/core/daily';
import type { GameOptions } from '../src/core/game';
import { decodeLog, replay } from '../src/core/replay';
import type { ModeId } from '../src/core/types';
import { levelById } from '../src/levels/campaign';

const PORT = Number(process.env.PORT ?? 8787);
// Данные — в server/data/runs.json (бандл лежит в server/dist, путь считается от него).
const DATA_FILE = process.env.DATA_FILE ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'runs.json');

interface Run {
  id: string;
  mode: ModeId;
  levelId?: string;
  dailyKey?: string;
  deviceId: string;
  nickname: string;
  score: number;
  stars: number;
  ts: number;
  seed: number;
  startLevel?: number;
  endless?: boolean;
  inputs: string;
}

let runs: Run[] = [];
try {
  if (existsSync(DATA_FILE)) runs = JSON.parse(readFileSync(DATA_FILE, 'utf8')) as Run[];
} catch (e) {
  console.error('Не удалось прочитать', DATA_FILE, e);
}

let saveTimer: NodeJS.Timeout | null = null;
function save(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    mkdirSync(dirname(DATA_FILE), { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    writeFileSync(tmp, JSON.stringify(runs));
    renameSync(tmp, DATA_FILE);
  }, 500);
}

// ---------- лимиты: по deviceId и IP ----------
const hits = new Map<string, number[]>();
function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > max;
}

function send(res: ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage, max = 512 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > max) {
        reject(new Error('too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const clean = (s: unknown, n: number) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

// ---------- приём забега ----------
async function postRun(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const ip = (req.headers['cf-connecting-ip'] as string) ?? req.socket.remoteAddress ?? '?';
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(await readBody(req));
  } catch {
    return send(res, 400, { accepted: false, reason: 'bad json' });
  }
  const deviceId = clean(b.deviceId, 64);
  if (!deviceId) return send(res, 400, { accepted: false, reason: 'no deviceId' });
  if (limited('d:' + deviceId, 30, 10 * 60_000) || limited('ip:' + ip, 120, 10 * 60_000)) {
    return send(res, 429, { accepted: false, reason: 'слишком часто' });
  }
  if (b.gameVersion !== GAME_VERSION) return send(res, 200, { accepted: false, reason: 'версия игры устарела' });
  const mode = b.mode as ModeId;
  if (!['campaign', 'daily', 'marathon', 'chaos', 'hunt'].includes(mode)) return send(res, 200, { accepted: false, reason: 'режим не идёт в рейтинг' });
  const seed = Number(b.seed) >>> 0;
  let log;
  try {
    log = decodeLog(String(b.inputs ?? ''));
  } catch {
    return send(res, 200, { accepted: false, reason: 'плохой лог' });
  }
  const opts: GameOptions = { mode, seed };
  let levelId: string | undefined;
  let key: string | undefined;
  if (mode === 'campaign') {
    if (b.endless) {
      opts.endless = true;
      opts.startLevel = Math.max(1, Number(b.startLevel) || 11);
    } else {
      levelId = clean(b.levelId, 16);
      const def = levelById(levelId);
      if (!def || def.tutorial) return send(res, 200, { accepted: false, reason: 'нет такого уровня' });
      opts.level = def;
    }
  } else if (mode === 'daily') {
    key = clean(b.dailyKey, 10);
    const today = dailyKey(Date.now());
    const yesterday = dailyKey(Date.now() - 86_400_000);
    if (key !== today && key !== yesterday) return send(res, 200, { accepted: false, reason: 'поле дня устарело' });
    if (runs.some((r) => r.mode === 'daily' && r.dailyKey === key && r.deviceId === deviceId)) {
      return send(res, 200, { accepted: false, reason: 'в рейтинг идёт только первая попытка' });
    }
    opts.level = dailyLevel(key);
  } else if (mode === 'chaos') {
    opts.startLevel = 1;
  }

  const g = replay(opts, log);
  const clientScore = Number(b.clientScore);
  if (g.score !== clientScore) return send(res, 200, { accepted: false, reason: `реплей дал ${g.score}, клиент ${clientScore}` });
  if (mode === 'campaign' && !opts.endless && g.state !== 'levelComplete') return send(res, 200, { accepted: false, reason: 'уровень не пройден в реплее' });
  const stars = mode === 'campaign' && !opts.endless && g.lastResult ? g.lastResult.stars.filter(Boolean).length : 0;
  const run: Run = {
    id: randomUUID(),
    mode,
    levelId,
    dailyKey: key,
    deviceId,
    nickname: clean(b.nickname, 16) || 'Игрок',
    score: g.score,
    stars,
    ts: Date.now(),
    seed,
    startLevel: opts.startLevel,
    endless: opts.endless,
    inputs: String(b.inputs ?? ''),
  };
  runs.push(run);
  save();
  send(res, 200, { accepted: true, score: g.score, id: run.id });
}

// ---------- таблицы ----------
interface Row {
  deviceId: string;
  nickname: string;
  score: number;
  stars: number;
}

function board(mode: string, period: string): Row[] {
  const now = Date.now();
  const latestNick = new Map<string, string>();
  for (const r of runs) latestNick.set(r.deviceId, r.nickname);
  if (mode === 'campaign') {
    // Сумма звёзд, затем сумма очков: лучший результат на каждом уровне.
    const per = new Map<string, Map<string, { stars: number; score: number }>>();
    for (const r of runs) {
      if (r.mode !== 'campaign' || !r.levelId) continue;
      const m = per.get(r.deviceId) ?? new Map();
      const old = m.get(r.levelId) ?? { stars: 0, score: 0 };
      m.set(r.levelId, { stars: Math.max(old.stars, r.stars), score: Math.max(old.score, r.score) });
      per.set(r.deviceId, m);
    }
    return [...per].map(([deviceId, m]) => {
      let stars = 0;
      let score = 0;
      for (const v of m.values()) {
        stars += v.stars;
        score += v.score;
      }
      return { deviceId, nickname: latestNick.get(deviceId) ?? 'Игрок', score, stars };
    }).sort((a, b) => b.stars - a.stars || b.score - a.score);
  }
  const since = period === 'day' ? now - 86_400_000 : period === 'week' ? now - 7 * 86_400_000 : 0;
  const today = dailyKey(now);
  const best = new Map<string, Row>();
  for (const r of runs) {
    if (r.mode !== mode) continue;
    if (mode === 'daily' ? r.dailyKey !== today : r.ts < since) continue;
    const old = best.get(r.deviceId);
    if (!old || r.score > old.score) best.set(r.deviceId, { deviceId: r.deviceId, nickname: latestNick.get(r.deviceId) ?? r.nickname, score: r.score, stars: 0 });
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

function getBoard(url: URL, res: ServerResponse): void {
  const mode = url.searchParams.get('mode') ?? 'daily';
  const period = url.searchParams.get('period') ?? 'all';
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50));
  const me = url.searchParams.get('deviceId') ?? '';
  const rows = board(mode, period);
  const out = rows.slice(0, limit).map((r, k) => ({ place: k + 1, nickname: r.nickname, score: r.score, stars: r.stars, me: r.deviceId === me }));
  const k = rows.findIndex((r) => r.deviceId === me);
  const mine = k >= 0 ? { place: k + 1, nickname: rows[k].nickname, score: rows[k].score, stars: rows[k].stars, me: true } : null;
  send(res, 200, { rows: out, mine });
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    const path = url.pathname.replace(/^\/api/, '');
    if (req.method === 'OPTIONS') return send(res, 204, {});
    if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true, version: GAME_VERSION, runs: runs.length });
    if (req.method === 'GET' && path === '/daily') {
      const key = dailyKey(Date.now());
      const d = dailyLevel(key);
      return send(res, 200, { key, seed: d.seed, template: d.template, faces: d.faces });
    }
    if (req.method === 'POST' && path === '/runs') return await postRun(req, res);
    if (req.method === 'GET' && path === '/leaderboard') return getBoard(url, res);
    const m = /^\/runs\/([\w-]+)\/replay$/.exec(path);
    if (req.method === 'GET' && m) {
      const r = runs.find((x) => x.id === m[1]);
      if (!r) return send(res, 404, { error: 'not found' });
      return send(res, 200, { mode: r.mode, levelId: r.levelId, dailyKey: r.dailyKey, seed: r.seed, startLevel: r.startLevel, endless: r.endless, inputs: r.inputs });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'server error' });
  }
});

server.listen(PORT, () => console.log(`Рейтинг: http://localhost:${PORT}/api  (забегов: ${runs.length}, версия ${GAME_VERSION})`));
