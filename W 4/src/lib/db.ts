import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";

// NOTE: @/generated/prisma is produced by `npx prisma generate` (see README).
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: getEnv().DATABASE_URL });
  return new PrismaClient({ adapter });
}

function getClient(): PrismaClient {
  // Created on first use, not at import time: `next build` imports route modules while collecting
  // page data, and a build must not need DATABASE_URL / ENCRYPTION_KEY. Misconfiguration now
  // surfaces as a readable error on the first request instead.
  return (globalForPrisma.prisma ??= createClient());
}

export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
