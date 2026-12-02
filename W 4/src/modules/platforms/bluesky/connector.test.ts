import { describe, expect, it } from "vitest";
import { createBlueskyConnector, decodeJwtExpiry, isAppPasswordFormat, normalizeIdentifier } from "./connector";
import { ConnectError } from "../types";

const jwt = (exp: number) => `x.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.y`;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("bluesky connector (mocked fetch; not the live service)", () => {
  it("validates app-password shape", () => {
    expect(isAppPasswordFormat("abcd-1234-efgh-5678")).toBe(true);
    expect(isAppPasswordFormat("my main password!")).toBe(false);
    expect(isAppPasswordFormat("abcd1234efgh5678")).toBe(false);
  });

  it("normalizes handles", () => {
    expect(normalizeIdentifier("  @Alice.Bsky.Social ")).toBe("alice.bsky.social");
  });

  it("decodes jwt expiry without trusting it", () => {
    expect(decodeJwtExpiry(jwt(1_900_000_000))?.getTime()).toBe(1_900_000_000_000);
    expect(decodeJwtExpiry("garbage")).toBe(null);
  });

  it("connects and maps the session; sends normalized identifier to the fixed host", async () => {
    let seen: { url: string; body: string } | undefined;
    const c = createBlueskyConnector(async (url, init) => {
      seen = { url, body: String(init?.body) };
      return json(200, { accessJwt: jwt(1_900_000_000), refreshJwt: "r", did: "did:plc:abc", handle: "alice.bsky.social" });
    });
    const id = await c.connect({ identifier: "@Alice.bsky.social", secret: "abcd-1234-efgh-5678" });
    expect(seen?.url).toBe("https://bsky.social/xrpc/com.atproto.server.createSession");
    expect(JSON.parse(seen!.body).identifier).toBe("alice.bsky.social");
    expect(id.externalId).toBe("did:plc:abc");
    expect(id.refreshToken).toBe("r");
  });

  it("refresh uses the refresh token as bearer", async () => {
    let auth = "";
    const c = createBlueskyConnector(async (_u, init) => {
      auth = String((init?.headers as Record<string, string>).Authorization);
      return json(200, { accessJwt: jwt(1), refreshJwt: "r2", did: "did:plc:abc", handle: "a.b" });
    });
    await c.refresh("REFRESH");
    expect(auth).toBe("Bearer REFRESH");
  });

  it("maps failures to typed errors", async () => {
    const kind = async (res: Response | Error) => {
      const c = createBlueskyConnector(async () => {
        if (res instanceof Error) throw res;
        return res;
      });
      try {
        await c.connect({ identifier: "a", secret: "b" });
      } catch (e) {
        return (e as ConnectError).kind;
      }
    };
    expect(await kind(json(401, { error: "AuthenticationRequired" }))).toBe("invalid_credentials");
    expect(await kind(json(401, { error: "AuthFactorTokenRequired" }))).toBe("auth_factor_required");
    expect(await kind(json(429, {}))).toBe("rate_limited");
    expect(await kind(json(500, {}))).toBe("unavailable");
    expect(await kind(new Error("down"))).toBe("unavailable");
    expect(await kind(json(200, { did: "nope" }))).toBe("invalid_response");
  });
});
