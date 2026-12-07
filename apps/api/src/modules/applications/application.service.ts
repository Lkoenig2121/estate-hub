import { prisma, type ApplicationStatus, type Prisma } from "@estatehub/database";
import {
  canTransitionApplication,
  type ApplicationCreateInput,
  type ApplicationDto,
  type applicationDecisionSchema,
  type applicationListQuery,
  type applicationScreeningSchema,
  type applicationUpdateSchema,
} from "@estatehub/types";
import type { z } from "zod";
import { audit } from "../../lib/audit";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { pageMeta, paginate } from "../../lib/http";
import { fullName, isoDate } from "../../lib/mappers";
import { moneyOrNull } from "../../lib/money";
import { notifyStaff } from "../../lib/notify";
import { byProperty, propertyWhere } from "../../lib/scope";
import { documentFiles } from "../documents/document.files";

type Ctx = Express.AccessContext;

const include = {
  property: { select: { id: true, name: true } },
  unit: { select: { id: true, unitNumber: true, marketRent: true } },
  reviewedBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.TenantApplicationInclude;

type Row = Prisma.TenantApplicationGetPayload<{ include: typeof include }>;

const EDITABLE: ApplicationStatus[] = ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED"];

function toDto(a: Row): ApplicationDto {
  const income = a.monthlyIncome?.toNumber() ?? null;
  const rent = a.unit?.marketRent.toNumber() ?? null;
  return {
    id: a.id,
    status: a.status,
    property: a.property,
    unit: a.unit ? { id: a.unit.id, unitNumber: a.unit.unitNumber } : null,
    tenantId: a.tenantId,
    firstName: a.firstName,
    lastName: a.lastName,
    email: a.email,
    phone: a.phone,
    dateOfBirth: isoDate(a.dateOfBirth),
    currentAddress: a.currentAddress,
    employer: a.employer,
    jobTitle: a.jobTitle,
    monthlyIncome: moneyOrNull(a.monthlyIncome),
    desiredMoveIn: isoDate(a.desiredMoveIn),
    occupants: a.occupants,
    hasPets: a.hasPets,
    petDetails: a.petDetails,
    references: (a.references as ApplicationDto["references"]) ?? null,
    applicantNotes: a.applicantNotes,
    submittedAt: a.submittedAt?.toISOString() ?? null,
    reviewedAt: a.reviewedAt?.toISOString() ?? null,
    reviewedBy: a.reviewedBy ? fullName(a.reviewedBy) : null,
    decisionNotes: a.decisionNotes,
    screeningStatus: a.screeningStatus,
    screeningProvider: a.screeningProvider,
    screeningRef: a.screeningRef,
    incomeToRentRatio: income && rent ? Math.round((income / rent) * 100) / 100 : null,
    createdAt: a.createdAt.toISOString(),
  };
}

async function findScoped(ctx: Ctx, id: string) {
  const app = await prisma.tenantApplication.findFirst({ where: { id, ...byProperty(ctx) }, include });
  if (!app) throw notFound("Application");
  return app;
}

async function validateTarget(organizationId: string, propertyId: string, unitId: string | null | undefined, propertyIds: string[] | null) {
  const property = await prisma.property.findFirst({
    where: { id: propertyId, archivedAt: null, ...propertyWhere({ organizationId, propertyIds }) },
  });
  if (!property) throw notFound("Property");
  if (unitId) {
    const unit = await prisma.unit.findFirst({ where: { id: unitId, propertyId, archivedAt: null } });
    if (!unit) throw badRequest("The selected unit does not belong to this property", { unitId: ["Invalid unit"] });
  }
  return property;
}

/** Converts validated input into Prisma data (references → JSON column). */
function toData<T extends { references?: unknown }>(input: T): Omit<T, "references"> & { references?: Prisma.InputJsonValue } {
  const { references, ...rest } = input;
  return { ...rest, ...(references !== undefined ? { references: references as Prisma.InputJsonValue } : {}) };
}

export const applicationService = {
  async list(ctx: Ctx, q: z.infer<typeof applicationListQuery>) {
    const where: Prisma.TenantApplicationWhereInput = {
      ...byProperty(ctx),
      ...(q.status ? { status: q.status } : {}),
      ...(q.propertyId ? { propertyId: q.propertyId } : {}),
      ...(q.search
        ? {
            OR: [
              { firstName: { contains: q.search, mode: "insensitive" } },
              { lastName: { contains: q.search, mode: "insensitive" } },
              { email: { contains: q.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [rows, total, counts] = await Promise.all([
      prisma.tenantApplication.findMany({
        where,
        include,
        orderBy: { [q.sort === "createdAt" ? "createdAt" : "updatedAt"]: q.order },
        ...paginate(q.page, q.pageSize),
      }),
      prisma.tenantApplication.count({ where }),
      prisma.tenantApplication.groupBy({ by: ["status"], where: byProperty(ctx), _count: { _all: true } }),
    ]);
    return {
      data: rows.map(toDto),
      meta: { ...pageMeta(q.page, q.pageSize, total), statusCounts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) },
    };
  },

  async get(ctx: Ctx, id: string) {
    return toDto(await findScoped(ctx, id));
  },

  async create(ctx: Ctx, input: ApplicationCreateInput) {
    const property = await validateTarget(ctx.organizationId, input.propertyId, input.unitId, ctx.propertyIds);
    const { submit, ...fields } = input;
    const app = await prisma.$transaction(async (tx) => {
      const created = await tx.tenantApplication.create({
        data: {
          ...toData(fields),
          organizationId: ctx.organizationId,
          status: submit ? "SUBMITTED" : "DRAFT",
          submittedAt: submit ? new Date() : null,
        },
      });
      await audit(tx, ctx, {
        action: "application.created",
        entityType: "TenantApplication",
        entityId: created.id,
        summary: `Recorded a rental application from ${fullName(created)} for ${property.name}`,
      });
      return created;
    });
    return this.get(ctx, app.id);
  },

  async update(ctx: Ctx, id: string, input: z.infer<typeof applicationUpdateSchema>) {
    const app = await findScoped(ctx, id);
    if (!EDITABLE.includes(app.status)) throw conflict("Decided or withdrawn applications cannot be edited");
    if (input.propertyId || input.unitId !== undefined) {
      await validateTarget(ctx.organizationId, input.propertyId ?? app.propertyId, input.unitId, ctx.propertyIds);
    }
    await prisma.$transaction(async (tx) => {
      await tx.tenantApplication.update({ where: { id }, data: toData(input) });
      await audit(tx, ctx, {
        action: "application.updated",
        entityType: "TenantApplication",
        entityId: id,
        summary: `Updated the application from ${fullName(app)}`,
        metadata: { fields: Object.keys(input) },
      });
    });
    return this.get(ctx, id);
  },

  /** Moves an application through its workflow. Approval creates (or links) the tenant record. */
  async decide(ctx: Ctx, id: string, input: z.infer<typeof applicationDecisionSchema>) {
    const app = await findScoped(ctx, id);
    if (!canTransitionApplication(app.status, input.status)) {
      throw conflict(`Cannot move an application from ${app.status} to ${input.status}`);
    }
    const isDecision = ["APPROVED", "REJECTED", "UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED"].includes(input.status);

    await prisma.$transaction(async (tx) => {
      let tenantId = app.tenantId;
      if (input.status === "APPROVED") {
        const tenant = await tx.tenant.upsert({
          where: { organizationId_email: { organizationId: ctx.organizationId, email: app.email } },
          create: {
            organizationId: ctx.organizationId,
            firstName: app.firstName,
            lastName: app.lastName,
            email: app.email,
            phone: app.phone,
            dateOfBirth: app.dateOfBirth,
            status: "PROSPECT",
            notes: `Created from approved application for ${app.property.name}.`,
          },
          update: { archivedAt: null },
        });
        tenantId = tenant.id;
        // Re-attach the application's documents to the tenant profile.
        await tx.document.updateMany({ where: { applicationId: app.id, tenantId: null }, data: { tenantId: tenant.id } });
      }
      await tx.tenantApplication.update({
        where: { id },
        data: {
          status: input.status,
          tenantId,
          decisionNotes: input.decisionNotes ?? app.decisionNotes,
          ...(input.status === "SUBMITTED" ? { submittedAt: new Date() } : {}),
          ...(isDecision ? { reviewedAt: new Date(), reviewedById: ctx.userId } : {}),
        },
      });
      await audit(tx, ctx, {
        action: `application.${input.status.toLowerCase()}`,
        entityType: "TenantApplication",
        entityId: id,
        summary: `Application from ${fullName(app)} moved to ${input.status.replace(/_/g, " ").toLowerCase()}`,
        metadata: { from: app.status, to: input.status, tenantId },
      });
    });
    return this.get(ctx, id);
  },

  /** Records the state of an external screening (provider integrations plug in here). */
  async updateScreening(ctx: Ctx, id: string, input: z.infer<typeof applicationScreeningSchema>) {
    const app = await findScoped(ctx, id);
    await prisma.$transaction(async (tx) => {
      await tx.tenantApplication.update({ where: { id }, data: input });
      await audit(tx, ctx, {
        action: "application.screening_updated",
        entityType: "TenantApplication",
        entityId: id,
        summary: `Screening for ${fullName(app)} set to ${input.screeningStatus.toLowerCase()}`,
        metadata: input,
      });
    });
    return this.get(ctx, id);
  },

  // ───────────── Public (unauthenticated) applicant flow ─────────────

  async publicListing(propertyId: string) {
    const property = await prisma.property.findFirst({
      where: { id: propertyId, archivedAt: null, status: "ACTIVE" },
      include: {
        organization: { select: { name: true } },
        images: { where: { isPrimary: true, url: { not: null } }, take: 1 },
        units: {
          where: { archivedAt: null, status: { in: ["VACANT", "NOTICE_GIVEN"] } },
          select: { id: true, unitNumber: true, bedrooms: true, bathrooms: true, squareFeet: true, marketRent: true, availableFrom: true },
          orderBy: { unitNumber: "asc" },
        },
      },
    });
    if (!property) throw notFound("Property");
    return {
      id: property.id,
      name: property.name,
      type: property.type,
      city: property.city,
      state: property.state,
      organizationName: property.organization.name,
      imageUrl: property.images[0]?.url ?? null,
      units: property.units.map((u) => ({
        ...u,
        bathrooms: u.bathrooms.toString(),
        marketRent: u.marketRent.toFixed(2),
        availableFrom: isoDate(u.availableFrom),
      })),
    };
  },

  async publicSubmit(
    input: ApplicationCreateInput,
    files: Express.Multer.File[],
    meta: { ipAddress: string | null; userAgent: string | null },
  ) {
    const property = await prisma.property.findFirst({
      where: { id: input.propertyId, archivedAt: null, status: "ACTIVE" },
      select: { id: true, name: true, organizationId: true },
    });
    if (!property) throw notFound("Property");
    if (input.unitId) {
      const unit = await prisma.unit.findFirst({ where: { id: input.unitId, propertyId: property.id, archivedAt: null } });
      if (!unit) throw badRequest("The selected unit is not available", { unitId: ["Invalid unit"] });
    }
    const { submit: _submit, ...fields } = input;
    const stored = await documentFiles.store(property.organizationId, "applications", files);
    try {
      const app = await prisma.$transaction(async (tx) => {
        const created = await tx.tenantApplication.create({
          data: { ...toData(fields), organizationId: property.organizationId, status: "SUBMITTED", submittedAt: new Date() },
        });
        for (const f of stored) {
          await tx.document.create({
            data: {
              organizationId: property.organizationId,
              name: f.originalName,
              category: "TENANT_APPLICATION",
              visibility: "INTERNAL",
              storageKey: f.key,
              mimeType: f.mimeType,
              sizeBytes: f.size,
              propertyId: property.id,
              applicationId: created.id,
            },
          });
        }
        await audit(tx, { organizationId: property.organizationId, userId: null, ...meta }, {
          action: "application.submitted",
          entityType: "TenantApplication",
          entityId: created.id,
          summary: `${fullName(created)} submitted an online application for ${property.name}`,
          metadata: { documents: stored.length },
        });
        await notifyStaff(tx, property.organizationId, {
          type: "APPLICATION_SUBMITTED",
          title: "New rental application",
          body: `${fullName(created)} applied for ${property.name}.`,
          link: `/applications/${created.id}`,
        });
        return created;
      });
      return { id: app.id, status: app.status };
    } catch (err) {
      await documentFiles.discard(stored);
      throw err;
    }
  },
};
