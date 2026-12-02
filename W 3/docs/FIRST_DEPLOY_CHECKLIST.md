# First-deploy checklist (Milestone 7)

Nothing below has been done by the authoring sandbox (no network). Tick each item yourself and report failures verbatim.

## A. On a machine with network access (before pushing to GitHub)
- [ ] `npm install pg` -> commit `package.json` AND `package-lock.json`
- [ ] `npm ci`
- [ ] `npm run build` (typecheck + Vite). **Never run before.** Send me every error; fixing them is in scope for M7.
- [ ] `npm run test:all` (5 suites; all passed in the sandbox at M7 except none were run against real Postgres/S3/Meta)
- [ ] `npm run check:deploy` passes (it fails today because `pg` is not installed)
- [ ] `.env` is git-ignored; no secrets in the repo (`git grep -iE "secret|password" -- ':!docs' ':!*.example'` to eyeball)

## B. Railway project
- [ ] Add PostgreSQL; set `DATABASE_URL=${{Postgres.DATABASE_URL}}`
- [ ] Add Bucket; set the five `S3_*` variables (see DEPLOY_RAILWAY.md step 7) and `S3_FORCE_PATH_STYLE=false` if virtual-hosted
- [ ] Set `APP_PASSWORD` (>= 12 chars). Optional: `APP_USERNAME`
- [ ] Build `npm run build`, start `npm start`, healthcheck path `/api/health`, generate a public domain
- [ ] Validate variables without printing them: `railway run npm run check:env` (or paste the same variable NAMES into a local shell)

## C. After the first deploy, verify in the logs / UI
- [ ] Log shows `Applied migration 1..5` and `Object storage reachable`
- [ ] Log line `Carousel Studio on http://0.0.0.0:<PORT> (... db postgres, media s3 ...)`
- [ ] Railway healthcheck turns green (if "service unavailable": set `PORT` manually)
- [ ] Open the domain, sign in; if the browser says "Cross-origin request rejected", set `ALLOWED_ORIGINS`
- [ ] Cookie has `Secure` (DevTools -> Application). If not, set `COOKIE_SECURE=true`
- [ ] Create a draft, upload 2 images, reload -> they persist. Redeploy -> they still persist (proves Postgres + bucket)
- [ ] Bucket object count increases after an upload (proves media is outside the container)
- [ ] 6+ rapid wrong logins -> throttled

## D. Meta (only after A-C pass)
Follow docs/META_APP_SETUP.md, add the four `META_*` variables, connect, enable a test Page, then run the Format Lab with "Keep" on
T3/T4 and look at the posts in Facebook. Send me the Format Lab run results (screenshots or the JSON); they decide Milestone 8.

## E. Publishing smoke test (Milestone 8; after D shows which format Facebook accepts)
- [ ] Log shows `Publishing worker started` and `Applied migration 6`
- [ ] Save a 2-card draft with photos + links; Publish panel -> Link carousel, **Unpublished** -> status goes Queued -> Succeeded under Published posts
- [ ] Open the post in Facebook Publishing Tools; note whether it is swipeable (send me a screenshot)
- [ ] Repeat with Photo grid
- [ ] Only then try one **Live** post on a test Page, and delete it afterwards
- [ ] Log shows `Applied migration 7`
- [ ] Schedule a 2-card draft ~5 minutes ahead (Unpublished is not available for scheduled posts: use a test Page); it appears under Scheduled posts, then publishes by itself; open it in Facebook
- [ ] Schedule one and Cancel it before the time: nothing appears on the Page
- [ ] Schedule one ~5 min ahead and redeploy before the time: it still publishes afterwards
- [ ] Redeploy while a job is queued: it should still publish afterwards
