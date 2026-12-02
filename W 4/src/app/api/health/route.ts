import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Liveness + readiness. Reports only a coarse reason (never values or connection strings):
 * "config" = missing/invalid environment variable names, "database" = unreachable,
 * "migrations" = reachable but tables missing.
 */
export async function GET() {
  const time = new Date().toISOString();
  try {
    await db.$queryRaw`SELECT 1`;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("Invalid environment configuration")) {
      // Names of the offending variables only; getEnv() never includes their values.
      return NextResponse.json({ status: "degraded", db: "down", reason: "config", detail: msg }, { status: 503 });
    }
    console.error("health: database check failed", err);
    return NextResponse.json({ status: "degraded", db: "down", reason: "database", time }, { status: 503 });
  }
  try {
    await db.user.count();
  } catch (err) {
    console.error("health: tables missing?", err);
    return NextResponse.json({ status: "degraded", db: "up", reason: "migrations", time }, { status: 503 });
  }
  return NextResponse.json({ status: "ok", db: "up", time });
}
