# Deploying to Railway

Railway behaviour below comes from Railway's docs as read on 2026-12-02 (healthchecks, storage buckets, PostgreSQL pages); items marked (UNVERIFIED) were not confirmed there and nothing has been deployed yet.

## One-time setup
1. Repo root must contain package.json (not a subfolder), or set the service Root Directory to the subfolder.
2. Service Settings:
   - Build command: `npm run build`
   - Start command: `npm start`
   (Railway's config-as-code files are deprecated for new setups; use the dashboard.)
3. Add a **PostgreSQL** database to the project (Railway dashboard). A volume is no longer needed for drafts.
4. Variables:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` (Railway docs: the Postgres service exposes `DATABASE_URL` and `PG*`; the database is private by
     default; `DATABASE_PUBLIC_URL` exists only if Public Access is enabled). Docs do not say whether SSL is required — leave `DATABASE_SSL=false` for the private URL;
     try `true` for the public URL.
   - `APP_PASSWORD=<long random, min 12 chars>`   (REQUIRED: the server refuses to start publicly without it)
   - `APP_USERNAME=<optional, default "admin">`
4b. Meta (optional until Milestone 5 is used): `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI=https://<domain>/api/meta/callback`,
   `TOKEN_ENCRYPTION_KEY` (base64 of 32 random bytes). All four are needed; a partial set stops the server from starting. Do not rotate
   `TOKEN_ENCRYPTION_KEY` casually: stored Meta tokens become unreadable and you must reconnect.
5. Networking -> generate a public domain. Use HTTPS only (the password is sent at login; the session cookie is marked Secure when `X-Forwarded-Proto` is https — UNVERIFIED that Railway sets it; set `COOKIE_SECURE=true` to force).
6. Healthcheck path: `/api/health` (unauthenticated; 200 {"ok":true}, or 503 if the database is unreachable).
7. Add a **Bucket** to the project (+ New → Bucket) and give the app service its credentials as variables
   as references to the bucket's variables (Railway docs name them `ENDPOINT`, `BUCKET`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `REGION`):
   `S3_ENDPOINT=${{<Bucket>.ENDPOINT}}`, `S3_BUCKET=${{<Bucket>.BUCKET}}` (use BUCKET, not RAILWAY_BUCKET_NAME),
   `S3_ACCESS_KEY_ID=${{<Bucket>.ACCESS_KEY_ID}}`, `S3_SECRET_ACCESS_KEY=${{<Bucket>.SECRET_ACCESS_KEY}}`, `S3_REGION=${{<Bucket>.REGION}}` (e.g. `auto`).
   Buckets default to virtual-hosted-style URLs, so set `S3_FORCE_PATH_STYLE=false`; older buckets may need path-style — the Credentials tab says which.
   (`<Bucket>` = your bucket's name in the project; if a reference resolves empty, create the bucket before the service or re-add the variable.) The server refuses to start without them.
   Check the deploy log for `Object storage reachable`.
8. BEFORE FIRST DEPLOY: run `npm install pg` locally, commit package.json + package-lock.json, then `npm ci && npm run build && npm run check:deploy`.
8b. Variable check: `railway run npm run check:env`. Full ordered checklist: docs/FIRST_DEPLOY_CHECKLIST.md.
9. Migrations run automatically at startup; the deploy log shows `Applied migration N`.

## How it behaves
- One process serves the built site (dist/), the API, and enforces session login on every /api route except /api/health and the login endpoints. After a deploy, open the site and sign in with `APP_USERNAME` / `APP_PASSWORD`.
- PORT: Railway's healthcheck docs say it injects `PORT` and health checks use it; the server listens on 0.0.0.0:$PORT when PORT is set
  (if you ever see "service unavailable", set `PORT` manually). Without PORT it listens on 127.0.0.1:8787 and needs no password.
- Healthcheck: Railway requests come from host `healthcheck.railway.app`, any 2xx passes, default timeout 300 s. `/api/health` does no host filtering, so this is compatible.
  Set the Healthcheck Path to `/api/health` in service settings.
- Postgres means the app and a future worker service can share one database. Server handles SIGTERM gracefully.

## Publishing worker (Milestone 8)
- Runs in the same process as the web server (log line `Publishing worker started`). Jobs are rows in PostgreSQL (`publish_jobs`), so a redeploy
  never loses queued work. A job caught mid-flight by a redeploy/crash is marked `unknown` (not re-run) so a post is never duplicated silently.
- Railway sends SIGTERM on redeploy; the worker stops taking jobs and waits up to 8 s for the one in flight (the shutdown hard limit is 10 s).
- Facebook must be able to download photos: the bucket needs `S3_*` set; presigned URLs are valid for 1 hour.
- Scheduling is app-side: the service must be running at the due time (Railway keeps it running; a redeploy takes seconds and is covered by the grace period). A job overdue by more than `SCHEDULE_GRACE_MINUTES` is marked missed, not posted late.
- Keep ONE app replica until multi-instance claiming is tested on real Postgres.

## Limits / risks
- Single shared account, no user accounts. Login throttling is in-memory and per instance. If the browser reports 'Cross-origin request rejected' on a custom domain, add the site URL to `ALLOWED_ORIGINS` (Origin-vs-Host behavior behind Railway's proxy is UNVERIFIED).
- Images live in the private bucket; the app proxies them to the signed-in browser. Railway Buckets are private (no public URLs), so
  external services such as Meta will receive presigned URLs (`publicUrl()`), which expire (default 1 hour).
- Orphan objects can remain if a delete fails; there is no sweeper yet.
- Back up the Postgres database before relying on drafts. This path has NOT been tested against a real Postgres yet.
- Meta tokens / App Secret, when added later, must be Railway variables only. Never commit them.
- Nothing publishes to Facebook yet.
