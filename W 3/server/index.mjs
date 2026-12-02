// Drafts API: node:http + PostgreSQL (DATABASE_URL, production) or node:sqlite (local dev fallback). See db.mjs.
// Serves the built app (dist/) and the drafts API. No Meta integration, no publishing.
// Loopback-only without a password; any other bind address REQUIRES APP_PASSWORD (session login, see auth.mjs).
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { openDb } from './db.mjs'
import { createAuth } from './auth.mjs'
import { createS3, s3ConfigFromEnv } from './s3.mjs'
import { createMeta, metaConfigFromEnv } from './meta.mjs'
import { createFormatLab } from './formatlab.mjs'
import { createPublisher } from './publisher.mjs'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = process.env.DATA_DIR ?? resolve(root, 'data')
mkdirSync(dataDir, { recursive: true })
const PORT = Number(process.env.PORT ?? 8787)
// Local dev: loopback only. When a hosting platform provides PORT, listen on all interfaces.
const HOST = process.env.HOST ?? (process.env.PORT ? '0.0.0.0' : '127.0.0.1')
const LOOPBACK = HOST === '127.0.0.1' || HOST === 'localhost' || HOST === '::1'
const APP_USERNAME = process.env.APP_USERNAME ?? 'admin'
const APP_PASSWORD = process.env.APP_PASSWORD ?? ''
const distDir = resolve(root, 'dist')

// Fail closed: never expose the (otherwise unauthenticated) app beyond this machine without a password.
if (!LOOPBACK && APP_PASSWORD.length < 12) {
  console.error('Refusing to start: listening on a non-loopback address requires APP_PASSWORD (min 12 characters).')
  process.exit(1)
}
const MAX_IMAGE = 8 * 1024 * 1024
const MAX_CARDS = 10
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const DATABASE_URL = process.env.DATABASE_URL ?? ''
// Fail closed: a hosted deployment must not silently fall back to ephemeral container SQLite.
if (!LOOPBACK && !DATABASE_URL && process.env.ALLOW_SQLITE_IN_PRODUCTION !== 'true') {
  console.error('Refusing to start: non-loopback deployments require DATABASE_URL (PostgreSQL). Set ALLOW_SQLITE_IN_PRODUCTION=true only if SQLite lives on a persistent volume.')
  process.exit(1)
}
// Persistent media: S3-compatible bucket when configured (production). Otherwise images stay in the database
// (local development only; the database is already persistent on PostgreSQL, but Meta needs public image URLs).
let media = null
try { const cfg = s3ConfigFromEnv(process.env); media = cfg ? createS3(cfg) : null } catch (e) { console.error(`Refusing to start: ${e.message}`); process.exit(1) }
if (!LOOPBACK && !media && process.env.ALLOW_DB_MEDIA !== 'true') {
  console.error('Refusing to start: non-loopback deployments require S3_* object storage settings. Set ALLOW_DB_MEDIA=true to keep images in the database (not suitable for publishing to Facebook).')
  process.exit(1)
}
// Meta authorization (optional until configured). Partial configuration is refused.
let metaCfg = null
try { metaCfg = metaConfigFromEnv(process.env) } catch (e) { console.error(`Refusing to start: ${e.message}`); process.exit(1) }
const db = await openDb({ databaseUrl: DATABASE_URL, dataDir, dbFile: process.env.DB_FILE ?? 'studio.db' })

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

const now = () => new Date().toISOString()
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
const validLink = (v) => { if (!v) return true; try { const u = new URL(v); return u.protocol === 'http:' || u.protocol === 'https:' } catch { return false } }

function readBody(req, limit) {
  return new Promise((ok, fail) => {
    const declared = Number(req.headers['content-length'])
    if (declared > limit) return fail(new HttpError(413, 'Payload too large'))
    const chunks = []; let size = 0; let done = false
    req.on('data', (c) => {
      if (done) return
      size += c.length
      if (size > limit) { done = true; chunks.length = 0; fail(new HttpError(413, 'Payload too large')); return }
      chunks.push(c)
    })
    req.on('end', () => { if (!done) ok(Buffer.concat(chunks)) })
    req.on('error', fail)
  })
}

