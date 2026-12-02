import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema } from "@/modules/auth/schemas";

const valid = { name: "Ada", email: "Ada@Example.com ", password: "a-long-password", workspaceName: "Acme" };

describe("registerSchema", () => {
  it("normalises email to trimmed lowercase", () => {
    const r = registerSchema.parse(valid);
    expect(r.email).toBe("ada@example.com");
  });

  it("rejects short passwords", () => {
    expect(registerSchema.safeParse({ ...valid, password: "short" }).success).toBe(false);
  });

  it("rejects invalid email and empty workspace", () => {
    expect(registerSchema.safeParse({ ...valid, email: "nope" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, workspaceName: "A" }).success).toBe(false);
  });

  it("rejects missing fields (FormData.get returns null)", () => {
    expect(registerSchema.safeParse({ ...valid, name: null }).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("accepts valid credentials and rejects empty password", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
  });
});
