import { PrismaClient } from "@prisma/client";

export * from "@prisma/client";

const globalForPrisma = globalThis as unknown as { __estatehubPrisma?: PrismaClient };

/**
 * Shared Prisma client. A single instance is reused across hot reloads in
 * development to avoid exhausting database connections.
 */
export const prisma: PrismaClient =
  globalForPrisma.__estatehubPrisma ??
  new PrismaClient({
    log: process.env.PRISMA_LOG === "query" ? ["query", "warn", "error"] : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__estatehubPrisma = prisma;
}

export type TransactionClient = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