function json(res, status, body) {
  const data = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  res.end(data)
}

/** Detects the real image type from magic bytes (the declared Content-Type is not trusted). */
function sniffImage(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length >= 6 && ['GIF87a', 'GIF89a'].includes(buf.subarray(0, 6).toString('latin1'))) return 'image/gif'
  if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp'
  return null
}

/** Best-effort removal of bucket objects after their database rows are gone. Failures leave orphans; they are logged. */
async function removeObjects(keys) {
  if (!media) return
  for (const key of keys) await media.deleteObject(key).catch((e) => console.error(`Could not delete object ${key}: ${e.message}`))
}

async function getDraft(id) {
  const d = await db.get('SELECT id, kind, caption, created_at AS "createdAt", updated_at AS "updatedAt" FROM drafts WHERE id = ?', [id])
  if (!d) throw new HttpError(404, 'Draft not found')
  const cards = await db.all('SELECT id, headline, description, link, image_id AS "imageId" FROM cards WHERE draft_id = ? ORDER BY position', [id])
  return { ...d, cards }
}

async function saveDraft(id, body) {
  if (typeof body !== 'object' || body === null) throw new HttpError(400, 'Invalid body')
  const cards = Array.isArray(body.cards) ? body.cards : []
  if (cards.length > MAX_CARDS) throw new HttpError(400, `At most ${MAX_CARDS} cards`)
  const seen = new Set()
  for (const c of cards) {
    if (typeof c?.id !== 'string' || !UUID.test(c.id) || seen.has(c.id)) throw new HttpError(400, 'Invalid card id')
    seen.add(c.id)
    if (!validLink(str(c.link, 2000))) throw new HttpError(400, 'Invalid link URL')
    if (c.imageId != null && (typeof c.imageId !== 'string' || !UUID.test(c.imageId))) throw new HttpError(400, 'Invalid image id')
  }
  let orphanKeys = []
  await db.tx(async (t) => {
    await t.run('UPDATE drafts SET caption = ?, updated_at = ? WHERE id = ?', [str(body.caption, 5000), now(), id])
    await t.run('DELETE FROM cards WHERE draft_id = ?', [id])
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i]
      const owned = c.imageId ? await t.get('SELECT 1 AS ok FROM images WHERE id = ? AND draft_id = ?', [c.imageId, id]) : null
      await t.run('INSERT INTO cards (id, draft_id, position, headline, description, link, image_id) VALUES (?,?,?,?,?,?,?)',
        [c.id, id, i, str(c.headline, 35), str(c.description, 30), str(c.link, 2000), owned ? c.imageId : null])
    }
    const orphans = await t.all('SELECT storage_key AS "storageKey" FROM images WHERE draft_id = ? AND id NOT IN (SELECT image_id FROM cards WHERE draft_id = ? AND image_id IS NOT NULL)', [id, id])
    orphanKeys = orphans.map((o) => o.storageKey).filter(Boolean)
    await t.run('DELETE FROM images WHERE draft_id = ? AND id NOT IN (SELECT image_id FROM cards WHERE draft_id = ? AND image_id IS NOT NULL)', [id, id])
  })
  await removeObjects(orphanKeys)
  return getDraft(id)
}

const auth = createAuth({
  db, username: APP_USERNAME, password: APP_PASSWORD,
  httpError: (status, message) => new HttpError(status, message), json, readBody,
})

const meta = metaCfg ? createMeta({ db, cfg: metaCfg, httpError: (status, message) => new HttpError(status, message), json, readBody }) : null

const lab = meta ? createFormatLab({ db, meta, media, httpError: (status, message) => new HttpError(status, message), json, readBody }) : null

const publisher = meta ? createPublisher({ db, meta, media, httpError: (status, message) => new HttpError(status, message), json, readBody, pollMs: Number(process.env.PUBLISH_POLL_MS ?? 2000) || 2000,
  minLeadMs: Number(process.env.SCHEDULE_MIN_LEAD_SECONDS ?? 120) * 1000, graceMs: Number(process.env.SCHEDULE_GRACE_MINUTES ?? 120) * 60_000 }) : null
