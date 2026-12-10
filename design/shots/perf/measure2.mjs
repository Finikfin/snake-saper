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
await send('Page.navigate', { url });
for (let i = 0; i < 60 && !(await ev('!!window.__arcade')); i++) await sleep(500);
await sleep(1000);
console.log('install', await ev(`(async () => { try {
  const w = window; const A = w.__arcade;
  const bm = await import('/src/arcade/sim/bot.ts');
  const bw = { BrothWalls: A.view.broth.constructor }; const vw = { EvoView: A.view.constructor };
  const F = { paints: 0, paintMs: 0, brothMs: 0, drawMs: 0 }; w.__F = F;
  const wrap = (o, k, f) => { const orig = o[k]; o[k] = function (...a) { const t = performance.now(); try { return orig.apply(this, a); } finally { f(performance.now() - t); } }; };
  wrap(bw.BrothWalls.prototype, 'paint', (d) => { F.paints++; F.paintMs += d; });
  wrap(bw.BrothWalls.prototype, 'draw', (d) => { F.brothMs += d; });
  wrap(vw.EvoView.prototype, 'draw', (d) => { F.drawMs += d; });
  w.__in = false; w.__B = {};
  for (const [o, k] of [[CanvasRenderingContext2D.prototype, 'drawImage'], [CanvasRenderingContext2D.prototype, 'clearRect'], [HTMLCanvasElement.prototype, 'getContext'], [CanvasRenderingContext2D.prototype, 'fill'], [CanvasRenderingContext2D.prototype, 'setTransform']]) { const orig = o[k]; o[k] = function (...a) { if (!w.__in) return orig.apply(this, a); const t = performance.now(); try { return orig.apply(this, a); } finally { w.__B[k] = (w.__B[k] || 0) + performance.now() - t; w.__B[k + '#'] = (w.__B[k + '#'] || 0) + 1; } }; }
  { const od = bw.BrothWalls.prototype.draw; bw.BrothWalls.prototype.draw = function (...a) { w.__lastArgs = a[0]; w.__in = true; try { return od.apply(this, a); } finally { w.__in = false; } }; }
  A.play(undefined, 777, ${Number(lvl)});
  await new Promise((r) => setTimeout(r, 1500));
  w.__T = { tickMax: 0, tickSum: 0, botMax: 0, flushMax: 0, numMax: 0, hudMax: 0 };
  { const ar0 = Object.getPrototypeOf(A); const mk = (o, k, key) => { const orig = o[k]; o[k] = function (...a) { const t = performance.now(); try { return orig.apply(this, a); } finally { const d = performance.now() - t; w.__T[key + 'Max'] = Math.max(w.__T[key + 'Max'], d); } }; };
    const am = { Arena: A.arena.constructor }; mk(am.Arena.prototype, 'tick', 'tick'); mk(bm.ArenaBot.prototype, 'choose', 'bot'); mk(ar0, 'flush', 'flush'); mk(ar0, 'numbers', 'num'); mk(ar0, 'hud', 'hud'); }
  { const av = { AltView: A.alt.constructor }; const o = av.AltView.prototype.tier; let nn = 0, tot = 0, mx = 0; w.__R = () => ({ n: nn, tot: Math.round(tot), mx: Math.round(mx) });
    
    av.AltView.prototype.tier = function (k, now) { const before = this.tiersAt; const t0 = performance.now(); const r = o.call(this, k, now); if (this.tiersAt !== before) { const d = performance.now() - t0; nn++; tot += d; mx = Math.max(mx, d); } return r; }; }
  const ar = A.arena; const bot = new bm.ArenaBot(2, 777);
  const hide = '${(process.argv.find((x) => x.startsWith('--hide=')) || '').slice(7)}'; if (hide) for (const id of hide.split(',')) { const e = document.getElementById(id); if (e) e.style.display = 'none'; }
  if (${process.argv.includes('--nobd')}) { const st = document.createElement('style'); st.textContent = '*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}'; document.head.appendChild(st); }
  w.__M = {}; if (${process.argv.includes('--methods')}) for (const P of [A.view.constructor.prototype, A.alt.constructor.prototype]) for (const k of Object.getOwnPropertyNames(P)) { const ds = Object.getOwnPropertyDescriptor(P, k); const f = ds.value; if (k === 'constructor' || typeof f !== 'function' || k === 'draw') continue; P[k] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { const d = performance.now() - t; const m = w.__M[P.constructor.name + '.' + k] ||= { n: 0, sum: 0, max: 0 }; m.n++; m.sum += d; if (d > m.max) m.max = d; } }; }
  w.__m = { n: 0, t0: performance.now(), worst: 0, prev: performance.now(), long: [], moves: 0, dug: 0, over200: 0, over50: 0, dts: [] };
  let lastTick = -1, opened = ar.run.world.openedCount ? 0 : 0;
  (function tick(t) { const m = w.__m; m.n++; const dt = t - m.prev; m.worst = Math.max(m.worst, dt); if (dt > 200) { m.over200++; m.long.push({ at: Math.round(t - m.t0), ms: Math.round(dt), tick: A.arena.tickCount, ...(w.__f0 || {}) }); } if (dt > 50) m.over50++; m.dts.push(dt); m.prev = t; { const F = w.__F; w.__f0 = { paints: F.paints - (w.__fp?.paints || 0), paintMs: Math.round(F.paintMs - (w.__fp?.paintMs || 0)), brothMs: Math.round(F.brothMs - (w.__fp?.brothMs || 0)), drawMs: Math.round(F.drawMs - (w.__fp?.drawMs || 0)) }; w.__fp = { ...F }; } if (A.arena === ar && ar.tickCount !== lastTick) { lastTick = ar.tickCount; m.moves++; try { ar.input(bot.choose(ar)); } catch (e) { m.err = String(e); } } m.outcome = ar.outcome; requestAnimationFrame(tick); })(performance.now());
  return 1; } catch (e) { return String(e && e.stack || e); } })()`));
