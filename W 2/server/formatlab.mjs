// Format Lab (Milestone 6): runs the carousel format experiments T1-T5 from docs/META_APP_SETUP.md against ONE connected,
// enabled Page and records exactly what Meta answered. It exists to find out what Meta really accepts BEFORE we build publishing.
// Safety: every run needs `confirm: true`; posts are created unpublished by default and deleted afterwards unless `keep` is set.
// Stored results are redacted (no tokens, no signed image URLs). Tested only against a fake Graph server.
import { randomUUID } from 'node:crypto'

export const TESTS = {
  T1: 'Baseline text post',
  T2: 'Multi-photo post (photo grid)',
  T3: 'Link carousel (child_attachments with name/description)',
  T4: 'Link carousel, photo-only cards (picture + link)',
  T5: 'Video child inside a carousel (needs a Page video id)',
}
const now = () => new Date().toISOString()
const isHttpUrl = (v) => { try { const u = new URL(v); return u.protocol === 'https:' || u.protocol === 'http:' } catch { return false } }
const isHttps = (v) => { try { return new URL(v).protocol === 'https:' } catch { return false } }

/** Drop query strings (presigned signatures) from any URL inside a value, and stringify for storage. */
function redact(v) {
  if (typeof v !== 'string') return v
  return v.replace(/(https?:\/\/[^"\s?\\]+)\?[^"\s\\]*/g, '$1?…')
}
const redactParams = (params) => Object.fromEntries(Object.entries(params).map(([k, v]) => [k, redact(String(v))]))

class StopTest extends Error {}

export function createFormatLab({ db, meta, media, httpError, json, readBody }) {
  let running = false

  async function loadCards(draftId) {
    const rows = await db.all(
      `SELECT c.headline, c.description, c.link, i.storage_key AS "storageKey"
         FROM cards c JOIN images i ON i.id = c.image_id WHERE c.draft_id = ? ORDER BY c.position`, [draftId])
    return rows
  }

  async function resolveCards(body, needImages) {
    if (!needImages) return []
    let cards
    if (body.draftId) {
      if (!media) throw httpError(400, 'Object storage is not configured, so Meta cannot fetch draft images. Paste public image URLs instead.')
      const rows = await loadCards(String(body.draftId))
      cards = rows.filter((r) => r.storageKey).slice(0, 5).map((r) => ({
        picture: media.publicUrl(r.storageKey, 3600), name: r.headline, description: r.description, link: r.link,
      }))
    } else if (Array.isArray(body.imageUrls)) {
      cards = body.imageUrls.slice(0, 5).map((u, i) => ({ picture: String(u), name: `Card ${i + 1}`, description: '', link: '' }))
      if (!cards.every((c) => isHttps(c.picture) && c.picture.length < 2000)) throw httpError(400, 'Image URLs must be public https URLs.')
    } else throw httpError(400, 'Choose a draft with 2–5 saved images, or provide image URLs.')
    if (cards.length < 2) throw httpError(400, 'At least 2 images are required.')
    const fallback = typeof body.linkUrl === 'string' ? body.linkUrl.trim() : ''
    if (fallback && !isHttpUrl(fallback)) throw httpError(400, 'Link URL must be an http(s) URL.')
    for (const c of cards) {
      c.link = c.link && isHttpUrl(c.link) ? c.link : fallback
    }
    return cards
  }

  async function run(body) {
    const test = String(body.test)
    const mode = body.mode === 'published' ? 'published' : 'unpublished'
    const pageId = String(body.pageId ?? '')
    if (!(test in TESTS)) throw httpError(400, 'Unknown test')
    if (!/^\d{1,30}$/.test(pageId)) throw httpError(400, 'Invalid Page id')
    if (body.confirm !== true) throw httpError(400, 'Confirmation required: this creates real (temporary) content on your Facebook Page.')
    const token = await meta.getPageToken(pageId)
    if (!token) throw httpError(409, 'This Page is not enabled. Enable it on the Connected Pages screen first.')
    const needsImages = test !== 'T1'
    const cards = await resolveCards(body, needsImages)
    if ((test === 'T3' || test === 'T4' || test === 'T5') && cards.some((c) => !c.link)) throw httpError(400, 'Every card needs a link: give your cards links or fill in "Link URL".')
    let videoId = ''
    if (test === 'T5') { videoId = String(body.videoId ?? '').trim(); if (videoId && !/^\d{1,30}$/.test(videoId)) throw httpError(400, 'Video id must be numeric.') }
    if (running) throw httpError(409, 'Another test is still running.')
    running = true

    const steps = []; const created = []; let readback = null; let cleanup = []; let ok = false; let note = ''
    const call = async (label, method, path, params = {}) => {
      const step = { label, method, path, params: redactParams(params) }
      steps.push(step)
      try { step.response = await meta.graph(path, { token, method, params }); step.ok = true; return step.response } catch (e) {
        step.ok = false; step.error = e.detail ?? { message: e.message }; throw e
      }
    }
    const message = `Carousel Studio format test ${test} — safe to delete (${now()})`
    const publishedParam = mode === 'published' ? 'true' : 'false'
    try {
      if (test === 'T5' && !videoId) {
        note = 'Skipped: provide the id of a video already uploaded to this Page to run T5.'
        steps.push({ label: 'skipped', ok: true, response: { skipped: true } })
      } else {
        let post
        if (test === 'T1') {
          post = await call('Create text post', 'POST', `/${pageId}/feed`, { message, published: publishedParam })
        } else if (test === 'T2') {
          const params = { message, published: publishedParam }
          for (let i = 0; i < cards.length; i++) {
            const ph = await call(`Upload photo ${i + 1} unpublished`, 'POST', `/${pageId}/photos`, { url: cards[i].picture, published: 'false' })
            if (ph?.id) created.push({ kind: 'photo', id: String(ph.id) })
            params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: ph?.id })
          }
          post = await call('Create post with attached_media', 'POST', `/${pageId}/feed`, params)
        } else {
          const children = cards.map((c, i) => {
            if (test === 'T4') return { link: c.link, picture: c.picture }
            const child = { link: c.link, picture: c.picture, name: (c.name || `Card ${i + 1}`).slice(0, 200), description: (c.description || '').slice(0, 200) }
            if (test === 'T5' && i === 0) child.video_id = videoId
            return child
          })
          post = await call('Create post with child_attachments', 'POST', `/${pageId}/feed`, {
            message, link: cards[0].link, child_attachments: JSON.stringify(children), multi_share_end_card: 'false', published: publishedParam,
          })
        }
        const postId = post?.id ?? post?.post_id
        if (postId) created.push({ kind: 'post', id: String(postId) })
        ok = Boolean(postId)
        if (postId) {
          try {
            readback = await meta.graph(`/${postId}`, { token, params: { fields: 'id,is_published,created_time,permalink_url,attachments{media_type,type,title,subattachments{media_type,type,title}}' } })
          } catch (e) { readback = { error: e.detail ?? { message: e.message } } }
        }
      }
    } catch (e) {
      if (!(e instanceof StopTest) && !e?.detail && !/Meta/.test(e?.message ?? '')) console.error(`Format lab ${test} failed: ${e.message}`)
      ok = false
    }
    // Cleanup: remove what we created (newest first) unless asked to keep it for visual inspection in Facebook.
    if (body.keep !== true) {
      for (const c of [...created].reverse()) {
        try { await meta.graph(`/${c.id}`, { token, method: 'DELETE' }); cleanup.push({ ...c, deleted: true }) } catch (e) { cleanup.push({ ...c, deleted: false, error: e.detail ?? { message: e.message } }) }
      }
    } else cleanup = created.map((c) => ({ ...c, deleted: false, kept: true }))
    running = false

    const subs = readback?.attachments?.data?.[0]?.subattachments?.data
    const result = {
      id: randomUUID(), createdAt: now(), pageId, test, title: TESTS[test], mode, ok, note,
      subattachmentCount: Array.isArray(subs) ? subs.length : null,
      steps, readback, cleanup,
      caveat: 'The API response cannot show whether Facebook renders a swipeable carousel. Re-run with "Keep post" and look at it in Facebook (Publishing Tools) to judge.',
    }
    await db.run('INSERT INTO meta_format_tests (id, created_at, page_id, test, mode, ok, result) VALUES (?,?,?,?,?,?,?)',
      [result.id, result.createdAt, pageId, test, mode, ok ? 1 : 0, JSON.stringify(result)])
    return result
  }

  async function list() {
    const rows = await db.all('SELECT result FROM meta_format_tests ORDER BY created_at DESC LIMIT 50')
    return rows.map((r) => JSON.parse(r.result))
  }

  /** parts = ['api','meta','lab', sub] */
  async function handle(req, res, parts) {
    const sub = parts[3]
    if (sub === 'runs' && req.method === 'GET') return json(res, 200, { tests: TESTS, runs: await list() }), true
    if (sub === 'run' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req, 32 * 1024)).toString() || 'null')
      if (!body || typeof body !== 'object') throw httpError(400, 'Invalid request')
      return json(res, 200, await run(body)), true
    }
    return false
  }
  return { handle }
}
