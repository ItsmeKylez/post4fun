"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/modules/auth/actions";
import { switchWorkspaceAction } from "@/modules/workspaces/actions";
import { ACTIVE_NAV, PLANNED_NAV } from "@/components/app/nav-config";

type WorkspaceOption = { id: string; name: string };

function WorkspaceSwitcher({ workspaces, activeId }: { workspaces: WorkspaceOption[]; activeId: string }) {
  if (workspaces.length < 2) return null;
  return (
    <form action={switchWorkspaceAction} className="px-1">
      <label htmlFor="ws-switch" className="sr-only">
        Switch workspace
      </label>
      <select
        id="ws-switch"
        name="workspaceId"
        defaultValue={activeId}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="h-9 w-full rounded-lg border border-border bg-surface-2 px-2 text-sm text-foreground focus:border-accent focus:outline-none"
      >
        {workspaces.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
    </form>
  );
}

function Sidebar({
  workspaceName,
  workspaces,
  activeId,
  onNavigate,
}: {
  workspaceName: string;
  workspaces: WorkspaceOption[];
  activeId: string;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className="flex items-center gap-3 px-2 pt-1">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent font-bold shadow-glow">S</div>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-tight">SocialHub</p>
          <p className="truncate text-xs text-muted">{workspaceName}</p>
        </div>
      </div>

      <WorkspaceSwitcher workspaces={workspaces} activeId={activeId} />

      <nav aria-label="Main" className="flex flex-col gap-1">
        {ACTIVE_NAV.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                active ? "bg-accent/15 text-accent-2" : "text-muted hover:bg-surface-2 hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </Link>
          );
        })}
      </nav>

      <div>
        <p className="mb-2 px-3 text-xs font-medium uppercase tracking-wider text-muted/70">Planned</p>
        <ul className="flex flex-col gap-1">
          {PLANNED_NAV.map((item) => (
            <li
              key={item.label}
              className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-muted/50"
            >
              {item.label}
              <Badge>{item.milestone}</Badge>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function AppShell({
  workspaceName,
  workspaces,
  activeId,
  userName,
  children,
}: {
  workspaceName: string;
  workspaces: WorkspaceOption[];
  activeId: string;
  userName: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[16rem_1fr]">
      <aside className="sticky top-0 hidden h-screen border-r border-border bg-surface lg:block">
        <Sidebar workspaceName={workspaceName} workspaces={workspaces} activeId={activeId} />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button
            className="absolute inset-0 bg-black/60"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-border bg-surface">
            <Sidebar workspaceName={workspaceName} workspaces={workspaces} activeId={activeId} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-background/80 px-4 backdrop-blur sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={open ? "Close navigation" : "Open navigation"}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-sm text-muted sm:inline">{userName}</span>
            <form action={logoutAction}>
              <Button type="submit" variant="secondary" size="sm">
                <LogOut className="h-4 w-4" aria-hidden />
                Sign out
              </Button>
            </form>
          </div>
        </header>
        <main className="bg-glow flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
