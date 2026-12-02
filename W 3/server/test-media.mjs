// End-to-end media test: app (child process) <-> fake S3 server that VERIFIES SigV4 signatures and body hashes.
// Not a substitute for a real bucket test, but proves the app signs/sends requests consistently and cleans up objects.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { signRequest, presignUrl, createS3, s3ConfigFromEnv } from './s3.mjs'

const creds = { accessKeyId: 'TESTKEY', secretAccessKey: 'TESTSECRET/abc', region: 'auto' }
const objects = new Map(); let rejected = 0
const fake = createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c); const body = Buffer.concat(chunks)
  const url = new URL(`http://${req.headers.host}${req.url}`)
  let ok = false
  try {
    if (url.searchParams.has('X-Amz-Signature')) {
      const base = new URL(url); for (const k of [...base.searchParams.keys()]) if (k.startsWith('X-Amz-')) base.searchParams.delete(k)
      const d = url.searchParams.get('X-Amz-Date'); const now = new Date(`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}T${d.slice(9,11)}:${d.slice(11,13)}:${d.slice(13,15)}Z`)
      const again = new URL(presignUrl({ url: base.toString(), creds, expiresSec: Number(url.searchParams.get('X-Amz-Expires')), now }))
      ok = again.searchParams.get('X-Amz-Signature') === url.searchParams.get('X-Amz-Signature')
    } else {
      const auth = req.headers.authorization ?? ''
      const names = /SignedHeaders=([^,]+)/.exec(auth)[1].split(';')
      const hdrs = {}; for (const n of names) if (!['host', 'x-amz-content-sha256', 'x-amz-date'].includes(n)) hdrs[n] = req.headers[n]
      const claimed = req.headers['x-amz-content-sha256']
      const bodyOk = claimed === createHash('sha256').update(body).digest('hex')
      const dt = req.headers['x-amz-date']; const now = new Date(`${dt.slice(0,4)}-${dt.slice(4,6)}-${dt.slice(6,8)}T${dt.slice(9,11)}:${dt.slice(11,13)}:${dt.slice(13,15)}Z`)
      const exp = signRequest({ method: req.method, url, headers: hdrs, payloadHash: claimed, creds, now })
      ok = bodyOk && exp.authorization === auth
    }
  } catch { ok = false }
  if (!ok) { rejected++; res.writeHead(403); return res.end('<Error>SignatureDoesNotMatch</Error>') }
  const key = decodeURIComponent(url.pathname)
  if (req.method === 'HEAD') { res.writeHead(200); return res.end() }
  if (req.method === 'PUT') { objects.set(key, { body, type: req.headers['content-type'] }); res.writeHead(200); return res.end() }
  if (req.method === 'DELETE') { objects.delete(key); res.writeHead(204); return res.end() }
  if (req.method === 'GET') { const o = objects.get(key); if (!o) { res.writeHead(404); return res.end() } res.writeHead(200, { 'Content-Type': o.type }); return res.end(o.body) }
  res.writeHead(405); res.end()
})
await new Promise((r) => fake.listen(0, '127.0.0.1', r))
const S3 = `http://127.0.0.1:${fake.address().port}`

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake-png-payload')])
const dir = mkdtempSync(join(tmpdir(), 'media-'))
let n = 0; const ok = (m) => { n++; console.log('ok  ', m) }

function start(port, env) {
  const p = spawn('node', ['--disable-warning=ExperimentalWarning', 'server/index.mjs'], { env: { PATH: process.env.PATH, DATA_DIR: dir, PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''; p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  return new Promise((resolve) => {
    const t = setInterval(() => { if (log.includes('Carousel Studio on') || p.exitCode !== null) { clearInterval(t); resolve({ p, get log() { return log } }) } }, 50)
  })
}
const stop = (s) => new Promise((r) => { if (s.p.exitCode !== null) return r(); s.p.on('exit', r); s.p.kill('SIGTERM') })
async function session(base) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'averylongpassword1' }) })
  assert.equal(r.status, 200)
  const cookie = r.headers.get('set-cookie').split(';')[0]; const { csrfToken } = await r.json()
  return (path, init = {}) => fetch(`${base}${path}`, { ...init, headers: { cookie, 'X-CSRF-Token': csrfToken, ...(init.headers ?? {}) } })
}
const HOSTED = { APP_PASSWORD: 'averylongpassword1', ALLOW_SQLITE_IN_PRODUCTION: 'true' }
const S3ENV = { S3_ENDPOINT: S3, S3_BUCKET: 'bkt', S3_REGION: 'auto', S3_ACCESS_KEY_ID: creds.accessKeyId, S3_SECRET_ACCESS_KEY: creds.secretAccessKey }

