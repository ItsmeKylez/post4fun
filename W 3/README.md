# Facebook Carousel Studio — through Milestone 9 (scheduling; publishing; deployment hardening; PostgreSQL, session login, object storage, Meta authorization, Format Lab)

React 19 + Vite 8 + TypeScript + Tailwind CSS 4 + React Router + Lucide + Framer Motion.

## Run
    npm install
    npm run server     # terminal 1: local drafts API on 127.0.0.1:8787 (needs Node >= 22.5)
    npm run dev        # terminal 2: http://localhost:5173 (proxies /api to the server)
    npm run build      # typecheck + production build
    npm run preview

## Production / Railway
`npm run build && npm start` serves the site + API from one process. Any non-loopback bind REQUIRES `APP_PASSWORD`
(session login). See docs/DEPLOY_RAILWAY.md.

## Status (after Milestone 4 + fix pass)
Working locally and tested server-side: drafts, login, S3-compatible media storage, health check.
**Not built yet:** Meta/Facebook authorization, Page selection, publishing, scheduling, workers, post history, video.
Dashboard statistics other than Drafts show "—" (no data). Nothing is ever sent to Facebook.

## Before the first Railway deploy (blocking)
1. `npm install pg` (network needed) and commit `package.json` + `package-lock.json`.
2. `npm ci && npm run build` must pass (the frontend has never been built in the authoring sandbox).
3. `npm run check:deploy` must pass. See docs/DEPLOY_RAILWAY.md.

## Implemented
Layout (collapsible sidebar, mobile drawer, topbar with breadcrumbs, notification + profile placeholders),
Dashboard, Create Post selection, and placeholder pages for photo/video composers, scheduled, published,
connected pages, settings, and a 404.

## Structure
src/components/{layout,dashboard,ui}, src/pages, src/routes, src/lib, src/styles

