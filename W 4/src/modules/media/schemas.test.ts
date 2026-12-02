import { describe, expect, it } from "vitest";
import { buildStorageKey, sanitizeFilename, uploadRequestSchema } from "@/modules/media/schemas";

describe("uploadRequestSchema", () => {
  it("accepts a supported video", () => {
    expect(uploadRequestSchema.safeParse({ filename: "a.mp4", mimeType: "video/mp4", sizeBytes: 5_000_000 }).success).toBe(true);
  });

  it("rejects unsupported types", () => {
    expect(uploadRequestSchema.safeParse({ filename: "a.exe", mimeType: "application/x-msdownload", sizeBytes: 10 }).success).toBe(false);
    expect(uploadRequestSchema.safeParse({ filename: "a.svg", mimeType: "image/svg+xml", sizeBytes: 10 }).success).toBe(false);
  });

  it("enforces per-type size limits", () => {
    expect(uploadRequestSchema.safeParse({ filename: "a.png", mimeType: "image/png", sizeBytes: 21 * 1024 * 1024 }).success).toBe(false);
    expect(uploadRequestSchema.safeParse({ filename: "a.png", mimeType: "image/png", sizeBytes: 1024 }).success).toBe(true);
  });

  it("rejects zero, negative and fractional sizes", () => {
    for (const sizeBytes of [0, -5, 1.5]) {
      expect(uploadRequestSchema.safeParse({ filename: "a.png", mimeType: "image/png", sizeBytes }).success).toBe(false);
    }
  });

  it("does not treat prototype keys as allowed mime types", () => {
    expect(uploadRequestSchema.safeParse({ filename: "a", mimeType: "constructor", sizeBytes: 1 }).success).toBe(false);
  });
});

describe("storage keys", () => {
  it("strips path traversal and separators from filenames", () => {
    expect(sanitizeFilename("../../etc/passwd")).not.toMatch(/[\\/]/);
    expect(sanitizeFilename("..")).toBe("file");
    expect(sanitizeFilename("a/b\\c.png")).toBe("a_b_c.png");
  });

  it("scopes keys to the workspace and asset", () => {
    expect(buildStorageKey("ws1", "as1", "clip.mp4")).toBe("ws/ws1/media/as1/clip.mp4");
  });
});
