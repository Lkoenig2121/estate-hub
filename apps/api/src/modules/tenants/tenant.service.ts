import { prisma, type Prisma } from "@estatehub/database";
import type { TenantCreateInput, TenantDto, tenantListQuery, tenantUpdateSchema } from "@estatehub/types";
import type { z } from "zod";
import { audit } from "../../lib/audit";
import { conflict, notFound } from "../../lib/errors";
import { pageMeta, paginate } from "../../lib/http";
import { fullName, isoDate, leaseBriefInclude, toLeaseBrief } from "../../lib/mappers";
import { dec, money } from "../../lib/money";
import { tenantWhere } from "../../lib/scope";
import { invitationService } from "../organizations/invitation.service";

type Ctx = Express.AccessContext;

export const tenantInclude = {
  leases: {
    where: { lease: { status: { in: ["ACTIVE", "DRAFT"] } } },
    include: {
      lease: {
        include: {
          ...leaseBriefInclude,
          property: { select: { id: true, name: true } },
          unit: { select: { id: true, unitNumber: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  },
} satisfies Prisma.TenantInclude;

type TenantRow = Prisma.TenantGetPayload<{ include: typeof tenantInclude }>;

async function balances(organizationId: string, tenantIds: string[]) {
  if (!tenantIds.length) return new Map<string, string>();
  const rows = await prisma.invoice.groupBy({
    by: ["tenantId"],
    where: { organizationId, tenantId: { in: tenantIds }, status: { in: ["OPEN", "PARTIALLY_PAID", "OVERDUE"] } },
    _sum: { amount: true, amountPaid: true },
  });
  return new Map(rows.map((r) => [r.tenantId!, money(dec(r._sum.amount).minus(dec(r._sum.amountPaid)))]));
}

export function toTenant(t: TenantRow, balance = "0.00"): TenantDto {
  const active = t.leases.find((lt) => lt.lease.status === "ACTIVE") ?? t.leases[0];
  return {
    id: t.id,
    firstName: t.firstName,
    lastName: t.lastName,
    fullName: fullName(t),
    email: t.email,
    phone: t.phone,
    dateOfBirth: isoDate(t.dateOfBirth),
    emergencyContactName: t.emergencyContactName,
    emergencyContactPhone: t.emergencyContactPhone,
    notes: t.notes,
    status: t.status,
    archivedAt: t.archivedAt?.toISOString() ?? null,
    hasPortalAccount: Boolean(t.userId),
    currentLease: active
      ? { ...toLeaseBrief(active.lease), property: active.lease.property, unit: active.lease.unit }
      : null,
    outstandingBalance: balance,
    createdAt: t.createdAt.toISOString(),
  };
}

async function findScoped(ctx: Ctx, id: string) {
  const tenant = await prisma.tenant.findFirst({ where: { id, ...tenantWhere(ctx) }, include: tenantInclude });
  if (!tenant) throw notFound("Tenant");
  return tenant;
}

export const tenantService = {
  async list(ctx: Ctx, q: z.infer<typeof tenantListQuery>) {
    const where: Prisma.TenantWhereInput = {
      ...tenantWhere(ctx),
      ...(q.includeArchived ? {} : { archivedAt: null }),
      ...(q.status ? { status: q.status } : {}),
      ...(q.propertyId ? { leases: { some: { lease: { propertyId: q.propertyId, status: { in: ["ACTIVE", "DRAFT"] } } } } } : {}),
      ...(q.search
        ? {
            OR: [
              { firstName: { contains: q.search, mode: "insensitive" } },
              { lastName: { contains: q.search, mode: "insensitive" } },
              { email: { contains: q.search, mode: "insensitive" } },
              { phone: { contains: q.search } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.TenantOrderByWithRelationInput[] =
      q.sort === "createdAt" ? [{ createdAt: q.order }] : [{ lastName: "asc" }, { firstName: "asc" }];
    const [rows, total] = await Promise.all([
      prisma.tenant.findMany({ where, include: tenantInclude, orderBy, ...paginate(q.page, q.pageSize) }),
      prisma.tenant.count({ where }),
    ]);
    const bal = await balances(ctx.organizationId, rows.map((r) => r.id));
    return { data: rows.map((r) => toTenant(r, bal.get(r.id))), meta: pageMeta(q.page, q.pageSize, total) };
  },

  async options(ctx: Ctx) {
    const rows = await prisma.tenant.findMany({
      where: { ...tenantWhere(ctx), archivedAt: null },
      select: { id: true, firstName: true, lastName: true, email: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    });
    return rows.map((t) => ({ id: t.id, name: fullName(t), email: t.email }));
  },

  async get(ctx: Ctx, id: string) {
    const tenant = await findScoped(ctx, id);
    const bal = await balances(ctx.organizationId, [id]);
    return toTenant(tenant, bal.get(id));
  },

  async create(ctx: Ctx, input: TenantCreateInput) {
    const existing = await prisma.tenant.findUnique({
      where: { organizationId_email: { organizationId: ctx.organizationId, email: input.email } },
    });
    if (existing) throw conflict("A tenant with this email already exists");
    const tenant = await prisma.$transaction(async (tx) => {
      const created = await tx.tenant.create({ data: { ...input, organizationId: ctx.organizationId } });
      await audit(tx, ctx, { action: "tenant.created", entityType: "Tenant", entityId: created.id, summary: `Added tenant ${fullName(created)}` });
      return created;
    });
    // A newly created tenant has no lease yet, so a property-scoped manager can only see it via full scope.
    return ctx.propertyIds ? toTenant({ ...tenant, leases: [] }) : this.get(ctx, tenant.id);
  },

  async update(ctx: Ctx, id: string, input: z.infer<typeof tenantUpdateSchema>) {
    const tenant = await findScoped(ctx, id);
    if (input.email && input.email !== tenant.email) {
      const clash = await prisma.tenant.findUnique({
        where: { organizationId_email: { organizationId: ctx.organizationId, email: input.email } },
      });
      if (clash) throw conflict("Another tenant already uses this email");
    }
    await prisma.$transaction(async (tx) => {
      await tx.tenant.update({ where: { id }, data: input });
      await audit(tx, ctx, {
        action: "tenant.updated",
        entityType: "Tenant",
        entityId: id,
        summary: `Updated tenant ${fullName(tenant)}`,
        metadata: { fields: Object.keys(input) },
      });
    });
    return this.get(ctx, id);
  },

  async archive(ctx: Ctx, id: string) {
    const tenant = await findScoped(ctx, id);
    if (tenant.leases.some((l) => l.lease.status === "ACTIVE")) {
      throw conflict("This tenant has an active lease. End the lease before archiving.");
    }
    await prisma.$transaction(async (tx) => {
      await tx.tenant.update({ where: { id }, data: { archivedAt: new Date(), status: "PAST" } });
      await audit(tx, ctx, { action: "tenant.archived", entityType: "Tenant", entityId: id, summary: `Archived tenant ${fullName(tenant)}` });
    });
    return this.get(ctx, id);
  },

  async invite(ctx: Ctx, id: string) {
    const tenant = await findScoped(ctx, id);
    if (tenant.userId) throw conflict("This tenant already has a portal account");
    if (tenant.archivedAt) throw conflict("Archived tenants cannot be invited");
    return invitationService.create(ctx, { email: tenant.email, role: "TENANT", tenantId: tenant.id });
  },

};
