# Continuation 2 (2026-12-02): additions after the first checkpoint

**Status: APPROVED by the user on 2026-12-02 as-is, but STILL NOT BUILD-VERIFIED (build/typecheck/tests must still be run on a networked machine).** This session had no npm registry access, so `npm install`, `prisma generate`, `tsc`, `vitest`, `eslint` and `next build` were not run.

## Added / changed
- Renamed Pubstack -> SocialHub (package name, README, env defaults). Cookies renamed `ps_*` -> `sh_*` (existing sessions, if any, are invalidated).
- Schema + migration `20261202080000_invitations_audit`: `Invitation`, `AuditEvent`.
- `docker-compose.yml` (PostgreSQL 16, Redis 7), `GET /api/health`, `docs/ARCHITECTURE.md`.
- Workspace management: switcher, create workspace, invite (email-bound, hashed token, 7 days), accept, revoke, change role, remove/leave, audit trail, `/no-workspace` recovery page (fixes a redirect loop for users with zero memberships).
- Pure policy module `src/modules/workspaces/policy.ts` with tests.

## Actually verified this session
| Check | Result |
|---|---|
| Both migrations applied in order to local PostgreSQL 16 | OK, 10 tables |
| FK behaviour (SQL, rolled back) | deleting a user nulls `AuditEvent.actorId`; cascades their sent invitations |
| Policy tests (6) via Node's built-in runner with a vitest shim | 6/6 pass |
| TypeScript **syntax-only** parse of all sources | no syntax errors (this is NOT a type-check) |
| `docker compose config` | valid |

## NOT verified
- Type-check, ESLint, vitest suite (30 earlier + 6 new under real vitest), `next build`, `prisma generate`, `prisma migrate diff`.
- Every server action and page (switch/create workspace, invitations, role change, removal, accept flow, health route) is **unexecuted** against Prisma/Next. The Serializable-transaction path in particular needs a real concurrent test.
- Next 16 / React 19.3 / Prisma 7 APIs were used as in the existing code; `AGENTS.md` says to read `node_modules/next/dist/docs/` first. Not done (not installed).
- UI never rendered in a browser (switcher, workspace page, invite page).

## Limitations
- No email delivery: inviter copies the link. Invite page for signed-out users only gives sign-in/register guidance (no return-to redirect).
- Invite acceptance requires the account email to equal the invited email exactly.
- No rate limiting, email verification or password reset (unchanged).
- Account connection architecture: data model + encrypted token columns + capability registry only; no connect flow or provider interface beyond the Milestone 1 types.
- Media: unchanged (no thumbnails, no folders UI, no orphan cleanup).

---

# Milestone 1 — Foundation: completion report

**Overall status: PARTIALLY VERIFIED. All Milestone 1 code is written, but the production build, type-check of database code, and every flow that touches Prisma at runtime could NOT be run in the build sandbox.** Do not treat this checkpoint as build-verified until the verification steps below pass on a machine with network access.

## Why verification is incomplete

The Prisma CLI downloads a schema-engine binary from `binaries.prisma.sh` on every invocation (even `--version`). The sandbox network policy returns 403 for that host, so `prisma generate` / `prisma migrate` could not run. Without `prisma generate` there is no typed client at `src/generated/prisma`, so `next build` fails with `Module not found: '@/generated/prisma/client'`. The checksum-bypass env var was deliberately not used. The shadcn CLI registry (`ui.shadcn.com`) was also unreachable, so UI primitives were written by hand in shadcn style.

## What was verified (and how)

| Check | Result |
|---|---|
| Unit tests (`vitest`) | **30 / 30 pass** (6 files): AES-256-GCM encryption, Argon2id hashing, auth/media validation, filename/storage-key safety, roles, platform registry |
| Registry ↔ schema ↔ SQL consistency | Test confirms the 9 platform ids match the Prisma `Platform` enum and the migration SQL |
| Migration SQL | Applied to local PostgreSQL 16: **8 tables created** with no errors |
| DB constraints (SQL, rolled back) | Duplicate email rejected; duplicate membership rejected; user deletion blocked while uploads exist; `BIGINT` stores 5 GiB; workspace delete cascades to assets |
| ESLint | 0 errors, 0 warnings (after fixing one a11y warning) |
| `tsc --noEmit` | 7 errors, **all traceable to the missing generated Prisma client** (1 missing module + 6 implicit-`any` callback parameters that cascade from the untyped `db`). No other file has errors. This is an inference, not proof: re-check after `prisma generate`. |

## What was NOT verified

