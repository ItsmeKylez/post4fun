import { z } from "zod";

const MB = 1024 * 1024;

/** Accepted upload types. Platform-specific limits are enforced later, at publish time. */
export const MEDIA_TYPES = {
  "image/jpeg": { kind: "IMAGE", maxBytes: 20 * MB },
  "image/png": { kind: "IMAGE", maxBytes: 20 * MB },
  "image/webp": { kind: "IMAGE", maxBytes: 20 * MB },
  "image/gif": { kind: "IMAGE", maxBytes: 20 * MB },
  "video/mp4": { kind: "VIDEO", maxBytes: 4096 * MB },
  "video/quicktime": { kind: "VIDEO", maxBytes: 4096 * MB },
  "video/webm": { kind: "VIDEO", maxBytes: 4096 * MB },
} as const satisfies Record<string, { kind: "IMAGE" | "VIDEO"; maxBytes: number }>;

export type AllowedMimeType = keyof typeof MEDIA_TYPES;

export function isAllowedMimeType(value: string): value is AllowedMimeType {
  return Object.prototype.hasOwnProperty.call(MEDIA_TYPES, value);
}

export const uploadRequestSchema = z
  .object({
    filename: z.string().trim().min(1).max(200),
    mimeType: z.string().refine(isAllowedMimeType, "Unsupported file type"),
    sizeBytes: z.number().int().positive(),
  })
  .superRefine((val, ctx) => {
    if (!isAllowedMimeType(val.mimeType)) return;
    const max = MEDIA_TYPES[val.mimeType].maxBytes;
    if (val.sizeBytes > max) {
      ctx.addIssue({
        code: "custom",
        path: ["sizeBytes"],
        message: `File exceeds the ${Math.round(max / MB)} MB limit for this type`,
      });
    }
  });

/** Storage-safe filename: no path separators or control characters, bounded length. */
export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\\/]/g, "_")
    .replace(/[^\p{L}\p{N}._ -]/gu, "_")
    .replace(/\.{2,}/g, ".")
    .trim()
    .slice(0, 120);
  return cleaned.length > 0 && cleaned !== "." ? cleaned : "file";
}

export function buildStorageKey(workspaceId: string, assetId: string, filename: string): string {
  return `ws/${workspaceId}/media/${assetId}/${sanitizeFilename(filename)}`;
}
