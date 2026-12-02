// Database adapter with one async interface over two drivers:
//   - PostgreSQL when DATABASE_URL is set (production / Railway). Needs the `pg` package (loaded dynamically).
//   - node:sqlite otherwise (local development only). Needs Node >= 22.5.
// SQL is written once with `?` placeholders; the Postgres driver converts them to $1, $2, ...
// Column aliases that need camelCase must be double-quoted (works in both dialects).
import { resolve } from 'node:path'

// Versioned migrations. Each id is applied once and recorded in schema_migrations.
const MIGRATIONS = [
  {
    id: 1,
    name: 'drafts, images, cards',
    sqlite: `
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
        PRIMARY KEY (draft_id, id));`,
    pg: `
      CREATE TABLE IF NOT EXISTS drafts (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'photo-carousel', caption TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS images (
        id TEXT PRIMARY KEY, draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
        mime TEXT NOT NULL, data BYTEA NOT NULL);
      CREATE TABLE IF NOT EXISTS cards (
        id TEXT NOT NULL, draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
        position INTEGER NOT NULL, headline TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
        link TEXT NOT NULL DEFAULT '', image_id TEXT REFERENCES images(id) ON DELETE SET NULL,
        PRIMARY KEY (draft_id, id));`,
  },
  {
    id: 2,
    name: 'sessions',
    // Only the SHA-256 hash of the session token is stored.
    sqlite: `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);`,
    pg: `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);`,
  },
  {
    id: 3,
    name: 'images.storage_key (object storage)',
    // storage_key set => bytes live in the S3-compatible bucket and `data` is an empty placeholder
    // (kept NOT NULL because SQLite cannot drop NOT NULL without a table rebuild that would trigger FK cascades).
    sqlite: `ALTER TABLE images ADD COLUMN storage_key TEXT;`,
    pg: `ALTER TABLE images ADD COLUMN IF NOT EXISTS storage_key TEXT;`,
  },
  {
    id: 4,
    name: 'meta connection, pages, oauth state',
    // Tokens are stored AES-256-GCM encrypted (see meta.mjs); oauth state only as a SHA-256 hash.
    sqlite: `
      CREATE TABLE IF NOT EXISTS meta_connections (
        id TEXT PRIMARY KEY, fb_user_id TEXT NOT NULL, fb_user_name TEXT NOT NULL DEFAULT '',
        user_token_enc TEXT NOT NULL, token_expires_at TEXT NOT NULL DEFAULT '',
        granted TEXT NOT NULL DEFAULT '[]', declined TEXT NOT NULL DEFAULT '[]', connected_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS meta_pages (
        page_id TEXT PRIMARY KEY, connection_id TEXT NOT NULL REFERENCES meta_connections(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', tasks TEXT NOT NULL DEFAULT '[]',
        page_token_enc TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS meta_oauth_states (state_hash TEXT PRIMARY KEY, expires_at TEXT NOT NULL);`,
    pg: `
      CREATE TABLE IF NOT EXISTS meta_connections (
        id TEXT PRIMARY KEY, fb_user_id TEXT NOT NULL, fb_user_name TEXT NOT NULL DEFAULT '',
        user_token_enc TEXT NOT NULL, token_expires_at TEXT NOT NULL DEFAULT '',
        granted TEXT NOT NULL DEFAULT '[]', declined TEXT NOT NULL DEFAULT '[]', connected_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS meta_pages (
        page_id TEXT PRIMARY KEY, connection_id TEXT NOT NULL REFERENCES meta_connections(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', tasks TEXT NOT NULL DEFAULT '[]',
        page_token_enc TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS meta_oauth_states (state_hash TEXT PRIMARY KEY, expires_at TEXT NOT NULL);`,
  },
  {
    id: 5,
    name: 'meta format lab results',
    // One row per Format Lab run; `result` is JSON (redacted: no tokens, no signed URLs).
    sqlite: `CREATE TABLE IF NOT EXISTS meta_format_tests (
      id TEXT PRIMARY KEY, created_at TEXT NOT NULL, page_id TEXT NOT NULL, test TEXT NOT NULL, mode TEXT NOT NULL,
      ok INTEGER NOT NULL, result TEXT NOT NULL);`,
    pg: `CREATE TABLE IF NOT EXISTS meta_format_tests (
      id TEXT PRIMARY KEY, created_at TEXT NOT NULL, page_id TEXT NOT NULL, test TEXT NOT NULL, mode TEXT NOT NULL,
      ok INTEGER NOT NULL, result TEXT NOT NULL);`,
  },
  {
    id: 6,
    name: 'publish jobs (publishing queue + history)',
    // One row per publish attempt. `cards` is a JSON snapshot taken at enqueue time (headline/description/link/storageKey) so history and
    // retries do not depend on later draft edits. draft_id has NO foreign key on purpose: history must survive draft deletion.
    sqlite: `CREATE TABLE IF NOT EXISTS publish_jobs (
      id TEXT PRIMARY KEY, draft_id TEXT NOT NULL, page_id TEXT NOT NULL, page_name TEXT NOT NULL DEFAULT '',
      format TEXT NOT NULL, visibility TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '', cards TEXT NOT NULL,
      status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, fb_post_id TEXT, permalink TEXT, error TEXT, steps TEXT,
      retry_of TEXT, created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT);
      CREATE INDEX IF NOT EXISTS publish_jobs_status_idx ON publish_jobs (status, created_at);
      CREATE INDEX IF NOT EXISTS publish_jobs_created_idx ON publish_jobs (created_at);`,
    pg: `CREATE TABLE IF NOT EXISTS publish_jobs (
      id TEXT PRIMARY KEY, draft_id TEXT NOT NULL, page_id TEXT NOT NULL, page_name TEXT NOT NULL DEFAULT '',
      format TEXT NOT NULL, visibility TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '', cards TEXT NOT NULL,
      status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, fb_post_id TEXT, permalink TEXT, error TEXT, steps TEXT,
      retry_of TEXT, created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT);
      CREATE INDEX IF NOT EXISTS publish_jobs_status_idx ON publish_jobs (status, created_at);
      CREATE INDEX IF NOT EXISTS publish_jobs_created_idx ON publish_jobs (created_at);`,
  },
  {
    id: 7,
    name: 'publish_jobs.scheduled_for (app-side scheduling)',
    // UTC ISO-8601 (toISOString) so plain string comparison orders correctly in both databases.
    sqlite: `ALTER TABLE publish_jobs ADD COLUMN scheduled_for TEXT;
      CREATE INDEX IF NOT EXISTS publish_jobs_due_idx ON publish_jobs (status, scheduled_for);`,
    pg: `ALTER TABLE publish_jobs ADD COLUMN IF NOT EXISTS scheduled_for TEXT;
      CREATE INDEX IF NOT EXISTS publish_jobs_due_idx ON publish_jobs (status, scheduled_for);`,
  },
]

