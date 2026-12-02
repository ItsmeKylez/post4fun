import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionUser, type SessionUser } from "@/modules/auth/session";
import { canWrite, type Role } from "@/modules/workspaces/roles";

export const WORKSPACE_COOKIE = "sh_workspace";

export type WorkspaceContext = {
  user: SessionUser;
  workspace: { id: string; name: string; slug: string };
  role: Role;
  workspaces: { id: string; name: string; role: Role }[];
  canWrite: boolean;
};

/**
 * Resolves the signed-in user and their active workspace.
 * The workspace cookie is only a preference: membership is always re-checked against the database.
 */
export const getWorkspaceContext = cache(async (): Promise<WorkspaceContext | null> => {
  const user = await getSessionUser();
  if (!user) return null;

  const memberships = await db.membership.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: { role: true, workspace: { select: { id: true, name: true, slug: true } } },
  });
  if (memberships.length === 0) return null;

  const preferred = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const active = memberships.find((m) => m.workspace.id === preferred) ?? memberships[0];

  return {
    user,
    workspace: active.workspace,
    role: active.role,
    workspaces: memberships.map((m) => ({ id: m.workspace.id, name: m.workspace.name, role: m.role })),
    canWrite: canWrite(active.role),
  };
});

/** For pages and layouts: redirects to /login when there is no valid session/workspace. */
export async function requireWorkspace(): Promise<WorkspaceContext> {
  const ctx = await getWorkspaceContext();
  if (ctx) return ctx;
  // Signed in but without any workspace (e.g. removed from the last one): send to recovery, not /login,
  // because /login bounces authenticated users back to /dashboard and would loop.
  redirect((await getSessionUser()) ? "/no-workspace" : "/login");
}
