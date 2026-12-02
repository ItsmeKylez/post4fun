# SocialHub

Multi-platform social publishing SaaS. Next.js (App Router) modular monolith, PostgreSQL + Prisma, S3-compatible storage. Redis, BullMQ and FFmpeg are part of the target stack but are **not used yet** (Milestones 3 and 5).

## Status: Milestones 1-2 implemented; typecheck, lint, 42 tests and core auth/workspace flows verified (see `MILESTONE-2.md`); live Bluesky, S3 uploads and a full font-fetching build still unverified

See `MILESTONE-1.md` and `MILESTONE-2.md` for exact completion reports. Typecheck, lint, the full vitest suite and `next build` have never passed in any environment; run the verification commands below before relying on this code.

## Getting started

```bash
docker compose up -d        # PostgreSQL + Redis
cp .env.example .env          # then set ENCRYPTION_KEY (command inside the file) and, optionally, S3_*
npm install                   # runs `prisma generate` via postinstall
npx prisma migrate deploy     # applies prisma/migrations
npm run dev
```

Verify before relying on this checkpoint (these could not be run in the build sandbox):

```bash
npx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --exit-code
npm run typecheck && npm test && npm run build
```

See `docs/ARCHITECTURE.md` for design and authorization details.

## Layout

```
prisma/                 schema + SQL migrations
src/app/                routes: (auth) login/register, (app) dashboard/media/accounts/workspace, invite/[token], no-workspace, api/media, api/health
src/components/         ui/ (shadcn-style primitives), app/ (shell), auth/, media/
src/lib/                env, db, crypto (AES-256-GCM), password (Argon2id), storage (S3 presign)
src/modules/            auth, workspaces, media, accounts (connect/disconnect), audit, platforms (capability registry + Bluesky connector)
src/proxy.ts            optimistic redirect only; real auth is server-side per request
```

## Storage CORS

Uploads go browser → bucket via presigned PUT. The bucket needs a CORS rule allowing `PUT` (and `GET`) from your app origin with the `Content-Type` header.

## Deploying to Railway

1. Add a PostgreSQL service and, on the app service, set variables: `DATABASE_URL` (reference the Postgres service's URL), `ENCRYPTION_KEY` (32 bytes, base64; generate with the command in `.env.example`) and optionally `S3_*`. Never commit these.
2. Pre-deploy command: `npx prisma migrate deploy` (applies `prisma/migrations`). Start command: `npm start` (Next.js reads Railway's `PORT`).
3. Health check path: `/api/health` (200 when the database is reachable).

The build does not need `DATABASE_URL` or `ENCRYPTION_KEY`: the Prisma client is created lazily on first query (`src/lib/db.ts`), so a missing variable shows up as a readable error at runtime instead of failing the build.