// The worker runs inside this process by default. PUBLISH_WORKER=false only turns it off here (e.g. a future dedicated worker service).
const WORKER_ON = publisher && process.env.PUBLISH_WORKER !== 'false'

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
}

async function serveStatic(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed')
  let pathname
  try { pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname) } catch { throw new HttpError(400, 'Bad path') }
  if (pathname.includes('\0')) throw new HttpError(400, 'Bad path')
  let file = resolve(join(distDir, pathname))
  if (file !== distDir && !file.startsWith(distDir + sep)) throw new HttpError(404, 'Not found')
  let info = await stat(file).catch(() => null)
  if (!info || info.isDirectory()) {
    if (extname(pathname)) throw new HttpError(404, 'Not found') // missing asset: don't mask as the app
    file = join(distDir, 'index.html') // SPA fallback so deep links and refresh work
    info = await stat(file).catch(() => null)
    if (!info) throw new HttpError(503, 'Frontend not built. Run `npm run build`.')
  }
  const type = MIME[extname(file)] ?? 'application/octet-stream'
  const immutable = file.startsWith(join(distDir, 'assets') + sep)
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': info.size,
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
  })
  if (req.method === 'HEAD') return res.end()
  res.end(await readFile(file))
}

async function route(req, res) {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const parts = url.pathname.split('/').filter(Boolean) // ['api', ...]

  // Unauthenticated liveness probe for the hosting platform. Reveals nothing else.
  // Reports 503 when the database is unreachable so Railway can restart/flag the service.
  if (url.pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
    try { await db.ping(); return json(res, 200, { ok: true }) } catch (e) { console.error('Health check: database unreachable:', e.message); return json(res, 503, { ok: false }) }
  }

  // The static app shell is public (it contains no data); every data route below requires a session.
  if (parts[0] !== 'api') return serveStatic(req, res)
  if (await auth.handle(req, res, url.pathname)) return
  const session = await auth.authenticate(req)
  // The Facebook redirect is a top-level browser navigation: send a signed-out user to the app instead of raw JSON.
  if (!session && url.pathname === '/api/meta/callback') { res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' }); return res.end() }
  if (!session) return json(res, 401, { error: 'Authentication required' })
  if (req.method !== 'GET' && req.method !== 'HEAD') auth.checkCsrf(req, session)
  const [, resource, id, sub] = parts
  const m = req.method

  if (resource === 'meta') {
    if (!meta) {
      if (parts[2] === 'status' && m === 'GET') return json(res, 200, { configured: false, connected: false, pages: [] })
      throw new HttpError(503, 'Meta integration is not configured on this server (see docs/META_APP_SETUP.md).')
    }
    if (parts[2] === 'lab' && lab && (await lab.handle(req, res, parts))) return
    if (await meta.handle(req, res, url, parts)) return
    throw new HttpError(404, 'Not found')
  }

  if (resource === 'publish') {
    if (!publisher) throw new HttpError(503, 'Publishing needs the Meta integration, which is not configured on this server.')
    if (await publisher.handle(req, res, parts, url)) return
    throw new HttpError(404, 'Not found')
  }

  if (resource === 'drafts') {
    if (!id) {
      if (m === 'GET') {
        const rows = await db.all(`SELECT d.id, d.caption, d.updated_at AS "updatedAt",
          CAST((SELECT COUNT(*) FROM cards c WHERE c.draft_id = d.id) AS INTEGER) AS "cardCount" FROM drafts d ORDER BY d.updated_at DESC`)
        return json(res, 200, { drafts: rows })
      }
      if (m === 'POST') {
        const draftId = randomUUID(); const t = now()
        await db.run('INSERT INTO drafts (id, caption, created_at, updated_at) VALUES (?,?,?,?)', [draftId, '', t, t])
        return json(res, 201, await getDraft(draftId))
      }
    } else {
      if (!UUID.test(id)) throw new HttpError(400, 'Invalid id')
      if (!sub) {
        if (m === 'GET') return json(res, 200, await getDraft(id))
        if (m === 'PUT') { await getDraft(id); return json(res, 200, await saveDraft(id, JSON.parse((await readBody(req, 256 * 1024)).toString() || 'null'))) }
        if (m === 'DELETE') {
          const keys = (await db.all('SELECT storage_key AS "storageKey" FROM images WHERE draft_id = ? AND storage_key IS NOT NULL', [id])).map((r) => r.storageKey)
          if ((await db.run('DELETE FROM drafts WHERE id = ?', [id])).changes === 0) throw new HttpError(404, 'Draft not found')
          await removeObjects(keys)
          res.writeHead(204); return res.end()
        }
      } else if (sub === 'images' && m === 'POST') {
        await getDraft(id)
        const declared = (req.headers['content-type'] ?? '').split(';')[0].trim()
        if (!IMAGE_TYPES.has(declared)) throw new HttpError(415, 'Only PNG, JPEG, GIF or WebP images')
        const data = await readBody(req, MAX_IMAGE)
        if (data.length === 0) throw new HttpError(400, 'Empty file')
        const mime = sniffImage(data)
        if (!mime) throw new HttpError(415, 'File content is not a valid PNG, JPEG, GIF or WebP image')
        const imageId = randomUUID()
        if (media) {
          const storageKey = `images/${id}/${imageId}`
          try { await media.putObject(storageKey, data, mime) } catch (e) { console.error(e.message); throw new HttpError(502, 'Could not store the image') }
          try {
            await db.run('INSERT INTO images (id, draft_id, mime, data, storage_key) VALUES (?,?,?,?,?)', [imageId, id, mime, Buffer.alloc(0), storageKey])
          } catch (e) { await removeObjects([storageKey]); throw e }
        } else {
          await db.run('INSERT INTO images (id, draft_id, mime, data) VALUES (?,?,?,?)', [imageId, id, mime, data])
        }
        return json(res, 201, { id: imageId })
      }
    }
  }

  if (resource === 'images' && id && m === 'GET') {
    if (!UUID.test(id)) throw new HttpError(400, 'Invalid id')
    const img = await db.get('SELECT mime, data, storage_key AS "storageKey" FROM images WHERE id = ?', [id])
    if (!img) throw new HttpError(404, 'Image not found')
    if (img.storageKey) {
      if (!media) throw new HttpError(503, 'Object storage is not configured')
      let obj
      try { obj = await media.getObject(img.storageKey) } catch (e) { console.error(e.message); throw new HttpError(502, 'Could not read the image') }
      if (!obj) throw new HttpError(404, 'Image not found')
      img.data = obj.body
    }
    res.writeHead(200, { 'Content-Type': img.mime, 'Content-Length': img.data.length, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600', 'Content-Security-Policy': "default-src 'none'" })
    return res.end(img.data)
  }
  throw new HttpError(404, 'Not found')
}

if (media) media.check().then(() => console.log('Object storage reachable'), (e) => console.error(`WARNING: ${e.message}`))

const server = createServer((req, res) => {
  route(req, res).catch((e) => {
    if (res.headersSent) return res.destroy()
    if (e instanceof HttpError) {
      if (e.status === 413) res.setHeader('Connection', 'close')
      return json(res, e.status, { error: e.message })
    }
    if (e instanceof SyntaxError) return json(res, 400, { error: 'Invalid JSON' })
    console.error(e)
    json(res, 500, { error: 'Internal error' })
  })
})
server.listen(PORT, HOST, () =>
  console.log(`Carousel Studio on http://${HOST}:${PORT} (auth ${APP_PASSWORD ? 'session login ON' : 'OFF, loopback only'}, db ${db.dialect}${db.dialect === 'sqlite' ? `, data in ${dataDir}` : ''}, media ${media ? 's3' : 'database'}, meta ${metaCfg ? 'configured' : 'not configured'})`),
)

if (WORKER_ON) publisher.start().then(() => console.log('Publishing worker started'), (e) => console.error(`Publishing worker failed to start: ${e.message}`))

// Railway sends SIGTERM on redeploy: stop accepting requests, then close the database.
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    console.log(`${sig} received, shutting down`)
    server.close(() => Promise.resolve(publisher?.stop()).catch(() => {}).then(() => db.close()).finally(() => process.exit(0)))
    setTimeout(() => process.exit(1), 10_000).unref()
  })
}
