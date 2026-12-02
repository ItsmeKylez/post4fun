// Milestone 5 test: app (child process) <-> FAKE Graph API. Proves our OAuth/Page logic is internally consistent and that
// secrets are handled safely. It does NOT prove compatibility with the real Meta API.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { encryptSecret, decryptSecret, parseEncryptionKey, metaConfigFromEnv } from './meta.mjs'

const APP_ID = '1234567890', APP_SECRET = 'app-secret-value', KEY = randomBytes(32).toString('base64')
const REDIRECT = 'http://127.0.0.1:8831/api/meta/callback'
const LONG = 'LONG_USER_TOKEN_xyz', SHORT = 'SHORT_USER_TOKEN_abc'
let n = 0; const ok = (m) => { n++; console.log('ok  ', m) }

// ---- fake Graph ----
const seen = []; let mode = 'ok'; let extraPage = false; let revoked = null
const proofOf = (t) => createHmac('sha256', APP_SECRET).update(t).digest('hex')
const err = (res, status, message, code = 190) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: { message, code } })) }
const reply = (res, obj) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)) }
const graph = createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); const path = u.pathname.replace(/^\/v23\.0/, ''); const sp = u.searchParams; const q = Object.assign(Object.fromEntries(sp), { get: (k) => sp.get(k) })
  seen.push({ method: req.method, path, q: Object.fromEntries(sp) })
  if (path === '/oauth/access_token') {
    if (q.client_id !== APP_ID || q.client_secret !== APP_SECRET) return err(res, 400, 'Invalid app credentials', 101)
    if (q.grant_type === 'fb_exchange_token') return q.fb_exchange_token === SHORT ? reply(res, { access_token: LONG, expires_in: 5184000 }) : err(res, 400, 'bad exchange token')
    if (mode === 'fail' || q.code !== 'GOODCODE' || q.redirect_uri !== REDIRECT) return err(res, 400, 'Invalid verification code', 100)
    return reply(res, { access_token: SHORT, expires_in: 3600 })
  }
  const token = q.get('access_token')
  if (req.method === 'DELETE' && /^\/\d+\/permissions$/.test(path)) { revoked = { path, ok: q.get('appsecret_proof') === proofOf(token) }; return reply(res, { success: true }) }
  if (token !== LONG) return err(res, 401, 'Invalid OAuth access token.')
  if (q.get('appsecret_proof') !== proofOf(token)) return err(res, 400, 'Invalid appsecret_proof provided in the API argument', 100)
  if (path === '/me') return reply(res, { id: '9001', name: 'Test Admin' })
  if (path === '/me/permissions') return reply(res, { data: [
    { permission: 'pages_show_list', status: 'granted' }, { permission: 'pages_manage_posts', status: 'granted' }, { permission: 'pages_read_engagement', status: 'declined' }] })
  if (path === '/me/accounts') {
    const A = { id: '111', name: 'Alpha Page', category: 'Brand', tasks: ['CREATE_CONTENT', 'MANAGE'], access_token: 'PAGETOK_111_secret' }
    const B = { id: '222', name: 'Beta Page', category: 'Blog', tasks: ['ANALYZE'], access_token: 'PAGETOK_222_secret' }
    const C = { id: '333', name: 'Gamma Page', category: 'Shop', tasks: ['CREATE_CONTENT'], access_token: 'PAGETOK_333_secret' }
    const D = { id: '444', name: 'Delta Page', category: 'News', tasks: ['CREATE_CONTENT'], access_token: 'PAGETOK_444_secret' }
    if (!q.get('after')) return reply(res, { data: [A, B], paging: { cursors: { after: 'CUR1' }, next: 'https://example.invalid/should-never-be-followed' } })
    return reply(res, { data: extraPage ? [C, D] : [C] })
  }
  err(res, 404, 'unknown path', 803)
})
await new Promise((r) => graph.listen(0, '127.0.0.1', r))
const GRAPH = `http://127.0.0.1:${graph.address().port}/v23.0`

