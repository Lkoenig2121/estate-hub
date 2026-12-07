import { prisma, type Prisma } from "@estatehub/database";
import { hasPermission, type DocumentDto, type DocumentUploadInput, type documentListQuery, type documentUpdateSchema } from "@estatehub/types";
import type { z } from "zod";
import { storage } from "../../integrations/storage";
import { audit } from "../../lib/audit";
import { badRequest, forbidden, notFound } from "../../lib/errors";
import { pageMeta, paginate } from "../../lib/http";
import { fullName, iso, toTenantRef } from "../../lib/mappers";
import { canAccessProperty, documentWhere } from "../../lib/scope";
import { notifyTenant } from "../../lib/notify";
import { documentFiles } from "./document.files";

type Ctx = Express.AccessContext;

export const documentInclude = {
  property: { select: { id: true, name: true } },
  unit: { select: { id: true, unitNumber: true } },
  tenant: { select: { id: true, firstName: true, lastName: true } },
  uploadedBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.DocumentInclude;

type Row = Prisma.DocumentGetPayload<{ include: typeof documentInclude }>;

export const toDocument = (d: Row): DocumentDto => ({
  id: d.id,
  name: d.name,
  description: d.description,
  category: d.category,
  visibility: d.visibility,
  mimeType: d.mimeType,
  sizeBytes: d.sizeBytes,
  property: d.property,
  unit: d.unit,
  tenant: toTenantRef(d.tenant),
  leaseId: d.leaseId,
  applicationId: d.applicationId,
  maintenanceRequestId: d.maintenanceRequestId,
  workOrderId: d.workOrderId,
  uploadedBy: d.uploadedBy ? fullName(d.uploadedBy) : null,
  expiresAt: iso(d.expiresAt),
  createdAt: d.createdAt.toISOString(),
  downloadPath: `/api/documents/${d.id}/download`,
});

/** What a tenant may see: documents shared with tenants that concern them. */
export function tenantDocumentWhere(organizationId: string, tenantId: string): Prisma.DocumentWhereInput {
  return {
    organizationId,
    archivedAt: null,
    visibility: "TENANT",
    OR: [
      { tenantId },
      { lease: { tenants: { some: { tenantId } } } },
      { maintenanceRequest: { tenantId } },
    ],
  };
}

/**
 * Resolves and validates the records a document is attached to. Every link
 * must belong to the caller's organization, and the property is derived from
 * the most specific link so property-scoped access rules apply.
 */
async function resolveLinks(ctx: Ctx, input: Partial<DocumentUploadInput>) {
  const org = ctx.organizationId;
  let propertyId = input.propertyId ?? null;
  const check = async (ok: boolean, field: string) => {
    if (!ok) throw badRequest(`Linked record not found: ${field}`, { [field]: ["Not found"] });
  };

  if (input.unitId) {
    const unit = await prisma.unit.findFirst({ where: { id: input.unitId, organizationId: org } });
    await check(Boolean(unit), "unitId");
    propertyId ??= unit!.propertyId;
  }
  if (input.leaseId) {
    const lease = await prisma.lease.findFirst({ where: { id: input.leaseId, organizationId: org } });
    await check(Boolean(lease), "leaseId");
    propertyId ??= lease!.propertyId;
  }
  if (input.maintenanceRequestId) {
    const req = await prisma.maintenanceRequest.findFirst({ where: { id: input.maintenanceRequestId, organizationId: org } });
    await check(Boolean(req), "maintenanceRequestId");
    propertyId ??= req!.propertyId;
  }
  if (input.applicationId) {
    const app = await prisma.tenantApplication.findFirst({ where: { id: input.applicationId, organizationId: org } });
    await check(Boolean(app), "applicationId");
    propertyId ??= app!.propertyId;
  }
  if (input.workOrderId) {
    await check((await prisma.workOrder.count({ where: { id: input.workOrderId, organizationId: org } })) > 0, "workOrderId");
  }
  if (input.tenantId) {
    await check((await prisma.tenant.count({ where: { id: input.tenantId, organizationId: org } })) > 0, "tenantId");
  }
  if (propertyId) {
    await check((await prisma.property.count({ where: { id: propertyId, organizationId: org } })) > 0, "propertyId");
    if (!canAccessProperty(ctx, propertyId)) throw forbidden("You do not have access to this property");
  } else if (ctx.propertyIds) {
    throw forbidden("Attach the document to one of your properties");
  }
  return { propertyId };
}

async function findForStaff(ctx: Ctx, id: string) {
  const doc = await prisma.document.findFirst({ where: { id, ...documentWhere(ctx), archivedAt: null }, include: documentInclude });
  if (!doc) throw notFound("Document");
  return doc;
}

export const documentService = {
  async list(ctx: Ctx, q: z.infer<typeof documentListQuery>, base: Prisma.DocumentWhereInput = documentWhere(ctx)) {
    const where: Prisma.DocumentWhereInput = {
      ...base,
      archivedAt: null,
      ...(q.category ? { category: q.category } : {}),
      ...(q.propertyId ? { propertyId: q.propertyId } : {}),
      ...(q.unitId ? { unitId: q.unitId } : {}),
      ...(q.tenantId ? { tenantId: q.tenantId } : {}),
      ...(q.leaseId ? { leaseId: q.leaseId } : {}),
      ...(q.maintenanceRequestId ? { maintenanceRequestId: q.maintenanceRequestId } : {}),
      ...(q.applicationId ? { applicationId: q.applicationId } : {}),
      ...(q.search ? { name: { contains: q.search, mode: "insensitive" } } : {}),
    };
    const [rows, total, categories] = await Promise.all([
      prisma.document.findMany({ where, include: documentInclude, orderBy: { createdAt: q.order }, ...paginate(q.page, q.pageSize) }),
      prisma.document.count({ where }),
      prisma.document.groupBy({ by: ["category"], where: { ...base, archivedAt: null }, _count: { _all: true } }),
    ]);
    return {
      data: rows.map(toDocument),
      meta: { ...pageMeta(q.page, q.pageSize, total), categoryCounts: Object.fromEntries(categories.map((c) => [c.category, c._count._all])) },
    };
  },

  async get(ctx: Ctx, id: string) {
    return toDocument(await findForStaff(ctx, id));
  },

  async upload(ctx: Ctx, input: DocumentUploadInput, files: Express.Multer.File[]) {
    if (!files.length) throw badRequest("Attach at least one file", { files: ["Required"] });
    const { propertyId } = await resolveLinks(ctx, input);
    const stored = await documentFiles.store(ctx.organizationId, "documents", files);
    try {
      const ids = await prisma.$transaction(async (tx) => {
        const created: string[] = [];
        for (const f of stored) {
          const doc = await tx.document.create({
            data: {
              organizationId: ctx.organizationId,
              name: (files.length === 1 && input.name) || f.originalName,
              description: input.description,
              category: input.category,
              visibility: input.visibility,
              storageKey: f.key,
              mimeType: f.mimeType,
              sizeBytes: f.size,
              propertyId,
              unitId: input.unitId,
              tenantId: input.tenantId,
              leaseId: input.leaseId,
              applicationId: input.applicationId,
              maintenanceRequestId: input.maintenanceRequestId,
              workOrderId: input.workOrderId,
              expiresAt: input.expiresAt,
              uploadedById: ctx.userId,
            },
          });
          created.push(doc.id);
          await audit(tx, ctx, {
            action: "document.uploaded",
            entityType: "Document",
            entityId: doc.id,
            summary: `Uploaded ${doc.name} (${input.category.replace(/_/g, " ").toLowerCase()})`,
          });
        }
        if (input.visibility === "TENANT" && input.tenantId) {
          await notifyTenant(tx, ctx.organizationId, input.tenantId, {
            type: "DOCUMENT_UPLOADED",
            title: "A new document was shared with you",
            body: stored.map((s) => s.originalName).join(", "),
            link: "/portal/documents",
          });
        }
        return created;
      });
      const rows = await prisma.document.findMany({ where: { id: { in: ids } }, include: documentInclude });
      return rows.map(toDocument);
    } catch (err) {
      await documentFiles.discard(stored);
      throw err;
    }
  },

  async update(ctx: Ctx, id: string, input: z.infer<typeof documentUpdateSchema>) {
    const doc = await findForStaff(ctx, id);
    await prisma.$transaction(async (tx) => {
      await tx.document.update({ where: { id }, data: input });
      await audit(tx, ctx, {
        action: input.visibility && input.visibility !== doc.visibility ? "document.visibility_changed" : "document.updated",
        entityType: "Document",
        entityId: id,
        summary: `Updated document ${doc.name}${input.visibility ? ` (visibility: ${input.visibility.toLowerCase()})` : ""}`,
        metadata: { fields: Object.keys(input) },
      });
    });
    return this.get(ctx, id);
  },

  /** Deletes the metadata row and the stored object. */
  async remove(ctx: Ctx, id: string) {
    const doc = await findForStaff(ctx, id);
    await prisma.$transaction(async (tx) => {
      await tx.document.delete({ where: { id } });
      await audit(tx, ctx, {
        action: "document.deleted",
        entityType: "Document",
        entityId: id,
        summary: `Deleted document ${doc.name}`,
        metadata: { category: doc.category, storageKey: doc.storageKey },
      });
    });
    await storage.delete(doc.storageKey).catch((err) => console.warn("[documents] could not delete object", doc.storageKey, err));
  },

  /** Streams a file after checking staff scope or tenant visibility. */
  async download(ctx: Ctx, id: string) {
    let doc;
    if (ctx.role === "TENANT") {
      doc = await prisma.document.findFirst({ where: { id, ...tenantDocumentWhere(ctx.organizationId, ctx.tenantId ?? "__none__") } });
    } else if (hasPermission(ctx.role, "document:read")) {
      doc = await prisma.document.findFirst({ where: { id, ...documentWhere(ctx), archivedAt: null } });
    }
    if (!doc) throw notFound("Document");
    const file = await storage.get(doc.storageKey);
    return { ...file, name: doc.name, mimeType: doc.mimeType };
  },
};
