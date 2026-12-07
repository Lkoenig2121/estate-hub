import { prisma, type LeaseStatus, type Prisma, type TransactionClient } from "@estatehub/database";
import {
  LEASE_TRANSITIONS,
  type LeaseCreateInput,
  type LeaseDto,
  type leaseListQuery,
  type leaseRenewSchema,
  type leaseTerminateSchema,
  type leaseUpdateSchema,
} from "@estatehub/types";
import type { z } from "zod";
import { audit } from "../../lib/audit";
import { addUtcDays, addUtcMonths, daysBetween, startOfUtcDay } from "../../lib/dates";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { pageMeta, paginate } from "../../lib/http";
import { fullName, isoDate } from "../../lib/mappers";
import { dec, money } from "../../lib/money";
import { notifyTenant } from "../../lib/notify";
import { byProperty } from "../../lib/scope";

type Ctx = Express.AccessContext;

export const leaseInclude = {
  property: { select: { id: true, name: true } },
  unit: { select: { id: true, unitNumber: true } },
  tenants: {
    include: { tenant: { select: { id: true, firstName: true, lastName: true, email: true } } },
    orderBy: { isPrimary: "desc" },
  },
  renewal: { select: { id: true } },
} satisfies Prisma.LeaseInclude;

type LeaseRow = Prisma.LeaseGetPayload<{ include: typeof leaseInclude }>;

async function leaseBalances(organizationId: string, leaseIds: string[]) {
  if (!leaseIds.length) return new Map<string, string>();
  const rows = await prisma.invoice.groupBy({
    by: ["leaseId"],
    where: { organizationId, leaseId: { in: leaseIds }, status: { in: ["OPEN", "PARTIALLY_PAID", "OVERDUE"] } },
    _sum: { amount: true, amountPaid: true },
  });
  return new Map(rows.map((r) => [r.leaseId!, money(dec(r._sum.amount).minus(dec(r._sum.amountPaid)))]));
}

export function toLease(l: LeaseRow, balance = "0.00"): LeaseDto {
  return {
    id: l.id,
    status: l.status,
    property: l.property,
    unit: l.unit,
    tenants: l.tenants.map((lt) => ({ id: lt.tenant.id, name: fullName(lt.tenant), email: lt.tenant.email, isPrimary: lt.isPrimary })),
    startDate: isoDate(l.startDate)!,
    endDate: isoDate(l.endDate)!,
    monthlyRent: money(l.monthlyRent),
    securityDeposit: money(l.securityDeposit),
    rentDueDay: l.rentDueDay,
    renewedFromId: l.renewedFromId,
    renewalId: l.renewal?.id ?? null,
    terminatedAt: isoDate(l.terminatedAt),
    notes: l.notes,
    daysUntilExpiry: l.status === "ACTIVE" ? daysBetween(new Date(), l.endDate) : null,
    outstandingBalance: balance,
    createdAt: l.createdAt.toISOString(),
  };
}

async function findScoped(ctx: Ctx, id: string) {
  const lease = await prisma.lease.findFirst({ where: { id, ...byProperty(ctx) }, include: leaseInclude });
  if (!lease) throw notFound("Lease");
  return lease;
}

/** After a lease stops being active: free the unit and mark tenants without other leases as past. */
export async function releaseLeaseOccupancy(tx: TransactionClient, leaseId: string) {
  const lease = await tx.lease.findUniqueOrThrow({ where: { id: leaseId }, include: { tenants: true } });
  const otherActive = await tx.lease.count({ where: { unitId: lease.unitId, status: "ACTIVE", id: { not: leaseId } } });
  if (!otherActive) await tx.unit.update({ where: { id: lease.unitId }, data: { status: "VACANT" } });
  for (const { tenantId } of lease.tenants) {
    const active = await tx.leaseTenant.count({ where: { tenantId, lease: { status: "ACTIVE", id: { not: leaseId } } } });
    if (!active) await tx.tenant.update({ where: { id: tenantId }, data: { status: "PAST" } });
  }
}

async function occupy(tx: TransactionClient, unitId: string, tenantIds: string[]) {
  await tx.unit.update({ where: { id: unitId }, data: { status: "OCCUPIED", availableFrom: null } });
  await tx.tenant.updateMany({ where: { id: { in: tenantIds } }, data: { status: "ACTIVE" } });
}

