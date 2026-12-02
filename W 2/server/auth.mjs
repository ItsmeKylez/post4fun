// Session authentication for a single admin account (credentials from APP_USERNAME / APP_PASSWORD env vars).
// - Random 256-bit session token in an HttpOnly, SameSite=Lax cookie; only its SHA-256 hash is stored in the database,
//   so sessions survive redeploys (PostgreSQL) and a database leak does not reveal usable tokens.
// - CSRF: state-changing API requests must carry X-CSRF-Token (HMAC of the session token) AND, when the browser sends
//   an Origin header, it must match this host (or ALLOWED_ORIGINS).
// - Login throttling: in-memory, per client IP and globally (resets on restart; not shared across replicas).
// When APP_PASSWORD is empty (loopback development only) authentication is disabled entirely.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const COOKIE = 'cs_session'
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILS_PER_IP = 5
const MAX_FAILS_GLOBAL = 30

const sha256 = (v) => createHash('sha256').update(v).digest()
const safeEqual = (a, b) => timingSafeEqual(sha256(a), sha256(b))
const csrfFor = (token) => createHmac('sha256', token).update('csrf').digest('base64url')

function parseCookies(header = '') {
  const out = {}
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim()
  }
  return out
}

export function createAuth({ db, username, password, httpError, json, readBody }) {
  const enabled = password.length > 0
  const allowedOrigins = new Set((process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean))
  const fails = new Map() // key -> { count, resetAt }

  const clientIp = (req) => {
    // Behind a reverse proxy the last X-Forwarded-For hop is the one the proxy itself appended.
    // (Whether Railway behaves this way is UNVERIFIED; the global limiter below is the backstop.)
    const xff = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    return xff.length ? xff[xff.length - 1] : (req.socket.remoteAddress ?? 'unknown')
  }
  const bucket = (key) => {
    const t = Date.now(); const b = fails.get(key)
    if (!b || b.resetAt <= t) { const nb = { count: 0, resetAt: t + WINDOW_MS }; fails.set(key, nb); return nb }
    return b
  }
  const throttled = (ip) => bucket(`ip:${ip}`).count >= MAX_FAILS_PER_IP || bucket('global').count >= MAX_FAILS_GLOBAL
  const recordFail = (ip) => { bucket(`ip:${ip}`).count++; bucket('global').count++ }

  const isSecure = (req) => process.env.COOKIE_SECURE === 'true' || req.headers['x-forwarded-proto'] === 'https'
  const cookieHeader = (req, token, maxAgeSec) =>
    `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${isSecure(req) ? '; Secure' : ''}`

  function originOk(req) {
    const origin = req.headers.origin
    if (!origin) return true // non-browser clients and same-origin GET-style requests
    if (allowedOrigins.has(origin)) return true
    try { return new URL(origin).host === (req.headers['x-forwarded-host'] ?? req.headers.host) } catch { return false }
  }

  async function authenticate(req) {
    if (!enabled) return { disabled: true, token: '' }
    const token = parseCookies(req.headers.cookie)[COOKIE]
    if (!token || token.length > 100) return null
    const row = await db.get('SELECT expires_at AS "expiresAt" FROM sessions WHERE id = ?', [sha256(token).toString('hex')])
    if (!row || new Date(row.expiresAt).getTime() <= Date.now()) return null
    return { token }
  }

  /** Throws 403 unless the request is allowed to change state. */
  function checkCsrf(req, session) {
    if (session.disabled) return
    if (!originOk(req)) throw httpError(403, 'Cross-origin request rejected')
    const sent = String(req.headers['x-csrf-token'] ?? '')
    if (!sent || !safeEqual(sent, csrfFor(session.token))) throw httpError(403, 'Missing or invalid CSRF token')
  }

  async function purgeExpired() {
    await db.run('DELETE FROM sessions WHERE expires_at <= ?', [new Date().toISOString()])
  }
  if (enabled) {
    purgeExpired().catch((e) => console.error('Session cleanup failed:', e.message))
    setInterval(() => purgeExpired().catch((e) => console.error('Session cleanup failed:', e.message)), 60 * 60 * 1000).unref()
  }

  /** Handles /api/session, /api/login, /api/logout. Returns true if the request was handled. */
  async function handle(req, res, pathname) {
    const m = req.method
    if (pathname === '/api/session' && m === 'GET') {
      const s = await authenticate(req)
      if (!s) return json(res, 200, { authenticated: false, authDisabled: false, csrfToken: '' }), true
      return json(res, 200, { authenticated: true, authDisabled: Boolean(s.disabled), csrfToken: s.disabled ? '' : csrfFor(s.token) }), true
    }
    if (pathname === '/api/login' && m === 'POST') {
      if (!enabled) throw httpError(400, 'Authentication is disabled in this environment')
      if (!originOk(req)) throw httpError(403, 'Cross-origin request rejected')
      const ip = clientIp(req)
      if (throttled(ip)) {
        res.setHeader('Retry-After', String(Math.ceil(WINDOW_MS / 1000)))
        throw httpError(429, 'Too many failed attempts. Try again later.')
      }
      let body
      try { body = JSON.parse((await readBody(req, 4096)).toString() || 'null') } catch { throw httpError(400, 'Invalid JSON') }
      const u = typeof body?.username === 'string' ? body.username : ''
      const p = typeof body?.password === 'string' ? body.password : ''
      const userOk = safeEqual(u, username) // evaluate both so timing doesn't reveal which was wrong
      const passOk = safeEqual(p, password)
      if (!(userOk && passOk)) {
        recordFail(ip)
        await new Promise((r) => setTimeout(r, 300))
        throw httpError(401, 'Invalid username or password')
      }
      fails.delete(`ip:${ip}`)
      const token = randomBytes(32).toString('base64url')
      const t = Date.now()
      await db.run('INSERT INTO sessions (id, created_at, expires_at) VALUES (?,?,?)',
        [sha256(token).toString('hex'), new Date(t).toISOString(), new Date(t + SESSION_TTL_MS).toISOString()])
      res.setHeader('Set-Cookie', cookieHeader(req, token, SESSION_TTL_MS / 1000))
      return json(res, 200, { authenticated: true, authDisabled: false, csrfToken: csrfFor(token) }), true
    }
    if (pathname === '/api/logout' && m === 'POST') {
      const s = await authenticate(req)
      if (s && !s.disabled) {
        checkCsrf(req, s)
        await db.run('DELETE FROM sessions WHERE id = ?', [sha256(s.token).toString('hex')])
      }
      res.setHeader('Set-Cookie', cookieHeader(req, '', 0))
      return json(res, 200, { authenticated: false, authDisabled: !enabled, csrfToken: '' }), true
    }
    return false
  }

  return { enabled, authenticate, checkCsrf, handle }
}