if (process.argv.includes('--pixcmp')) { await sleep(4000);
  console.log('pixcmp', await ev(`(async () => { try { const w = window; const nw = { BrothWalls: w.__arcade.view.broth.constructor }; const old = await import('/src/alt/broth_old.ts');
    const a = w.__lastArgs; if (!a) return 'noargs F=' + JSON.stringify(w.__F) + ' st=' + w.__arcade.arena?.outcome + ' act=' + w.__arcade.active; const out = [];
    for (const still of [true]) { const mk = () => { const cv = document.createElement('canvas'); cv.width = a.ctx.canvas.width; cv.height = a.ctx.canvas.height; const c = cv.getContext('2d', { willReadFrequently: true }); c.setTransform(a.ctx.getTransform()); return c; };
      const c1 = mk(), c2 = mk(); const args = { ...a, still, now: 1000 };
      new old.BrothWalls().draw({ ...args, ctx: c1 }); { const b = new nw.BrothWalls(); let n = 0, worst = 0; for (; n < 80; n++) { c2.save(); c2.setTransform(1, 0, 0, 1, 0, 0); c2.clearRect(0, 0, c2.canvas.width, c2.canvas.height); c2.restore(); const t = performance.now(); b.draw({ ...args, ctx: c2 }); c2.getImageData(0, 0, 1, 1); worst = Math.max(worst, performance.now() - t); if ([...b.tiles.values()].every((q) => q.key) && n > 12) break; } out.push({ framesToFinish: n, worstFrameMs: +worst.toFixed(1) }); }
      const d1 = c1.getImageData(0, 0, c1.canvas.width, c1.canvas.height).data, d2 = c2.getImageData(0, 0, c2.canvas.width, c2.canvas.height).data;
      let diff = 0, mx = 0, nz = 0; for (let i = 0; i < d1.length; i += 4) { if (d1[i+3]) nz++; const m = Math.max(Math.abs(d1[i]-d2[i]), Math.abs(d1[i+1]-d2[i+1]), Math.abs(d1[i+2]-d2[i+2]), Math.abs(d1[i+3]-d2[i+3])); if (m) { diff++; if (m > mx) mx = m; } }
      const bench = (M) => { const r = []; for (let i = 0; i < 12; i++) { const c = mk(); const b = new M.BrothWalls(); const t = performance.now(); b.draw({ ...args, ctx: c }); c.getImageData(0, 0, 1, 1); r.push(performance.now() - t); } r.sort((x, y) => x - y); return +r[0].toFixed(1); };
      const steady = (M) => { const r = []; const c = mk(); const b = new M.BrothWalls(); b.draw({ ...args, ctx: c }); for (let i = 0; i < 40; i++) { const t = performance.now(); b.draw({ ...args, ctx: c, now: 1000 + i * 16 }); r.push(performance.now() - t); } c.getImageData(0, 0, 1, 1); r.sort((x, y) => x - y); return +r[0].toFixed(2) + '/' + +r[20].toFixed(2); };
      const tOld = bench(old), tNew = bench(nw), tOld2 = bench(old), tNew2 = bench(nw);
      out.push({ buildMinOld: [tOld, tOld2], buildMinNew: [tNew, tNew2], steadyMinMedOld: steady(old), steadyMinMedNew: steady(nw) });
      out.push({ still, px: d1.length / 4, painted: nz, diffPx: diff, maxDiff: mx }); }
    return JSON.stringify(out); } catch (e) { return String(e && e.stack || e); } })()`));
}
if (profile) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 200 }); await send('Profiler.start'); }
await sleep(Number(secs) * 1000);
if (shot) { const s = await send('Page.captureScreenshot', { format: 'png' }); mkdirSync(dirname(shot), { recursive: true }); writeFileSync(shot, Buffer.from(s.result.data, 'base64')); }
const res = await ev(`(() => { const m = window.__m, el = performance.now() - m.t0; const d = m.dts.slice().sort((a,b)=>a-b); return { frames: m.n, secs: +(el/1000).toFixed(1), fps: +(m.n*1000/el).toFixed(1), moves: m.moves, worstMs: Math.round(m.worst), p50: +d[Math.floor(d.length*.5)].toFixed(1), p95: +d[Math.floor(d.length*.95)].toFixed(1), framesOver50: m.over50, framesOver200: m.over200, long: m.long.slice(0,15), F: window.__F, B: window.__B, T: window.__T, M: Object.entries(window.__M).filter(([, v]) => v.max > 8).sort((a, b) => b[1].max - a[1].max).slice(0, 12).map(([k, v]) => k + ' n=' + v.n + ' sum=' + Math.round(v.sum) + ' max=' + Math.round(v.max)), R: window.__R(), outcome: m.outcome, lite: window.__arcade.view.lite, err: m.err }; })()`);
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
