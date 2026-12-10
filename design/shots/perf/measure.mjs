// Замер fps в уровне (headless chrome через CDP, без зависимостей).
// Запуск: node design/shots/perf/measure.mjs <url> <out.json> [level] [seconds] [--profile] [--shot file.png]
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
const chrome = spawn(exe, [`--remote-debugging-port=${port}`, '--no-sandbox', '--window-size=390,844', '--user-data-dir=' + join(process.env.TEMP, 'perf331-' + port), 'about:blank'], { stdio: 'ignore' });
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
await send('Page.navigate', { url });
for (let i = 0; i < 60 && !(await ev('!!window.__camp')); i++) await sleep(500);
await sleep(1500);
await ev(`localStorage.setItem('x','1'); 0`);
// Уровень аркады («Первая минута» запускается сама у нового игрока). Считаем rAF и время EvoView.draw, играем ходами по кругу.
await sleep(9000);
console.log('install', await ev(`(async () => { try {
  const w = window; w.__m = { n: 0, t0: performance.now(), worst: 0, prev: performance.now(), draw: 0 };
  const mod = await import('/src/evo/view.ts'); const P = mod.EvoView.prototype; const od = P.draw;
  P.draw = function (...a) { const t = performance.now(); const r = od.apply(this, a); w.__m.draw += performance.now() - t; w.__m.lite = this.lite; w.__m.cv = this.canvas.width + 'x' + this.canvas.height; return r; };
  (function tick(t) { const m = w.__m; m.n++; m.worst = Math.max(m.worst, t - m.prev); m.prev = t; requestAnimationFrame(tick); })(performance.now());
  const dirs = ['right','down','right','down','left','up'];
  let i = 0; if (!${process.argv.includes('--idle')}) w.__in = setInterval(() => { const code = { right: 'ArrowRight', down: 'ArrowDown', left: 'ArrowLeft', up: 'ArrowUp' }[dirs[i++ % dirs.length]]; window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true })); }, 220);
  return 1; } catch (e) { return String(e && e.stack || e); } })()`));
if (profile) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 200 }); await send('Profiler.start'); }
await sleep(Number(secs) * 1000);
if (shot) { const s = await send('Page.captureScreenshot', { format: 'png' }); mkdirSync(dirname(shot), { recursive: true }); writeFileSync(shot, Buffer.from(s.result.data, 'base64')); }
const res = await ev(`(() => { const m = window.__m, el = performance.now() - m.t0; return { frames: m.n, secs: el/1000, fps: m.n*1000/el, worstMs: m.worst, drawMsAvg: m.draw/Math.max(1,m.n), canvas: m.cv, lite: m.lite }; })()`);
if (profile) {
  const p = (await send('Profiler.stop')).result.profile;
  const self = new Map(); const byId = new Map(p.nodes.map((n) => [n.id, n])); const par = new Map(); p.nodes.forEach((n) => (n.children || []).forEach((c) => par.set(c, n.id)));
  const dt = p.timeDeltas; p.samples.forEach((s, i) => { const n = byId.get(s); const nm = (q) => `${q.callFrame.functionName || '(anon)'} ${q.callFrame.url.split('/').slice(-2).join('/')}:${q.callFrame.lineNumber + 1}:${q.callFrame.columnNumber}`; let k = nm(n); if (n.callFrame.functionName === 'drawImage' && par.has(s)) { const pp = byId.get(par.get(s)); k += ' <- ' + nm(pp) + (par.has(pp.id) ? ' <- ' + nm(byId.get(par.get(pp.id))) : ''); } self.set(k, (self.get(k) || 0) + (dt[i] || 0)); });
  const tot = [...self.values()].reduce((a, b) => a + b, 0);
  res.top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${(v / tot * 100).toFixed(1)}% ${k}`);
}
console.log(JSON.stringify(res, null, 1));
writeFileSync(out, JSON.stringify(res, null, 1));
ws.close(); chrome.kill(); process.exit(0);
