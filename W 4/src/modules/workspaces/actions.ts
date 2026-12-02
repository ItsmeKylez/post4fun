"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { slugify } from "@/lib/utils";
import { recordAudit } from "@/modules/audit/log";
import { getSessionUser } from "@/modules/auth/session";
import { requireWorkspace, WORKSPACE_COOKIE } from "@/modules/workspaces/context";
import { canChangeRole, canInvite, canRemove, canRevokeInvitation } from "@/modules/workspaces/policy";
import type { Role } from "@/modules/workspaces/roles";
import { changeRoleSchema, createWorkspaceSchema, idSchema, inviteSchema } from "@/modules/workspaces/schemas";

export type ActionState = {
  error?: string;
  success?: string;
  /** One-time invite link, shown to the inviter once. Only its hash is stored. */
  inviteLink?: string;
};

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

async function setActiveWorkspace(workspaceId: string) {
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

function refresh() {
  revalidatePath("/", "layout");
}

/** Switch the active workspace. The id is validated against the caller's memberships. */
export async function switchWorkspaceAction(formData: FormData): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const id = idSchema.safeParse(formData.get("workspaceId"));
  if (!id.success) return;
  const membership = await db.membership.findUnique({
    where: { userId_workspaceId: { userId: user.id, workspaceId: id.data } },
    select: { workspaceId: true },
  });
  if (!membership) return; // not a member: ignore silently, never reveal whether the workspace exists
  await setActiveWorkspace(membership.workspaceId);
  refresh();
  redirect("/dashboard");
}