try {
  // Legacy: image stored in the database while no bucket is configured (loopback dev mode)
  let s = await start(8821, { HOST: '127.0.0.1' }); let api = (path, init) => fetch(`http://127.0.0.1:8821${path}`, init)
  const legacyDraft = await (await api('/api/drafts', { method: 'POST' })).json()
  const up0 = await api(`/api/drafts/${legacyDraft.id}/images`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: PNG })
  const legacyImg = (await up0.json()).id; assert.equal(up0.status, 201); assert.equal(objects.size, 0); ok('no bucket configured: image stays in database')
  await stop(s)

  // Same database, bucket now configured
  s = await start(8822, { ...HOSTED, ...S3ENV }); api = await session('http://127.0.0.1:8822')
  assert.match(s.log, /media s3/); ok('startup reports media s3')
  const leg = await api(`/api/images/${legacyImg}`); assert.deepEqual(Buffer.from(await leg.arrayBuffer()), PNG); ok('legacy database image still served after enabling bucket')

  const d = await (await api('/api/drafts', { method: 'POST' })).json()
  const up = await api(`/api/drafts/${d.id}/images`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: PNG })
  assert.equal(up.status, 201); const imgId = (await up.json()).id
  const key = `/bkt/images/${d.id}/${imgId}`
  assert.ok(objects.has(key)); assert.equal(rejected, 0); ok('upload stored in bucket with a valid signed PUT (key images/<draft>/<image>)')
  const got = await api(`/api/images/${imgId}`); assert.equal(got.headers.get('content-type'), 'image/png'); assert.deepEqual(Buffer.from(await got.arrayBuffer()), PNG); ok('image read back through the app from the bucket')

  const bad = await api(`/api/drafts/${d.id}/images`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: Buffer.from('<html>not an image</html>') })
  assert.equal(bad.status, 415); ok('non-image bytes declared as image/png rejected (magic-byte check)')

  const c1 = crypto.randomUUID()
  const save = (cards) => api(`/api/drafts/${d.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caption: '', cards }) })
  assert.equal((await save([{ id: c1, headline: 'a', description: '', link: '', imageId: imgId }])).status, 200); assert.ok(objects.has(key)); ok('referenced image kept on save')
  assert.equal((await save([])).status, 200); assert.ok(!objects.has(key)); ok('orphaned image object deleted from bucket on save')

  const up2 = await api(`/api/drafts/${d.id}/images`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: PNG }); const img2 = (await up2.json()).id
  assert.ok(objects.has(`/bkt/images/${d.id}/${img2}`))
  assert.equal((await api(`/api/drafts/${d.id}`, { method: 'DELETE' })).status, 204); assert.equal(objects.size, 0); ok('draft deletion removes its bucket objects')

  // Presigned public URL (what Meta would fetch) works against the verifying fake
  const cfg = s3ConfigFromEnv({ ...S3ENV }); const lib = createS3(cfg)
  await lib.putObject('images/x/y', PNG, 'image/png')
  const pu = lib.publicUrl('images/x/y', 600); assert.match(pu, /X-Amz-Signature=/)
  const viaPresign = await fetch(pu); assert.equal(viaPresign.status, 200); assert.deepEqual(Buffer.from(await viaPresign.arrayBuffer()), PNG)
  const tampered = await fetch(pu.replace('images/x/y', 'images/x/z')); assert.equal(tampered.status, 403); ok('presigned URL fetchable without credentials; tampering rejected')
  assert.equal(createS3({ ...cfg, publicBaseUrl: 'https://cdn.example.com' }).publicUrl('images/a b/c'), 'https://cdn.example.com/images/a%20b/c'); ok('S3_PUBLIC_BASE_URL overrides presigning')
  await stop(s)

  // Wrong secret => bucket rejects => upload fails cleanly, nothing stored
  const before = objects.size
  s = await start(8823, { ...HOSTED, ...S3ENV, S3_SECRET_ACCESS_KEY: 'WRONG' }); api = await session('http://127.0.0.1:8823')
  const d3 = await (await api('/api/drafts', { method: 'POST' })).json()
  const up3 = await api(`/api/drafts/${d3.id}/images`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: PNG })
  assert.equal(up3.status, 502); assert.equal(objects.size, before); assert.ok(!(await up3.text()).includes('WRONG')); ok('bad credentials: 502, nothing stored, secret not leaked')
  assert.match(s.log, /WARNING: Object storage bucket check failed/); ok('startup check warns about bad credentials')
  await stop(s)

  // Fail-closed guards
  s = await start(8824, { ...HOSTED }); assert.match(s.log, /require S3_\* object storage/); assert.notEqual(s.p.exitCode, null); ok('hosted start without bucket refused')
  s = await start(8825, { ...HOSTED, S3_BUCKET: 'x', S3_ENDPOINT: S3 }); assert.match(s.log, /Incomplete S3 configuration/); ok('partial S3 config refused')
  s = await start(8826, { ...HOSTED, ALLOW_DB_MEDIA: 'true' }); assert.match(s.log, /media database/); await stop(s); ok('ALLOW_DB_MEDIA escape hatch works')
  console.log(`\n${n} media checks passed`)
} finally { fake.close(); rmSync(dir, { recursive: true, force: true }) }
