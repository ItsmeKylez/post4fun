// Minimal S3-compatible object storage client (AWS Signature V4) using only node:crypto and fetch. No npm dependencies.
// Works with any S3-API endpoint (Cloudflare R2, AWS S3, MinIO, ...). Not verified against a live bucket yet:
// the signer IS checked against AWS's published SigV4 test vectors (see server/test-s3.mjs).
import { createHash, createHmac } from 'node:crypto'

const sha256hex = (d) => createHash('sha256').update(d).digest('hex')
const hmac = (key, data) => createHmac('sha256', key).update(data).digest()
// RFC 3986 encoding as required by SigV4.
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
const EMPTY_SHA = sha256hex('')

function canonicalQuery(url) {
  return [...url.searchParams.entries()]
    .map(([k, v]) => [enc(k), enc(v)])
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&')
}

function signingKey(secret, dateStamp, region) {
  return hmac(hmac(hmac(hmac('AWS4' + secret, dateStamp), region), 's3'), 'aws4_request')
}

const stamp = (now) => now.toISOString().replace(/[:-]|\.\d{3}/g, '')

/** Returns the headers to send (everything except Host, which fetch derives from the URL). */
export function signRequest({ method, url, headers = {}, payloadHash, creds, now = new Date() }) {
  const amzDate = stamp(now)
  const dateStamp = amzDate.slice(0, 8)
  const all = { host: url.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate }
  for (const [k, v] of Object.entries(headers)) all[k.toLowerCase()] = v
  const names = Object.keys(all).sort()
  const canonicalHeaders = names.map((k) => `${k}:${String(all[k]).trim().replace(/\s+/g, ' ')}\n`).join('')
  const signedHeaders = names.join(';')
  const canonicalRequest = [method, url.pathname, canonicalQuery(url), canonicalHeaders, signedHeaders, payloadHash].join('\n')
  const scope = `${dateStamp}/${creds.region}/s3/aws4_request`
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonicalRequest)].join('\n')
  const signature = createHmac('sha256', signingKey(creds.secretAccessKey, dateStamp, creds.region)).update(toSign).digest('hex')
  const out = { ...all }
  delete out.host
  out.authorization = `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
  return out
}

/** Query-string presigned URL (default GET). The returned URL grants access until it expires. */
export function presignUrl({ method = 'GET', url, creds, expiresSec, now = new Date() }) {
  const amzDate = stamp(now)
  const dateStamp = amzDate.slice(0, 8)
  const scope = `${dateStamp}/${creds.region}/s3/aws4_request`
  const u = new URL(url)
  u.searchParams.set('X-Amz-Algorithm', 'AWS4-HMAC-SHA256')
  u.searchParams.set('X-Amz-Credential', `${creds.accessKeyId}/${scope}`)
  u.searchParams.set('X-Amz-Date', amzDate)
  u.searchParams.set('X-Amz-Expires', String(expiresSec))
  u.searchParams.set('X-Amz-SignedHeaders', 'host')
  const canonicalRequest = [method, u.pathname, canonicalQuery(u), `host:${u.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n')
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonicalRequest)].join('\n')
  const signature = createHmac('sha256', signingKey(creds.secretAccessKey, dateStamp, creds.region)).update(toSign).digest('hex')
  u.searchParams.set('X-Amz-Signature', signature)
  return u.toString()
}

/** Reads S3_* variables. Returns null when media storage is not configured; throws if only partly configured. */
export function s3ConfigFromEnv(env) {
  const required = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']
  const present = required.filter((k) => env[k])
  if (present.length === 0) return null
  if (present.length !== required.length) {
    throw new Error(`Incomplete S3 configuration. Missing: ${required.filter((k) => !env[k]).join(', ')}`)
  }
  let endpoint
  try { endpoint = new URL(env.S3_ENDPOINT) } catch { throw new Error('S3_ENDPOINT must be a full URL, e.g. https://<account>.r2.cloudflarestorage.com') }
  return {
    endpoint,
    bucket: env.S3_BUCKET,
    region: env.S3_REGION || 'us-east-1', // Cloudflare R2 accepts "auto"
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    pathStyle: env.S3_FORCE_PATH_STYLE !== 'false',
    publicBaseUrl: (env.S3_PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
  }
}

export function createS3(cfg) {
  const creds = { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey, region: cfg.region }
  const encKey = (key) => key.split('/').map(enc).join('/')
  const objectUrl = (key) => {
    const base = cfg.endpoint
    if (cfg.pathStyle) return new URL(`${base.origin}/${enc(cfg.bucket)}/${encKey(key)}`)
    return new URL(`${base.protocol}//${cfg.bucket}.${base.host}/${encKey(key)}`)
  }
  const bucketUrl = () => (cfg.pathStyle ? new URL(`${cfg.endpoint.origin}/${enc(cfg.bucket)}`) : new URL(`${cfg.endpoint.protocol}//${cfg.bucket}.${cfg.endpoint.host}/`))

  async function call(method, url, { body, contentType } = {}) {
    const payloadHash = body ? sha256hex(body) : EMPTY_SHA
    const headers = signRequest({ method, url, headers: contentType ? { 'content-type': contentType } : {}, payloadHash, creds })
    let res
    try { res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(30_000) }) } catch (e) {
      throw new Error(`Object storage unreachable (${e.cause?.code ?? e.message})`)
    }
    return res
  }
  const fail = async (what, res) => {
    const text = (await res.text().catch(() => '')).slice(0, 200).replace(/\s+/g, ' ')
    return new Error(`Object storage ${what} failed (${res.status})${text ? `: ${text}` : ''}`)
  }

  return {
    async putObject(key, body, contentType) {
      const res = await call('PUT', objectUrl(key), { body, contentType })
      if (!res.ok) throw await fail('upload', res)
    },
    /** Returns { body: Buffer, contentType } or null when the object does not exist. */
    async getObject(key) {
      const res = await call('GET', objectUrl(key))
      if (res.status === 404) return null
      if (!res.ok) throw await fail('download', res)
      return { body: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get('content-type') ?? 'application/octet-stream' }
    },
    async deleteObject(key) {
      const res = await call('DELETE', objectUrl(key))
      if (!res.ok && res.status !== 404) throw await fail('delete', res)
    },
    /** Startup sanity check: can we reach the bucket with these credentials? */
    async check() {
      const res = await call('HEAD', bucketUrl())
      if (!res.ok) throw new Error(`Object storage bucket check failed (${res.status}). Check S3_ENDPOINT, S3_BUCKET and credentials.`)
    },
    /** A URL an external service (e.g. Meta) could fetch: S3_PUBLIC_BASE_URL/<key> if set, else a time-limited presigned URL. */
    publicUrl(key, expiresSec = 3600) {
      if (cfg.publicBaseUrl) return `${cfg.publicBaseUrl}/${encKey(key)}`
      return presignUrl({ url: objectUrl(key), creds, expiresSec })
    },
  }
}
