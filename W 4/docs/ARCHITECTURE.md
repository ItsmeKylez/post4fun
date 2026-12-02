# SocialHub architecture (Milestones 1-2)

Modular monolith: one Next.js (App Router) app, PostgreSQL via Prisma, S3-compatible object storage.
Redis, BullMQ and FFmpeg are in the target stack but **not used yet** (Milestones 3 and 5).

## Layers

- `src/app/` routes and pages. Pages are server components; mutations are server actions; `api/` holds route handlers (media, health).
- `src/modules/<domain>/` business logic per domain: `auth`, `workspaces`, `media`, `platforms`, `audit`.
  Pure rules (e.g. `workspaces/policy.ts`) have no framework imports so they are unit-testable.
- `src/lib/` infrastructure: env validation, db client, crypto (AES-256-GCM, SHA-256), password (Argon2id), storage (S3 presign).
- `src/components/` UI. `ui/` primitives, `app/` shell, feature folders.

## Authentication

Email + password. Sessions are rows in `Session`; the cookie (`sh_session`) holds a random token and only its SHA-256 is stored.
`src/proxy.ts` is an optimistic redirect (cookie exists). It is **not** authorization.

## Workspace authorization

Every server page, action and API route resolves identity with `getWorkspaceContext()` / `requireWorkspace()`:
session -> user -> memberships from the database. The `sh_workspace` cookie is only a *preference* and is re-validated against memberships.
Client-supplied ids are always scoped by the active workspace (`where: { id, workspaceId }`), so another workspace's ids match nothing.

Roles: OWNER > ADMIN > MEMBER > VIEWER. Member management rules live in `workspaces/policy.ts`:
admins manage only members/viewers and cannot grant admin; owners manage everyone; the last owner can never be demoted or removed.
Role changes and removals run in a Serializable transaction that re-reads the actor and target, so the last-owner rule holds under concurrency.

Invitations: bound to an email address, 7-day expiry, only the token's SHA-256 is stored, the raw link is shown once.
Accepting requires being signed in with the invited email and never changes an existing member's role.
Every membership/invitation change writes an `AuditEvent` (no secrets in metadata).

## Account connections (Milestone 2: Bluesky via app password)

`CredentialConnector` (platforms/types.ts) returns a `ConnectedIdentity`; Bluesky implements it with an app password (fixed host, password never stored). Actions in `modules/accounts` are admin/owner only, encrypt tokens, and write audit events. See MILESTONE-2.md.

Data model:

`SocialAccount` / `SocialPage` store provider tokens encrypted (`accessTokenEnc`, `refreshTokenEnc`). Tokens are never selected into UI queries.
`modules/platforms/registry.ts` declares capabilities for the 9 planned platforms. **Unverified** against live platform docs; re-check before building adapters (Milestone 2).

## Media

Browser -> bucket via presigned PUT. `MediaAsset` starts PENDING; the server HEADs the object and checks size before marking READY.
Downloads use short-lived signed URLs. Storage keys are generated server-side.

## Local development

`docker compose up -d` starts PostgreSQL 16 and Redis 7. See README for env and migrations.
`GET /api/health` reports liveness and database reachability.
