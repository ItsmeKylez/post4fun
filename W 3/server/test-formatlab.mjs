// Milestone 6 test: Format Lab against a FAKE Graph API (records the exact requests we send). Not proof of real Meta behaviour.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const APP_ID = '1234567890', APP_SECRET = 'app-secret-value', KEY = randomBytes(32).toString('base64')
const PORT = 8841, BASE = `http://127.0.0.1:${PORT}`, REDIRECT = `${BASE}/api/meta/callback`
const LONG = 'LONG_USER_TOKEN_xyz', SHORT = 'SHORT_USER_TOKEN_abc', PAGETOK = 'PAGETOK_111_secret'
const IMG1 = 'https://img.example.com/a.jpg?X-Amz-Signature=SIGSECRET1', IMG2 = 'https://img.example.com/b.png?X-Amz-Signature=SIGSECRET2'
let n = 0; const ok = (m) => { n++; console.log('ok  ', m) }

// ---- fake Graph ----
const calls = []; const posts = new Map(); let counter = 5000; let feedDelayMs = 0
const proofOf = (t) => createHmac('sha256', APP_SECRET).update(t).digest('hex')
const out = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)) }
const graph = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); const path = u.pathname.replace(/^\/v23\.0/, '')
  const chunks = []; for await (const c of req) chunks.push(c)
  const form = req.method === 'POST' ? new URLSearchParams(Buffer.concat(chunks).toString()) : new URLSearchParams()
  const q = (k) => u.searchParams.get(k) ?? form.get(k)
  if (path === '/oauth/access_token') return q('grant_type') === 'fb_exchange_token' ? out(res, 200, { access_token: LONG, expires_in: 5184000 }) : out(res, 200, { access_token: SHORT, expires_in: 3600 })
  const token = q('access_token')
  if (req.method === 'DELETE' && /^\/\d+\/permissions$/.test(path)) return out(res, 200, { success: true })
  if (path === '/me') return out(res, 200, { id: '9001', name: 'Test Admin' })
  if (path === '/me/permissions') return out(res, 200, { data: ['pages_show_list', 'pages_manage_posts', 'pages_read_engagement'].map((p) => ({ permission: p, status: 'granted' })) })
  if (path === '/me/accounts') return out(res, 200, { data: [
    { id: '111', name: 'Alpha Page', category: 'Brand', tasks: ['CREATE_CONTENT'], access_token: PAGETOK },
    { id: '222', name: 'Beta Page', category: 'Blog', tasks: ['ANALYZE'], access_token: 'PAGETOK_222' },
    { id: '333', name: 'Gamma Page', category: 'Shop', tasks: ['CREATE_CONTENT'], access_token: 'PAGETOK_333' }] })
  // everything below is a Page-token call
  if (token !== PAGETOK) return out(res, 401, { error: { message: 'Invalid OAuth access token.', code: 190 } })
  if (q('appsecret_proof') !== proofOf(token)) return out(res, 400, { error: { message: 'Invalid appsecret_proof', code: 100 } })
  const body = Object.fromEntries(form); delete body.access_token; delete body.appsecret_proof
  calls.push({ method: req.method, path, body })
  if (req.method === 'POST' && path === '/111/photos') { const id = String(++counter); posts.set(id, { kind: 'photo' }); return out(res, 200, { id }) }
  if (req.method === 'POST' && path === '/111/feed') {
    if (feedDelayMs) await new Promise((r) => setTimeout(r, feedDelayMs))
    if ((body.child_attachments ?? '').includes('video_id')) return out(res, 400, { error: { message: '(#100) Invalid parameter: child_attachments[0] contains unsupported field video_id', type: 'OAuthException', code: 100, error_subcode: 2018001, fbtrace_id: 'TRACE123' } })
    const id = `111_${++counter}`
    const subs = body.child_attachments ? JSON.parse(body.child_attachments).length : Object.keys(body).filter((k) => k.startsWith('attached_media')).length
    posts.set(id, { kind: 'post', subs, published: body.published !== 'false' })
    return out(res, 200, { id })
  }
  const m = /^\/(\d+_\d+)$/.exec(path)
  if (req.method === 'GET' && m) {
    const p = posts.get(m[1]); if (!p) return out(res, 404, { error: { message: 'Unsupported get request', code: 100 } })
    return out(res, 200, { id: m[1], is_published: p.published, attachments: p.subs ? { data: [{ media_type: 'link', subattachments: { data: Array.from({ length: p.subs }, () => ({ type: 'photo' })) } }] } : undefined })
  }
  if (req.method === 'DELETE') { const id = path.slice(1); if (!posts.delete(id)) return out(res, 404, { error: { message: 'Object does not exist', code: 100 } }); return out(res, 200, { success: true }) }
  out(res, 404, { error: { message: 'unknown', code: 803 } })
})
await new Promise((r) => graph.listen(0, '127.0.0.1', r))
const GRAPH = `http://127.0.0.1:${graph.address().port}/v23.0`

