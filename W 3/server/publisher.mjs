// Publishing (Milestone 8): a database-backed job queue + in-process worker that posts a saved draft to ONE enabled Facebook Page.
// Two formats, both built from the Format Lab experiments (T3 / T2). Which one Facebook actually accepts and renders is UNVERIFIED:
//   link_carousel  POST /{page}/feed with child_attachments (2-5 cards, each needs a link)           [Format Lab T3]
//   photo_grid     upload each photo unpublished, then POST /{page}/feed with attached_media[i]       [Format Lab T2]
// Scheduling (Milestone 9) is APP-SIDE: a scheduled job sits in status `scheduled` and this worker releases it when it is due. We deliberately do
// NOT use Meta's native `scheduled_publish_time` (its documented window conflicts: 30 vs 75 days, and it is untested for child_attachments).
// Consequence: the app must be running at the due time. A job overdue by more than SCHEDULE_GRACE_MINUTES (e.g. long outage) is NOT published late
// automatically: it becomes `failed` ("missed") and can be published manually with Retry.
// Tested against a FAKE Graph API + fake bucket only.
//
// Duplicate-post rules (a duplicate public post is worse than a failed one):
//   - the final "create post" call is made exactly ONCE per job, never retried automatically;
//   - if its outcome is unknown (network error/timeout, HTTP 5xx, or the server restarted mid-job) the job becomes `unknown`, not `failed`,
//     and a manual retry needs an explicit acknowledgement;
//   - only the harmless, unpublished photo uploads of photo_grid are retried automatically (max 3 tries, transient errors only).
import { randomUUID } from 'node:crypto'

export const FORMATS = {
  link_carousel: { title: 'Link carousel (child_attachments)', min: 2, max: 5 },
  photo_grid: { title: 'Multi-photo post (photo grid)', min: 2, max: 10 },
}
const VISIBILITY = new Set(['published', 'unpublished'])
const TRANSIENT_CODES = new Set([1, 2, 4, 17, 32, 341, 613])
const MAX_SCHEDULE_DAYS = 90
const now = () => new Date().toISOString()
const isHttpUrl = (v) => { try { const u = new URL(v); return u.protocol === 'http:' || u.protocol === 'https:' } catch { return false } }
const redact = (v) => (typeof v === 'string' ? v.replace(/(https?:\/\/[^"\s?\\]+)\?[^"\s\\]*/g, '$1?…') : v)
const redactParams = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, redact(String(v))]))
const parse = (s, fallback = null) => { try { return s ? JSON.parse(s) : fallback } catch { return fallback } }

/** Plain-language hints for a few well-known Graph error codes. They are hints, not diagnoses. */
export function hintFor(err) {
  const c = err?.code
  if (c === 190) return 'Facebook rejected the access token. Reconnect Facebook on the Connected Pages screen.'
  if (c === 10 || c === 200 || (c >= 200 && c < 300)) return 'Permission problem: the Page connection may lack pages_manage_posts, or your account lacks the CREATE_CONTENT task. Reconnect and check the permissions report.'
  if (TRANSIENT_CODES.has(c)) return 'Facebook reported a temporary or rate-limit problem. Wait a few minutes before retrying.'
  if (c === 368) return 'Facebook temporarily blocked this action (spam/abuse protection). Do not retry repeatedly.'
  if (c === 100) return 'Facebook rejected a parameter. This format may not be supported for ordinary Page posts; see the error message and the Format Lab.'
  return ''
}

