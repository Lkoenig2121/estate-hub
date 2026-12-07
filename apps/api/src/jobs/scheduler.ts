import { prisma } from "@estatehub/database";
import { notificationSettingsSchema } from "@estatehub/types";
import { addUtcDays, daysBetween, startOfUtcDay } from "../lib/dates";
import { isoDate } from "../lib/mappers";
import { audit } from "../lib/audit";
import { notifyStaff, notifyTenant } from "../lib/notify";
import { markOverdueInvoices } from "../modules/finance/invoice.service";
import { releaseLeaseOccupancy } from "../modules/leases/lease.service";

const SYSTEM = { userId: null, ipAddress: null, userAgent: "estatehub-scheduler" };

/** Marks ACTIVE leases past their end date as EXPIRED and frees their units. */
export async function expireLeases() {
  const today = startOfUtcDay();
  const leases = await prisma.lease.findMany({
    where: { status: "ACTIVE", endDate: { lt: today } },
    include: { unit: { select: { unitNumber: true } }, property: { select: { name: true } } },
  });
  for (const lease of leases) {
    await prisma.$transaction(async (tx) => {
      await tx.lease.update({ where: { id: lease.id }, data: { status: "EXPIRED" } });
      await releaseLeaseOccupancy(tx, lease.id);
      await audit(tx, { organizationId: lease.organizationId, ...SYSTEM }, {
        action: "lease.expired",
        entityType: "Lease",
        entityId: lease.id,
        summary: `Lease for unit ${lease.unit.unitNumber} at ${lease.property.name} expired on ${isoDate(lease.endDate)}`,
      });
    });
  }
  return leases.length;
}

/** Sends one "lease expiring" notification per lease, at the organization's configured lead time. */
export async function notifyExpiringLeases() {
  const today = startOfUtcDay();
  const orgs = await prisma.organization.findMany({ select: { id: true, notificationSettings: true } });
  let sent = 0;
  for (const org of orgs) {
    const { leaseExpiringDays } = notificationSettingsSchema.parse(org.notificationSettings ?? {});
    const leases = await prisma.lease.findMany({
      where: { organizationId: org.id, status: "ACTIVE", renewal: null, endDate: { gte: today, lte: addUtcDays(today, leaseExpiringDays) } },
      include: { unit: { select: { unitNumber: true } }, property: { select: { name: true } }, tenants: true },
    });
    for (const lease of leases) {
      const link = `/leases/${lease.id}`;
      const already = await prisma.notification.count({ where: { organizationId: org.id, type: "LEASE_EXPIRING", link } });
      if (already) continue;
      const days = daysBetween(today, lease.endDate);
      await prisma.$transaction(async (tx) => {
        await notifyStaff(tx, org.id, {
          type: "LEASE_EXPIRING",
          title: `Lease expiring in ${days} days`,
          body: `Unit ${lease.unit.unitNumber} at ${lease.property.name} ends ${isoDate(lease.endDate)}.`,
          link,
        });
        for (const t of lease.tenants) {
          await notifyTenant(tx, org.id, t.tenantId, {
            type: "LEASE_EXPIRING",
            title: "Your lease is ending soon",
            body: `Your lease ends on ${isoDate(lease.endDate)}. Contact your property manager about renewal.`,
            link: "/portal/lease",
          });
        }
      });
      sent++;
    }
  }
  return sent;
}

export async function runScheduledJobs() {
  const [overdue, expired] = [await markOverdueInvoices(), await expireLeases()];
  const notified = await notifyExpiringLeases();
  if (overdue || expired || notified) {
    console.info(`[jobs] overdue invoices: ${overdue}, expired leases: ${expired}, expiry notices: ${notified}`);
  }
}

let timer: NodeJS.Timeout | null = null;

/** In-process scheduler (hourly). Replace with a queue/cron worker when scaling horizontally. */
export function startScheduler() {
  const run = () => runScheduledJobs().catch((err) => console.error("[jobs] failed:", err));
  setTimeout(run, 5_000).unref();
  timer = setInterval(run, 60 * 60_000);
  timer.unref();
}
