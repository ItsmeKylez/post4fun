import { db } from "@/lib/db";
import { createDownloadUrl, deleteObject } from "@/lib/storage";
import { json, withWorkspace } from "@/modules/media/http";
import { canManage } from "@/modules/workspaces/roles";

/** Short-lived signed URL to view/download a READY asset. */
export const GET = withWorkspace<{ id: string }>(async (ctx, _req, { id }) => {
  const asset = await db.mediaAsset.findFirst({
    where: { id, workspaceId: ctx.workspace.id, status: "READY" },
    select: { storageKey: true },
  });
  if (!asset) return json({ error: "not_found" }, 404);
  return json({ url: await createDownloadUrl(asset.storageKey) });
});

/** Delete an asset. Uploaders can delete their own; admins/owners can delete any. */
export const DELETE = withWorkspace<{ id: string }>(async (ctx, _req, { id }) => {
  const asset = await db.mediaAsset.findFirst({
    where: { id, workspaceId: ctx.workspace.id },
    select: { id: true, storageKey: true, uploadedById: true },
  });
  if (!asset) return json({ error: "not_found" }, 404);

  const allowed = canManage(ctx.role) || (ctx.canWrite && asset.uploadedById === ctx.user.id);
  if (!allowed) return json({ error: "forbidden" }, 403);

  // Remove the object first: if storage fails the row remains, so nothing is orphaned silently.
  await deleteObject(asset.storageKey);
  await db.mediaAsset.delete({ where: { id: asset.id } });
  return json({ ok: true });
});
