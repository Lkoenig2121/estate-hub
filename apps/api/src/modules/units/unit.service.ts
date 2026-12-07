import { prisma, type Prisma } from "@estatehub/database";
import type { UnitCreateInput, UnitDto, unitListQuery, unitUpdateSchema } from "@estatehub/types";
import type { z } from "zod";
import { audit } from "../../lib/audit";
import { conflict, notFound } from "../../lib/errors";
import { pageMeta, paginate } from "../../lib/http";
import { isoDate, leaseBriefInclude, propertyRef, toLeaseBrief } from "../../lib/mappers";
import { money, moneyOrNull } from "../../lib/money";
import { byProperty, propertyWhere } from "../../lib/scope";

type Ctx = Express.AccessContext;

export const unitInclude = {
  property: propertyRef,
  leases: { where: { status: "ACTIVE" }, include: leaseBriefInclude, take: 1 },
} satisfies Prisma.UnitInclude;

type UnitRow = Prisma.UnitGetPayload<{ include: typeof unitInclude }>;

export const toUnit = (u: UnitRow): UnitDto => ({
  id: u.id,
  propertyId: u.propertyId,
  property: u.property,
  unitNumber: u.unitNumber,
  bedrooms: u.bedrooms,
  bathrooms: u.bathrooms.toString(),
  squareFeet: u.squareFeet,
  marketRent: money(u.marketRent),
  securityDeposit: moneyOrNull(u.securityDeposit) ?? "0.00",
  status: u.status,
  availableFrom: isoDate(u.availableFrom),
  notes: u.notes,
  archivedAt: u.archivedAt?.toISOString() ?? null,
  currentLease: u.leases[0] ? toLeaseBrief(u.leases[0]) : null,
  createdAt: u.createdAt.toISOString(),
});

async function findScoped(ctx: Ctx, id: string) {
  const unit = await prisma.unit.findFirst({ where: { id, ...byProperty(ctx) }, include: unitInclude });
  if (!unit) throw notFound("Unit");
  return unit;
}

export const unitService = {
  async list(ctx: Ctx, q: z.infer<typeof unitListQuery>) {
    const where: Prisma.UnitWhereInput = {
      ...byProperty(ctx),
      ...(q.propertyId ? { propertyId: q.propertyId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.includeArchived ? {} : { archivedAt: null }),
      property: { archivedAt: q.includeArchived ? undefined : null },
      ...(q.search
        ? {
            OR: [
              { unitNumber: { contains: q.search, mode: "insensitive" } },
              { property: { name: { contains: q.search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.UnitOrderByWithRelationInput[] =
      q.sort === "marketRent" || q.sort === "status" || q.sort === "bedrooms"
        ? [{ [q.sort]: q.order }]
        : [{ property: { name: "asc" } }, { unitNumber: "asc" }];
    const [rows, total] = await Promise.all([
      prisma.unit.findMany({ where, include: unitInclude, orderBy, ...paginate(q.page, q.pageSize) }),
      prisma.unit.count({ where }),
    ]);
    return { data: rows.map(toUnit), meta: pageMeta(q.page, q.pageSize, total) };
  },

  async get(ctx: Ctx, id: string) {
    return toUnit(await findScoped(ctx, id));
  },

  async create(ctx: Ctx, input: UnitCreateInput) {
    const property = await prisma.property.findFirst({ where: { id: input.propertyId, ...propertyWhere(ctx) } });
    if (!property) throw notFound("Property");
    if (property.archivedAt) throw conflict("Cannot add units to an archived property");
    if (input.status === "OCCUPIED") throw conflict("A unit becomes occupied when an active lease is created");
    const unit = await prisma.$transaction(async (tx) => {
      const created = await tx.unit.create({
        data: { ...input, organizationId: ctx.organizationId },
      });
      await audit(tx, ctx, {
        action: "unit.created",
        entityType: "Unit",
        entityId: created.id,
        summary: `Added unit ${created.unitNumber} to ${property.name}`,
      });
      return created;
    });
    return this.get(ctx, unit.id);
  },

  async update(ctx: Ctx, id: string, input: z.infer<typeof unitUpdateSchema>) {
    const unit = await findScoped(ctx, id);
    if (unit.archivedAt) throw conflict("Archived units cannot be edited");
    const hasActiveLease = unit.leases.length > 0;
    if (input.status && input.status !== unit.status) {
      if (hasActiveLease && ["VACANT", "OFF_MARKET"].includes(input.status)) {
        throw conflict("This unit has an active lease. Terminate the lease to mark it vacant.");
      }
      if (!hasActiveLease && ["OCCUPIED", "NOTICE_GIVEN"].includes(input.status)) {
        throw conflict("A unit can only be occupied through an active lease");
      }
    }
    await prisma.$transaction(async (tx) => {
      await tx.unit.update({ where: { id }, data: input });
      await audit(tx, ctx, {
        action: "unit.updated",
        entityType: "Unit",
        entityId: id,
        summary: `Updated unit ${input.unitNumber ?? unit.unitNumber} at ${unit.property.name}`,
        metadata: { fields: Object.keys(input) },
      });
    });
    return this.get(ctx, id);
  },

  async archive(ctx: Ctx, id: string) {
    const unit = await findScoped(ctx, id);
    if (unit.leases.length) throw conflict("This unit has an active lease and cannot be archived");
    await prisma.$transaction(async (tx) => {
      await tx.unit.update({ where: { id }, data: { archivedAt: new Date(), status: "OFF_MARKET" } });
      await audit(tx, ctx, { action: "unit.archived", entityType: "Unit", entityId: id, summary: `Archived unit ${unit.unitNumber} at ${unit.property.name}` });
    });
    return this.get(ctx, id);
  },

  async restore(ctx: Ctx, id: string) {
    const unit = await findScoped(ctx, id);
    await prisma.$transaction(async (tx) => {
      await tx.unit.update({ where: { id }, data: { archivedAt: null, status: "VACANT" } });
      await audit(tx, ctx, { action: "unit.restored", entityType: "Unit", entityId: id, summary: `Restored unit ${unit.unitNumber} at ${unit.property.name}` });
    });
    return this.get(ctx, id);
  },
};