export function createPublisher({ db, meta, media, httpError, json, readBody, pollMs = 2000, minLeadMs = 120_000, graceMs = 7_200_000 }) {
  let timer = null
  let current = null // promise of the in-flight job
  let stopped = false

  const errInfo = (e) => {
    const d = e?.detail ?? {}
    const info = { message: String(d.message ?? e?.message ?? 'Unknown error').slice(0, 400), code: d.code, subcode: d.subcode, type: d.type, traceId: d.traceId, userMessage: d.userMessage, httpStatus: d.httpStatus }
    info.hint = hintFor(info)
    return info
  }
  // A Graph call "may have taken effect" when we never got a definite answer: network error/timeout (no HTTP status) or a 5xx.
  const outcomeUnknown = (e) => !e?.detail?.httpStatus || e.detail.httpStatus >= 500
  const transient = (e) => outcomeUnknown(e) || TRANSIENT_CODES.has(e?.detail?.code)

  // ---------- enqueue ----------
  async function loadSnapshot(draftId) {
    const draft = await db.get('SELECT id, caption FROM drafts WHERE id = ?', [draftId])
    if (!draft) throw httpError(404, 'Draft not found')
    const cards = await db.all(
      `SELECT c.headline, c.description, c.link, i.storage_key AS "storageKey", i.mime AS mime
         FROM cards c LEFT JOIN images i ON i.id = c.image_id WHERE c.draft_id = ? ORDER BY c.position`, [draftId])
    return { caption: draft.caption, cards }
  }

  function validate({ format, caption, cards }) {
    const f = FORMATS[format]
    if (!f) throw httpError(400, 'Unknown format')
    if (cards.length < f.min || cards.length > f.max) throw httpError(400, `${f.title} needs ${f.min}–${f.max} cards (this draft has ${cards.length}).`)
    cards.forEach((c, i) => {
      if (!c.storageKey) throw httpError(400, `Card ${i + 1} has no photo stored in the bucket. Re-upload it and save the draft.`)
      if (format === 'link_carousel' && !(c.link && isHttpUrl(c.link))) throw httpError(400, `Card ${i + 1} needs a valid http(s) link: link carousel cards are links.`)
    })
    if (format === 'photo_grid' && !caption.trim()) throw httpError(400, 'Add a caption (post text) for a photo post.')
  }

  async function createJob({ draftId, pageId, format, visibility, caption, cards, retryOf = null, scheduledFor = null, jobId = randomUUID() }) {
    if (!media) throw httpError(400, 'Publishing needs object storage (S3_* settings) so Facebook can fetch the photos.')
    if (!VISIBILITY.has(visibility)) throw httpError(400, 'visibility must be "published" or "unpublished"')
    if (!/^\d{1,30}$/.test(String(pageId))) throw httpError(400, 'Invalid Page id')
    validate({ format, caption, cards })
    const page = await db.get('SELECT page_id AS id, name FROM meta_pages WHERE page_id = ? AND enabled = 1', [pageId])
    if (!page) throw httpError(409, 'This Page is not enabled. Enable it on the Connected Pages screen first.')
    const active = await db.get("SELECT id FROM publish_jobs WHERE draft_id = ? AND page_id = ? AND status IN ('queued','running','scheduled')", [draftId, pageId])
    if (active) throw httpError(409, 'This draft is already queued, scheduled or being published to that Page. Cancel the scheduled post first if you want to change it.')
    const id = jobId
    await db.run(
      `INSERT INTO publish_jobs (id, draft_id, page_id, page_name, format, visibility, caption, cards, status, attempts, retry_of, scheduled_for, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,0,?,?,?)`,
      [id, draftId, pageId, page.name, format, visibility, caption, JSON.stringify(cards), scheduledFor ? 'scheduled' : 'queued', retryOf, scheduledFor, now()])
    return id
  }

  async function enqueue(body) {
    if (!body || typeof body !== 'object') throw httpError(400, 'Invalid request')
    if (body.confirm !== true) throw httpError(400, 'Confirmation required: this publishes real content to your Facebook Page.')
    const draftId = String(body.draftId ?? '')
    if (!/^[0-9a-f-]{36}$/.test(draftId)) throw httpError(400, 'Invalid draft id')
    const { caption, cards } = await loadSnapshot(draftId)
    let scheduledFor = null
    const visibility = String(body.visibility ?? 'published')
    if (body.scheduledFor !== undefined && body.scheduledFor !== null) {
      const t = typeof body.scheduledFor === 'string' ? Date.parse(body.scheduledFor) : NaN
      if (!Number.isFinite(t)) throw httpError(400, 'scheduledFor must be an ISO date-time.')
      if (t < Date.now() + minLeadMs) throw httpError(400, `Schedule at least ${Math.ceil(minLeadMs / 60000)} minute(s) in the future.`)
      if (t > Date.now() + MAX_SCHEDULE_DAYS * 86400_000) throw httpError(400, `Schedule at most ${MAX_SCHEDULE_DAYS} days ahead.`)
      if (visibility !== 'published') throw httpError(400, 'A scheduled post publishes live at its time: visibility must be "published".')
      scheduledFor = new Date(t).toISOString()
    }
    const jobId = randomUUID()
    let snapshotCards = cards.map(({ mime, ...c }) => c) // eslint-disable-line no-unused-vars
    let copied = []
    if (scheduledFor) {
      // The draft may be edited or deleted before the due time, which deletes its bucket objects. Give the job its own copies.
      validate({ format: String(body.format ?? ''), caption, cards })
      try {
        snapshotCards = []
        for (let i = 0; i < cards.length; i++) {
          const src = await media.getObject(cards[i].storageKey)
          if (!src) throw httpError(409, `The photo of card ${i + 1} is missing from storage. Re-upload it and save the draft.`)
          const key = `scheduled/${jobId}/${i}`
          await media.putObject(key, src.body, cards[i].mime || 'application/octet-stream')
          copied.push(key)
          const { mime, ...rest } = cards[i]
          snapshotCards.push({ ...rest, storageKey: key })
        }
      } catch (e) { await releaseKeys(copied); throw e }
    }
    try {
      await createJob({ jobId, draftId, pageId: String(body.pageId ?? ''), format: String(body.format ?? ''), visibility, caption, cards: snapshotCards, scheduledFor })
    } catch (e) { await releaseKeys(copied); throw e }
    return summary(await db.get('SELECT * FROM publish_jobs WHERE id = ?', [jobId]))
  }

  async function retry(id, body) {
    const job = await db.get('SELECT * FROM publish_jobs WHERE id = ?', [id])
    if (!job) throw httpError(404, 'Job not found')
    if (job.status !== 'failed' && job.status !== 'unknown') throw httpError(409, 'Only failed or unknown jobs can be retried.')
    if (job.fb_post_id) throw httpError(409, 'Facebook already created a post for this job. Check your Page instead of retrying.')
    if (job.status === 'unknown' && body?.acceptDuplicateRisk !== true) throw httpError(409, 'The outcome of this job is unknown: Facebook may already have published it. Check your Page, then retry with acceptDuplicateRisk=true.')
    const jobCards = parse(job.cards, [])
    for (const c of jobCards) {
      if (c.storageKey?.startsWith('scheduled/') && !(await media.getObject(c.storageKey).catch(() => null))) throw httpError(409, 'This job\'s stored photos were removed. Publish again from the draft instead.')
    }
    const newId = await createJob({ draftId: job.draft_id, pageId: job.page_id, format: job.format, visibility: job.visibility, caption: job.caption, cards: jobCards, retryOf: job.id })
    return summary(await db.get('SELECT * FROM publish_jobs WHERE id = ?', [newId]))
  }

  // ---------- views ----------
  function summary(r, detail = false) {
    const cards = parse(r.cards, [])
    const out = {
      id: r.id, draftId: r.draft_id, pageId: r.page_id, pageName: r.page_name, format: r.format, formatTitle: FORMATS[r.format]?.title ?? r.format,
      visibility: r.visibility, caption: r.caption, cardCount: cards.length, status: r.status, attempts: Number(r.attempts),
      fbPostId: r.fb_post_id ?? null, permalink: r.permalink ?? null, error: parse(r.error), retryOf: r.retry_of ?? null,
      scheduledFor: r.scheduled_for ?? null, createdAt: r.created_at, startedAt: r.started_at ?? null, finishedAt: r.finished_at ?? null,
    }
    if (detail) out.steps = parse(r.steps, [])
    return out
  }
  async function list(limit = 100) {
    const rows = await db.all('SELECT * FROM publish_jobs ORDER BY created_at DESC LIMIT ?', [Math.min(Math.max(limit, 1), 200)])
    return rows.map((r) => summary(r))
  }
  async function counts() {
    const rows = await db.all('SELECT status, CAST(COUNT(*) AS INTEGER) AS n FROM publish_jobs GROUP BY status')
    return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]))
  }

  // ---------- scheduled-media copies ----------
  async function releaseKeys(keys) {
    for (const k of keys) if (k.startsWith('scheduled/')) await media.deleteObject(k).catch((e) => console.error(`Could not delete ${k}: ${e.message}`))
  }
  const jobKeys = (job) => parse(job.cards, []).map((c) => c.storageKey).filter(Boolean)

  async function cancel(id) {
    const job = await db.get('SELECT * FROM publish_jobs WHERE id = ?', [id])
    if (!job) throw httpError(404, 'Job not found')
    // Atomic: loses cleanly against the worker releasing the job at the same moment.
    const r = await db.run("UPDATE publish_jobs SET status = 'cancelled', finished_at = ? WHERE id = ? AND status = 'scheduled'", [now(), id])
    if (r.changes !== 1) throw httpError(409, 'Only scheduled posts that have not started yet can be cancelled.')
    await releaseKeys(jobKeys(job))
    return summary(await db.get('SELECT * FROM publish_jobs WHERE id = ?', [id]))
  }

  /** Move due scheduled jobs to the queue; jobs overdue beyond the grace period are marked missed instead of posted late. */
  async function releaseDue() {
    const t = now()
    const tooLate = new Date(Date.now() - graceMs).toISOString()
    const missed = await db.all("SELECT id FROM publish_jobs WHERE status = 'scheduled' AND scheduled_for < ?", [tooLate])
    for (const m of missed) {
      const r = await db.run("UPDATE publish_jobs SET status = 'failed', finished_at = ?, error = ? WHERE id = ? AND status = 'scheduled'",
        [t, JSON.stringify({ message: 'This post missed its scheduled time and was not published.', hint: `The app was not running within ${Math.round(graceMs / 60000)} minutes of the due time. Use Retry to publish it now, or recreate it.` }), m.id])
      if (r.changes) console.warn(`Publisher: scheduled job ${m.id} missed its time`)
    }
    await db.run("UPDATE publish_jobs SET status = 'queued' WHERE status = 'scheduled' AND scheduled_for <= ?", [t])
  }

  // ---------- worker ----------
  async function finish(id, fields) {
    const cols = Object.keys(fields)
    await db.run(`UPDATE publish_jobs SET ${cols.map((c) => `${c} = ?`).join(', ')}, finished_at = ? WHERE id = ?`, [...cols.map((c) => fields[c]), now(), id])
  }

  async function processJob(job) {
    const steps = []
    const created = [] // unpublished photos created by this job (cleaned up on failure)
    const cards = parse(job.cards, [])
    const token = await meta.getPageToken(job.page_id)
    if (!token) return finish(job.id, { status: 'failed', error: JSON.stringify({ message: 'This Page is no longer enabled or connected.', hint: 'Enable the Page / reconnect Facebook, then retry.' }), steps: JSON.stringify(steps) })

    const call = async (label, method, path, params = {}) => {
      const step = { label, method, path, params: redactParams(params) }
      steps.push(step)
      try { step.response = await meta.graph(path, { token, method, params }); step.ok = true; return step.response } catch (e) { step.ok = false; step.error = errInfo(e); throw e }
    }
    const live = job.visibility === 'published' ? 'true' : 'false'
    let postId = null
    try {
      let post
      if (job.format === 'link_carousel') {
        const children = cards.map((c) => {
          const child = { link: c.link, picture: media.publicUrl(c.storageKey, 3600) }
          if (c.headline) child.name = c.headline.slice(0, 200)
          if (c.description) child.description = c.description.slice(0, 200)
          return child
        })
        const params = { link: cards[0].link, child_attachments: JSON.stringify(children), multi_share_end_card: 'false', published: live }
        if (job.caption) params.message = job.caption
        post = await call('Create post with child_attachments', 'POST', `/${job.page_id}/feed`, params)
      } else {
        const params = { message: job.caption, published: live }
        for (let i = 0; i < cards.length; i++) {
          const url = media.publicUrl(cards[i].storageKey, 3600)
          let ph
          for (let attempt = 1; ; attempt++) {
            try { ph = await call(`Upload photo ${i + 1} unpublished${attempt > 1 ? ` (try ${attempt})` : ''}`, 'POST', `/${job.page_id}/photos`, { url, published: 'false' }); break } catch (e) {
              if (attempt >= 3 || !transient(e)) throw e
              await new Promise((r) => setTimeout(r, 400 * attempt))
            }
          }
          if (!ph?.id) throw Object.assign(new Error('Facebook did not return a photo id.'), { detail: { message: 'Facebook did not return a photo id.', httpStatus: 200 } })
          created.push(String(ph.id))
          params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: ph.id })
        }
        post = await call('Create post with attached_media', 'POST', `/${job.page_id}/feed`, params)
      }
      postId = post?.id ?? post?.post_id
      if (!postId) throw Object.assign(new Error('Facebook accepted the request but returned no post id.'), { detail: { message: 'Facebook accepted the request but returned no post id.' }, unknown: true })
      // Record the id immediately so even a crash right now leaves evidence of the post.
      await db.run('UPDATE publish_jobs SET fb_post_id = ? WHERE id = ?', [String(postId), job.id])
      let permalink = null
      try {
        const rb = await meta.graph(`/${postId}`, { token, params: { fields: 'id,is_published,permalink_url' } })
        permalink = rb?.permalink_url ?? null
        steps.push({ label: 'Read back post', ok: true, response: { id: rb?.id, is_published: rb?.is_published } })
      } catch (e) { steps.push({ label: 'Read back post', ok: false, error: errInfo(e) }) } // best effort: the post exists either way
      await finish(job.id, { status: 'succeeded', permalink: permalink ? redact(permalink) : null, steps: JSON.stringify(steps), error: null })
      await releaseKeys(jobKeys(job))
    } catch (e) {
      // Photos uploaded for a post that was never created are harmless but clutter the Page's media: remove them (best effort).
      if (!postId) for (const id of created.reverse()) { try { await meta.graph(`/${id}`, { token, method: 'DELETE' }) } catch { /* orphan stays; unpublished */ } }
      const lastStep = steps[steps.length - 1]
      const atFinalCall = lastStep?.label?.startsWith('Create post with')
      const unknown = !postId && atFinalCall && (e.unknown === true || outcomeUnknown(e))
      const info = errInfo(e)
      if (unknown) info.hint = 'Facebook did not give a definite answer, so the post may or may not exist. Check your Page (Publishing Tools) before retrying.'
      if (postId) info.hint = 'The post was created, but a later step failed. Check your Page; do not publish again.'
      await finish(job.id, { status: postId ? 'succeeded' : unknown ? 'unknown' : 'failed', error: JSON.stringify(info), steps: JSON.stringify(steps) })
    }
  }

  async function tick() {
    if (stopped || current) return
    await releaseDue()
    const next = await db.get("SELECT id FROM publish_jobs WHERE status = 'queued' ORDER BY created_at LIMIT 1")
    if (!next) return
    // Atomic claim: only one worker (this process, or another instance) wins the UPDATE.
    const claim = await db.run("UPDATE publish_jobs SET status = 'running', started_at = ?, attempts = attempts + 1 WHERE id = ? AND status = 'queued'", [now(), next.id])
    if (claim.changes !== 1) return
    const job = await db.get('SELECT * FROM publish_jobs WHERE id = ?', [next.id])
    current = processJob(job).catch(async (e) => {
      console.error(`Publish job ${job.id} crashed: ${e.message}`)
      await finish(job.id, { status: 'unknown', error: JSON.stringify({ message: 'Internal error while publishing.', hint: 'Check your Page before retrying.' }) }).catch(() => {})
    }).finally(() => { current = null })
  }

  /** Jobs left `running` by a crash/redeploy cannot be resumed safely: we don't know whether Facebook created the post. */
  async function recover() {
    const r = await db.run("UPDATE publish_jobs SET status = 'unknown', finished_at = ?, error = ? WHERE status = 'running'",
      [now(), JSON.stringify({ message: 'The server restarted while this job was running.', hint: 'Facebook may already have published it. Check your Page (Publishing Tools) before retrying.' })])
    if (r.changes) console.warn(`Publisher: marked ${r.changes} interrupted job(s) as unknown`)
  }

  async function start() {
    await recover()
    const loop = () => { tick().catch((e) => console.error(`Publisher tick failed: ${e.message}`)) }
    timer = setInterval(loop, pollMs); timer.unref?.()
    loop()
  }
  /** Stop picking up jobs and wait (bounded) for the in-flight one. */
  async function stop(waitMs = 8000) {
    stopped = true
    if (timer) clearInterval(timer)
    if (current) await Promise.race([current, new Promise((r) => setTimeout(r, waitMs))])
  }

  // ---------- HTTP ----------
  /** parts = ['api','publish', ...] */
  async function handle(req, res, parts, url) {
    const m = req.method
    if (parts.length === 2 && m === 'POST') {
      const body = JSON.parse((await readBody(req, 16 * 1024)).toString() || 'null')
      return json(res, 201, await enqueue(body)), true
    }
    if (parts[2] === 'jobs') {
      const id = parts[3]
      if (!id && m === 'GET') return json(res, 200, { formats: FORMATS, counts: await counts(), jobs: await list(Number(url.searchParams.get('limit') ?? 100) || 100) }), true
      if (id && !/^[0-9a-f-]{36}$/.test(id)) throw httpError(400, 'Invalid id')
      if (id && !parts[4] && m === 'GET') {
        const r = await db.get('SELECT * FROM publish_jobs WHERE id = ?', [id])
        if (!r) throw httpError(404, 'Job not found')
        return json(res, 200, summary(r, true)), true
      }
      if (id && parts[4] === 'cancel' && m === 'POST') return json(res, 200, await cancel(id)), true
      if (id && parts[4] === 'retry' && m === 'POST') {
        const body = JSON.parse((await readBody(req, 4 * 1024)).toString() || '{}')
        return json(res, 201, await retry(id, body)), true
      }
    }
    return false
  }

  return { handle, start, stop, tick, enqueue }
}