- `next build` (fails on the missing Prisma client; Google Fonts also could not be fetched in the sandbox, which is only a warning)
- Registration, login, logout, sessions, workspace resolution, dashboard queries: written, never executed
- Media API routes and upload/complete/delete flow: written, never executed; no S3 bucket was available to test presigned uploads
- Responsive layout: never rendered in a browser
- Hand-written migration vs. what Prisma would generate: run `prisma migrate diff` (command in README)

## Delivered

- **Foundation:** Next.js 16 (App Router, Turbopack), TypeScript, Tailwind 4, modular `src/modules/*`
- **Design system:** dark theme with the specified palette, violet glow, responsive shell with mobile drawer, shadcn-style Button/Input/Card/Badge (`components.json` included so `shadcn add` works later)
- **Auth:** email + password (Argon2id), DB-backed sessions (only SHA-256 token hash stored), httpOnly/SameSite=Lax cookie, Zod validation, timing-equalised login, `proxy.ts` optimistic redirect
- **Workspaces:** workspace + membership + roles (OWNER/ADMIN/MEMBER/VIEWER); created with the account; membership re-checked on every request
- **Account connection data model:** `SocialAccount` / `SocialPage` with encrypted token columns; encryption helper; tokens never selected into UI
- **Platform adapter interfaces:** capability declarations for all 9 platforms (types only, no network code)
- **Media library foundation:** `MediaAsset`/`MediaFolder` models, S3 presigned upload, server-side confirmation (HEAD + size check) before an asset becomes READY, signed download URLs, role-aware delete; UI reports "storage not configured" honestly
- **Dashboard:** real counts only (media, storage used, accounts, members) plus a setup-status panel

## Known limitations

1. See "What was NOT verified". Treat all Prisma-dependent code as untested.
2. `postinstall` runs `prisma generate`; `npm install` will fail in any environment that cannot reach `binaries.prisma.sh`.
3. `npm audit` reports 3 high findings (ReDoS in `effect`, transitive via the Prisma CLI config tooling; dev/build-time only). The suggested fix is a breaking downgrade to Prisma 6, so it was not applied.
4. No rate limiting or lockout on login/register; no email verification or password reset.
5. Platform capability declarations (scopes, formats, restrictions) were written without live access to platform docs and **must be re-verified at the start of Milestone 2**.
6. Media: no thumbnails, no folders UI (model exists), no video metadata extraction (Milestone 5). Orphaned PENDING assets from abandoned uploads are never cleaned up.
7. `sh_workspace` cookie is read but nothing sets it yet; there is no workspace switcher or member invitation.
8. `@types/node` was raised from `^20` to `^22` to satisfy vitest's peer range (runtime is Node 22).
9. Redis, BullMQ, FFmpeg and the background `worker/` are intentionally not implemented in this milestone.
10. Sidebar "Planned" items are inert labels, not links.

## Files created (hand-written)

- Config: `next.config.ts` (modified), `prisma.config.ts`, `vitest.config.mts`, `components.json`, `.env.example`, `.gitignore` (modified), `package.json` (modified), `README.md` (modified), `MILESTONE-1.md`
- Database: `prisma/schema.prisma`, `prisma/migrations/20261202060000_init/migration.sql`, `prisma/migrations/migration_lock.toml`
- Libraries: `src/lib/{utils,env,crypto,password,db,storage}.ts`
- Auth: `src/modules/auth/{schemas,session,actions}.ts`, `src/proxy.ts`
- Workspaces: `src/modules/workspaces/{roles,context}.ts`
- Media: `src/modules/media/{schemas,http,serialize}.ts`, `src/app/api/media/route.ts`, `src/app/api/media/[id]/route.ts`, `src/app/api/media/[id]/complete/route.ts`
- Platforms: `src/modules/platforms/{types,registry}.ts`
- UI: `src/app/{layout.tsx,page.tsx,globals.css}`, `src/app/(auth)/{layout.tsx,login/page.tsx,register/page.tsx}`, `src/app/(app)/{layout.tsx,dashboard/page.tsx,media/page.tsx,accounts/page.tsx,workspace/page.tsx}`, `src/components/ui/{button,input,card}.tsx`, `src/components/app/{app-shell.tsx,nav-config.ts}`, `src/components/auth/auth-form.tsx`, `src/components/media/media-library.tsx`
- Tests: `src/lib/{crypto,password}.test.ts`, `src/modules/auth/schemas.test.ts`, `src/modules/media/schemas.test.ts`, `src/modules/platforms/registry.test.ts`, `src/modules/workspaces/roles.test.ts`

## Next step (awaiting your approval)

Run the verification commands in the README on a networked machine. Milestone 2 should not start until the build passes there.
