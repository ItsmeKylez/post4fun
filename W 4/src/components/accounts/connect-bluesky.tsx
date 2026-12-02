"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { connectBlueskyAction } from "@/modules/accounts/actions";

export function ConnectBlueskyForm() {
  const [state, action, pending] = useActionState(connectBlueskyAction, {});
  return (
    <form action={action} className="space-y-3" autoComplete="off">
      <div>
        <Label htmlFor="bsky-handle">Bluesky handle</Label>
        <Input id="bsky-handle" name="identifier" placeholder="you.bsky.social" required />
      </div>
      <div>
        <Label htmlFor="bsky-pass">App password</Label>
        <Input id="bsky-pass" name="appPassword" type="password" placeholder="xxxx-xxxx-xxxx-xxxx" autoComplete="off" required />
        <p className="mt-1 text-xs text-muted">
          Create one in Bluesky under Settings → Privacy and security → App passwords. We never store it, only the session it creates.
        </p>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      {state.success && (
        <p role="status" className="text-sm text-success">
          {state.success}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Connecting…" : "Connect Bluesky"}
      </Button>
    </form>
  );
}
