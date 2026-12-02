import type { Metadata } from "next";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CreateWorkspaceForm, InviteForm, RemoveForm, RoleForm } from "@/components/workspace/forms";
import { db } from "@/lib/db";
import { revokeInvitationAction } from "@/modules/workspaces/actions";
import { requireWorkspace } from "@/modules/workspaces/context";
import { assignableRoles, canChangeRole, canRemove } from "@/modules/workspaces/policy";
import { hasRole } from "@/modules/workspaces/roles";

export const metadata: Metadata = { title: "Workspace" };

export default async function WorkspacePage() {
  const ctx = await requireWorkspace();
  const isAdmin = hasRole(ctx.role, "ADMIN");

  const [members, invitations, audit] = await Promise.all([
    db.membership.findMany({
      where: { workspaceId: ctx.workspace.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, role: true, userId: true, user: { select: { name: true, email: true } } },
    }),
    isAdmin
      ? db.invitation.findMany({
          where: { workspaceId: ctx.workspace.id, acceptedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: "desc" },
          select: { id: true, email: true, role: true, expiresAt: true },
        })
      : Promise.resolve([]),
    isAdmin
      ? db.auditEvent.findMany({
          where: { workspaceId: ctx.workspace.id },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: { id: true, action: true, createdAt: true, metadata: true },
        })
      : Promise.resolve([]),
  ]);
  const ownerCount = members.filter((m) => m.role === "OWNER").length;
  const inviteRoles = assignableRoles(ctx.role).filter((r): r is "ADMIN" | "MEMBER" | "VIEWER" => r !== "OWNER");

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{ctx.workspace.name}</h1>
        <p className="mt-1 text-sm text-muted">Your role: {ctx.role.toLowerCase()}</p>
      </div>

      <Card>
        <h2 className="mb-3 text-base font-semibold">Members</h2>
        <ul className="divide-y divide-border text-sm">
          {members.map((m) => {
            const isSelf = m.userId === ctx.user.id;
            const roleOptions = assignableRoles(ctx.role).filter(
              (r) => canChangeRole({ actor: ctx.role, isSelf, target: m.role, next: r, ownerCount }).ok,
            );
            const removable = canRemove({ actor: ctx.role, isSelf, target: m.role, ownerCount }).ok;
            return (
              <li key={m.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="min-w-0 truncate">
                  {m.user.name} <span className="text-muted">· {m.user.email}</span>
                  {isSelf && <span className="text-muted"> (you)</span>}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {roleOptions.length > 0 ? (
                    <RoleForm membershipId={m.id} current={m.role} roles={roleOptions} />
                  ) : (
                    <Badge tone={m.role === "OWNER" ? "accent" : "neutral"}>{m.role.toLowerCase()}</Badge>
                  )}
                  {removable && <RemoveForm membershipId={m.id} isSelf={isSelf} />}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      {isAdmin && (
        <Card>
          <h2 className="mb-3 text-base font-semibold">Invitations</h2>
          <InviteForm roles={inviteRoles} />
          {invitations.length > 0 && (
            <ul className="mt-4 divide-y divide-border text-sm">
              {invitations.map((i) => (
                <li key={i.id} className="flex items-center justify-between py-2">
                  <span>
                    {i.email} <span className="text-muted">· {i.role.toLowerCase()} · expires {i.expiresAt.toISOString().slice(0, 10)}</span>
                  </span>
                  <form action={revokeInvitationAction}>
                    <input type="hidden" name="invitationId" value={i.id} />
                    <Button type="submit" size="sm" variant="ghost">
                      Revoke
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-muted">
            Email delivery is not built yet: copy the link and send it yourself. The invited person must sign in with the invited email address.
          </p>
        </Card>
      )}

      <Card>
        <h2 className="mb-3 text-base font-semibold">New workspace</h2>
        <CreateWorkspaceForm />
      </Card>

      {isAdmin && audit.length > 0 && (
        <Card>
          <h2 className="mb-3 text-base font-semibold">Recent activity</h2>
          <ul className="divide-y divide-border text-sm">
            {audit.map((a) => (
              <li key={a.id} className="flex justify-between py-2">
                <span className="font-mono text-xs">{a.action}</span>
                <time className="text-xs text-muted" dateTime={a.createdAt.toISOString()}>
                  {a.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC
                </time>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
