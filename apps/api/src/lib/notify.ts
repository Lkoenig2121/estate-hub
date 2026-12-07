import type { prisma } from "@estatehub/database";
import { type NotificationType, type TransactionClient } from "@estatehub/database";

interface NotificationInput {
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
}

type Db = TransactionClient | typeof prisma;

/** Notifies every active owner/manager of the organization (optionally excluding the actor). */
export async function notifyStaff(db: Db, organizationId: string, input: NotificationInput, excludeUserId?: string) {
  const staff = await db.organizationMember.findMany({
    where: { organizationId, status: "ACTIVE", role: { in: ["OWNER", "MANAGER"] } },
    select: { userId: true },
  });
  const recipients = staff.map((s) => s.userId).filter((id) => id !== excludeUserId);
  if (!recipients.length) return;
  await db.notification.createMany({
    data: recipients.map((userId) => ({ organizationId, userId, ...input })),
  });
}

/** Notifies the portal account linked to a tenant, if any. */
export async function notifyTenant(db: Db, organizationId: string, tenantId: string, input: NotificationInput) {
  const tenant = await db.tenant.findFirst({ where: { id: tenantId, organizationId }, select: { userId: true } });
  if (!tenant?.userId) return;
  await db.notification.create({ data: { organizationId, userId: tenant.userId, ...input } });
}
