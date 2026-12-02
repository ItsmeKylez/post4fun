"use client";

import { useCallback, useRef, useState } from "react";
import { ExternalLink, Image as ImageIcon, Loader2, Trash2, Upload, Video } from "lucide-react";
import { Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/utils";
import type { MediaAssetDTO } from "@/modules/media/serialize";

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message ?? data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

export function MediaLibrary({
  initialAssets,
  storageConfigured,
  canWrite,
  canManage,
  currentUserId,
  uploaderIds,
}: {
  initialAssets: MediaAssetDTO[];
  storageConfigured: boolean;
  canWrite: boolean;
  canManage: boolean;
  currentUserId: string;
  uploaderIds: Record<string, string>;
}) {
  const [assets, setAssets] = useState(initialAssets);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const upload = useCallback(async (file: File) => {
    setError(null);
    setBusy(`Uploading ${file.name}…`);
    try {
      const created = await api<{ asset: MediaAssetDTO; uploadUrl: string; headers: Record<string, string> }>(
        "/api/media",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filename: file.name, mimeType: file.type, sizeBytes: file.size }),
        },
      );
      setAssets((prev) => [created.asset, ...prev]);

      const put = await fetch(created.uploadUrl, { method: "PUT", headers: created.headers, body: file });
      if (!put.ok) throw new Error(`Storage rejected the upload (${put.status}). Check the bucket CORS settings.`);

      const done = await api<{ asset: MediaAssetDTO }>(`/api/media/${created.asset.id}/complete`, { method: "POST" });
      setAssets((prev) => prev.map((a) => (a.id === done.asset.id ? done.asset : a)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(null);
    }
  }, []);

  async function remove(id: string) {
    setError(null);
    try {
      await api(`/api/media/${id}`, { method: "DELETE" });
      setAssets((prev) => prev.filter((a) => a.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
  }

  async function open(id: string) {
    setError(null);
    try {
      const { url } = await api<{ url: string }>(`/api/media/${id}`);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open file");
    }
  }

  return (
    <div className="space-y-4">
      {!storageConfigured && (
        <p className="rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
          Object storage is not configured on this server, so uploads are disabled. Set the S3_* environment variables.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {canWrite && (
        <div className="flex items-center gap-3">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
          <Button onClick={() => inputRef.current?.click()} disabled={!storageConfigured || busy !== null}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}
            Upload file
          </Button>
          {busy && <span className="text-sm text-muted">{busy}</span>}
        </div>
      )}

      {assets.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-surface px-6 py-14 text-center text-sm text-muted">
          No media yet. {canWrite ? "Upload an image or video to get started." : "Ask a member to upload media."}
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {assets.map((a) => {
            const mayDelete = canManage || (canWrite && uploaderIds[a.id] === currentUserId);
            return (
              <li key={a.id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-accent-2">
                  {a.kind === "VIDEO" ? <Video className="h-5 w-5" aria-hidden /> : <ImageIcon className="h-5 w-5" aria-hidden />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.filename}</p>
                  <p className="text-xs text-muted">
                    {formatBytes(a.sizeBytes)} · {new Date(a.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <Badge tone={a.status === "READY" ? "success" : a.status === "FAILED" ? "danger" : "warning"}>
                  {a.status === "READY" ? "Ready" : a.status === "FAILED" ? "Failed" : "Pending"}
                </Badge>
                {a.status === "READY" && (
                  <Button variant="ghost" size="icon" aria-label={`Open ${a.filename}`} onClick={() => void open(a.id)}>
                    <ExternalLink className="h-4 w-4" />
                  </Button>
                )}
                {mayDelete && (
                  <Button variant="ghost" size="icon" aria-label={`Delete ${a.filename}`} onClick={() => void remove(a.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
