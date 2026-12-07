import type { prisma } from "@estatehub/database";
import { type Prisma, type TransactionClient } from "@estatehub/database";

export interface AuditEntry {
  action: string; // "<entity>.<verb>", e.g. "property.created"
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Prisma.InputJsonValue;
}

type ActorCtx = {
  organizationId: string;
  /** null for system jobs and public (unauthenticated) submissions. */
  userId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
};

/**
 * Appends an audit record. Pass the transaction client so the audit row
 * commits atomically with the change it describes. Rows are immutable
 * (enforced by a database trigger).
 */
export function audit(db: TransactionClient | typeof prisma, ctx: ActorCtx, entry: AuditEntry) {
  return db.auditLog.create({
    data: {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      summary: entry.summary,
      metadata: entry.metadata,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    },
  });
}
