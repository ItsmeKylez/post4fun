import { ConnectError, type ConnectedIdentity, type CredentialConnector } from "../types";

/**
 * Bluesky app-password connector (com.atproto.server.createSession / refreshSession).
 *
 * The service host is fixed to bsky.social on purpose: accepting an arbitrary host from a user
 * would let them make our server call internal addresses (SSRF). Self-hosted PDS support needs an
 * allow-list design and is not part of this milestone.
 *
 * Endpoint shapes are from the AT Protocol documentation as known when written; they were NOT
 * exercised against the live service in the build sandbox (no network). Verify with a real
 * app password before relying on this.
 *
 * The app password itself is never stored or logged: only the returned session tokens are kept.
 */
export const BLUESKY_SERVICE = "https://bsky.social";
const TIMEOUT_MS = 10_000;

/** Bluesky app passwords look like xxxx-xxxx-xxxx-xxxx. Rejecting other shapes stops people pasting their main password. */
const APP_PASSWORD = /^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/i;

export function isAppPasswordFormat(value: string): boolean {
  return APP_PASSWORD.test(value.trim());
}

/** Handles are case-insensitive; users often type a leading "@". */
export function normalizeIdentifier(raw: string): string {
  return raw.trim().replace(/^@/, "").toLowerCase();
}

/** Reads `exp` from a JWT payload WITHOUT verifying it (only used as a refresh hint). */
export function decodeJwtExpiry(jwt: string): Date | null {
  const part = jwt.split(".")[1];
  if (!part) return null;
  try {
    const payload = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as { exp?: unknown };
    return typeof payload.exp === "number" && Number.isFinite(payload.exp) ? new Date(payload.exp * 1000) : null;
  } catch {
    return null;
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function parseSession(body: unknown): ConnectedIdentity {
  const b = body as Record<string, unknown> | null;
  const accessJwt = b?.accessJwt;
  const refreshJwt = b?.refreshJwt;
  const did = b?.did;
  const handle = b?.handle;
  if (
    typeof accessJwt !== "string" ||
    typeof refreshJwt !== "string" ||
    typeof did !== "string" ||
    !did.startsWith("did:") ||
    typeof handle !== "string" ||
    !handle
  ) {
    throw new ConnectError("Unexpected response from Bluesky", "invalid_response");
  }
  return {
    externalId: did,
    displayName: handle,
    accountType: "profile",
    accessToken: accessJwt,
    refreshToken: refreshJwt,
    tokenExpiresAt: decodeJwtExpiry(accessJwt),
    scopes: [],
  };
}

async function call(fetchImpl: FetchLike, nsid: string, init: RequestInit): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchImpl(`${BLUESKY_SERVICE}/xrpc/${nsid}`, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new ConnectError("Could not reach Bluesky", "unavailable");
  }
  if (res.ok) {
    try {
      return await res.json();
    } catch {
      throw new ConnectError("Unexpected response from Bluesky", "invalid_response");
    }
  }
  let errorCode = "";
  try {
    errorCode = String(((await res.json()) as { error?: unknown }).error ?? "");
  } catch {
    /* body is optional */
  }
  if (res.status === 429) throw new ConnectError("Bluesky is rate limiting login attempts", "rate_limited");
  if (errorCode === "AuthFactorTokenRequired") throw new ConnectError("Two-factor code required", "auth_factor_required");
  if (res.status === 400 || res.status === 401) throw new ConnectError("Bluesky rejected these credentials", "invalid_credentials");
  throw new ConnectError("Bluesky is unavailable", "unavailable");
}

export function createBlueskyConnector(fetchImpl: FetchLike = fetch): CredentialConnector {
  return {
    async connect({ identifier, secret }) {
      const body = await call(fetchImpl, "com.atproto.server.createSession", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: normalizeIdentifier(identifier), password: secret }),
      });
      return parseSession(body);
    },
    async refresh(refreshToken) {
      // refreshSession authenticates with the *refresh* token, not the access token.
      const body = await call(fetchImpl, "com.atproto.server.refreshSession", {
        method: "POST",
        headers: { Authorization: `Bearer ${refreshToken}` },
      });
      return parseSession(body);
    },
  };
}
