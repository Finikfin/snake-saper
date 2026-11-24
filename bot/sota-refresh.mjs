// Обновляет /etc/sing-box/config.json из API Соты: серверы нескольких стран в одной группе urltest,
// sing-box сам переключается на живой. Если Сота недоступна — старый конфиг остаётся как есть.
// Ключ и HWID — в /etc/sota.env (SOTA_KEY, SOTA_HWID). Запуск: node /opt/sota/sota-refresh.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const KEY = process.env.SOTA_KEY;
const HWID = process.env.SOTA_HWID;
const GATES = (process.env.SOTA_GATES || '12,10,11,2,13,91').split(',').map(Number); // FI NL SE DE LV PL
const API = 'https://storage.sota.ac/api/v1/public/connection/connect';
const CONF = '/etc/sing-box/config.json';
const TYPES = new Set(['vless', 'vmess', 'trojan', 'hysteria2', 'tuic', 'shadowsocks']);

const servers = [];
for (const gate of GATES) {
  // API Соты из РФ напрямую закрыт — сначала через свой же прокси, потом напрямую (если прокси лежит целиком).
  let outs = null;
  for (const via of [['-x', 'socks5h://127.0.0.1:1080'], []]) {
    try {
      const body = execFileSync('curl', ['-s', '-m', '20', ...via,
        '-H', `X-Access-Key: ${KEY}`, '-H', `X-HwID: ${HWID}`, '-H', 'X-Device-Name: snake-server', '-H', 'X-App-Version: 1.8.11',
        `${API}?gate_id=${gate}`], { encoding: 'utf8' });
      outs = JSON.parse(body)?.configuration?.outbounds ?? null;
      if (outs) break;
    } catch { /* следующий способ */ }
  }
  if (!outs) { console.error(`страна ${gate}: не удалось получить`); continue; }
  outs.filter((o) => TYPES.has(o.type)).forEach((o, i) => servers.push({ ...o, tag: `g${gate}-${i}` }));
}
if (servers.length < 2) {
  console.error(`получено серверов: ${servers.length} — оставляю старый конфиг`);
  process.exit(1);
}

const conf = {
  log: { level: 'warn' },
  inbounds: [{ type: 'mixed', tag: 'in', listen: '127.0.0.1', listen_port: 1080 }],
  outbounds: [
    // Проверяем именно Telegram: живой для бота = отвечает api.telegram.org.
    { type: 'urltest', tag: 'proxy', outbounds: servers.map((s) => s.tag), url: 'https://api.telegram.org', interval: '1m', tolerance: 150, idle_timeout: '30m' },
    ...servers,
    { type: 'direct', tag: 'direct' },
  ],
  route: { final: 'proxy' },
};
const next = JSON.stringify(conf, null, 2);
if (existsSync(CONF) && readFileSync(CONF, 'utf8') === next) {
  console.log(`без изменений, серверов: ${servers.length}`);
  process.exit(0);
}
writeFileSync('/tmp/sb-new.json', next, { mode: 0o600 });
execFileSync('/usr/local/bin/sing-box', ['check', '-c', '/tmp/sb-new.json']);
writeFileSync(CONF, next, { mode: 0o600 });
execFileSync('systemctl', ['restart', 'sota-proxy']);
console.log(`конфиг обновлён, серверов: ${servers.length}`);
