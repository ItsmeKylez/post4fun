import { hasRole, type Role } from "./roles";

/**
 * Pure member-management rules. Server actions call these *and* re-read state inside a transaction;
 * nothing here trusts client input.
 */

/** Roles an actor may hand out (invite with / change to). Admins cannot create admins or owners. */
export function assignableRoles(actor: Role): Role[] {
  if (actor === "OWNER") return ["OWNER", "ADMIN", "MEMBER", "VIEWER"];
  if (actor === "ADMIN") return ["MEMBER", "VIEWER"];
  return [];
}

/** Whether `actor` may act on a member who currently has `target` role. */
function outranks(actor: Role, target: Role): boolean {
  if (actor === "OWNER") return true;
  return actor === "ADMIN" && !hasRole(target, "ADMIN");
}

export type Decision = { ok: true } | { ok: false; reason: string };
const ok: Decision = { ok: true };
const no = (reason: string): Decision => ({ ok: false, reason });

export function canInvite(actor: Role, role: Role): Decision {
  if (!hasRole(actor, "ADMIN")) return no("Only admins and owners can invite members");
  if (!assignableRoles(actor).includes(role)) return no("You cannot assign that role");
  return ok;
}

export function canChangeRole(args: {
  actor: Role;
  isSelf: boolean;
  target: Role;
  next: Role;
  ownerCount: number;
}): Decision {
  const { actor, isSelf, target, next, ownerCount } = args;
  if (!hasRole(actor, "ADMIN")) return no("Only admins and owners can change roles");
  if (target === next) return no("That member already has this role");
  if (isSelf && !(actor === "OWNER" && ownerCount > 1)) {
    return no("You cannot change your own role");
  }
  if (!outranks(actor, target)) return no("You cannot change this member's role");
  if (!assignableRoles(actor).includes(next)) return no("You cannot assign that role");
  if (target === "OWNER" && next !== "OWNER" && ownerCount <= 1) {
    return no("A workspace must keep at least one owner");
  }
  return ok;
}

export function canRemove(args: { actor: Role; isSelf: boolean; target: Role; ownerCount: number }): Decision {
  const { actor, isSelf, target, ownerCount } = args;
  if (target === "OWNER" && ownerCount <= 1) return no("A workspace must keep at least one owner");
  if (isSelf) return ok; // leaving a workspace is always allowed unless last owner (above)
  if (!hasRole(actor, "ADMIN")) return no("Only admins and owners can remove members");
  if (!outranks(actor, target)) return no("You cannot remove this member");
  return ok;
}

export function canRevokeInvitation(actor: Role): Decision {
  return hasRole(actor, "ADMIN") ? ok : no("Only admins and owners can revoke invitations");
}
