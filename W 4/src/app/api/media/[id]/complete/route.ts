import { db } from "@/lib/db";
import { headObjectSize } from "@/lib/storage";
import { json, withWorkspace } from "@/modules/media/http";
import { toMediaDTO } from "@/modules/media/serialize";

/**
 * Step 2 of an upload: confirm the object really exists in storage with the declared size
 * before marking the asset READY. Nothing is reported as uploaded on the client's word alone.
 */
export const POST = withWorkspace<{ id: string }>(async (ctx, _req, { id }) => {
  if (!ctx.canWrite) return json({ error: "forbidden" }, 403);

  const asset = await db.mediaAsset.findFirst({ where: { id, workspaceId: ctx.workspace.id } });
  if (!asset) return json({ error: "not_found" }, 404);
  if (asset.status === "READY") return json({ asset: toMediaDTO(asset) });

  const actual = await headObjectSize(asset.storageKey);
  if (actual === null) {
    return json({ error: "object_missing", message: "The file was not found in storage." }, 409);
  }
  if (BigInt(actual) !== asset.sizeBytes) {
    await db.mediaAsset.update({ where: { id: asset.id }, data: { status: "FAILED" } });
    return json({ error: "size_mismatch", message: "Uploaded size does not match the declared size." }, 409);
  }

  const updated = await db.mediaAsset.update({ where: { id: asset.id }, data: { status: "READY" } });
  return json({ asset: toMediaDTO(updated) });
});