async function migrate(db, dialect) {
  await db.run('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)')
  const done = new Set((await db.all('SELECT id FROM schema_migrations')).map((r) => Number(r.id)))
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue
    await db.tx(async (t) => {
      // Postgres executes multi-statement strings in one simple-query call; SQLite uses exec().
      await t.exec(m[dialect])
      await t.run('INSERT INTO schema_migrations (id, name, applied_at) VALUES (?,?,?)', [m.id, m.name, new Date().toISOString()])
    })
    console.log(`Applied migration ${m.id}: ${m.name}`)
  }
}

async function openSqlite({ dataDir, dbFile }) {
  const { DatabaseSync } = await import('node:sqlite')
  const sqlite = new DatabaseSync(resolve(dataDir, dbFile))
  sqlite.exec('PRAGMA foreign_keys = ON;')
  // The driver is synchronous, but callers await between statements. Serialize everything so a
  // transaction can never have another request's statements interleaved into it.
  const raw = {
    all: async (sql, p = []) => sqlite.prepare(sql).all(...p),
    get: async (sql, p = []) => sqlite.prepare(sql).get(...p),
    run: async (sql, p = []) => ({ changes: Number(sqlite.prepare(sql).run(...p).changes) }),
    exec: async (sql) => { sqlite.exec(sql) },
  }
  let chain = Promise.resolve()
  const enqueue = (fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p }
  const db = {
    dialect: 'sqlite',
    all: (s, p) => enqueue(() => raw.all(s, p)),
    get: (s, p) => enqueue(() => raw.get(s, p)),
    run: (s, p) => enqueue(() => raw.run(s, p)),
    exec: (s) => enqueue(() => raw.exec(s)),
    tx: (fn) => enqueue(async () => {
      sqlite.exec('BEGIN')
      try { const r = await fn(raw); sqlite.exec('COMMIT'); return r } catch (e) { sqlite.exec('ROLLBACK'); throw e }
    }),
    ping: () => enqueue(() => raw.get('SELECT 1 AS ok')),
    close: async () => { sqlite.close() },
  }
  await migrate(db, 'sqlite')
  return db
}

async function openPostgres({ databaseUrl }) {
  let pg
  try { pg = (await import('pg')).default } catch {
    throw new Error('DATABASE_URL is set but the `pg` package is not installed. Run `npm install pg` and commit package-lock.json.')
  }
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    // Only needed for some public (non-internal) Postgres URLs. Off by default.
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  })
  pool.on('error', (e) => console.error('Postgres pool error:', e.message))
  const toPg = (sql) => { let n = 0; return sql.replace(/\?/g, () => `$${++n}`) }
  const wrap = (q) => ({
    all: async (sql, p = []) => (await q.query(toPg(sql), p)).rows,
    get: async (sql, p = []) => (await q.query(toPg(sql), p)).rows[0],
    run: async (sql, p = []) => ({ changes: (await q.query(toPg(sql), p)).rowCount ?? 0 }),
    exec: async (sql) => { await q.query(sql) },
  })
  const base = wrap(pool)
  const db = {
    dialect: 'pg',
    ...base,
    tx: async (fn) => {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const r = await fn(wrap(client))
        await client.query('COMMIT')
        return r
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {})
        throw e
      } finally { client.release() }
    },
    ping: () => base.get('SELECT 1 AS ok'),
    close: () => pool.end(),
  }
  await db.ping() // fail fast at startup if the database is unreachable
  await migrate(db, 'pg')
  return db
}

export function openDb(opts) {
  return opts.databaseUrl ? openPostgres(opts) : openSqlite(opts)
}
