// Meta (Facebook) authorization + Page selection. Milestone 5. NO publishing here.
//
// Flow: POST /api/meta/connect -> {url} (browser goes to Facebook) -> Facebook redirects to GET /api/meta/callback?code&state
//       -> we exchange the code for a user token, swap it for a long-lived one, read the user's Pages (/me/accounts)
//       -> tokens are stored ENCRYPTED (AES-256-GCM, key from TOKEN_ENCRYPTION_KEY) in the database. Tokens never reach the browser.
// Everything here is written from Meta's documentation and tested only against a fake Graph server (server/test-meta.mjs).
// It has NOT been run against the real Meta API.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID } from 'node:crypto'

export const REQUIRED_PERMISSIONS = ['pages_show_list', 'pages_manage_posts', 'pages_read_engagement']
const DEFAULT_GRAPH_VERSION = 'v23.0' // UNVERIFIED as "current"; override with META_GRAPH_VERSION
const STATE_TTL_MS = 10 * 60 * 1000
const MAX_PAGES = 500

// ---------- secrets at rest ----------
export function parseEncryptionKey(raw) {
  if (!raw) return null
  const v = raw.trim()
  const key = /^[0-9a-fA-F]{64}$/.test(v) ? Buffer.from(v, 'hex') : Buffer.from(v, 'base64')
  if (key.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes: 64 hex characters or base64 of 32 random bytes (e.g. `openssl rand -base64 32`).')
  return key
}
export function encryptSecret(key, plain) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join(':')
}
export function decryptSecret(key, blob) {
  const [v, iv, tag, ct] = String(blob).split(':')
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unrecognised encrypted value')
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'))
  d.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8')
}

// ---------- configuration ----------
/** Returns null when Meta is not configured (app still runs); throws on partial/invalid configuration. */
export function metaConfigFromEnv(env) {
  const appId = (env.META_APP_ID ?? '').trim()
  const appSecret = (env.META_APP_SECRET ?? '').trim()
  const anyMeta = appId || appSecret || env.META_REDIRECT_URI || env.TOKEN_ENCRYPTION_KEY
  if (!anyMeta) return null
  const missing = []
  if (!appId) missing.push('META_APP_ID')
  if (!appSecret) missing.push('META_APP_SECRET')
  if (!env.TOKEN_ENCRYPTION_KEY) missing.push('TOKEN_ENCRYPTION_KEY')
  let redirectUri = (env.META_REDIRECT_URI ?? '').trim()
  // Railway public domain variable name is UNVERIFIED; META_REDIRECT_URI always wins.
  if (!redirectUri && env.RAILWAY_PUBLIC_DOMAIN) redirectUri = `https://${env.RAILWAY_PUBLIC_DOMAIN}/api/meta/callback`
  if (!redirectUri) missing.push('META_REDIRECT_URI')
  if (missing.length) throw new Error(`Incomplete Meta configuration: missing ${missing.join(', ')}.`)
  try { new URL(redirectUri) } catch { throw new Error('META_REDIRECT_URI is not a valid URL.') }
  const version = (env.META_GRAPH_VERSION ?? DEFAULT_GRAPH_VERSION).trim()
  if (!/^v\d+\.\d+$/.test(version)) throw new Error('META_GRAPH_VERSION must look like v23.0.')
  const scopes = (env.META_SCOPES ?? REQUIRED_PERMISSIONS.join(',')).split(',').map((s) => s.trim()).filter(Boolean)
  return {
    appId, appSecret, redirectUri, version, scopes,
    key: parseEncryptionKey(env.TOKEN_ENCRYPTION_KEY),
    graphBase: (env.META_GRAPH_BASE_URL ?? `https://graph.facebook.com/${version}`).replace(/\/$/, ''),
    dialogBase: (env.META_DIALOG_BASE_URL ?? `https://www.facebook.com/${version}/dialog/oauth`),
  }
}

class MetaError extends Error {
  constructor(message, { code, status, detail } = {}) { super(message); this.code = code; this.status = status; this.detail = detail }
}

const sha256hex = (v) => createHash('sha256').update(v).digest('hex')
const now = () => new Date().toISOString()

