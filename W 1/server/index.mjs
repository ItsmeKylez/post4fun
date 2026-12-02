// Minimal local drafts API: node:http + node:sqlite (built into Node >= 22.5, experimental).
// Local-only. Binds to 127.0.0.1. No auth, no Meta integration, no publishing.
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = process.env.DATA_DIR ?? resolve(root, 'data')
mkdirSync(dataDir, { recursive: true })
const PORT = Number(process.env.PORT ?? 8787)
const MAX_IMAGE = 8 * 1024 * 1024
const MAX_CARDS = 10
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const db = new DatabaseSync(resolve(dataDir, process.env.DB_FILE ?? 'studio.db'))
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS drafts (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'photo-carousel', caption TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS images (
    id TEXT PRIMARY KEY, draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
    mime TEXT NOT NULL, data BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS cards (
    id TEXT NOT NULL, draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
    position INTEGER NOT NULL, headline TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
    link TEXT NOT NULL DEFAULT '', image_id TEXT REFERENCES images(id) ON DELETE SET NULL,
    PRIMARY KEY (draft_id, id));
`)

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

function getDraft(id) {
  const d = db.prepare('SELECT id, kind, caption, created_at AS createdAt, updated_at AS updatedAt FROM drafts WHERE id = ?').get(id)
  if (!d) throw new HttpError(404, 'Draft not found')
  const cards = db.prepare('SELECT id, headline, description, link, image_id AS imageId FROM cards WHERE draft_id = ? ORDER BY position').all(id)
  return { ...d, cards }
}

function saveDraft(id, body) {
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
  db.exec('BEGIN')
  try {
    db.prepare('UPDATE drafts SET caption = ?, updated_at = ? WHERE id = ?').run(str(body.caption, 5000), now(), id)
    db.prepare('DELETE FROM cards WHERE draft_id = ?').run(id)
    const ins = db.prepare('INSERT INTO cards (id, draft_id, position, headline, description, link, image_id) VALUES (?,?,?,?,?,?,?)')
    const owns = db.prepare('SELECT 1 FROM images WHERE id = ? AND draft_id = ?')
    cards.forEach((c, i) => {
      const imageId = c.imageId && owns.get(c.imageId, id) ? c.imageId : null
      ins.run(c.id, id, i, str(c.headline, 35), str(c.description, 30), str(c.link, 2000), imageId)
    })
    db.prepare('DELETE FROM images WHERE draft_id = ? AND id NOT IN (SELECT image_id FROM cards WHERE draft_id = ? AND image_id IS NOT NULL)').run(id, id)
    db.exec('COMMIT')
  } catch (e) { db.exec('ROLLBACK'); throw e }
  return getDraft(id)
}

async function route(req, res) {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const parts = url.pathname.split('/').filter(Boolean) // ['api', ...]
  if (parts[0] !== 'api') throw new HttpError(404, 'Not found')
  const [, resource, id, sub] = parts
  const m = req.method

  if (resource === 'health' && m === 'GET') return json(res, 200, { ok: true })

  if (resource === 'drafts') {
    if (!id) {
      if (m === 'GET') {
        const rows = db.prepare(`SELECT d.id, d.caption, d.updated_at AS updatedAt,
          (SELECT COUNT(*) FROM cards c WHERE c.draft_id = d.id) AS cardCount FROM drafts d ORDER BY d.updated_at DESC`).all()
        return json(res, 200, { drafts: rows })
      }
      if (m === 'POST') {
        const draftId = randomUUID(); const t = now()
        db.prepare('INSERT INTO drafts (id, caption, created_at, updated_at) VALUES (?,?,?,?)').run(draftId, '', t, t)
        return json(res, 201, getDraft(draftId))
      }
    } else {
      if (!UUID.test(id)) throw new HttpError(400, 'Invalid id')
      if (!sub) {
        if (m === 'GET') return json(res, 200, getDraft(id))
        if (m === 'PUT') { getDraft(id); return json(res, 200, saveDraft(id, JSON.parse((await readBody(req, 256 * 1024)).toString() || 'null'))) }
        if (m === 'DELETE') {
          if (db.prepare('DELETE FROM drafts WHERE id = ?').run(id).changes === 0) throw new HttpError(404, 'Draft not found')
          res.writeHead(204); return res.end()
        }
      } else if (sub === 'images' && m === 'POST') {
        getDraft(id)
        const mime = (req.headers['content-type'] ?? '').split(';')[0].trim()
        if (!IMAGE_TYPES.has(mime)) throw new HttpError(415, 'Only PNG, JPEG, GIF or WebP images')
        const data = await readBody(req, MAX_IMAGE)
        if (data.length === 0) throw new HttpError(400, 'Empty file')
        const imageId = randomUUID()
        db.prepare('INSERT INTO images (id, draft_id, mime, data) VALUES (?,?,?,?)').run(imageId, id, mime, data)
        return json(res, 201, { id: imageId })
      }
    }
  }

  if (resource === 'images' && id && m === 'GET') {
    if (!UUID.test(id)) throw new HttpError(400, 'Invalid id')
    const img = db.prepare('SELECT mime, data FROM images WHERE id = ?').get(id)
    if (!img) throw new HttpError(404, 'Image not found')
    res.writeHead(200, { 'Content-Type': img.mime, 'Content-Length': img.data.length, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600', 'Content-Security-Policy': "default-src 'none'" })
    return res.end(img.data)
  }
  throw new HttpError(404, 'Not found')
}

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
server.listen(PORT, '127.0.0.1', () => console.log(`Drafts API on http://127.0.0.1:${PORT}`))
