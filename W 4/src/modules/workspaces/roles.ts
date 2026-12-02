export type Role = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

const RANK: Record<Role, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };

export function hasRole(role: Role, minimum: Role): boolean {
  return RANK[role] >= RANK[minimum];
}

/** Members and above can create content; viewers are read-only. */
export function canWrite(role: Role): boolean {
  return hasRole(role, "MEMBER");
}

/** Admins and owners can remove content created by others. */
export function canManage(role: Role): boolean {
  return hasRole(role, "ADMIN");
}