export function createMeta({ db, cfg, httpError, json, readBody }) {
  const proof = (token) => createHmac('sha256', cfg.appSecret).update(token).digest('hex')

  /** Graph API call. Never logs URLs (they carry tokens/secrets). Errors carry Meta's message but no secrets.
   *  GET/DELETE send parameters in the query string; POST sends them form-encoded in the body. */
  async function graph(path, { token, params = {}, method = 'GET' } = {}) {
    const u = new URL(cfg.graphBase + path)
    const all = { ...params }
    if (token) { all.access_token = token; all.appsecret_proof = proof(token) }
    const init = { method, signal: AbortSignal.timeout(20_000) }
    if (method === 'POST') {
      init.body = new URLSearchParams(Object.entries(all).map(([k, v]) => [k, String(v)]))
      init.headers = { 'Content-Type': 'application/x-www-form-urlencoded' }
    } else {
      for (const [k, v] of Object.entries(all)) u.searchParams.set(k, String(v))
    }
    let res
    try { res = await fetch(u, init) } catch { throw new MetaError('Could not reach Meta (network error or timeout).') }
    const body = await res.json().catch(() => null)
    if (!res.ok || body?.error) {
      const e = body?.error ?? {}
      const detail = { message: e.message, type: e.type, code: e.code, subcode: e.error_subcode, userMessage: e.error_user_msg, traceId: e.fbtrace_id, httpStatus: res.status }
      throw new MetaError(String(e.message ?? `Meta returned HTTP ${res.status}`).slice(0, 300), { code: e.code, status: res.status, detail })
    }
    return body
  }

  async function fetchPages(userToken) {
    const out = []
    let after
    for (let i = 0; i < 20 && out.length < MAX_PAGES; i++) {
      const r = await graph('/me/accounts', { token: userToken, params: { fields: 'id,name,category,tasks,access_token', limit: 100, ...(after ? { after } : {}) } })
      for (const p of r.data ?? []) if (p?.id && p?.access_token) out.push(p)
      after = r.paging?.cursors?.after
      if (!r.paging?.next || !after) break
    }
    return out
  }

  async function fetchPermissions(userToken) {
    const r = await graph('/me/permissions', { token: userToken })
    const granted = [], declined = []
    for (const p of r.data ?? []) (p.status === 'granted' ? granted : declined).push(p.permission)
    return { granted, declined }
  }

  async function savePages(t, connectionId, pages, enabledBefore) {
    await t.run('DELETE FROM meta_pages WHERE connection_id = ?', [connectionId])
    for (const p of pages) {
      const tasks = Array.isArray(p.tasks) ? p.tasks.filter((x) => typeof x === 'string') : []
      const canPost = tasks.includes('CREATE_CONTENT')
      await t.run(
        'INSERT INTO meta_pages (page_id, connection_id, name, category, tasks, page_token_enc, enabled, updated_at) VALUES (?,?,?,?,?,?,?,?)',
        [String(p.id), connectionId, String(p.name ?? '').slice(0, 200), String(p.category ?? '').slice(0, 100), JSON.stringify(tasks),
          encryptSecret(cfg.key, p.access_token), canPost && enabledBefore.has(String(p.id)) ? 1 : 0, now()],
      )
    }
  }

  // ---------- routes ----------
  async function status() {
    const c = await db.get('SELECT id, fb_user_id AS "fbUserId", fb_user_name AS "fbUserName", granted, declined, token_expires_at AS "tokenExpiresAt", connected_at AS "connectedAt" FROM meta_connections ORDER BY connected_at DESC LIMIT 1')
    if (!c) return { configured: true, connected: false, requiredPermissions: REQUIRED_PERMISSIONS, pages: [] }
    const granted = JSON.parse(c.granted || '[]')
    const rows = await db.all('SELECT page_id AS id, name, category, tasks, enabled FROM meta_pages WHERE connection_id = ? ORDER BY name', [c.id])
    return {
      configured: true, connected: true,
      user: { id: c.fbUserId, name: c.fbUserName },
      grantedPermissions: granted, declinedPermissions: JSON.parse(c.declined || '[]'),
      missingPermissions: REQUIRED_PERMISSIONS.filter((p) => !granted.includes(p)),
      requiredPermissions: REQUIRED_PERMISSIONS,
      tokenExpiresAt: c.tokenExpiresAt || null, connectedAt: c.connectedAt,
      pages: rows.map((r) => {
        const tasks = JSON.parse(r.tasks || '[]')
        return { id: r.id, name: r.name, category: r.category, canCreateContent: tasks.includes('CREATE_CONTENT'), enabled: Number(r.enabled) === 1 }
      }),
    }
  }

  async function startConnect() {
    const state = randomBytes(24).toString('base64url')
    const t = Date.now()
    await db.run('DELETE FROM meta_oauth_states WHERE expires_at <= ?', [new Date(t).toISOString()])
    await db.run('INSERT INTO meta_oauth_states (state_hash, expires_at) VALUES (?,?)', [sha256hex(state), new Date(t + STATE_TTL_MS).toISOString()])
    const u = new URL(cfg.dialogBase)
    u.searchParams.set('client_id', cfg.appId)
    u.searchParams.set('redirect_uri', cfg.redirectUri)
    u.searchParams.set('state', state)
    u.searchParams.set('response_type', 'code')
    u.searchParams.set('scope', cfg.scopes.join(','))
    return { url: u.toString() }
  }

  /** Handles the redirect back from Facebook. Always ends in a redirect to the app with ?meta=<result>. */
  async function callback(res, url) {
    const back = (result, extra = {}) => {
      const q = new URLSearchParams({ meta: result, ...extra })
      res.writeHead(302, { Location: `/pages?${q}`, 'Cache-Control': 'no-store' }); res.end()
    }
    const state = url.searchParams.get('state') ?? ''
    // single-use, unexpired state => CSRF protection for the OAuth round trip
    const used = state ? await db.run('DELETE FROM meta_oauth_states WHERE state_hash = ? AND expires_at > ?', [sha256hex(state), now()]) : { changes: 0 }
    if (used.changes !== 1) return back('error', { reason: 'invalid_state' })
    if (url.searchParams.get('error')) return back('error', { reason: url.searchParams.get('error') === 'access_denied' ? 'denied' : 'meta_error' })
    const code = url.searchParams.get('code')
    if (!code) return back('error', { reason: 'no_code' })
    try {
      const short = await graph('/oauth/access_token', { params: { client_id: cfg.appId, client_secret: cfg.appSecret, redirect_uri: cfg.redirectUri, code } })
      if (!short.access_token) throw new MetaError('Meta did not return an access token.')
      const long = await graph('/oauth/access_token', { params: { grant_type: 'fb_exchange_token', client_id: cfg.appId, client_secret: cfg.appSecret, fb_exchange_token: short.access_token } })
      const userToken = long.access_token ?? short.access_token
      const expiresIn = Number(long.expires_in ?? short.expires_in)
      const me = await graph('/me', { token: userToken, params: { fields: 'id,name' } })
      if (!me.id) throw new MetaError('Meta did not return the user id.')
      const perms = await fetchPermissions(userToken)
      const pages = await fetchPages(userToken)
      await db.tx(async (t) => {
        const prev = await t.all('SELECT p.page_id AS id FROM meta_pages p JOIN meta_connections c ON c.id = p.connection_id WHERE c.fb_user_id = ? AND p.enabled = 1', [String(me.id)])
        const enabledBefore = new Set(prev.map((r) => r.id))
        await t.run('DELETE FROM meta_pages', [])
        await t.run('DELETE FROM meta_connections', []) // one workspace connection: reconnecting replaces it
        const connectionId = randomUUID()
        await t.run(
          'INSERT INTO meta_connections (id, fb_user_id, fb_user_name, user_token_enc, token_expires_at, granted, declined, connected_at) VALUES (?,?,?,?,?,?,?,?)',
          [connectionId, String(me.id), String(me.name ?? '').slice(0, 200), encryptSecret(cfg.key, userToken),
            Number.isFinite(expiresIn) && expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : '',
            JSON.stringify(perms.granted), JSON.stringify(perms.declined), now()],
        )
        await savePages(t, connectionId, pages, enabledBefore)
      })
      return back('connected')
    } catch (e) {
      console.error(`Meta connect failed: ${e.message}${e.code ? ` (code ${e.code})` : ''}`)
      return back('error', { reason: 'exchange_failed' })
    }
  }

  async function refreshPages() {
    const c = await db.get('SELECT id, user_token_enc AS tok FROM meta_connections LIMIT 1')
    if (!c) throw httpError(409, 'Not connected to Meta')
    let pages
    try { pages = await fetchPages(decryptSecret(cfg.key, c.tok)) } catch (e) {
      console.error(`Meta page refresh failed: ${e.message}${e.code ? ` (code ${e.code})` : ''}`)
      throw httpError(502, e.code === 190 ? 'Meta rejected the saved login (expired or revoked). Reconnect to Meta.' : 'Could not refresh Pages from Meta.')
    }
    await db.tx(async (t) => {
      const prev = await t.all('SELECT page_id AS id FROM meta_pages WHERE connection_id = ? AND enabled = 1', [c.id])
      await savePages(t, c.id, pages, new Set(prev.map((r) => r.id)))
    })
  }

  async function setEnabled(pageId, enabled) {
    const p = await db.get('SELECT tasks FROM meta_pages WHERE page_id = ?', [pageId])
    if (!p) throw httpError(404, 'Page not found')
    if (enabled && !JSON.parse(p.tasks || '[]').includes('CREATE_CONTENT')) throw httpError(400, 'Your Facebook account cannot create content on this Page (missing CREATE_CONTENT task).')
    await db.run('UPDATE meta_pages SET enabled = ?, updated_at = ? WHERE page_id = ?', [enabled ? 1 : 0, now(), pageId])
  }

  async function disconnect() {
    const c = await db.get('SELECT fb_user_id AS fb, user_token_enc AS tok FROM meta_connections LIMIT 1')
    await db.tx(async (t) => { await t.run('DELETE FROM meta_pages', []); await t.run('DELETE FROM meta_connections', []) })
    let revoked = false
    if (c) {
      // Best effort: also remove the app's permissions at Meta. Local disconnect has already succeeded either way.
      try {
        const u = new URL(`${cfg.graphBase}/${encodeURIComponent(c.fb)}/permissions`)
        const tok = decryptSecret(cfg.key, c.tok)
        u.searchParams.set('access_token', tok); u.searchParams.set('appsecret_proof', proof(tok))
        const r = await fetch(u, { method: 'DELETE', signal: AbortSignal.timeout(10_000) })
        revoked = r.ok
      } catch { /* ignore */ }
    }
    return { revokedAtMeta: revoked }
  }

  /** Returns true when the request was handled. `parts` = ['api','meta', ...]. */
  async function handle(req, res, url, parts) {
    const m = req.method, sub = parts[2], id = parts[3]
    if (sub === 'status' && m === 'GET') return json(res, 200, await status()), true
    if (sub === 'connect' && m === 'POST') return json(res, 200, await startConnect()), true
    if (sub === 'callback' && m === 'GET') return await callback(res, url), true
    if (sub === 'refresh' && m === 'POST') { await refreshPages(); return json(res, 200, await status()), true }
    if (sub === 'disconnect' && m === 'POST') return json(res, 200, { ...(await disconnect()), ...(await status()) }), true
    if (sub === 'pages' && id && m === 'PUT') {
      if (!/^\d{1,30}$/.test(id)) throw httpError(400, 'Invalid Page id')
      const body = JSON.parse((await readBody(req, 4096)).toString() || 'null')
      if (typeof body?.enabled !== 'boolean') throw httpError(400, '`enabled` must be true or false')
      await setEnabled(id, body.enabled)
      return json(res, 200, await status()), true
    }
    return false
  }

  /** For the future publishing milestone: decrypted Page token, only for enabled Pages. Not exposed over HTTP. */
  async function getPageToken(pageId) {
    const r = await db.get('SELECT page_token_enc AS tok FROM meta_pages WHERE page_id = ? AND enabled = 1', [pageId])
    return r ? decryptSecret(cfg.key, r.tok) : null
  }

  return { handle, status, getPageToken, graph }
}
