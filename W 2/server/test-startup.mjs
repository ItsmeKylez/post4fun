// Railway-style startup smoke test: PORT binding, health check, auth gate, fail-closed guards, SIGTERM. Uses SQLite + DB media
// ONLY because no Postgres/bucket exists in CI; it does NOT prove the Postgres or S3 paths.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import net from 'node:net'

const entry = join(dirname(fileURLToPath(import.meta.url)), 'index.mjs')
let pass = 0, fail = 0
const ok = (c, n) => { c ? (pass++, console.log('ok  ', n)) : (fail++, console.log('FAIL', n)) }
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)) }) })
const run = (env) => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-start-'))
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', entry], { env: { PATH: process.env.PATH, DATA_DIR: dir, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''; child.stdout.on('data', (d) => (out += d)); child.stderr.on('data', (d) => (out += d))
  const exited = new Promise((r) => child.on('exit', (code, sig) => r({ code, sig })))
  return { child, exited, dir, log: () => out }
}
const waitFor = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true } catch {} await new Promise((r) => setTimeout(r, 100)) } return false }

const hosted = { ALLOW_SQLITE_IN_PRODUCTION: 'true', ALLOW_DB_MEDIA: 'true', APP_PASSWORD: 'correct-horse-battery' }

// 1. Guards (each must exit non-zero quickly and name the cause)
for (const [name, env, re] of [
  ['hosted without APP_PASSWORD refused', { PORT: String(await freePort()), ALLOW_SQLITE_IN_PRODUCTION: 'true', ALLOW_DB_MEDIA: 'true' }, /APP_PASSWORD/],
  ['hosted without DATABASE_URL refused', { PORT: String(await freePort()), APP_PASSWORD: hosted.APP_PASSWORD, ALLOW_DB_MEDIA: 'true' }, /DATABASE_URL/],
  ['hosted without bucket refused', { PORT: String(await freePort()), APP_PASSWORD: hosted.APP_PASSWORD, ALLOW_SQLITE_IN_PRODUCTION: 'true' }, /S3_/],
  ['partial Meta config refused', { PORT: String(await freePort()), ...hosted, META_APP_ID: '123' }, /META|Meta/],
]) {
  const r = run(env); const { code } = await r.exited
  ok(code !== 0 && re.test(r.log()), name); rmSync(r.dir, { recursive: true, force: true })
}

// 2. Healthy hosted start
const port = await freePort()
const r = run({ PORT: String(port), ...hosted })
const up = await waitFor(async () => (await fetch(`http://127.0.0.1:${port}/api/health`)).status === 200)
ok(up, 'listens on $PORT and /api/health returns 200 without a session')
ok(/0\.0\.0\.0/.test(r.log()), 'binds 0.0.0.0 when PORT is provided')
const h = await (await fetch(`http://127.0.0.1:${port}/api/health`, { headers: { host: 'healthcheck.railway.app' } })).json().catch(() => null)
ok(h?.ok === true, 'health check works with Railway healthcheck Host header')
ok((await fetch(`http://127.0.0.1:${port}/api/drafts`)).status === 401, 'data route requires login (401)')
ok((await fetch(`http://127.0.0.1:${port}/api/meta/status`)).status === 401, 'meta route requires login (401)')
ok(!/correct-horse/.test(r.log()), 'password not written to log')
r.child.kill('SIGTERM')
const ex = await Promise.race([r.exited, new Promise((x) => setTimeout(() => x(null), 5000))])
ok(ex && ex.code === 0, 'SIGTERM -> graceful exit code 0')
rmSync(r.dir, { recursive: true, force: true })
console.log(`\n${pass} startup checks passed${fail ? `, ${fail} FAILED` : ''}`)
process.exit(fail ? 1 : 0)
