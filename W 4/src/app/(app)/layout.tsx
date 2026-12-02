import { AppShell } from "@/components/app/app-shell";
import { requireWorkspace } from "@/modules/workspaces/context";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireWorkspace();
  return (
    <AppShell
      workspaceName={ctx.workspace.name}
      workspaces={ctx.workspaces.map((w) => ({ id: w.id, name: w.name }))}
      activeId={ctx.workspace.id}
      userName={ctx.user.name}
    >
      {children}
    </AppShell>
  );
}
