#!/usr/bin/env node
// Публикует docs/GDD.md в один и тот же Google Doc (Drive API v3 files.update,
// markdown -> Google Doc). Без npm-зависимостей: JWT сервисного аккаунта через node:crypto.
// Env: GDOCS_SA_JSON (JSON ключа сервисного аккаунта), GDD_DOC_ID (id документа).
// Флаги: --dry-run (без сети и без секретов, печатает запрос), --file <путь>.
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const fi = args.indexOf('--file');
const file = fi >= 0 ? args[fi + 1] : 'docs/GDD.md';
const SCOPE = 'https://www.googleapis.com/auth/drive';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

const b64u = (x) => Buffer.from(x).toString('base64url');

export function buildJwt(sa, now = Math.floor(Date.now() / 1000)) {
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({
    iss: sa.client_email, scope: SCOPE, aud: sa.token_uri || TOKEN_URL, iat: now, exp: now + 3600,
  }));
  const sig = createSign('RSA-SHA256').update(`${head}.${claim}`).sign(sa.private_key, 'base64url');
  return `${head}.${claim}.${sig}`;
}

export function buildUpdateRequest(docId, markdown) {
  return {
    method: 'PATCH',
    url: `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(docId)}?uploadType=media&supportsAllDrives=true`,
    headers: { 'Content-Type': 'text/markdown; charset=UTF-8' },
    body: markdown,
  };
}

async function main() {
  const md = readFileSync(file, 'utf8');
  if (dry) {
    const req = buildUpdateRequest(process.env.GDD_DOC_ID || '<GDD_DOC_ID>', md);
    console.log('[dry-run] сеть не используется');
    console.log(`POST ${TOKEN_URL}  grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer  scope=${SCOPE}  assertion=<RS256 JWT из GDOCS_SA_JSON>`);
    console.log(`${req.method} ${req.url}`);
    console.log(`Authorization: Bearer <access_token>`);
    for (const [k, v] of Object.entries(req.headers)) console.log(`${k}: ${v}`);
    console.log(`body: ${file}, ${Buffer.byteLength(md)} байт, ${md.split('\n').length} строк`);
    return;
  }
  const raw = process.env.GDOCS_SA_JSON;
  const docId = process.env.GDD_DOC_ID;
  if (!raw) throw new Error('GDOCS_SA_JSON не задан');
  if (!docId) throw new Error('GDD_DOC_ID не задан');
  const sa = JSON.parse(raw);
  const tr = await fetch(sa.token_uri || TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: buildJwt(sa) }),
  });
  if (!tr.ok) throw new Error(`token: HTTP ${tr.status} ${await tr.text()}`);
  const { access_token } = await tr.json();
  const req = buildUpdateRequest(docId, md);
  const r = await fetch(req.url, {
    method: req.method,
    headers: { ...req.headers, Authorization: `Bearer ${access_token}` },
    body: req.body,
  });
  if (!r.ok) throw new Error(`files.update: HTTP ${r.status} ${await r.text()}`);
  console.log(`GDD обновлён в документе ${docId} (${Buffer.byteLength(md)} байт)`);
}

main().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
