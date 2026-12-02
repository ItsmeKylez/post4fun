"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { recordAudit } from "@/modules/audit/log";
import { createBlueskyConnector, isAppPasswordFormat } from "@/modules/platforms/bluesky/connector";
import { ConnectError } from "@/modules/platforms/types";
import { requireWorkspace } from "@/modules/workspaces/context";
import { canManage } from "@/modules/workspaces/roles";

export type AccountActionState = { error?: string; success?: string };

const connectSchema = z.object({
  identifier: z.string().trim().min(3, "Enter your Bluesky handle").max(253),
  appPassword: z.string().trim().max(64),
});

const ERROR_TEXT: Record<string, string> = {
  invalid_credentials: "Bluesky rejected this handle or app password.",
  auth_factor_required: "Bluesky asked for a two-factor code. Use an app password created in Bluesky settings.",
  rate_limited: "Bluesky is rate limiting logins. Wait a few minutes and try again.",
  unavailable: "Could not reach Bluesky. Try again shortly.",
  invalid_response: "Bluesky returned an unexpected response.",
};

/** Connect a Bluesky account to the active workspace. Admins and owners only. */
export async function connectBlueskyAction(_prev: AccountActionState, formData: FormData): Promise<AccountActionState> {
  const ctx = await requireWorkspace();
  if (!canManage(ctx.role)) return { error: "Only admins and owners can connect accounts." };

  const parsed = connectSchema.safeParse({
    identifier: formData.get("identifier"),
    appPassword: formData.get("appPassword"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  if (!isAppPasswordFormat(parsed.data.appPassword)) {
    return { error: "That does not look like an app password (xxxx-xxxx-xxxx-xxxx). Never enter your main Bluesky password." };
  }

  let identity;
  try {
    identity = await createBlueskyConnector().connect({
      identifier: parsed.data.identifier,
      secret: parsed.data.appPassword,
    });
  } catch (err) {
    if (err instanceof ConnectError) return { error: ERROR_TEXT[err.kind] };
    console.error("bluesky connect failed unexpectedly"); // never log the error object: it could carry request data
    return { error: "Could not connect the account." };
  }

  // Only the session tokens are stored (encrypted). The app password is discarded.
  const tokens = {
    accessTokenEnc: encryptSecret(identity.accessToken),
    refreshTokenEnc: identity.refreshToken ? encryptSecret(identity.refreshToken) : null,
    tokenExpiresAt: identity.tokenExpiresAt,
    scopes: identity.scopes,
    status: "ACTIVE" as const,
    lastCheckedAt: new Date(),
    displayName: identity.displayName,
  };
  const account = await db.socialAccount.upsert({
    where: {
      workspaceId_platform_externalId: { workspaceId: ctx.workspace.id, platform: "BLUESKY", externalId: identity.externalId },
    },
    create: {
      workspaceId: ctx.workspace.id,
      platform: "BLUESKY",
      externalId: identity.externalId,
      accountType: identity.accountType,
      ...tokens,
    },
    update: tokens,
    select: { id: true },
  });
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "account.connected",
    targetType: "SocialAccount",
    targetId: account.id,
    metadata: { platform: "BLUESKY", handle: identity.displayName },
  });
  revalidatePath("/accounts");
  return { success: `Connected ${identity.displayName}` };
}

export async function disconnectAccountAction(formData: FormData): Promise<void> {
  const ctx = await requireWorkspace();
  if (!canManage(ctx.role)) return;
  const id = z.string().min(1).max(64).safeParse(formData.get("accountId"));
  if (!id.success) return;
  // Scoped by workspace: an id from another workspace deletes nothing.
  const res = await db.socialAccount.deleteMany({ where: { id: id.data, workspaceId: ctx.workspace.id } });
  if (res.count > 0) {
    await recordAudit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "account.disconnected", targetType: "SocialAccount", targetId: id.data });
  }
  revalidatePath("/accounts");
}
