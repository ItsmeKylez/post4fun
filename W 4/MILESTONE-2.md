# Milestone 2 — Account connections (Bluesky first): completion report

## Fix after first Railway deploy (2026-12-02)
`next build` failed on Railway because `src/lib/db.ts` created the Prisma client (and validated `DATABASE_URL`/`ENCRYPTION_KEY`) at import time, and the build imports `/api/health`. The client is now created lazily. Verified: tsc 0 errors, ESLint 0, 42/42 tests, `next build` succeeds with both variables unset (scratch copy, fonts stubbed), and health/login/pages/concurrent-transaction tests pass again through the lazy client.

## Verification run (2026-12-02, sandbox with npm + apt access; Prisma binary host and Google Fonts blocked)

| Check | Result |
|---|---|
| `npm install --ignore-scripts` | OK: 574 packages; every pinned version resolves (incl. `@tailwindcss/turbopack`, `lucide-react@^1`). 3 high `npm audit` findings (unchanged, see MILESTONE-1) |
| `prisma generate` | OK **only with** `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true` (sandbox workaround; `generate` does not use the schema engine). Not needed on a networked machine |
| `next typegen` + `tsc --noEmit` | **0 errors**. The 18 earlier errors were all the missing generated client / route types, as inferred |
| ESLint | initially **2 errors** (react-hooks/purity in `invite/[token]/page.tsx`; set-state-in-effect in `workspace/forms.tsx`). Fixed; now **0 errors** |
| vitest | **42/42 pass** (8 files) |
| `next build` (Turbopack) | Real source: **fails only** on `next/font/google` (fonts.googleapis.com unreachable here). Scratch copy with the 2 font imports stubbed: **compiles, typechecks, 14 routes generated**. Tailwind loader config works |
| Migrations | Both applied in order to PostgreSQL 16: 10 tables. `prisma migrate diff` **not run** (needs schema engine) |

Runtime tests against real PostgreSQL + `next start` (HTTP, real server actions, scripts not committed):
- Register (303, httpOnly cookie, Argon2id hash, SHA-256-hashed session, OWNER membership); duplicate email and weak password rejected with no partial rows; wrong password rejected; login works; `/health` reports db up; unauthenticated pages redirect and `/api/media` returns 401.
- Invitations: token stored only as hash; wrong-email accept rejected; used link dead; role from invitation applied.
- Authorization (actions replayed from other sessions): MEMBER cannot invite, connect accounts or self-promote; non-member cannot change roles (forged `sh_workspace` cookie or own workspace); ADMIN cannot demote an OWNER, self-grant OWNER or invite ADMIN; self role change blocked.
- Last-owner rule: 12 rounds of two owners demoting each other concurrently: an owner survived every round (4 serialization conflicts were caught and returned as errors).

Still NOT verified: live Bluesky connect/refresh (bsky.social unreachable), S3 presigned upload/complete/delete (no bucket), the UI in a browser/responsive layout, owner removal/leave paths, invite revoke, workspace switcher/create, `prisma migrate diff`, and a full unmodified `next build` (needs fonts reachable).
Not yet implemented (open M1 items): session purge, login/register rate limiting.

**Status: IMPLEMENTED; typecheck, lint, tests and runtime auth/workspace flows now VERIFIED (see below); full unmodified build, live Bluesky and S3 NOT verified.** Started on a Milestone 1 base that has never passed typecheck/build (user chose to proceed). No publishing code exists.

## Decision log
- Bluesky docs (atproto.com SDK auth guide) say apps with an end-user login flow should use OAuth; app passwords are "acceptable for bots and command line tools". User chose **app password now**, behind a swappable `CredentialConnector` interface; AT Protocol OAuth is deferred to a later milestone.
- Service host is fixed to `https://bsky.social` (no user-supplied host: SSRF). Self-hosted PDS unsupported.
- Endpoint shapes (`com.atproto.server.createSession` / `refreshSession`) come from prior knowledge plus the guide above; the reference pages could not be fetched in this session.

## Delivered
- `types.ts`: `ConnectedIdentity`, `ConnectError`, `CredentialConnector`.
- `platforms/bluesky/connector.ts`: connect + refresh, typed errors, 10 s timeout, JWT-expiry hint, app-password shape check.
- `accounts/actions.ts`: connect (admin/owner only; tokens AES-256-GCM encrypted; password discarded; upsert per workspace+DID; audit event) and disconnect (workspace-scoped).
- Accounts page: connect form, disconnect buttons (admin/owner), "Connectable" badge for Bluesky.

## Verified
| Check | Result |
|---|---|
| Connector tests (6) with mocked `fetch`, via Node runner + vitest shim | 6/6 pass (proves mapping/error handling only, not the live API) |
| TS syntax-only parse | no syntax errors (not a type-check) |

## NOT verified
Typecheck, lint, vitest, `next build`, any live Bluesky call, the actions against Prisma, the UI in a browser.

## Limitations
- No token refresh job or connection health check is scheduled yet (`refresh` exists but nothing calls it); stored access tokens expire within minutes and will need refreshing before any future use.
- No rate limiting on the connect action; Bluesky rate-limits logins itself.
- The `xxxx-xxxx-xxxx-xxxx` app-password format check is an assumption; relax it if Bluesky changes the format.
- 2FA-code login is not supported (app passwords are the supported path).
- Other 8 platforms: capability declarations only, unverified against live docs.
- Disconnect deletes the account and its pages (cascade); it does not revoke the app password at Bluesky (user must delete it there).
