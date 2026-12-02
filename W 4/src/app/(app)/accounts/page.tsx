import type { Metadata } from "next";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConnectBlueskyForm } from "@/components/accounts/connect-bluesky";
import { db } from "@/lib/db";
import { disconnectAccountAction } from "@/modules/accounts/actions";
import { canManage } from "@/modules/workspaces/roles";
import { listPlatformAdapters } from "@/modules/platforms/registry";
import { requireWorkspace } from "@/modules/workspaces/context";

export const metadata: Metadata = { title: "Accounts" };

export default async function AccountsPage() {
  const ctx = await requireWorkspace();

  // Never select token columns: they must not leave the server.
  const accounts = await db.socialAccount.findMany({
    where: { workspaceId: ctx.workspace.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, platform: true, displayName: true, accountType: true, status: true },
  });
  const adapters = listPlatformAdapters();

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Accounts</h1>
        <p className="mt-1 text-sm text-muted">Connected social accounts for this workspace.</p>
      </div>

      <Card>
        {accounts.length === 0 ? (
          <p className="text-sm text-muted">
            No accounts connected yet.
          </p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {accounts.map((a) => (
              <li key={a.id} className="flex items-center justify-between py-3">
                <span>
                  {a.displayName} <span className="text-muted">· {a.platform} · {a.accountType}</span>
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={a.status === "ACTIVE" ? "success" : "warning"}>{a.status}</Badge>
                  {canManage(ctx.role) && (
                    <form action={disconnectAccountAction}>
                      <input type="hidden" name="accountId" value={a.id} />
                      <Button type="submit" size="sm" variant="danger">
                        Disconnect
                      </Button>
                    </form>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {canManage(ctx.role) && (
        <Card>
          <h2 className="mb-3 text-base font-semibold">Connect Bluesky</h2>
          <ConnectBlueskyForm />
        </Card>
      )}

      <section aria-label="Platforms">
        <h2 className="mb-3 text-base font-semibold">Platforms</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {adapters.map(({ capabilities: c }) => (
            <Card key={c.id} className="p-4">
              <div className="flex items-center justify-between">
                <p className="font-medium">{c.displayName}</p>
                <Badge tone={c.id === "BLUESKY" ? "success" : "neutral"}>{c.id === "BLUESKY" ? "Connectable" : "Not connectable yet"}</Badge>
              </div>
              <p className="mt-2 text-xs text-muted">Formats: {c.contentFormats.join(", ").replaceAll("_", " ")}</p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
