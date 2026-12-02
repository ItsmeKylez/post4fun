// Milestone 8 + 9 test: publishing queue/worker and app-side scheduling against a FAKE Graph API and a FAKE bucket. Not proof of real Meta behaviour.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const APP_ID = '1234567890', APP_SECRET = 'app-secret-value', KEY = randomBytes(32).toString('base64')
const PORT = 8851, BASE = `http://127.0.0.1:${PORT}`, REDIRECT = `${BASE}/api/meta/callback`
const LONG = 'LONG_USER_TOKEN_xyz', SHORT = 'SHORT_USER_TOKEN_abc', PAGETOK = 'PAGETOK_111_secret'
let n = 0; const ok = (m) => { n++; console.log('ok  ', m) }

// ---- fake bucket (no signature check here; SigV4 is covered by test:s3 / test:media) ----
const objects = new Map()
const s3 = createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c)
  const key = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (req.method === 'PUT') { objects.set(key, Buffer.concat(chunks)); res.writeHead(200); return res.end() }
  if (req.method === 'DELETE') { objects.delete(key); res.writeHead(204); return res.end() }
  if (req.method === 'GET') { const o = objects.get(key); res.writeHead(o ? 200 : 404); return res.end(o) }
  res.writeHead(200); res.end() // HEAD (bucket check)
})
await new Promise((r) => s3.listen(0, '127.0.0.1', r))

// ---- fake Graph ----
const calls = []; const posts = new Map(); let counter = 5000
const knobs = { feedMode: 'ok', feedDelayMs: 0, photoFailures: 0, photoFailCode: 2 }
const proofOf = (t) => createHmac('sha256', APP_SECRET).update(t).digest('hex')
const out = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)) }
const graph = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); const path = u.pathname.replace(/^\/v23\.0/, '')
  const chunks = []; for await (const c of req) chunks.push(c)
  const form = req.method === 'POST' ? new URLSearchParams(Buffer.concat(chunks).toString()) : new URLSearchParams()
  const q = (k) => u.searchParams.get(k) ?? form.get(k)
  if (path === '/oauth/access_token') return q('grant_type') === 'fb_exchange_token' ? out(res, 200, { access_token: LONG, expires_in: 5184000 }) : out(res, 200, { access_token: SHORT, expires_in: 3600 })
  const token = q('access_token')
  if (path === '/me') return out(res, 200, { id: '9001', name: 'Test Admin' })
  if (path === '/me/permissions') return out(res, 200, { data: ['pages_show_list', 'pages_manage_posts', 'pages_read_engagement'].map((p) => ({ permission: p, status: 'granted' })) })
  if (path === '/me/accounts') return out(res, 200, { data: [
    { id: '111', name: 'Alpha Page', category: 'Brand', tasks: ['CREATE_CONTENT'], access_token: PAGETOK },
    { id: '333', name: 'Gamma Page', category: 'Shop', tasks: ['CREATE_CONTENT'], access_token: 'PAGETOK_333' }] })
  if (token !== PAGETOK) return out(res, 401, { error: { message: 'Invalid OAuth access token.', code: 190 } })
  if (q('appsecret_proof') !== proofOf(token)) return out(res, 400, { error: { message: 'Invalid appsecret_proof', code: 100 } })
  const body = Object.fromEntries(form); delete body.access_token; delete body.appsecret_proof
  calls.push({ method: req.method, path, body })
  if (req.method === 'POST' && path === '/111/photos') {
    if (knobs.photoFailures > 0) { knobs.photoFailures--; return out(res, 500, { error: { message: 'An unexpected error has occurred.', code: knobs.photoFailCode, fbtrace_id: 'PTRACE' } }) }
    const id = String(++counter); posts.set(id, { kind: 'photo' }); return out(res, 200, { id })
  }
  if (req.method === 'POST' && path === '/111/feed') {
    if (knobs.feedDelayMs) await new Promise((r) => setTimeout(r, knobs.feedDelayMs))
    if (knobs.feedMode === 'reject') return out(res, 400, { error: { message: '(#100) Invalid parameter: child_attachments not allowed for this Page', type: 'OAuthException', code: 100, error_subcode: 1349125, fbtrace_id: 'TRACE9' } })
    if (knobs.feedMode === 'drop') { posts.set(`111_${++counter}`, { kind: 'post', hidden: true }); return res.socket.destroy() } // Meta "created" it but we never hear back
    const id = `111_${++counter}`
    posts.set(id, { kind: 'post', published: body.published !== 'false' })
    return out(res, 200, { id })
  }
  const m = /^\/(\d+_\d+)$/.exec(path)
  if (req.method === 'GET' && m) return out(res, 200, { id: m[1], is_published: true, permalink_url: `https://www.facebook.com/${m[1]}?sig=SIGSECRETLINK` })
  if (req.method === 'DELETE') { const id = path.slice(1); if (!posts.delete(id)) return out(res, 404, { error: { message: 'Object does not exist', code: 100 } }); return out(res, 200, { success: true }) }
  out(res, 404, { error: { message: 'unknown', code: 803 } })
})
await new Promise((r) => graph.listen(0, '127.0.0.1', r))
const GRAPH = `http://127.0.0.1:${graph.address().port}/v23.0`