export async function createWorkspaceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const parsed = createWorkspaceSchema.safeParse({ name: formData.get("name") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid name" };

  const slug = `${slugify(parsed.data.name)}-${randomToken(4).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
  const workspace = await db.$transaction(async (tx) => {
    const ws = await tx.workspace.create({ data: { name: parsed.data.name, slug }, select: { id: true } });
    await tx.membership.create({ data: { userId: user.id, workspaceId: ws.id, role: "OWNER" } });
    await recordAudit({ workspaceId: ws.id, actorId: user.id, action: "workspace.created" }, tx);
    return ws;
  });
  await setActiveWorkspace(workspace.id);
  refresh();
  redirect("/workspace");
}

export async function inviteMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireWorkspace();
  const parsed = inviteSchema.safeParse({ email: formData.get("email"), role: formData.get("role") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { email, role } = parsed.data;

  const decision = canInvite(ctx.role, role);
  if (!decision.ok) return { error: decision.reason };

  const already = await db.membership.findFirst({
    where: { workspaceId: ctx.workspace.id, user: { email } },
    select: { id: true },
  });
  if (already) return { error: "That person is already a member" };

  const token = randomToken(32);
  await db.$transaction(async (tx) => {
    // One live invitation per email per workspace: replace any earlier pending one.
    await tx.invitation.deleteMany({ where: { workspaceId: ctx.workspace.id, email, acceptedAt: null } });
    const inv = await tx.invitation.create({
      data: {
        workspaceId: ctx.workspace.id,
        email,
        role,
        tokenHash: sha256Hex(token),
        invitedById: ctx.user.id,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
      select: { id: true },
    });
    await recordAudit(
      { workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "invitation.created", targetType: "Invitation", targetId: inv.id, metadata: { email, role } },
      tx,
    );
  });
  refresh();
  // No email delivery exists yet (limitation): the inviter shares this link manually.
  return { success: `Invitation created for ${email}. Share this link with them; it is shown only once.`, inviteLink: `/invite/${token}` };
}

export async function revokeInvitationAction(formData: FormData): Promise<void> {
  const ctx = await requireWorkspace();
  if (!canRevokeInvitation(ctx.role).ok) return;
  const id = idSchema.safeParse(formData.get("invitationId"));
  if (!id.success) return;
  // Scoped by workspace: an id from another workspace deletes nothing.
  const res = await db.invitation.deleteMany({ where: { id: id.data, workspaceId: ctx.workspace.id, acceptedAt: null } });
  if (res.count > 0) {
    await recordAudit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "invitation.revoked", targetType: "Invitation", targetId: id.data });
  }
  refresh();
}

export async function acceptInvitationAction(token: string): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const tokenHash = sha256Hex(token);

  const result = await db.$transaction(async (tx) => {
    const inv = await tx.invitation.findUnique({ where: { tokenHash } });
    if (!inv || inv.acceptedAt || inv.expiresAt.getTime() <= Date.now()) {
      return { error: "This invitation is invalid or has expired." } as const;
    }
    const me = await tx.user.findUnique({ where: { id: user.id }, select: { email: true } });
    if (!me || me.email !== inv.email) {
      return { error: `This invitation was sent to a different email address than your account (${user.email}).` } as const;
    }
    await tx.membership.upsert({
      where: { userId_workspaceId: { userId: user.id, workspaceId: inv.workspaceId } },
      create: { userId: user.id, workspaceId: inv.workspaceId, role: inv.role },
      update: {}, // already a member: never change an existing role through an invitation
    });
    await tx.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
    await recordAudit({ workspaceId: inv.workspaceId, actorId: user.id, action: "invitation.accepted", targetType: "Invitation", targetId: inv.id }, tx);
    return { workspaceId: inv.workspaceId } as const;
  });

  if ("error" in result) return { error: result.error };
  await setActiveWorkspace(result.workspaceId);
  refresh();
  redirect("/workspace");
}

/** Runs a membership mutation inside a serializable transaction so the last-owner rule cannot be raced. */
async function mutateMembership(
  membershipId: string,
  run: (args: {
    tx: Parameters<Parameters<typeof db.$transaction>[0]>[0];
    target: { id: string; userId: string; role: Role };
    ownerCount: number;
    ctx: Awaited<ReturnType<typeof requireWorkspace>>;
  }) => Promise<ActionState>,
): Promise<ActionState> {
  const ctx = await requireWorkspace();
  const id = idSchema.safeParse(membershipId);
  if (!id.success) return { error: "Invalid member" };
  try {
    const res = await db.$transaction(
      async (tx) => {
        // Re-read the actor's own role inside the transaction; the cached context may be stale.
        const actor = await tx.membership.findUnique({
          where: { userId_workspaceId: { userId: ctx.user.id, workspaceId: ctx.workspace.id } },
          select: { role: true },
        });
        if (!actor) return { error: "You are no longer a member of this workspace" } as ActionState;
        const target = await tx.membership.findFirst({
          where: { id: id.data, workspaceId: ctx.workspace.id },
          select: { id: true, userId: true, role: true },
        });
        if (!target) return { error: "Member not found" } as ActionState;
        const ownerCount = await tx.membership.count({ where: { workspaceId: ctx.workspace.id, role: "OWNER" } });
        return run({ tx, target, ownerCount, ctx: { ...ctx, role: actor.role } });
      },
      { isolationLevel: "Serializable" },
    );
    refresh();
    return res;
  } catch (err) {
    if ((err as { code?: string }).code === "P2034") return { error: "Another change happened at the same time. Please try again." };
    console.error("membership mutation failed", err);
    return { error: "Something went wrong. Please try again." };
  }
}

export async function changeRoleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = changeRoleSchema.safeParse({ membershipId: formData.get("membershipId"), role: formData.get("role") });
  if (!parsed.success) return { error: "Invalid input" };
  return mutateMembership(parsed.data.membershipId, async ({ tx, target, ownerCount, ctx }) => {
    const d = canChangeRole({ actor: ctx.role, isSelf: target.userId === ctx.user.id, target: target.role, next: parsed.data.role, ownerCount });
    if (!d.ok) return { error: d.reason };
    await tx.membership.update({ where: { id: target.id }, data: { role: parsed.data.role } });
    await recordAudit(
      { workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "member.role_changed", targetType: "Membership", targetId: target.id, metadata: { from: target.role, to: parsed.data.role } },
      tx,
    );
    return { success: "Role updated" };
  });
}

export async function removeMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const membershipId = String(formData.get("membershipId") ?? "");
  let left = false;
  const res = await mutateMembership(membershipId, async ({ tx, target, ownerCount, ctx }) => {
    const isSelf = target.userId === ctx.user.id;
    const d = canRemove({ actor: ctx.role, isSelf, target: target.role, ownerCount });
    if (!d.ok) return { error: d.reason };
    await tx.membership.delete({ where: { id: target.id } });
    await recordAudit(
      { workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: isSelf ? "member.left" : "member.removed", targetType: "Membership", targetId: target.id, metadata: { role: target.role } },
      tx,
    );
    left = isSelf;
    return { success: isSelf ? "You left the workspace" : "Member removed" };
  });
  if (left && res.success) {
    (await cookies()).delete(WORKSPACE_COOKIE);
    redirect("/dashboard"); // context falls back to another workspace, or /login when none remain
  }
  return res;
}
