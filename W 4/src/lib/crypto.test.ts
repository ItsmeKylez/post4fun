import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, sha256Hex } from "@/lib/crypto";

const key = randomBytes(32);

describe("secret encryption", () => {
  it("round-trips a token", () => {
    const token = "ya29.a0-example-access-token";
    expect(decryptSecret(encryptSecret(token, key), key)).toBe(token);
  });

  it("uses a fresh IV so equal plaintexts encrypt differently", () => {
    expect(encryptSecret("same", key)).not.toBe(encryptSecret("same", key));
  });

  it("never contains the plaintext", () => {
    expect(encryptSecret("super-secret-token", key)).not.toContain("super-secret-token");
  });

  it("rejects a tampered ciphertext", () => {
    const parts = encryptSecret("hello", key).split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join("."), key)).toThrow();
  });

  it("rejects the wrong key", () => {
    const payload = encryptSecret("hello", key);
    expect(() => decryptSecret(payload, randomBytes(32))).toThrow();
  });

  it("rejects keys that are not 32 bytes", () => {
    expect(() => encryptSecret("x", randomBytes(16))).toThrow();
  });

  it("rejects unknown formats", () => {
    expect(() => decryptSecret("v9.a.b.c", key)).toThrow();
  });
});

describe("sha256Hex", () => {
  it("is deterministic and hex", () => {
    expect(sha256Hex("a")).toBe(sha256Hex("a"));
    expect(sha256Hex("a")).toMatch(/^[0-9a-f]{64}$/);
  });
});
