import type { Metadata } from "next";
import Link from "next/link";
import { Film, HardDrive, KeyRound, Users } from "lucide-react";
import { Badge, Card } from "@/components/ui/card";
import { db } from "@/lib/db";
import { isStorageConfigured } from "@/lib/env";
import { formatBytes } from "@/lib/utils";
import { requireWorkspace } from "@/modules/workspaces/context";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const ctx = await requireWorkspace();
  const workspaceId = ctx.workspace.id;

  const [media, accounts, members] = await Promise.all([
    db.mediaAsset.aggregate({
      where: { workspaceId, status: "READY" },
      _count: { _all: true },
      _sum: { sizeBytes: true },
    }),
    db.socialAccount.count({ where: { workspaceId } }),
    db.membership.count({ where: { workspaceId } }),
  ]);

  const stats = [
    { label: "Media files", value: String(media._count._all), icon: Film, href: "/media" },
    { label: "Storage used", value: formatBytes(Number(media._sum.sizeBytes ?? 0)), icon: HardDrive, href: "/media" },
    { label: "Connected accounts", value: String(accounts), icon: KeyRound, href: "/accounts" },
    { label: "Team members", value: String(members), icon: Users, href: "/workspace" },
  ];

  const storageReady = isStorageConfigured();

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome back, {ctx.user.name.split(" ")[0]}</h1>
        <p className="mt-1 text-sm text-muted">{ctx.workspace.name}</p>
      </div>

      <section aria-label="Workspace overview" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, icon: Icon, href }) => (
          <Link key={label} href={href} className="group">
            <Card className="transition-all duration-150 group-hover:border-accent/60 group-hover:shadow-glow">
              <div className="flex items-center justify-between text-muted">
                <span className="text-sm">{label}</span>
                <Icon className="h-4 w-4 text-accent-2" aria-hidden />
              </div>
              <p className="mt-3 text-2xl font-semibold tabular-nums">{value}</p>
            </Card>
          </Link>
        ))}
      </section>

      <section aria-label="Setup status">
        <Card>
          <h2 className="text-base font-semibold">Setup status</h2>
          <ul className="mt-4 divide-y divide-border text-sm">
            <li className="flex items-center justify-between py-3">
              <span>Account and workspace</span>
              <Badge tone="success">Ready</Badge>
            </li>
            <li className="flex items-center justify-between gap-4 py-3">
              <span>
                Media storage
                {!storageReady && (
                  <span className="mt-0.5 block text-xs text-muted">
                    Set the S3_* environment variables to enable uploads.
                  </span>
                )}
              </span>
              <Badge tone={storageReady ? "success" : "warning"}>{storageReady ? "Configured" : "Not configured"}</Badge>
            </li>
            <li className="flex items-center justify-between py-3">
              <span>Social platform connections</span>
              <Badge>Milestone 2</Badge>
            </li>
            <li className="flex items-center justify-between py-3">
              <span>Publishing and scheduling</span>
              <Badge>Milestone 3</Badge>
            </li>
          </ul>
        </Card>
      </section>
    </div>
  );
}
