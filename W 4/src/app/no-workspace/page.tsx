import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CreateWorkspaceForm } from "@/components/workspace/forms";
import { logoutAction } from "@/modules/auth/actions";
import { getSessionUser } from "@/modules/auth/session";
import { getWorkspaceContext } from "@/modules/workspaces/context";

export const metadata: Metadata = { title: "Create a workspace" };

export default async function NoWorkspacePage() {
  if (!(await getSessionUser())) redirect("/login");
  if (await getWorkspaceContext()) redirect("/dashboard");
  return (
    <main className="bg-glow flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-md space-y-4">
        <h1 className="text-xl font-semibold">You are not in a workspace</h1>
        <p className="text-sm text-muted">Create one, or open an invitation link someone sent you.</p>
        <CreateWorkspaceForm />
        <form action={logoutAction}>
          <Button type="submit" variant="ghost" size="sm">
            Sign out
          </Button>
        </form>
      </Card>
    </main>
  );
}
