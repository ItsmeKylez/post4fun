import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { isStorageConfigured } from "@/lib/env";
import { createUploadUrl } from "@/lib/storage";
import { json, withWorkspace } from "@/modules/media/http";
import { buildStorageKey, MEDIA_TYPES, uploadRequestSchema, type AllowedMimeType } from "@/modules/media/schemas";
import { toMediaDTO } from "@/modules/media/serialize";

/** List the active workspace's media (latest first). */
export const GET = withWorkspace(async (ctx) => {
  const rows = await db.mediaAsset.findMany({
    where: { workspaceId: ctx.workspace.id },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, filename: true, mimeType: true, kind: true, status: true, sizeBytes: true, createdAt: true },
  });
  return json({ assets: rows.map(toMediaDTO), storageConfigured: isStorageConfigured() });
});

/** Step 1 of an upload: validate, register a PENDING asset and return a presigned PUT URL. */
export const POST = withWorkspace(async (ctx, req) => {
  if (!ctx.canWrite) return json({ error: "forbidden" }, 403);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const parsed = uploadRequestSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: "validation_failed", details: parsed.error.flatten().fieldErrors }, 400);
  }
  const { filename, mimeType, sizeBytes } = parsed.data;

  const assetId = randomUUID();
  const storageKey = buildStorageKey(ctx.workspace.id, assetId, filename);

  // Fails with StorageNotConfiguredError (-> 503) before any row is created.
  const uploadUrl = await createUploadUrl(storageKey, mimeType);

  const asset = await db.mediaAsset.create({
    data: {
      id: assetId,
      workspaceId: ctx.workspace.id,
      uploadedById: ctx.user.id,
      kind: MEDIA_TYPES[mimeType as AllowedMimeType].kind,
      status: "PENDING",
      filename,
      mimeType,
      sizeBytes: BigInt(sizeBytes),
      storageKey,
    },
    select: { id: true, filename: true, mimeType: true, kind: true, status: true, sizeBytes: true, createdAt: true },
  });

  return json({ asset: toMediaDTO(asset), uploadUrl, method: "PUT", headers: { "Content-Type": mimeType } }, 201);
});
