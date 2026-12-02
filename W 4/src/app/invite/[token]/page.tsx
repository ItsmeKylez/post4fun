import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { sha256Hex } from "@/lib/crypto";
import { getSessionUser } from "@/modules/auth/session";
import { acceptInvitationAction } from "@/modules/workspaces/actions";

export const metadata: Metadata = { title: "Workspace invitation" };
export const dynamic = "force-dynamic";

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  const user = await getSessionUser();
  const inv = await db.invitation.findUnique({
    where: { tokenHash: sha256Hex(token) },
    select: { email: true, role: true, acceptedAt: true, expiresAt: true, workspace: { select: { name: true } } },
  });
  const valid = inv && !inv.acceptedAt && inv.expiresAt > new Date();

  async function accept() {
    "use server";
    const res = await acceptInvitationAction(token);
    if (res.error) {
      redirect(`/invite/${encodeURIComponent(token)}?error=${encodeURIComponent(res.error)}`);
    }
  }

  return (
    <main className="bg-glow flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-md space-y-4">
        {!valid ? (
          <>
            <h1 className="text-xl font-semibold">Invitation unavailable</h1>
            <p className="text-sm text-muted">This invitation is invalid, already used, or has expired.</p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Join {inv.workspace.name}</h1>
            <p className="text-sm text-muted">
              You were invited as <strong>{inv.role.toLowerCase()}</strong> using <strong>{inv.email}</strong>.
            </p>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            {user ? (
              <form action={accept}>
                <Button type="submit">Accept invitation</Button>
              </form>
            ) : (
              <p className="text-sm text-muted">
                <Link className="text-accent-2 underline" href="/login">
                  Sign in
                </Link>{" "}
                or{" "}
                <Link className="text-accent-2 underline" href="/register">
                  create an account
                </Link>{" "}
                with {inv.email}, then open this link again.
              </p>
            )}
          </>
        )}
      </Card>
    </main>
  );
}
