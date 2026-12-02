import type { Metadata } from "next";
import { MediaLibrary } from "@/components/media/media-library";
import { db } from "@/lib/db";
import { isStorageConfigured } from "@/lib/env";
import { toMediaDTO } from "@/modules/media/serialize";
import { requireWorkspace } from "@/modules/workspaces/context";
import { canManage } from "@/modules/workspaces/roles";

export const metadata: Metadata = { title: "Media Library" };

export default async function MediaPage() {
  const ctx = await requireWorkspace();

  const rows = await db.mediaAsset.findMany({
    where: { workspaceId: ctx.workspace.id },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      filename: true,
      mimeType: true,
      kind: true,
      status: true,
      sizeBytes: true,
      createdAt: true,
      uploadedById: true,
    },
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Media Library</h1>
        <p className="mt-1 text-sm text-muted">Images and videos stored for this workspace.</p>
      </div>
      <MediaLibrary
        initialAssets={rows.map(toMediaDTO)}
        storageConfigured={isStorageConfigured()}
        canWrite={ctx.canWrite}
        canManage={canManage(ctx.role)}
        currentUserId={ctx.user.id}
        uploaderIds={Object.fromEntries(rows.map((r) => [r.id, r.uploadedById]))}
      />
    </div>
  );
}