## Phase 2A (started without a Phase 2 spec — user said "continue")
- Photo Carousel composer at /create/photo-carousel: add 2-10 images, headline/description/link per card,
  reorder, remove, caption, live approximate preview, **Save draft** (?draft=ID), saved-drafts list, delete.
  The Publish button is disabled; nothing is ever sent to Facebook.
  Files: src/components/composer/*, src/pages/PhotoCarouselPage.tsx, src/lib/api.ts.
- Drafts backend: server/index.mjs — plain node:http + built-in node:sqlite (no new npm deps). Data in ./data/studio.db
  (git-ignored, excluded from the ZIP). Binds to 127.0.0.1 only. NO authentication: local single-user use only.
  node:sqlite is EXPERIMENTAL in Node 22 (warning silenced in `npm run server`). Images stored as BLOBs (PNG/JPEG/GIF/WebP, <= 8 MB).
  API: GET/POST /api/drafts, GET/PUT/DELETE /api/drafts/:id, POST /api/drafts/:id/images, GET /api/images/:id.
- Dashboard "Drafts" stat is real when the server runs (else "—"). Other stats remain placeholders.
- Research: docs/META_API_RESEARCH.md; setup + test plan: docs/META_APP_SETUP.md (docs read only, nothing tested live). Format (link carousel vs photo grid) undecided.
- Video Carousel composer: still a placeholder. Meta docs show no multi-video carousel support.

## Milestone 2 — PostgreSQL persistence (code complete, Postgres path UNTESTED)
- `server/db.mjs`: one async interface over PostgreSQL (when `DATABASE_URL` is set) or node:sqlite (local dev fallback).
  Versioned migrations recorded in `schema_migrations`. `server/index.mjs` converted to async DB calls.
- `GET /api/health` now pings the database (503 if unreachable). Graceful shutdown on SIGTERM/SIGINT.
- Hosted (non-loopback) startup now REQUIRES `DATABASE_URL` (or explicit `ALLOW_SQLITE_IN_PRODUCTION=true`).
- `pg` is loaded dynamically and is NOT yet in package.json / package-lock.json (sandbox had no network).
  **You must run `npm install pg` locally and commit package.json + package-lock.json before deploying**, otherwise
  `npm ci` on Railway would fail on an out-of-sync lockfile if added by hand.
- Still NOT done: media outside the database (images are BYTEA rows), OAuth, publishing, scheduling, workers.
- Tested here (SQLite path only): drafts CRUD, image upload (6 concurrent), card save + orphan pruning, link validation,
  migration idempotency, health, SIGTERM, auth + production guards. NOT tested: any real PostgreSQL connection,
  `npm run build` / typecheck (dependencies could not be installed in the sandbox).

## Milestone 3 — Session login (server tested; frontend NOT typechecked/built)
- Replaces HTTP Basic auth. `server/auth.mjs`: `POST /api/login`, `POST /api/logout`, `GET /api/session`.
  Single admin account from `APP_USERNAME` / `APP_PASSWORD`. 7-day sessions stored in the database (`sessions` table,
  migration 2) as SHA-256 hashes, so they survive redeploys on PostgreSQL. Cookie: HttpOnly, SameSite=Lax, Secure over HTTPS.
- CSRF: mutating API calls need `X-CSRF-Token` (HMAC of the session token) and a matching Origin when the browser sends one.
  `ALLOWED_ORIGINS` (comma list) can add origins.
- Login throttling: 5 failures / 15 min per IP, 30 / 15 min globally (in-memory; resets on restart; single instance only).
  Client IP = last `X-Forwarded-For` hop (whether Railway sets it that way is UNVERIFIED).
- The static app shell is public; every data route requires a session. `/api/health` stays public.
- Local dev (loopback, no `APP_PASSWORD`): auth is disabled, as before.
- Frontend: `src/lib/auth.tsx` (AuthProvider), `src/pages/LoginPage.tsx`, 401 handling + CSRF header in `src/lib/api.ts`,
  login gate in `AppRoutes.tsx`, working Sign out in the Topbar. Only syntax-checked: `@types/react` etc. were
  unavailable, so `npm run build` is still unverified.
- Not done: password hashing/rotation, multiple users, 2FA, shared rate-limit store.

## Milestone 4 — Persistent media storage (tested against a fake S3 only; NOT a real bucket)
- `server/s3.mjs`: dependency-free S3-compatible client (AWS Signature V4 via node:crypto + fetch): put/get/delete, bucket check,
  and `publicUrl(key)` — `S3_PUBLIC_BASE_URL/<key>` if set, otherwise a time-limited presigned GET URL (what Meta would fetch).
- Uploads go to the bucket under `images/<draftId>/<imageId>`; the `images` row keeps `storage_key` (migration 3) and an empty
  `data` placeholder. Old rows that hold bytes in the database are still served. No tool yet moves old rows into the bucket.
- Uploads are validated by magic bytes (PNG/JPEG/GIF/WebP), not just the declared Content-Type.
- Saving a draft or deleting one removes the orphaned bucket objects (best effort; a failure is logged and can leave an orphan).
- Images are still delivered to the browser through the authenticated app route (`/api/images/:id`); the bucket stays private.
- Hosted startup now REQUIRES the `S3_*` settings (or `ALLOW_DB_MEDIA=true`, not suitable for Facebook publishing). Partial config is refused.
- Tests: `npm run test:s3` (signer vs. 5 AWS published SigV4 vectors) and `npm run test:media` (16 end-to-end checks against a
  fake S3 that verifies signatures and body hashes). Neither proves compatibility with a specific provider.
- Railway Buckets (per Railway docs read 2026-12-02): S3-compatible, private, virtual-hosted-style URLs, endpoint
  shown in the bucket's Credentials tab (e.g. `https://t3.storageapi.dev`). Use `S3_FORCE_PATH_STYLE=false` with them. Not yet tried against a real Railway bucket.
- Not done: image resizing/aspect validation for Meta, video storage, orphan sweeper, migration of legacy database images.

## Milestone 5 — Meta authorization + Page selection (tested against a FAKE Graph API only)
- `server/meta.mjs`: OAuth login flow (state is single-use, 10 min, stored hashed), code -> long-lived user token, `/me`, `/me/permissions`,
  `/me/accounts` (cursor pagination). Every token call sends `appsecret_proof`. User + Page tokens are stored **AES-256-GCM encrypted**
  (`TOKEN_ENCRYPTION_KEY`) in new tables (migration 4: `meta_connections`, `meta_pages`, `meta_oauth_states`); tokens never go to the browser or the log.
- API (all need a session; changes need CSRF): `GET /api/meta/status`, `POST /api/meta/connect`, `GET /api/meta/callback` (Facebook redirect),
  `POST /api/meta/refresh`, `PUT /api/meta/pages/:id {enabled}`, `POST /api/meta/disconnect` (local delete + best-effort revoke at Meta).
- Only Pages where your account has the `CREATE_CONTENT` task can be enabled. Reconnecting as the same Facebook user keeps enabled Pages.
- UI: Connected pages screen (connect, permissions report, enable/disable Pages, refresh, disconnect). Syntax-checked only; not built/typechecked.
- `npm run test:meta`: 28 checks against a fake Graph server. Not tested: real Meta, real Postgres, the new UI in a browser.
- UNVERIFIED against Meta: Graph version default (v23.0), classic `scope` login vs Facebook Login for Business for this app type,
  Page token lifetime (we store them; whether they expire is not confirmed), `tasks` field behaviour. First real attempt may need adjustments.
- No publishing, no scheduling, no worker. `getPageToken(pageId)` exists server-side only, for Milestone 6.

## Milestone 6 — Format Lab (live Meta format tests; built and tested against a FAKE Graph only)
Meta's real answers are still unknown: **you must run the tests on a real Page** (Format Lab screen, /format-lab).
- `server/formatlab.mjs`: runs T1 text post, T2 multi-photo (`attached_media`), T3 link carousel (`child_attachments` with name/description),
  T4 photo-only link carousel, T5 video child (needs an uploaded Page video id; skipped without one). Uses the **Page token** of an enabled Page.
- Safety: needs `confirm:true`; posts are unpublished by default; created posts/photos are deleted afterwards unless "Keep"; one run at a time.
- Each run stores Meta's exact answer (error code, subcode, message, trace id), a read-back of the created post (sub-attachment count) and cleanup
  status in `meta_format_tests` (migration 5). Tokens and signed image URLs are redacted. The API cannot tell whether Facebook renders a swipeable
  carousel — use "Keep", then look at the post in Facebook.
- Bug fixed from M5: the Facebook callback redirected to a non-existent `/connected-pages`; it now goes to `/pages`. Sidebar marks Connected Pages as implemented.
- `npm run test:formatlab`: 18 checks vs a fake Graph. Unverified: unpublished `child_attachments` posts behave like published ones; the read-back field
  syntax; whether Meta accepts `attached_media[i]` on `/{page}/feed`; T6 scheduling and T7 reels are NOT in this milestone.

## Milestone 7 — Deployment hardening (partial: sandbox had NO network)
Done and tested offline:
- `npm run test:startup` (new, 11 checks): hosted start refuses without APP_PASSWORD / DATABASE_URL / bucket / complete Meta config; with PORT it binds
  0.0.0.0, `/api/health` is 200 without a session (also with Host `healthcheck.railway.app`), data + meta routes give 401, no password in the log, SIGTERM exits 0.
  Uses SQLite + DB media escape hatches, so it does NOT prove the Postgres or bucket paths.
- `npm run check:env` (new): validates the production variables by name/shape (DATABASE_URL, APP_PASSWORD length, S3_*, partial Meta config, https redirect URI,
  32-byte TOKEN_ENCRYPTION_KEY, warns on the SQLite/DB-media escape hatches). Never prints values.
- `docs/FIRST_DEPLOY_CHECKLIST.md` (new): the exact steps and log lines to confirm on your machine and on Railway.
**Blocked (needs network, not done):** adding `pg` to package.json/lockfile; `npm ci`; `npm run build`. A loose typecheck with stubbed React/router/icon
types (TypeScript 7.0.2) showed no errors beyond stub artifacts, which is NOT a substitute for the real build. `check:deploy` still fails on `pg` — by design.
No application features changed in M7.

## Milestone 8 — Publishing queue, worker and history (tested against a FAKE Graph API + fake bucket ONLY)
**Nothing here has ever talked to real Facebook.** Whether Facebook accepts or renders these formats is exactly what you still have to find out.
- `server/publisher.mjs` + migration 6 (`publish_jobs`): `POST /api/publish` queues a job for a SAVED draft; an in-process background worker
  (polls every `PUBLISH_POLL_MS`, default 2000; `PUBLISH_WORKER=false` turns it off) claims jobs atomically and publishes with the Page token.
  Jobs live in PostgreSQL, so queued work survives redeploys. History: `GET /api/publish/jobs`, `GET /api/publish/jobs/:id`, `POST /api/publish/jobs/:id/retry`.
- Formats (user chooses; no default is proven): `link_carousel` = `child_attachments` (2–5 cards, each needs a link; same payload as Format Lab T3),
  `photo_grid` = unpublished photo uploads + `attached_media` (2–10 photos, needs a caption; Format Lab T2). Photos reach Facebook as presigned bucket URLs (1 h).
  Visibility: `unpublished` (safe test, the UI default) or `published` (live; UI needs a confirmation checkbox). No video carousel: Meta documents none.
- Duplicate protection: the create-post call is made once per job and never auto-retried. Network error/timeout/HTTP 5xx there => status `unknown`
  (retry needs `acceptDuplicateRisk`). A job found `running` after a restart becomes `unknown`, never re-run. Only photo uploads retry (3x, transient errors).
  The same draft cannot be queued twice for a Page while a job is active. Retries create a new job; history is kept.
- Errors: Meta's code/subcode/message/trace id are stored; a few plain-language hints (codes 190, 10/200-299, rate limits, 368, 100) are GUESSES at causes.
- UI: Publish panel in the Photo Carousel composer (Page, format, visibility); Published posts page = history with status, errors, retry (polls while active).
- Tests: `npm run test:publish` — 27 checks (both formats, validation, transient retry, definite failure vs unknown outcome, no repeat of the create call,
  retry rules, duplicate guard, kill -9 recovery, no secrets/signed URLs in history or log). Frontend only passed a stubbed loose typecheck (no real build).
- NOT done: scheduling (Milestone 9), video, dashboard stats from jobs, a separate worker service (single in-process worker; multiple app instances would
  still claim jobs safely via the atomic UPDATE, but this is untested on Postgres), publishing from a different Page token expiry handling, orphan sweeper.
- Unverified Meta behaviour: that unpublished `child_attachments` posts are allowed for organic Page posts, `attached_media` on `/feed`, what `permalink_url`
  returns for unpublished posts, and whether live posts render as a swipeable carousel.

## Milestone 9 — Scheduling (APP-SIDE; tested against a FAKE Graph API + fake bucket ONLY)
- Why app-side: Meta's native `scheduled_publish_time` has conflicting documented limits (30 vs 75 days) and is untested for `child_attachments`. Instead a job
  waits in status `scheduled` (migration 7, `publish_jobs.scheduled_for`, UTC ISO) and the same background worker releases it when due (checked every `PUBLISH_POLL_MS`).
  Consequence: **the app must be running at the due time.** Native Meta scheduling can be added later if the Format Lab proves it for our formats.
- API: `POST /api/publish` takes `scheduledFor` (ISO; at least `SCHEDULE_MIN_LEAD_SECONDS`=120 s ahead, at most 90 days; always live), `POST /api/publish/jobs/:id/cancel`.
  Statuses added: `scheduled`, `cancelled`. Reschedule = cancel + schedule again (no edit-in-place).
- Photos are copied to `scheduled/<jobId>/<n>` in the bucket at schedule time, so editing or deleting the draft afterwards cannot change or break the scheduled
  post (what you scheduled is what gets posted). Copies are deleted when the job succeeds or is cancelled. Failed/unknown/missed jobs keep them so Retry works => such
  copies can become orphans if never retried (no sweeper yet).
- Missed-run policy: a job overdue by more than `SCHEDULE_GRACE_MINUTES` (default 120) at the time the worker sees it (e.g. outage) is marked `failed` ("missed") and NOT
  published late; Retry publishes it immediately. Within the grace period it publishes late automatically.
- UI: "Schedule for later" in the Publish panel (browser-local time picker), Scheduled posts page (list + cancel), statuses in Published posts, dashboard now shows real
  counts (published = jobs Facebook accepted; scheduled; enabled Pages; drafts). Sidebar marks these pages implemented.
- Tests: `npm run test:publish` now 37 checks (adds: validation, photo copies, nothing sent early, publish at due time from the snapshot despite draft edits, cancel rules,
  duplicate guard, missed-run + Retry, scheduled job surviving a restart). Time-based tests use `SCHEDULE_MIN_LEAD_SECONDS=1`/`SCHEDULE_GRACE_MINUTES=1` (test-only knobs).
- NOT done / unverified: real Facebook behaviour (see M8), Postgres execution of the new queries, multi-instance scheduling, timezone display uses the browser's zone,
  recurring schedules, calendar view, native Meta scheduling, video.

## Not verified yet
Meta's support for our "Photo PE" / "Video PE" carousel formats must be verified against official
Meta documentation before Phase 2+ claims anything about publishing.

## Next
Milestone 10 (video: Reels flow, since Meta documents no multi-video carousel; plus error-handling polish) awaits approval and your answer on what "PE" means. Still required from you: green real build, deploy, and Format Lab results (they may force changes to M8).