// ---- helpers ----
const dir = mkdtempSync(join(tmpdir(), 'lab-')); const children = []
process.on('exit', () => { for (const c of children) try { c.kill('SIGKILL') } catch {} })
let serverLog = ''
const p = spawn('node', ['--disable-warning=ExperimentalWarning', 'server/index.mjs'], { env: { PATH: process.env.PATH, DATA_DIR: dir, PORT: String(PORT), HOST: '127.0.0.1', APP_PASSWORD: 'averylongpassword1',
  META_APP_ID: APP_ID, META_APP_SECRET: APP_SECRET, TOKEN_ENCRYPTION_KEY: KEY, META_REDIRECT_URI: REDIRECT, META_GRAPH_BASE_URL: GRAPH }, stdio: ['ignore', 'pipe', 'pipe'] })
children.push(p); p.stdout.on('data', (d) => (serverLog += d)); p.stderr.on('data', (d) => (serverLog += d))
await new Promise((resolve) => { const t = setInterval(() => { if (serverLog.includes('Carousel Studio on') || p.exitCode !== null) { clearInterval(t); resolve() } }, 50) })
const jh = { 'Content-Type': 'application/json' }

try {
  const lr = await fetch(`${BASE}/api/login`, { method: 'POST', headers: jh, body: JSON.stringify({ username: 'admin', password: 'averylongpassword1' }) })
  assert.equal(lr.status, 200); const cookie = lr.headers.get('set-cookie').split(';')[0]; const { csrfToken } = await lr.json()
  const call = (path, init = {}) => fetch(`${BASE}${path}`, { redirect: 'manual', ...init, headers: { cookie, 'X-CSRF-Token': csrfToken, ...(init.headers ?? {}) } })
  const lab = (body) => call('/api/meta/lab/run', { method: 'POST', headers: jh, body: JSON.stringify(body) })

  // connect + enable Alpha (111). Gamma (333) stays disabled; Beta (222) lacks CREATE_CONTENT.
  const state = new URL((await (await call('/api/meta/connect', { method: 'POST' })).json()).url).searchParams.get('state')
  const cb = await call(`/api/meta/callback?${new URLSearchParams({ code: 'GOODCODE', state })}`); assert.equal(cb.headers.get('location'), '/pages?meta=connected'); ok('callback redirects to the real route /pages (M5 bug fixed)')
  assert.equal((await call('/api/meta/pages/111', { method: 'PUT', headers: jh, body: '{"enabled":true}' })).status, 200)

  const base = { pageId: '111', confirm: true, imageUrls: [IMG1, IMG2], linkUrl: 'https://example.com/landing' }
  assert.equal((await fetch(`${BASE}/api/meta/lab/run`, { method: 'POST', headers: { ...jh, cookie }, body: JSON.stringify({ ...base, test: 'T1' }) })).status, 403); ok('lab requires CSRF token')
  assert.equal((await lab({ ...base, test: 'T1', confirm: false })).status, 400); ok('lab refuses to run without explicit confirmation')
  assert.equal((await lab({ ...base, test: 'T1', pageId: '333' })).status, 409); assert.equal((await lab({ ...base, test: 'T1', pageId: '222' })).status, 409); ok('lab only runs on enabled Pages')
  assert.equal((await lab({ ...base, test: 'T9' })).status, 400); assert.equal(calls.length, 0); ok('unknown test rejected; nothing sent to Meta so far')

  // T1
  let r = await (await lab({ ...base, test: 'T1' })).json()
  assert.equal(r.ok, true); const feed1 = calls.find((c) => c.path === '/111/feed'); assert.equal(feed1.body.published, 'false'); assert.match(feed1.body.message, /format test T1/)
  assert.equal(posts.size, 0); assert.equal(r.cleanup.length, 1); assert.equal(r.cleanup[0].deleted, true); ok('T1: unpublished text post created with the PAGE token + valid appsecret_proof, read back, then deleted')

  // T2
  calls.length = 0
  r = await (await lab({ ...base, test: 'T2' })).json()
  assert.equal(r.ok, true); const photos = calls.filter((c) => c.path === '/111/photos'); assert.equal(photos.length, 2); assert.ok(photos.every((c) => c.body.published === 'false'))
  assert.equal(photos[0].body.url, IMG1)
  const feed2 = calls.find((c) => c.path === '/111/feed'); assert.ok(/media_fbid/.test(feed2.body['attached_media[0]'])); assert.ok(feed2.body['attached_media[1]'])
  assert.equal(r.subattachmentCount, 2); assert.equal(posts.size, 0); assert.equal(r.cleanup.length, 3); ok('T2: photos uploaded unpublished, post uses attached_media[i]={media_fbid}, 2 subattachments read back, everything cleaned up')
  assert.ok(!JSON.stringify(r).includes('SIGSECRET')); assert.ok(!JSON.stringify(r).includes(PAGETOK)); assert.ok(!JSON.stringify(r).includes(APP_SECRET)); ok('result is redacted: no signed-URL signatures, no tokens')

  // T3 / T4
  calls.length = 0
  r = await (await lab({ ...base, test: 'T3' })).json(); assert.equal(r.ok, true)
  const f3 = calls.find((c) => c.path === '/111/feed'); const kids3 = JSON.parse(f3.body.child_attachments)
  assert.equal(kids3.length, 2); assert.deepEqual(Object.keys(kids3[0]).sort(), ['description', 'link', 'name', 'picture']); assert.equal(kids3[0].link, 'https://example.com/landing')
  assert.equal(f3.body.multi_share_end_card, 'false'); assert.equal(f3.body.link, 'https://example.com/landing'); assert.equal(r.subattachmentCount, 2); ok('T3: child_attachments built with link/picture/name/description, end card off')
  calls.length = 0
  r = await (await lab({ ...base, test: 'T4' })).json(); const kids4 = JSON.parse(calls.find((c) => c.path === '/111/feed').body.child_attachments)
  assert.deepEqual(Object.keys(kids4[1]).sort(), ['link', 'picture']); assert.equal(r.ok, true); ok('T4: photo-only cards send just link + picture')

  // T5
  calls.length = 0
  r = await (await lab({ ...base, test: 'T5' })).json(); assert.equal(r.ok, false); assert.match(r.note, /Skipped/); assert.equal(calls.length, 0); ok('T5 without a video id is skipped, nothing sent')
  r = await (await lab({ ...base, test: 'T5', videoId: '123456789' })).json()
  assert.equal(r.ok, false); const failed = r.steps.find((s) => s.ok === false); assert.equal(failed.error.code, 100); assert.equal(failed.error.subcode, 2018001); assert.equal(failed.error.traceId, 'TRACE123'); assert.match(failed.error.message, /video_id/)
  assert.equal(posts.size, 0); ok("T5 with a video id: Meta's rejection (code, subcode, message, trace id) captured verbatim; nothing left behind")
  assert.equal((await lab({ ...base, test: 'T5', videoId: 'abc' })).status, 400); ok('non-numeric video id rejected')

  // keep + published
  calls.length = 0
  r = await (await lab({ ...base, test: 'T3', keep: true, mode: 'published' })).json()
  assert.equal(calls.find((c) => c.path === '/111/feed').body.published, 'true'); assert.equal(posts.size, 1); assert.equal(r.cleanup[0].kept, true); ok('mode=published sends published=true; keep=true leaves the post for inspection')
  posts.clear()

  // input validation
  assert.equal((await lab({ ...base, test: 'T3', imageUrls: [IMG1] })).status, 400); assert.equal((await lab({ ...base, test: 'T3', imageUrls: ['http://x.test/a.jpg', IMG2] })).status, 400)
  assert.equal((await lab({ ...base, test: 'T3', linkUrl: '' })).status, 400); assert.equal((await lab({ ...base, test: 'T3', imageUrls: undefined })).status, 400)
  assert.equal((await lab({ ...base, test: 'T3', imageUrls: undefined, draftId: crypto.randomUUID() })).status, 400); ok('validation: <2 images, non-https images, missing links, no source, draft without bucket')

  // serialization
  feedDelayMs = 400
  const [a, b] = await Promise.all([lab({ ...base, test: 'T1' }), (async () => { await new Promise((r2) => setTimeout(r2, 100)); return lab({ ...base, test: 'T1' }) })()])
  assert.deepEqual([a.status, b.status].sort(), [200, 409]); feedDelayMs = 0; ok('only one test runs at a time (second gets 409)')

  // history
  const hist = await (await call('/api/meta/lab/runs')).json()
  assert.ok(hist.runs.length >= 8); assert.equal(Object.keys(hist.tests).length, 5); assert.ok(!JSON.stringify(hist).includes('SIGSECRET')); ok('run history persisted and returned (redacted)')
  assert.ok(!serverLog.includes(PAGETOK) && !serverLog.includes(LONG) && !serverLog.includes('SIGSECRET')); ok('server log contains no tokens or signatures')
  console.log(`\n${n} format-lab checks passed`)
} catch (e) { console.error('--- server log ---\n' + serverLog); throw e } finally { p.kill('SIGTERM'); graph.close(); rmSync(dir, { recursive: true, force: true }) }
