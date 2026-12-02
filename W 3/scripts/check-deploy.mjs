// Pre-deploy sanity check (no dependencies). Run: npm run check:deploy
// Catches the mistakes that break a Railway build/start before you push.
import { readFileSync, existsSync } from 'node:fs'

const problems = []
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const lock = existsSync('package-lock.json') ? JSON.parse(readFileSync('package-lock.json', 'utf8')) : null

if (!pkg.dependencies?.pg) problems.push('`pg` is missing from package.json dependencies -> run: npm install pg')
if (!lock) problems.push('package-lock.json is missing -> run: npm install')
else {
  const root = lock.packages?.[''] ?? {}
  const declared = { ...pkg.dependencies, ...pkg.devDependencies }
  for (const name of Object.keys(declared)) {
    if (!lock.packages?.[`node_modules/${name}`]) problems.push(`package-lock.json has no entry for "${name}" -> run: npm install`)
  }
  for (const name of Object.keys(root.dependencies ?? {})) {
    if (!pkg.dependencies?.[name]) problems.push(`lockfile lists "${name}" which package.json no longer has -> run: npm install`)
  }
}
if (!pkg.scripts?.build || !pkg.scripts?.start) problems.push('package.json needs "build" and "start" scripts')
if (!/^>=?\s*22/.test(pkg.engines?.node ?? '')) problems.push('engines.node should require >=22.5.0 (node:sqlite / fetch)')
if (!existsSync('dist/index.html')) console.warn('note: dist/ not found (run `npm run build` to verify the production build)')

// --- Optional: validate the PRODUCTION environment (names/shape only; values are never printed) ---
// Usage: node scripts/check-deploy.mjs --env   (reads process.env; on Railway: `railway run npm run check:env`)
if (process.argv.includes('--env')) {
  const e = process.env
  const need = (n, why) => { if (!e[n]) problems.push(`env ${n} is not set (${why})`) }
  need('DATABASE_URL', 'PostgreSQL; hosted start refuses without it')
  if ((e.APP_PASSWORD ?? '').length < 12) problems.push('env APP_PASSWORD must be at least 12 characters')
  for (const n of ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']) need(n, 'persistent media bucket')
  if (e.ALLOW_SQLITE_IN_PRODUCTION === 'true') problems.push('ALLOW_SQLITE_IN_PRODUCTION=true: SQLite on container disk is NOT durable')
  if (e.ALLOW_DB_MEDIA === 'true') problems.push('ALLOW_DB_MEDIA=true: images in the DB cannot be fetched by Meta')
  const meta = ['META_APP_ID', 'META_APP_SECRET', 'META_REDIRECT_URI', 'TOKEN_ENCRYPTION_KEY']
  const have = meta.filter((n) => e[n])
  if (have.length && have.length < meta.length) problems.push(`Meta config is partial (missing: ${meta.filter((n) => !e[n]).join(', ')})`)
  if (e.META_REDIRECT_URI && !/^https:\/\//.test(e.META_REDIRECT_URI)) problems.push('META_REDIRECT_URI must be https:// in production')
  if (e.TOKEN_ENCRYPTION_KEY && Buffer.from(e.TOKEN_ENCRYPTION_KEY, 'base64').length !== 32) problems.push('TOKEN_ENCRYPTION_KEY must be base64 of exactly 32 bytes')
  if (!have.length) console.warn('note: Meta not configured (OK until you use Connected Pages / Format Lab)')
}

if (problems.length) {
  console.error('Deploy check FAILED:\n - ' + problems.join('\n - '))
  process.exit(1)
}
console.log('Deploy check passed (package.json / lockfile / scripts consistent).')
