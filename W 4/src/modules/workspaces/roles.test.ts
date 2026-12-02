import { describe, expect, it } from "vitest";
import { canManage, canWrite, hasRole } from "@/modules/workspaces/roles";

describe("roles", () => {
  it("viewers are read-only", () => {
    expect(canWrite("VIEWER")).toBe(false);
    expect(canWrite("MEMBER")).toBe(true);
  });

  it("only admins and owners manage others' content", () => {
    expect(canManage("MEMBER")).toBe(false);
    expect(canManage("ADMIN")).toBe(true);
    expect(canManage("OWNER")).toBe(true);
  });

  it("orders roles", () => {
    expect(hasRole("OWNER", "ADMIN")).toBe(true);
    expect(hasRole("VIEWER", "MEMBER")).toBe(false);
  });
});
