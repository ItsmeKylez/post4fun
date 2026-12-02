"use client";

import { useActionState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import type { ActionState } from "@/modules/workspaces/actions";
import { changeRoleAction, createWorkspaceAction, inviteMemberAction, removeMemberAction } from "@/modules/workspaces/actions";

const selectClass =
  "h-10 rounded-lg border border-border bg-surface-2 px-3 text-sm text-foreground focus:border-accent focus:outline-none";

function Notice({ state }: { state: ActionState }) {
  if (state.error)
    return (
      <p role="alert" className="mt-2 text-sm text-danger">
        {state.error}
      </p>
    );
  if (state.success)
    return (
      <p role="status" className="mt-2 text-sm text-success">
        {state.success}
      </p>
    );
  return null;
}

export function CreateWorkspaceForm({ label = "Create workspace" }: { label?: string }) {
  const [state, action, pending] = useActionState(createWorkspaceAction, {});
  return (
    <form action={action} className="space-y-2">
      <Label htmlFor="ws-name">Workspace name</Label>
      <div className="flex gap-2">
        <Input id="ws-name" name="name" placeholder="Acme Studio" required maxLength={60} />
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : label}
        </Button>
      </div>
      <Notice state={state} />
    </form>
  );
}

export function InviteForm({ roles }: { roles: ("ADMIN" | "MEMBER" | "VIEWER")[] }) {
  const [state, action, pending] = useActionState(inviteMemberAction, {});
  // Empty on the server, window origin on the client (no setState-in-effect, no hydration mismatch).
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  return (
    <form action={action} className="space-y-2">
      <Label htmlFor="inv-email">Invite by email</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input id="inv-email" name="email" type="email" placeholder="teammate@company.com" required />
        <select name="role" aria-label="Role" defaultValue="MEMBER" className={selectClass}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {r.toLowerCase()}
            </option>
          ))}
        </select>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create invite"}
        </Button>
      </div>
      <Notice state={state} />
      {state.inviteLink && (
        <p className="break-all rounded-lg border border-border bg-surface-2 px-3 py-2 font-mono text-xs">
          {origin}
          {state.inviteLink}
        </p>
      )}
    </form>
  );
}

export function RoleForm({
  membershipId,
  current,
  roles,
}: {
  membershipId: string;
  current: string;
  roles: string[];
}) {
  const [state, action, pending] = useActionState(changeRoleAction, {});
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="membershipId" value={membershipId} />
      <select name="role" aria-label="Role" defaultValue={current} className={`${selectClass} h-8 py-0 text-xs`}>
        {[...new Set([current, ...roles])].map((r) => (
          <option key={r} value={r}>
            {r.toLowerCase()}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        Save
      </Button>
      {state.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
    </form>
  );
}

export function RemoveForm({ membershipId, isSelf }: { membershipId: string; isSelf: boolean }) {
  const [state, action, pending] = useActionState(removeMemberAction, {});
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="membershipId" value={membershipId} />
      <Button type="submit" size="sm" variant="danger" disabled={pending}>
        {isSelf ? "Leave" : "Remove"}
      </Button>
      {state.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
    </form>
  );
}
