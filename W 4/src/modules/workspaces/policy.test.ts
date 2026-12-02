import { describe, expect, it } from "vitest";
import { assignableRoles, canChangeRole, canInvite, canRemove } from "./policy";

describe("member policy", () => {
  it("admins can only hand out member/viewer", () => {
    expect(assignableRoles("ADMIN")).toEqual(["MEMBER", "VIEWER"]);
    expect(assignableRoles("MEMBER")).toEqual([]);
    expect(canInvite("ADMIN", "ADMIN").ok).toBe(false);
    expect(canInvite("OWNER", "ADMIN").ok).toBe(true);
    expect(canInvite("MEMBER", "VIEWER").ok).toBe(false);
  });

  it("admins cannot touch admins or owners", () => {
    const base = { actor: "ADMIN" as const, isSelf: false, ownerCount: 1 };
    expect(canChangeRole({ ...base, target: "ADMIN", next: "MEMBER" }).ok).toBe(false);
    expect(canChangeRole({ ...base, target: "OWNER", next: "MEMBER" }).ok).toBe(false);
    expect(canChangeRole({ ...base, target: "MEMBER", next: "VIEWER" }).ok).toBe(true);
    expect(canRemove({ ...base, target: "ADMIN" }).ok).toBe(false);
    expect(canRemove({ ...base, target: "VIEWER" }).ok).toBe(true);
  });

  it("members and viewers cannot manage anyone", () => {
    expect(canChangeRole({ actor: "MEMBER", isSelf: false, target: "VIEWER", next: "MEMBER", ownerCount: 1 }).ok).toBe(false);
    expect(canRemove({ actor: "VIEWER", isSelf: false, target: "VIEWER", ownerCount: 1 }).ok).toBe(false);
  });

  it("the last owner can never be demoted or removed", () => {
    expect(canChangeRole({ actor: "OWNER", isSelf: false, target: "OWNER", next: "ADMIN", ownerCount: 1 }).ok).toBe(false);
    expect(canRemove({ actor: "OWNER", isSelf: true, target: "OWNER", ownerCount: 1 }).ok).toBe(false);
    expect(canRemove({ actor: "OWNER", isSelf: false, target: "OWNER", ownerCount: 2 }).ok).toBe(true);
  });

  it("self role change only for an owner with a co-owner", () => {
    expect(canChangeRole({ actor: "ADMIN", isSelf: true, target: "ADMIN", next: "MEMBER", ownerCount: 1 }).ok).toBe(false);
    expect(canChangeRole({ actor: "OWNER", isSelf: true, target: "OWNER", next: "ADMIN", ownerCount: 1 }).ok).toBe(false);
    expect(canChangeRole({ actor: "OWNER", isSelf: true, target: "OWNER", next: "ADMIN", ownerCount: 2 }).ok).toBe(true);
  });

  it("anyone may leave unless they are the last owner", () => {
    expect(canRemove({ actor: "VIEWER", isSelf: true, target: "VIEWER", ownerCount: 1 }).ok).toBe(true);
  });
});