export const leaseService = {
  async list(ctx: Ctx, q: z.infer<typeof leaseListQuery>) {
    const today = startOfUtcDay();
    const where: Prisma.LeaseWhereInput = {
      ...byProperty(ctx),
      ...(q.status ? { status: q.status } : {}),
      ...(q.propertyId ? { propertyId: q.propertyId } : {}),
      ...(q.tenantId ? { tenants: { some: { tenantId: q.tenantId } } } : {}),
      ...(q.expiringWithinDays
        ? { status: "ACTIVE", endDate: { gte: today, lte: addUtcDays(today, q.expiringWithinDays) } }
        : {}),
      ...(q.search
        ? {
            OR: [
              { unit: { unitNumber: { contains: q.search, mode: "insensitive" } } },
              { property: { name: { contains: q.search, mode: "insensitive" } } },
              { tenants: { some: { tenant: { OR: [
                { firstName: { contains: q.search, mode: "insensitive" } },
                { lastName: { contains: q.search, mode: "insensitive" } },
              ] } } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.LeaseOrderByWithRelationInput =
      q.sort === "startDate" || q.sort === "monthlyRent" || q.sort === "createdAt"
        ? { [q.sort]: q.order }
        : { endDate: q.expiringWithinDays ? "asc" : q.order };
    const [rows, total] = await Promise.all([
      prisma.lease.findMany({ where, include: leaseInclude, orderBy, ...paginate(q.page, q.pageSize) }),
      prisma.lease.count({ where }),
    ]);
    const bal = await leaseBalances(ctx.organizationId, rows.map((r) => r.id));
    return { data: rows.map((r) => toLease(r, bal.get(r.id))), meta: pageMeta(q.page, q.pageSize, total) };
  },

  async get(ctx: Ctx, id: string) {
    const lease = await findScoped(ctx, id);
    const bal = await leaseBalances(ctx.organizationId, [id]);
    return toLease(lease, bal.get(id));
  },

  async create(ctx: Ctx, input: LeaseCreateInput) {
    const unit = await prisma.unit.findFirst({
      where: { id: input.unitId, ...byProperty(ctx), archivedAt: null },
      include: { property: { select: { name: true, archivedAt: true } } },
    });
    if (!unit) throw notFound("Unit");
    if (unit.property.archivedAt) throw conflict("Cannot lease a unit of an archived property");

    const tenantIds = [...new Set(input.tenantIds)];
    const tenants = await prisma.tenant.findMany({
      where: { id: { in: tenantIds }, organizationId: ctx.organizationId, archivedAt: null },
    });
    if (tenants.length !== tenantIds.length) throw badRequest("One or more tenants were not found", { tenantIds: ["Invalid tenant"] });
    const primaryId = input.primaryTenantId && tenantIds.includes(input.primaryTenantId) ? input.primaryTenantId : tenantIds[0];

    if (input.status === "ACTIVE") {
      const active = await prisma.lease.count({ where: { unitId: unit.id, status: "ACTIVE" } });
      if (active) throw conflict(`Unit ${unit.unitNumber} already has an active lease`);
    }

    const lease = await prisma.$transaction(async (tx) => {
      const created = await tx.lease.create({
        data: {
          organizationId: ctx.organizationId,
          propertyId: unit.propertyId,
          unitId: unit.id,
          status: input.status,
          startDate: input.startDate,
          endDate: input.endDate,
          monthlyRent: input.monthlyRent,
          securityDeposit: input.securityDeposit,
          rentDueDay: input.rentDueDay,
          notes: input.notes,
          tenants: { create: tenantIds.map((tenantId) => ({ tenantId, isPrimary: tenantId === primaryId })) },
        },
      });
      if (input.status === "ACTIVE") await occupy(tx, unit.id, tenantIds);
      await audit(tx, ctx, {
        action: "lease.created",
        entityType: "Lease",
        entityId: created.id,
        summary: `Created ${input.status.toLowerCase()} lease for unit ${unit.unitNumber} at ${unit.property.name}`,
        metadata: { tenants: tenants.map(fullName), monthlyRent: input.monthlyRent },
      });
      return created;
    });
    return this.get(ctx, lease.id);
  },

  async update(ctx: Ctx, id: string, input: z.infer<typeof leaseUpdateSchema>) {
    const lease = await findScoped(ctx, id);
    const nextStatus = input.status;
    if (nextStatus && nextStatus !== lease.status) {
      if (!LEASE_TRANSITIONS[lease.status].includes(nextStatus)) {
        throw conflict(`A ${lease.status.toLowerCase()} lease cannot be changed to ${nextStatus.toLowerCase()}`);
      }
      if (nextStatus === "RENEWED") throw badRequest("Use the renew action to renew a lease");
      if (nextStatus === "TERMINATED") throw badRequest("Use the terminate action to end a lease early");
    }
    if (["TERMINATED", "RENEWED"].includes(lease.status) && Object.keys(input).length) {
      throw conflict("Closed leases cannot be edited");
    }
    const start = input.startDate ?? lease.startDate;
    const end = input.endDate ?? lease.endDate;
    if (end <= start) throw badRequest("End date must be after start date", { endDate: ["Must be after start date"] });

    if (nextStatus === "ACTIVE" && lease.status !== "ACTIVE") {
      const active = await prisma.lease.count({ where: { unitId: lease.unitId, status: "ACTIVE" } });
      if (active) throw conflict(`Unit ${lease.unit.unitNumber} already has an active lease`);
    }

    await prisma.$transaction(async (tx) => {
      await tx.lease.update({ where: { id }, data: input });
      if (nextStatus === "ACTIVE" && lease.status !== "ACTIVE") {
        await occupy(tx, lease.unitId, lease.tenants.map((t) => t.tenantId));
      }
      if (nextStatus === "EXPIRED") await releaseLeaseOccupancy(tx, id);
      await audit(tx, ctx, {
        action: nextStatus && nextStatus !== lease.status ? `lease.${nextStatus.toLowerCase()}` : "lease.updated",
        entityType: "Lease",
        entityId: id,
        summary: `Updated lease for unit ${lease.unit.unitNumber} at ${lease.property.name}`,
        metadata: { fields: Object.keys(input) },
      });
    });
    return this.get(ctx, id);
  },

  async renew(ctx: Ctx, id: string, input: z.infer<typeof leaseRenewSchema>) {
    const lease = await findScoped(ctx, id);
    if (!["ACTIVE", "EXPIRED"].includes(lease.status)) throw conflict("Only active or expired leases can be renewed");
    if (lease.renewal) throw conflict("This lease has already been renewed");
    const startDate = addUtcDays(lease.endDate, 1);
    if (input.endDate <= startDate) {
      throw badRequest("The renewal must end after the current lease", { endDate: ["Must be after " + isoDate(startDate)] });
    }
    const otherActive = await prisma.lease.count({ where: { unitId: lease.unitId, status: "ACTIVE", id: { not: id } } });
    if (otherActive) throw conflict("Another active lease exists for this unit");

    const renewal = await prisma.$transaction(async (tx) => {
      await tx.lease.update({ where: { id }, data: { status: "RENEWED" as LeaseStatus } });
      const created = await tx.lease.create({
        data: {
          organizationId: ctx.organizationId,
          propertyId: lease.propertyId,
          unitId: lease.unitId,
          status: "ACTIVE",
          startDate,
          endDate: input.endDate,
          monthlyRent: input.monthlyRent,
          securityDeposit: input.securityDeposit ?? lease.securityDeposit,
          rentDueDay: lease.rentDueDay,
          renewedFromId: lease.id,
          notes: input.notes,
          tenants: { create: lease.tenants.map((t) => ({ tenantId: t.tenantId, isPrimary: t.isPrimary })) },
        },
      });
      await occupy(tx, lease.unitId, lease.tenants.map((t) => t.tenantId));
      await audit(tx, ctx, {
        action: "lease.renewed",
        entityType: "Lease",
        entityId: created.id,
        summary: `Renewed lease for unit ${lease.unit.unitNumber} at ${lease.property.name} through ${isoDate(input.endDate)}`,
        metadata: { previousLeaseId: lease.id, previousRent: money(lease.monthlyRent), newRent: input.monthlyRent },
      });
      for (const t of lease.tenants) {
        await notifyTenant(tx, ctx.organizationId, t.tenantId, {
          type: "SYSTEM",
          title: "Your lease has been renewed",
          body: `New term ${isoDate(startDate)} – ${isoDate(input.endDate)} at $${input.monthlyRent}/month.`,
          link: "/portal/lease",
        });
      }
      return created;
    });
    return this.get(ctx, renewal.id);
  },

  async terminate(ctx: Ctx, id: string, input: z.infer<typeof leaseTerminateSchema>) {
    const lease = await findScoped(ctx, id);
    if (!["ACTIVE", "DRAFT"].includes(lease.status)) throw conflict("Only active or draft leases can be terminated");
    const terminatedAt = startOfUtcDay(input.terminatedAt);
    await prisma.$transaction(async (tx) => {
      await tx.lease.update({
        where: { id },
        data: { status: "TERMINATED", terminatedAt, notes: input.notes ?? lease.notes },
      });
      // Void unpaid rent invoices for periods after the termination date.
      const voided = await tx.invoice.updateMany({
        where: { leaseId: id, periodStart: { gt: terminatedAt }, amountPaid: 0, status: { in: ["OPEN", "OVERDUE", "DRAFT"] } },
        data: { status: "VOID" },
      });
      if (lease.status === "ACTIVE") await releaseLeaseOccupancy(tx, id);
      await audit(tx, ctx, {
        action: "lease.terminated",
        entityType: "Lease",
        entityId: id,
        summary: `Terminated lease for unit ${lease.unit.unitNumber} at ${lease.property.name} effective ${isoDate(terminatedAt)}`,
        metadata: { voidedInvoices: voided.count },
      });
    });
    return this.get(ctx, id);
  },
};

/** Default renewal suggestion: same rent +3%, 12 more months. */
export function suggestRenewal(lease: LeaseDto) {
  const end = new Date(lease.endDate);
  return {
    endDate: isoDate(addUtcMonths(end, 12)),
    monthlyRent: dec(lease.monthlyRent).times(1.03).toDecimalPlaces(0).toFixed(2),
  };
}