// ---- app process ----
const dir = mkdtempSync(join(tmpdir(), 'pub-')); const children = []; let serverLog = ''
process.on('exit', () => { for (const c of children) try { c.kill('SIGKILL') } catch {} })
const env = { PATH: process.env.PATH, DATA_DIR: dir, PORT: String(PORT), HOST: '127.0.0.1', APP_PASSWORD: 'averylongpassword1', PUBLISH_POLL_MS: '100', SCHEDULE_MIN_LEAD_SECONDS: '1', SCHEDULE_GRACE_MINUTES: '1',
  META_APP_ID: APP_ID, META_APP_SECRET: APP_SECRET, TOKEN_ENCRYPTION_KEY: KEY, META_REDIRECT_URI: REDIRECT, META_GRAPH_BASE_URL: GRAPH,
  S3_ENDPOINT: `http://127.0.0.1:${s3.address().port}`, S3_BUCKET: 'bkt', S3_ACCESS_KEY_ID: 'K', S3_SECRET_ACCESS_KEY: 'S', S3_REGION: 'auto', S3_FORCE_PATH_STYLE: 'true' }
async function boot() {
  const p = spawn('node', ['--disable-warning=ExperimentalWarning', 'server/index.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  children.push(p); p.stdout.on('data', (d) => (serverLog += d)); p.stderr.on('data', (d) => (serverLog += d))
  const mark = serverLog.length
  await new Promise((resolve) => { const t = setInterval(() => { if (serverLog.slice(mark).includes('Publishing worker started') || p.exitCode !== null) { clearInterval(t); resolve() } }, 50) })
  return p
}
let proc = await boot()
const jh = { 'Content-Type': 'application/json' }
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake-png-payload')])

try {
  let cookie, csrf
  const login = async () => { const r = await fetch(`${BASE}/api/login`, { method: 'POST', headers: jh, body: JSON.stringify({ username: 'admin', password: 'averylongpassword1' }) }); cookie = r.headers.get('set-cookie').split(';')[0]; csrf = (await r.json()).csrfToken }
  const call = (path, init = {}) => fetch(`${BASE}${path}`, { redirect: 'manual', ...init, headers: { cookie, 'X-CSRF-Token': csrf, ...(init.headers ?? {}) } })
  const J = async (path, init) => { const r = await call(path, init); return { status: r.status, body: await r.json().catch(() => null) } }
  await login()
  const state = new URL((await (await call('/api/meta/connect', { method: 'POST' })).json()).url).searchParams.get('state')
  await call(`/api/meta/callback?${new URLSearchParams({ code: 'GOODCODE', state })}`)
  assert.equal((await call('/api/meta/pages/111', { method: 'PUT', headers: jh, body: '{"enabled":true}' })).status, 200)

  // draft factory: n cards, each with an uploaded image; links optional
  async function makeDraft(count, { links = true, caption = 'Hello carousel' } = {}) {
    const d = (await (await call('/api/drafts', { method: 'POST' })).json())
    const cards = []
    for (let i = 0; i < count; i++) {
      const im = await (await call(`/api/drafts/${d.id}/images`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: PNG })).json()
      cards.push({ id: crypto.randomUUID(), headline: `Headline ${i + 1}`, description: `Desc ${i + 1}`, link: links ? `https://example.com/p${i + 1}` : '', imageId: im.id })
    }
    assert.equal((await call(`/api/drafts/${d.id}`, { method: 'PUT', headers: jh, body: JSON.stringify({ caption, cards }) })).status, 200)
    return d.id
  }
  const publish = (draftId, extra = {}) => J('/api/publish', { method: 'POST', headers: jh, body: JSON.stringify({ draftId, pageId: '111', format: 'link_carousel', visibility: 'published', confirm: true, ...extra }) })
  const settle = async (id) => { for (let i = 0; i < 150; i++) { const r = await J(`/api/publish/jobs/${id}`); if (!['queued', 'running', 'scheduled'].includes(r.body.status)) return r.body; await new Promise((r2) => setTimeout(r2, 100)) } throw new Error('job did not settle') }
  const feedCalls = () => calls.filter((c) => c.path === '/111/feed')

  // ---- validation ----
  const d3 = await makeDraft(3)
  assert.equal((await fetch(`${BASE}/api/publish`, { method: 'POST', headers: { ...jh, cookie }, body: '{}' })).status, 403); ok('publish requires CSRF token')
  assert.equal((await publish(d3, { confirm: false })).status, 400); ok('refuses without explicit confirmation')
  assert.equal((await publish(d3, { format: 'carousel9000' })).status, 400); ok('unknown format rejected')
  assert.equal((await publish(d3, { pageId: '333' })).status, 409); ok('only enabled Pages can be published to')
  assert.equal((await publish(d3, { visibility: 'sometimes' })).status, 400); ok('bad visibility rejected')
  assert.equal((await publish(await makeDraft(3, { links: false }))).status, 400); ok('link carousel: every card needs a link')
  assert.equal((await publish(await makeDraft(6))).status, 400); ok('link carousel: max 5 cards')
  assert.equal((await publish(await makeDraft(3, { caption: '' }), { format: 'photo_grid' })).status, 400); ok('photo grid: needs a caption')
  assert.equal((await publish(await makeDraft(1))).status, 400); ok('min 2 cards')
  assert.equal(calls.length, 0); ok('nothing was sent to Meta by any rejected request')

  // ---- link carousel, live ----
  let r = await publish(d3); assert.equal(r.status, 201); assert.equal(r.body.status, 'queued')
  let job = await settle(r.body.id)
  assert.equal(job.status, 'succeeded'); assert.match(job.fbPostId, /^111_\d+$/); assert.match(job.permalink, /^https:\/\/www\.facebook\.com\/111_\d+\?…$/)
  const f = feedCalls()[0]; const kids = JSON.parse(f.body.child_attachments)
  assert.equal(kids.length, 3); assert.deepEqual(Object.keys(kids[0]).sort(), ['description', 'link', 'name', 'picture']); assert.equal(kids[0].name, 'Headline 1')
  assert.match(kids[0].picture, /X-Amz-Signature=/); assert.equal(f.body.published, 'true'); assert.equal(f.body.message, 'Hello carousel'); assert.equal(f.body.link, 'https://example.com/p1'); assert.equal(f.body.multi_share_end_card, 'false')
  ok('link_carousel: child_attachments (link/picture/name/description) with bucket URLs, live, caption as message; job succeeded with permalink')
  assert.equal(feedCalls().length, 1); ok('exactly one feed call for the job')

  // ---- unpublished ----
  calls.length = 0
  job = await settle((await publish(await makeDraft(2), { visibility: 'unpublished' })).body.id)
  assert.equal(job.status, 'succeeded'); assert.equal(feedCalls()[0].body.published, 'false'); ok('visibility=unpublished sends published=false')

  // ---- photo grid ----
  calls.length = 0
  job = await settle((await publish(await makeDraft(3), { format: 'photo_grid' })).body.id)
  const ph = calls.filter((c) => c.path === '/111/photos'); assert.equal(job.status, 'succeeded'); assert.equal(ph.length, 3); assert.ok(ph.every((c) => c.body.published === 'false'))
  const gf = feedCalls()[0]; assert.ok(['0', '1', '2'].every((i) => /media_fbid/.test(gf.body[`attached_media[${i}]`]))); assert.equal(gf.body.child_attachments, undefined)
  ok('photo_grid: 3 unpublished uploads, then one feed post with attached_media[0..2]')

  // ---- transient photo failure is retried, never the feed call ----
  calls.length = 0; knobs.photoFailures = 1
  job = await settle((await publish(await makeDraft(2), { format: 'photo_grid' })).body.id)
  assert.equal(job.status, 'succeeded'); assert.ok(job.steps.some((s) => /try 2/.test(s.label))); assert.equal(feedCalls().length, 1); ok('transient photo upload error retried once; feed still called once')

  // ---- definite rejection => failed (not unknown), error captured verbatim, uploaded photos cleaned up ----
  calls.length = 0; knobs.feedMode = 'reject'; const photosBefore = [...posts.values()].filter((p) => p.kind === 'photo').length
  const dFail = await makeDraft(2)
  const failedGrid = await settle((await publish(dFail, { format: 'photo_grid' })).body.id)
  assert.equal(failedGrid.status, 'failed'); assert.equal(failedGrid.error.code, 100); assert.equal(failedGrid.error.subcode, 1349125); assert.equal(failedGrid.error.traceId, 'TRACE9'); assert.match(failedGrid.error.hint, /parameter/)
  assert.equal([...posts.values()].filter((p) => p.kind === 'photo').length, photosBefore); assert.equal(feedCalls().length, 1); ok("Meta's rejection stored verbatim (code, subcode, trace id) with a hint; orphan photos deleted; no auto-retry of the feed call")
  const failedLink = await settle((await publish(dFail)).body.id); assert.equal(failedLink.status, 'failed'); ok('link_carousel rejection recorded as failed')
  knobs.feedMode = 'ok'

  // retry of a definite failure: allowed without acknowledgement, creates a NEW job
  r = await J(`/api/publish/jobs/${failedLink.id}/retry`, { method: 'POST', headers: jh, body: '{}' }); assert.equal(r.status, 201); assert.equal(r.body.retryOf, failedLink.id)
  job = await settle(r.body.id); assert.equal(job.status, 'succeeded'); ok('retry of a failed job creates a new job that succeeds; original history kept')
  assert.equal((await J(`/api/publish/jobs/${job.id}/retry`, { method: 'POST', headers: jh, body: '{}' })).status, 409); ok('succeeded jobs cannot be retried')

  // ---- unknown outcome (connection dropped after Meta created the post) ----
  calls.length = 0; knobs.feedMode = 'drop'
  const dUnk = await makeDraft(2)
  const unk = await settle((await publish(dUnk)).body.id)
  assert.equal(unk.status, 'unknown'); assert.match(unk.error.hint, /Check your Page/); await new Promise((r2) => setTimeout(r2, 500)); assert.equal(feedCalls().length, 1); ok('dropped connection at the create call => status unknown, and the call is NOT repeated automatically')
  knobs.feedMode = 'ok'
  assert.equal((await J(`/api/publish/jobs/${unk.id}/retry`, { method: 'POST', headers: jh, body: '{}' })).status, 409); ok('retrying an unknown job requires acceptDuplicateRisk')
  r = await J(`/api/publish/jobs/${unk.id}/retry`, { method: 'POST', headers: jh, body: '{"acceptDuplicateRisk":true}' }); assert.equal(r.status, 201); assert.equal((await settle(r.body.id)).status, 'succeeded'); ok('with acknowledgement the retry is allowed')

  // ---- duplicate guard ----
  knobs.feedDelayMs = 500
  const dDup = await makeDraft(2)
  const a = await publish(dDup); const b = await publish(dDup)
  assert.equal(a.status, 201); assert.equal(b.status, 409); await settle(a.body.id); knobs.feedDelayMs = 0; ok('the same draft cannot be queued twice for a Page while a job is active')

  // ---- crash recovery: kill the server during the create call ----
  calls.length = 0; knobs.feedDelayMs = 2500
  const dCrash = await makeDraft(2)
  const c = await publish(dCrash)
  for (let i = 0; i < 100 && (await J(`/api/publish/jobs/${c.body.id}`)).body.status !== 'running'; i++) await new Promise((r2) => setTimeout(r2, 50))
  assert.equal((await J(`/api/publish/jobs/${c.body.id}`)).body.status, 'running')
  proc.kill('SIGKILL'); await new Promise((r2) => proc.once('exit', r2)); knobs.feedDelayMs = 0
  proc = await boot(); await login()
  const rec = (await J(`/api/publish/jobs/${c.body.id}`)).body
  assert.equal(rec.status, 'unknown'); assert.match(rec.error.message, /restarted/); await new Promise((r2) => setTimeout(r2, 600)); assert.equal(feedCalls().length, 1); ok('job interrupted by a crash becomes unknown after restart and is never silently re-run')

  // ================= Milestone 9: scheduling =================
  const inSec = (sec) => new Date(Date.now() + sec * 1000).toISOString()
  const sched = (draftId, sec, extra = {}) => publish(draftId, { scheduledFor: inSec(sec), ...extra })
  const schedObjects = (jobId) => [...objects.keys()].filter((k) => k.includes(`/scheduled/${jobId}/`))
  assert.equal((await sched(d3, 1, { scheduledFor: 'garbage' })).status, 400); assert.equal((await sched(d3, -60)).status, 400)
  assert.equal((await sched(d3, 91 * 86400)).status, 400); assert.equal((await sched(d3, 120, { visibility: 'unpublished' })).status, 400); assert.equal((await sched(d3, 120, { scheduledFor: 12345 })).status, 400)
  ok('schedule validation: bad/past/too-far time and non-live visibility rejected')

  // schedule, then EDIT the draft (drops card 2 => its bucket object is deleted) before the due time
  calls.length = 0
  const dS = await makeDraft(2)
  const s1 = await sched(dS, 3); assert.equal(s1.status, 201); assert.equal(s1.body.status, 'scheduled'); assert.match(s1.body.scheduledFor, /Z$/)
  assert.equal(schedObjects(s1.body.id).length, 2); ok('scheduled job gets its own copies of the photos in the bucket')
  const cur = await (await call(`/api/drafts/${dS}`)).json()
  assert.equal((await call(`/api/drafts/${dS}`, { method: 'PUT', headers: jh, body: JSON.stringify({ caption: 'EDITED caption', cards: [{ ...cur.cards[0], headline: 'EDITED' }] }) })).status, 200)
  assert.equal(feedCalls().length, 0); assert.equal((await J(`/api/publish/jobs/${s1.body.id}`)).body.status, 'scheduled'); ok('nothing is sent before the due time')
  const done1 = await settle(s1.body.id)
  assert.equal(done1.status, 'succeeded'); const sf = feedCalls()[0]; const skids = JSON.parse(sf.body.child_attachments)
  assert.equal(skids.length, 2); assert.equal(skids[0].name, 'Headline 1'); assert.equal(sf.body.message, 'Hello carousel'); assert.equal(sf.body.published, 'true')
  assert.equal(feedCalls().length, 1); assert.equal(schedObjects(s1.body.id).length, 0); ok('published at the due time from the schedule-time snapshot (later draft edits ignored); copies deleted afterwards')

  // cancel
  calls.length = 0
  const dC = await makeDraft(2); const c1 = await sched(dC, 60)
  assert.equal((await sched(dC, 90)).status, 409); ok('same draft cannot be scheduled twice for a Page while a scheduled job exists')
  r = await J(`/api/publish/jobs/${c1.body.id}/cancel`, { method: 'POST', headers: jh, body: '{}' }); assert.equal(r.status, 200); assert.equal(r.body.status, 'cancelled'); assert.equal(schedObjects(c1.body.id).length, 0)
  assert.equal((await J(`/api/publish/jobs/${c1.body.id}/cancel`, { method: 'POST', headers: jh, body: '{}' })).status, 409); assert.equal((await J(`/api/publish/jobs/${done1.id}/cancel`, { method: 'POST', headers: jh, body: '{}' })).status, 409)
  assert.equal((await J(`/api/publish/jobs/${c1.body.id}/retry`, { method: 'POST', headers: jh, body: '{}' })).status, 409)
  await new Promise((r2) => setTimeout(r2, 400)); assert.equal(feedCalls().length, 0); ok('cancel works once, frees the photo copies, nothing is published; finished/cancelled jobs cannot be cancelled or retried')
  assert.equal((await sched(dC, 60)).status, 201); ok('after cancelling, the draft can be scheduled again') // left scheduled for the missed-run test below

  // missed schedule: server down past the due time + grace => NOT published late; Retry publishes it now
  calls.length = 0
  const pending = (await J('/api/publish/jobs')).body.jobs.find((j) => j.draftId === dC && j.status === 'scheduled')
  proc.kill('SIGKILL'); await new Promise((r2) => proc.once('exit', r2))
  const sq = new DatabaseSync(join(dir, 'studio.db')); sq.prepare('UPDATE publish_jobs SET scheduled_for = ? WHERE id = ?').run(new Date(Date.now() - 10 * 60_000).toISOString(), pending.id); sq.close()
  proc = await boot(); await login(); await new Promise((r2) => setTimeout(r2, 600))
  const missed = (await J(`/api/publish/jobs/${pending.id}`)).body
  assert.equal(missed.status, 'failed'); assert.match(missed.error.message, /missed/); assert.equal(feedCalls().length, 0); assert.equal(schedObjects(pending.id).length, 2); ok('job overdue beyond the grace period is marked missed and NOT published late')
  r = await J(`/api/publish/jobs/${pending.id}/retry`, { method: 'POST', headers: jh, body: '{}' }); assert.equal(r.status, 201); assert.equal(r.body.scheduledFor, null)
  assert.equal((await settle(r.body.id)).status, 'succeeded'); assert.equal(feedCalls().length, 1); assert.equal(schedObjects(pending.id).length, 0); ok('Retry of a missed job publishes it now from the stored photos, then frees them')

  // a scheduled job survives a restart and still publishes
  calls.length = 0
  const dR = await makeDraft(2); const rs = await sched(dR, 4)
  proc.kill('SIGTERM'); await new Promise((r2) => proc.once('exit', r2)); proc = await boot(); await login()
  assert.equal((await J(`/api/publish/jobs/${rs.body.id}`)).body.status, 'scheduled'); assert.equal((await settle(rs.body.id)).status, 'succeeded'); assert.equal(feedCalls().length, 1); ok('a scheduled job survives a restart (stays scheduled, then publishes once)')

  // ---- history + safety ----
  const hist = (await J('/api/publish/jobs')).body
  assert.ok(hist.counts.cancelled >= 1); assert.ok(hist.jobs.length >= 10); assert.ok(hist.counts.succeeded >= 5 && hist.counts.failed >= 2 && hist.counts.unknown >= 2); assert.equal(Object.keys(hist.formats).length, 2); ok('history + status counts returned')
  const blob = JSON.stringify(hist) + JSON.stringify((await J(`/api/publish/jobs/${failedGrid.id}`)).body) + JSON.stringify((await J(`/api/publish/jobs/${job.id}`)).body)
  for (const secret of [PAGETOK, LONG, APP_SECRET, 'X-Amz-Signature=', 'SIGSECRETLINK']) assert.ok(!blob.includes(secret), `leaked ${secret}`)
  ok('job history contains no tokens, signed URLs or secrets (storage keys are not exposed either)')
  assert.ok(!JSON.stringify(hist).includes('images/')); assert.ok(!serverLog.includes(PAGETOK) && !serverLog.includes(LONG) && !serverLog.includes(APP_SECRET)); ok('server log contains no tokens')
  console.log(`\n${n} publish + schedule checks passed`)
} catch (e) { console.error('--- server log ---\n' + serverLog); throw e } finally { for (const c of children) c.kill('SIGTERM'); graph.close(); s3.close(); rmSync(dir, { recursive: true, force: true }) }