// ---- helpers ----
const dir = mkdtempSync(join(tmpdir(), 'meta-'))
const children = []
process.on('exit', () => { for (const c of children) try { c.kill('SIGKILL') } catch {} })
function start(port, env) {
  const p = spawn('node', ['--disable-warning=ExperimentalWarning', 'server/index.mjs'], { env: { PATH: process.env.PATH, DATA_DIR: dir, PORT: String(port), HOST: '127.0.0.1', APP_PASSWORD: 'averylongpassword1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''; p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  globalThis.__logs = globalThis.__logs ?? []; globalThis.__logs.push(() => log); children.push(p)
  return new Promise((resolve) => { const t = setInterval(() => { if (log.includes('Carousel Studio on') || p.exitCode !== null) { clearInterval(t); resolve({ p, get log() { return log } }) } }, 50) })
}
const stop = (s) => new Promise((r) => { if (s.p.exitCode !== null) return r(); s.p.on('exit', r); s.p.kill('SIGTERM') })
async function session(base) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'averylongpassword1' }) })
  if (r.status !== 200) console.error('login failed', r.status, await r.text())
  assert.equal(r.status, 200)
  const cookie = r.headers.get('set-cookie').split(';')[0]; const { csrfToken } = await r.json()
  return { cookie, call: (path, init = {}) => fetch(`${base}${path}`, { redirect: 'manual', ...init, headers: { cookie, 'X-CSRF-Token': csrfToken, ...(init.headers ?? {}) } }) }
}
const META_ENV = { META_APP_ID: APP_ID, META_APP_SECRET: APP_SECRET, TOKEN_ENCRYPTION_KEY: KEY, META_REDIRECT_URI: REDIRECT, META_GRAPH_BASE_URL: GRAPH }
const BASE = 'http://127.0.0.1:8831'
const json = { 'Content-Type': 'application/json' }

