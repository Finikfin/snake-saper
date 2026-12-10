// Замер fps в уровне (headless chrome через CDP, без зависимостей).
// T-341: замер реальных ходов и копания. node design/shots/perf/measure2.mjs <url> <out.json> [level] [seconds] [--profile] [--shot file.png]
import { spawn } from 'node:child_process';
import { writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

const [url = 'http://localhost:5391/?debug', out = 'perf.json', lvl = '5', secs = '12'] = process.argv.slice(2);
const profile = process.argv.includes('--profile');
const shotI = process.argv.indexOf('--shot');
const shot = shotI > 0 ? process.argv[shotI + 1] : null;
const base = join(process.env.LOCALAPPDATA, 'ms-playwright');
const dir = readdirSync(base).find((d) => d.startsWith('chromium_headless_shell'));
const exe = join(base, dir, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
const port = 9400 + Math.floor(Math.random() * 300);
const chrome = spawn(exe, [`--remote-debugging-port=${port}`, '--no-sandbox', '--window-size=390,844', '--user-data-dir=' + join(process.env.TEMP, 'perf341-' + port), 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.find((t) => t.type === 'page')) break; } catch {}
  await sleep(200);
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;



await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.enable');
await send('Page.navigate', { url: 'data:text/html,<body style="background:#123">пустая страница</body>' });
await sleep(1500);
await ev(`(() => { const w = window; w.__g = []; let p = performance.now(); (function t(n) { w.__g.push(n - p); p = n; requestAnimationFrame(t); })(p); })()`);
await sleep(Number(secs) * 1000);
const g = await ev('window.__g');
const s2 = g.slice().sort((a, b) => a - b);
console.log(JSON.stringify({ frames: g.length, worst: Math.round(Math.max(...g)), over200: g.filter((x) => x > 200).length, p50: s2[Math.floor(s2.length / 2)] }));
ws.close(); chrome.kill(); process.exit(0);
