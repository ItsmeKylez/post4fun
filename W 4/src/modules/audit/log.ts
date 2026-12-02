import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

type Client = Pick<typeof db, "auditEvent">;

/** Records a workspace-scoped audit event. Never put secrets or tokens in `metadata`. */
export async function recordAudit(
  event: {
    workspaceId: string;
    actorId: string | null;
    action: string;
    targetType?: string;
    targetId?: string;
    metadata?: Prisma.InputJsonValue;
  },
  client: Client = db,
): Promise<void> {
  await client.auditEvent.create({ data: event });
}
