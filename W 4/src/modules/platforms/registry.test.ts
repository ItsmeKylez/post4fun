import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getPlatformAdapter, listPlatformAdapters } from "@/modules/platforms/registry";
import { PLATFORM_IDS } from "@/modules/platforms/types";

function enumValues(source: string, pattern: RegExp): string[] {
  const body = source.match(pattern)?.[1] ?? "";
  return body.split(/[\s,']+/).filter((v) => /^[A-Z_]+$/.test(v));
}

describe("platform registry", () => {
  it("registers every platform exactly once", () => {
    const ids = listPlatformAdapters().map((a) => a.capabilities.id);
    expect(ids).toEqual([...PLATFORM_IDS]);
  });

  it("every adapter declares formats, operations, account types and permissions", () => {
    for (const { capabilities: c } of listPlatformAdapters()) {
      expect(c.contentFormats.length, c.id).toBeGreaterThan(0);
      expect(c.operations.length, c.id).toBeGreaterThan(0);
      expect(c.accountTypes.some((t) => t.canPublish), c.id).toBe(true);
      expect(c.permissions.length, c.id).toBeGreaterThan(0);
      expect(c.authMethods.length, c.id).toBeGreaterThan(0);
    }
  });

  it("does not assume feature parity (platforms differ)", () => {
    const formats = new Set(listPlatformAdapters().map((a) => a.capabilities.contentFormats.join("|")));
    expect(formats.size).toBeGreaterThan(1);
    expect(getPlatformAdapter("BLUESKY").capabilities.operations).not.toContain("native_schedule");
  });

  it("matches the Prisma Platform enum and the SQL migration", () => {
    const root = process.cwd();
    const schema = readFileSync(join(root, "prisma/schema.prisma"), "utf8");
    const sql = readFileSync(join(root, "prisma/migrations/20261202060000_init/migration.sql"), "utf8");
    expect(enumValues(schema, /enum Platform \{([^}]*)\}/)).toEqual([...PLATFORM_IDS]);
    expect(enumValues(sql, /CREATE TYPE "Platform" AS ENUM \(([^)]*)\)/)).toEqual([...PLATFORM_IDS]);
  });
});