try {
  // --- crypto unit checks ---
  const key = parseEncryptionKey(KEY)
  const blob = encryptSecret(key, 'hello-token')
  assert.ok(!blob.includes('hello-token')); assert.equal(decryptSecret(key, blob), 'hello-token')
  assert.notEqual(encryptSecret(key, 'hello-token'), blob) // random IV
  assert.throws(() => decryptSecret(key, blob.slice(0, -2) + 'AA'))
  assert.throws(() => decryptSecret(parseEncryptionKey(randomBytes(32).toString('hex')), blob))
  assert.throws(() => parseEncryptionKey('tooshort'))
  assert.equal(metaConfigFromEnv({}), null)
  assert.throws(() => metaConfigFromEnv({ META_APP_ID: '1' }), /missing META_APP_SECRET, TOKEN_ENCRYPTION_KEY, META_REDIRECT_URI/)
  ok('AES-GCM round trip, random IV, tamper/wrong-key detected; config validation')

  // --- not configured ---
  let s = await start(8830, {}); let a = await session('http://127.0.0.1:8830')
  assert.match(s.log, /meta not configured/)
  assert.deepEqual(await (await a.call('/api/meta/status')).json(), { configured: false, connected: false, pages: [] })
  assert.equal((await a.call('/api/meta/connect', { method: 'POST' })).status, 503)
  await stop(s); ok('unconfigured server: status says so, connect returns 503')

  // --- fail-closed config ---
  s = await start(8832, { META_APP_ID: APP_ID }); assert.match(s.log, /Incomplete Meta configuration/); assert.notEqual(s.p.exitCode, null); ok('partial Meta config refused at startup')
  s = await start(8833, { ...META_ENV, TOKEN_ENCRYPTION_KEY: 'short' }); assert.match(s.log, /TOKEN_ENCRYPTION_KEY must be 32 bytes/); ok('bad encryption key refused at startup')

  // --- configured ---
  s = await start(8831, META_ENV); a = await session(BASE)
  assert.match(s.log, /meta configured/)
  assert.equal((await fetch(`${BASE}/api/meta/status`)).status, 401); ok('status requires a session')
  const anon = await fetch(`${BASE}/api/meta/callback?code=x&state=y`, { redirect: 'manual' }); assert.equal(anon.status, 302); assert.equal(anon.headers.get('location'), '/'); ok('callback without session redirects to the app')
  assert.equal((await fetch(`${BASE}/api/meta/connect`, { method: 'POST', headers: { cookie: a.cookie } })).status, 403); ok('connect requires CSRF token')

  let st = await (await a.call('/api/meta/status')).json(); assert.equal(st.configured, true); assert.equal(st.connected, false)
  const c1 = await (await a.call('/api/meta/connect', { method: 'POST' })).json(); const au = new URL(c1.url)
  assert.equal(au.searchParams.get('client_id'), APP_ID); assert.equal(au.searchParams.get('redirect_uri'), REDIRECT)
  assert.equal(au.searchParams.get('response_type'), 'code'); assert.equal(au.searchParams.get('scope'), 'pages_show_list,pages_manage_posts,pages_read_engagement')
  assert.ok(au.searchParams.get('state').length >= 30); assert.ok(!c1.url.includes(APP_SECRET)); ok('connect returns a Facebook dialog URL with state, scopes, redirect_uri; no secret')

  const cb = async (params) => a.call(`/api/meta/callback?${new URLSearchParams(params)}`)
  let r = await cb({ code: 'GOODCODE', state: 'forged' }); assert.match(r.headers.get('location'), /meta=error&reason=invalid_state/); ok('forged state rejected')
  assert.equal(seen.filter((x) => x.path === '/oauth/access_token').length, 0)
  r = await cb({ error: 'access_denied', state: au.searchParams.get('state') }); assert.match(r.headers.get('location'), /reason=denied/); ok('user denying access handled')
  r = await cb({ code: 'GOODCODE', state: au.searchParams.get('state') }); assert.match(r.headers.get('location'), /reason=invalid_state/); ok('state is single-use (consumed by the denied attempt)')

  // successful connection
  const state2 = new URL((await (await a.call('/api/meta/connect', { method: 'POST' })).json()).url).searchParams.get('state')
  r = await cb({ code: 'GOODCODE', state: state2 }); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/pages?meta=connected'); ok('callback completes: code -> short token -> long-lived token -> pages')
  r = await cb({ code: 'GOODCODE', state: state2 }); assert.match(r.headers.get('location'), /invalid_state/); ok('replayed callback rejected')
  assert.ok(seen.some((x) => x.q.grant_type === 'fb_exchange_token')); assert.ok(!seen.some((x) => x.path === '/me/accounts' && !x.q.appsecret_proof)); ok('long-lived exchange performed; every token call carried a valid appsecret_proof')
  assert.ok(!seen.some((x) => x.q.after && x.path !== '/me/accounts')); ok('pagination used the cursor (never followed paging.next URL)')

  const stRes = await a.call('/api/meta/status'); const stText = await stRes.text(); st = JSON.parse(stText)
  assert.equal(st.connected, true); assert.equal(st.user.name, 'Test Admin'); assert.deepEqual(st.pages.map((p) => p.id), ['111', '222', '333'])
  assert.equal(st.pages.find((p) => p.id === '222').canCreateContent, false); assert.ok(st.pages.every((p) => p.enabled === false))
  assert.deepEqual(st.missingPermissions, ['pages_read_engagement']); assert.deepEqual(st.declinedPermissions, ['pages_read_engagement']); assert.ok(st.tokenExpiresAt)
  ok('status: user, 3 Pages across 2 result pages, missing/declined permissions, token expiry')
  assert.ok(!/PAGETOK|LONG_USER|SHORT_USER|app-secret/.test(stText)); ok('status response contains no tokens or secrets')

  // encrypted at rest
  const raw = new DatabaseSync(join(dir, 'studio.db'))
  const conn = raw.prepare('SELECT user_token_enc AS t FROM meta_connections').get(); const pg = raw.prepare("SELECT page_token_enc AS t FROM meta_pages WHERE page_id='111'").get()
  assert.ok(conn.t.startsWith('v1:') && pg.t.startsWith('v1:')); assert.ok(!conn.t.includes('LONG_USER') && !pg.t.includes('PAGETOK'))
  assert.equal(decryptSecret(key, conn.t), LONG); assert.equal(decryptSecret(key, pg.t), 'PAGETOK_111_secret'); raw.close()
  ok('user and Page tokens stored AES-GCM encrypted; decrypt with the key to the right values')
  assert.ok(!s.log.includes(LONG) && !s.log.includes('PAGETOK') && !s.log.includes(APP_SECRET)); ok('server log contains no tokens or app secret')

  // page selection
  const put = (id, body, h = {}) => a.call(`/api/meta/pages/${id}`, { method: 'PUT', headers: { ...json, ...h }, body: typeof body === 'string' ? body : JSON.stringify(body) })
  assert.equal((await put('111', { enabled: true })).status, 200)
  assert.equal((await put('222', { enabled: true })).status, 400); ok('Page without CREATE_CONTENT cannot be enabled')
  assert.equal((await put('999', { enabled: true })).status, 404); assert.equal((await put('abc', { enabled: true })).status, 400); assert.equal((await put('111', { enabled: 'yes' })).status, 400); ok('unknown id / bad id / non-boolean rejected')
  assert.equal((await fetch(`${BASE}/api/meta/pages/333`, { method: 'PUT', headers: { ...json, cookie: a.cookie }, body: '{"enabled":true}' })).status, 403); ok('selection requires CSRF token')
  assert.equal((await put('333', { enabled: true })).status, 200); st = await (await a.call('/api/meta/status')).json(); assert.deepEqual(st.pages.filter((p) => p.enabled).map((p) => p.id), ['111', '333'])
  assert.equal((await put('333', { enabled: false })).status, 200); st = await (await a.call('/api/meta/status')).json(); assert.deepEqual(st.pages.filter((p) => p.enabled).map((p) => p.id), ['111']); ok('enable/disable Pages persists')

  // refresh keeps selection, picks up new Page
  extraPage = true; st = await (await a.call('/api/meta/refresh', { method: 'POST' })).json()
  assert.deepEqual(st.pages.map((p) => p.id), ['111', '222', '444', '333']); assert.deepEqual(st.pages.filter((p) => p.enabled).map((p) => p.id), ['111']); ok('refresh adds new Pages and preserves selection')

  // reconnect keeps selection for same Facebook user; failed exchange keeps the old connection
  const st3 = new URL((await (await a.call('/api/meta/connect', { method: 'POST' })).json()).url).searchParams.get('state')
  mode = 'fail'; r = await cb({ code: 'GOODCODE', state: st3 }); assert.match(r.headers.get('location'), /reason=exchange_failed/)
  st = await (await a.call('/api/meta/status')).json(); assert.equal(st.connected, true); assert.equal(st.pages.length, 4); ok('failed token exchange: clean error, existing connection untouched')
  mode = 'ok'
  const st4 = new URL((await (await a.call('/api/meta/connect', { method: 'POST' })).json()).url).searchParams.get('state')
  r = await cb({ code: 'GOODCODE', state: st4 }); st = await (await a.call('/api/meta/status')).json()
  assert.deepEqual(st.pages.filter((p) => p.enabled).map((p) => p.id), ['111']); assert.equal(raw.constructor.name, 'DatabaseSync'); ok('reconnect with the same Facebook user preserves enabled Pages')

  // disconnect
  st = await (await a.call('/api/meta/disconnect', { method: 'POST' })).json()
  assert.equal(st.connected, false); assert.equal(st.revokedAtMeta, true); assert.deepEqual(revoked, { path: '/9001/permissions', ok: true }); ok('disconnect removes local data and revokes permissions at Meta (signed with appsecret_proof)')
  const raw2 = new DatabaseSync(join(dir, 'studio.db')); assert.equal(raw2.prepare('SELECT COUNT(*) AS c FROM meta_pages').get().c, 0); assert.equal(raw2.prepare('SELECT COUNT(*) AS c FROM meta_connections').get().c, 0); raw2.close()
  assert.equal((await a.call('/api/meta/refresh', { method: 'POST' })).status, 409); ok('tokens/pages deleted from the database; refresh when disconnected -> 409')
  await stop(s)
  console.log(`\n${n} meta checks passed`)
} catch (e) { for (const l of globalThis.__logs) console.error('--- server log ---\n' + l()); throw e } finally { graph.close(); rmSync(dir, { recursive: true, force: true }) }
