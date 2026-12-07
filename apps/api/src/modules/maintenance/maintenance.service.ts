import { Prisma, prisma, type TransactionClient } from "@estatehub/database";
import {
  MAINTENANCE_TRANSITIONS,
  WORK_ORDER_TRANSITIONS,
  type MaintenanceCreateInput,
  type MaintenanceDto,
  type VendorDto,
  type WorkOrderDto,
  type maintenanceListQuery,
  type maintenanceUpdateSchema,
  type vendorCreateSchema,
  type vendorUpdateSchema,
  type workOrderCreateSchema,
  type workOrderListQuery,
  type workOrderUpdateSchema,
} from "@estatehub/types";
import type { z } from "zod";
import { audit } from "../../lib/audit";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { pageMeta, paginate } from "../../lib/http";
import { fullName, iso, toTenantRef } from "../../lib/mappers";
import { moneyOrNull } from "../../lib/money";
import { notifyStaff, notifyTenant } from "../../lib/notify";
import { byProperty, propertyWhere } from "../../lib/scope";
import { documentFiles } from "../documents/document.files";

type Ctx = Express.AccessContext;

// ───────────────────────────── Maintenance requests ─────────────────────────────

export const maintenanceInclude = {
  property: { select: { id: true, name: true } },
  unit: { select: { id: true, unitNumber: true } },
  tenant: { select: { id: true, firstName: true, lastName: true } },
  assignedVendor: { select: { id: true, name: true } },
  submittedBy: { select: { firstName: true, lastName: true } },
  _count: { select: { workOrders: true, documents: { where: { category: "MAINTENANCE_PHOTO" } } } },
} satisfies Prisma.MaintenanceRequestInclude;

type Row = Prisma.MaintenanceRequestGetPayload<{ include: typeof maintenanceInclude }>;

export const toMaintenance = (m: Row): MaintenanceDto => ({
  id: m.id,
  title: m.title,
  description: m.description,
  category: m.category,
  priority: m.priority,
  status: m.status,
  property: m.property,
  unit: m.unit,
  tenant: toTenantRef(m.tenant),
  assignedVendor: m.assignedVendor,
  permissionToEnter: m.permissionToEnter,
  scheduledFor: iso(m.scheduledFor),
  completedAt: iso(m.completedAt),
  estimatedCost: moneyOrNull(m.estimatedCost),
  actualCost: moneyOrNull(m.actualCost),
  submittedBy: m.submittedBy ? fullName(m.submittedBy) : null,
  photoCount: m._count.documents,
  workOrderCount: m._count.workOrders,
  createdAt: m.createdAt.toISOString(),
  updatedAt: m.updatedAt.toISOString(),
});

async function findRequest(ctx: Ctx, id: string, extra: Prisma.MaintenanceRequestWhereInput = {}) {
  const row = await prisma.maintenanceRequest.findFirst({ where: { id, ...byProperty(ctx), ...extra }, include: maintenanceInclude });
  if (!row) throw notFound("Maintenance request");
  return row;
}

async function validateRequestRefs(
  ctx: Ctx,
  propertyId: string,
  refs: { unitId?: string | null; tenantId?: string | null; assignedVendorId?: string | null },
) {
  if (refs.unitId && !(await prisma.unit.count({ where: { id: refs.unitId, propertyId } }))) {
    throw badRequest("Unit not found on this property", { unitId: ["Invalid unit"] });
  }
  if (refs.tenantId && !(await prisma.tenant.count({ where: { id: refs.tenantId, organizationId: ctx.organizationId } }))) {
    throw badRequest("Tenant not found", { tenantId: ["Invalid tenant"] });
  }
  if (refs.assignedVendorId && !(await prisma.vendor.count({ where: { id: refs.assignedVendorId, organizationId: ctx.organizationId } }))) {
    throw badRequest("Vendor not found", { assignedVendorId: ["Invalid vendor"] });
  }
}

async function attachPhotos(
  tx: TransactionClient,
  ctx: Ctx,
  request: { id: string; propertyId: string; unitId: string | null; tenantId: string | null },
  stored: Awaited<ReturnType<typeof documentFiles.store>>,
) {
  for (const f of stored) {
    await tx.document.create({
      data: {
        organizationId: ctx.organizationId,
        name: f.originalName,
        category: "MAINTENANCE_PHOTO",
        visibility: "TENANT",
        storageKey: f.key,
        mimeType: f.mimeType,
        sizeBytes: f.size,
        propertyId: request.propertyId,
        unitId: request.unitId,
        tenantId: request.tenantId,
        maintenanceRequestId: request.id,
        uploadedById: ctx.userId,
      },
    });
  }
}

export const maintenanceService = {
  async list(ctx: Ctx, q: z.infer<typeof maintenanceListQuery>, extra: Prisma.MaintenanceRequestWhereInput = {}) {
    const where: Prisma.MaintenanceRequestWhereInput = {
      ...byProperty(ctx),
      ...(q.status ? { status: q.status } : {}),
      ...(q.priority ? { priority: q.priority } : {}),
      ...(q.propertyId ? { propertyId: q.propertyId } : {}),
      ...(q.unitId ? { unitId: q.unitId } : {}),
      ...(q.tenantId ? { tenantId: q.tenantId } : {}),
      ...(q.vendorId ? { assignedVendorId: q.vendorId } : {}),
      ...(q.search
        ? { OR: [{ title: { contains: q.search, mode: "insensitive" } }, { description: { contains: q.search, mode: "insensitive" } }] }
        : {}),
      // Caller-imposed restrictions (e.g. the portal tenant) always win.
      ...extra,
    };
    const [rows, total] = await Promise.all([
      prisma.maintenanceRequest.findMany({ where, include: maintenanceInclude, orderBy: [{ updatedAt: q.order }], ...paginate(q.page, q.pageSize) }),
      prisma.maintenanceRequest.count({ where }),
    ]);
    return { data: rows.map(toMaintenance), meta: pageMeta(q.page, q.pageSize, total) };
  },

  async get(ctx: Ctx, id: string, extra: Prisma.MaintenanceRequestWhereInput = {}) {
    return toMaintenance(await findRequest(ctx, id, extra));
  },

  async create(ctx: Ctx, input: MaintenanceCreateInput, files: Express.Multer.File[] = []) {
    const property = await prisma.property.findFirst({ where: { id: input.propertyId, ...propertyWhere(ctx), archivedAt: null } });
    if (!property) throw notFound("Property");
    await validateRequestRefs(ctx, input.propertyId, input);
    const stored = await documentFiles.store(ctx.organizationId, "maintenance", files);
    try {
      const request = await prisma.$transaction(async (tx) => {
        const created = await tx.maintenanceRequest.create({
          data: {
            ...input,
            organizationId: ctx.organizationId,
            submittedById: ctx.userId,
            status: input.scheduledFor ? "SCHEDULED" : "OPEN",
          },
        });
        await attachPhotos(tx, ctx, created, stored);
        await audit(tx, ctx, {
          action: "maintenance.created",
          entityType: "MaintenanceRequest",
          entityId: created.id,
          summary: `Opened ${input.priority.toLowerCase()} priority request "${input.title}" at ${property.name}`,
        });
        await notifyStaff(
          tx,
          ctx.organizationId,
          { type: "MAINTENANCE_CREATED", title: `New ${input.priority.toLowerCase()} maintenance request`, body: `${input.title} – ${property.name}`, link: `/maintenance/${created.id}` },
          ctx.userId,
        );
        return created;
      });
      return this.get(ctx, request.id);
    } catch (err) {
      await documentFiles.discard(stored);
      throw err;
    }
  },

  async update(ctx: Ctx, id: string, input: z.infer<typeof maintenanceUpdateSchema>) {
    const existing = await findRequest(ctx, id);
    await validateRequestRefs(ctx, existing.property.id, input);
    const data: Prisma.MaintenanceRequestUncheckedUpdateInput = { ...input };
    if (input.status && input.status !== existing.status) {
      if (!MAINTENANCE_TRANSITIONS[existing.status].includes(input.status)) {
        throw conflict(`Cannot move a request from ${existing.status} to ${input.status}`);
      }
      if (input.status === "COMPLETED") data.completedAt = input.completedAt ?? new Date();
      else data.completedAt = null;
    }
    await prisma.$transaction(async (tx) => {
      await tx.maintenanceRequest.update({ where: { id }, data });
      const statusChanged = input.status && input.status !== existing.status;
      await audit(tx, ctx, {
        action: statusChanged ? "maintenance.status_changed" : "maintenance.updated",
        entityType: "MaintenanceRequest",
        entityId: id,
        summary: statusChanged
          ? `Moved "${existing.title}" from ${existing.status.replace("_", " ").toLowerCase()} to ${input.status!.replace("_", " ").toLowerCase()}`
          : `Updated maintenance request "${existing.title}"`,
        metadata: { fields: Object.keys(input), from: existing.status, to: input.status ?? existing.status },
      });
      if (statusChanged && existing.tenant) {
        await notifyTenant(tx, ctx.organizationId, existing.tenant.id, {
          type: "MAINTENANCE_UPDATED",
          title: `Maintenance request ${input.status!.replace("_", " ").toLowerCase()}`,
          body: existing.title,
          link: "/portal/maintenance",
        });
      }
    });
    return this.get(ctx, id);
  },

  async addPhotos(ctx: Ctx, id: string, files: Express.Multer.File[], extra: Prisma.MaintenanceRequestWhereInput = {}) {
    const request = await findRequest(ctx, id, extra);
    if (!files.length) throw badRequest("Attach at least one photo");
    const stored = await documentFiles.store(ctx.organizationId, "maintenance", files);
    try {
      await prisma.$transaction(async (tx) => {
        await attachPhotos(tx, ctx, { id, propertyId: request.property.id, unitId: request.unit?.id ?? null, tenantId: request.tenant?.id ?? null }, stored);
        await audit(tx, ctx, { action: "maintenance.photos_added", entityType: "MaintenanceRequest", entityId: id, summary: `Added ${stored.length} photo(s) to "${request.title}"` });
      });
    } catch (err) {
      await documentFiles.discard(stored);
      throw err;
    }
    return this.get(ctx, id, extra);
  },
};

// ───────────────────────────── Work orders ─────────────────────────────

const workOrderInclude = {
  maintenanceRequest: {
    select: {
      id: true,
      title: true,
      priority: true,
      property: { select: { id: true, name: true } },
      unit: { select: { id: true, unitNumber: true } },
    },
  },
  vendor: { select: { id: true, name: true } },
} satisfies Prisma.WorkOrderInclude;

type WoRow = Prisma.WorkOrderGetPayload<{ include: typeof workOrderInclude }>;

const toWorkOrder = (w: WoRow): WorkOrderDto => ({
  id: w.id,
  number: w.number,
  status: w.status,
  description: w.description,
  maintenanceRequest: { id: w.maintenanceRequest.id, title: w.maintenanceRequest.title, priority: w.maintenanceRequest.priority },
  property: w.maintenanceRequest.property,
  unit: w.maintenanceRequest.unit,
  vendor: w.vendor,
  scheduledDate: iso(w.scheduledDate),
  completedDate: iso(w.completedDate),
  estimatedCost: moneyOrNull(w.estimatedCost),
  actualCost: moneyOrNull(w.actualCost),
  notes: w.notes,
  createdAt: w.createdAt.toISOString(),
});

const workOrderScope = (ctx: Ctx): Prisma.WorkOrderWhereInput => ({
  organizationId: ctx.organizationId,
  ...(ctx.propertyIds ? { maintenanceRequest: { propertyId: { in: ctx.propertyIds } } } : {}),
});

export const workOrderService = {
  async list(ctx: Ctx, q: z.infer<typeof workOrderListQuery>) {
    const where: Prisma.WorkOrderWhereInput = {
      ...workOrderScope(ctx),
      ...(q.status ? { status: q.status } : {}),
      ...(q.vendorId ? { vendorId: q.vendorId } : {}),
      ...(q.maintenanceRequestId ? { maintenanceRequestId: q.maintenanceRequestId } : {}),
      ...(q.search
        ? { OR: [{ number: { contains: q.search, mode: "insensitive" } }, { description: { contains: q.search, mode: "insensitive" } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.workOrder.findMany({ where, include: workOrderInclude, orderBy: { createdAt: q.order }, ...paginate(q.page, q.pageSize) }),
      prisma.workOrder.count({ where }),
    ]);
    return { data: rows.map(toWorkOrder), meta: pageMeta(q.page, q.pageSize, total) };
  },

  async get(ctx: Ctx, id: string) {
    const row = await prisma.workOrder.findFirst({ where: { id, ...workOrderScope(ctx) }, include: workOrderInclude });
    if (!row) throw notFound("Work order");
    return toWorkOrder(row);
  },

  async create(ctx: Ctx, input: z.infer<typeof workOrderCreateSchema>) {
    const request = await findRequest(ctx, input.maintenanceRequestId);
    if (input.vendorId && !(await prisma.vendor.count({ where: { id: input.vendorId, organizationId: ctx.organizationId } }))) {
      throw badRequest("Vendor not found", { vendorId: ["Invalid vendor"] });
    }
    const wo = await prisma.$transaction(async (tx) => {
      const last = await tx.workOrder.findFirst({ where: { organizationId: ctx.organizationId }, orderBy: { number: "desc" }, select: { number: true } });
      const next = last ? Number(last.number.replace("WO-", "")) + 1 : 1001;
      const created = await tx.workOrder.create({
        data: { ...input, organizationId: ctx.organizationId, number: `WO-${String(next).padStart(5, "0")}` },
      });
      // Issuing a work order moves the request forward on the board.
      const nextStatus = input.scheduledDate ? "SCHEDULED" : "IN_PROGRESS";
      if (request.status === "OPEN") {
        await tx.maintenanceRequest.update({
          where: { id: request.id },
          data: { status: nextStatus, assignedVendorId: input.vendorId ?? undefined, scheduledFor: input.scheduledDate ?? undefined },
        });
      }
      await audit(tx, ctx, {
        action: "work_order.created",
        entityType: "WorkOrder",
        entityId: created.id,
        summary: `Issued work order ${created.number} for "${request.title}"`,
      });
      return created;
    });
    return this.get(ctx, wo.id);
  },

  async update(ctx: Ctx, id: string, input: z.infer<typeof workOrderUpdateSchema>) {
    const existing = await prisma.workOrder.findFirst({ where: { id, ...workOrderScope(ctx) } });
    if (!existing) throw notFound("Work order");
    if (input.vendorId && !(await prisma.vendor.count({ where: { id: input.vendorId, organizationId: ctx.organizationId } }))) {
      throw badRequest("Vendor not found", { vendorId: ["Invalid vendor"] });
    }
    const data: Prisma.WorkOrderUncheckedUpdateInput = { ...input };
    if (input.status && input.status !== existing.status) {
      if (!WORK_ORDER_TRANSITIONS[existing.status].includes(input.status)) {
        throw conflict(`Cannot move a work order from ${existing.status} to ${input.status}`);
      }
      if (input.status === "COMPLETED") data.completedDate = input.completedDate ?? new Date();
    }
    await prisma.$transaction(async (tx) => {
      await tx.workOrder.update({ where: { id }, data });
      await audit(tx, ctx, {
        action: input.status && input.status !== existing.status ? `work_order.${input.status.toLowerCase()}` : "work_order.updated",
        entityType: "WorkOrder",
        entityId: id,
        summary: `Updated work order ${existing.number}${input.status ? ` (${input.status.replace("_", " ").toLowerCase()})` : ""}`,
        metadata: { fields: Object.keys(input) },
      });
      // Completing a work order with a cost books it as an expense, once.
      if (input.status === "COMPLETED" && existing.status !== "COMPLETED") {
        const cost = input.actualCost ?? existing.actualCost?.toFixed(2) ?? null;
        const request = await tx.maintenanceRequest.findUniqueOrThrow({ where: { id: existing.maintenanceRequestId } });
        if (cost && Number(cost) > 0 && !(await tx.expense.count({ where: { workOrderId: id } }))) {
          await tx.expense.create({
            data: {
              organizationId: ctx.organizationId,
              propertyId: request.propertyId,
              unitId: request.unitId,
              vendorId: input.vendorId ?? existing.vendorId,
              workOrderId: id,
              category: "REPAIRS_MAINTENANCE",
              amount: new Prisma.Decimal(cost),
              incurredOn: (data.completedDate as Date) ?? new Date(),
              description: `${existing.number}: ${request.title}`,
            },
          });
        }
        const openOrders = await tx.workOrder.count({
          where: { maintenanceRequestId: request.id, status: { notIn: ["COMPLETED", "CANCELED"] } },
        });
        if (!openOrders && request.status !== "COMPLETED") {
          await tx.maintenanceRequest.update({
            where: { id: request.id },
            data: { status: "COMPLETED", completedAt: new Date(), actualCost: cost ? new Prisma.Decimal(cost) : request.actualCost },
          });
        }
      }
    });
    return this.get(ctx, id);
  },
};

// ───────────────────────────── Vendors ─────────────────────────────

export const vendorService = {
  async list(ctx: Ctx, includeInactive: boolean): Promise<VendorDto[]> {
    const rows = await prisma.vendor.findMany({
      where: { organizationId: ctx.organizationId, ...(includeInactive ? {} : { isActive: true }) },
      include: { _count: { select: { workOrders: { where: { status: { in: ["ISSUED", "IN_PROGRESS"] } } } } } },
      orderBy: { name: "asc" },
    });
    return rows.map((v) => ({
      id: v.id,
      name: v.name,
      company: v.company,
      trade: v.trade,
      email: v.email,
      phone: v.phone,
      hourlyRate: moneyOrNull(v.hourlyRate),
      notes: v.notes,
      isActive: v.isActive,
      openWorkOrders: v._count.workOrders,
    }));
  },

  async create(ctx: Ctx, input: z.infer<typeof vendorCreateSchema>) {
    const vendor = await prisma.$transaction(async (tx) => {
      const created = await tx.vendor.create({ data: { ...input, organizationId: ctx.organizationId } });
      await audit(tx, ctx, { action: "vendor.created", entityType: "Vendor", entityId: created.id, summary: `Added vendor ${created.name} (${created.trade})` });
      return created;
    });
    return (await this.list(ctx, true)).find((v) => v.id === vendor.id)!;
  },

  async update(ctx: Ctx, id: string, input: z.infer<typeof vendorUpdateSchema>) {
    const existing = await prisma.vendor.findFirst({ where: { id, organizationId: ctx.organizationId } });
    if (!existing) throw notFound("Vendor");
    await prisma.$transaction(async (tx) => {
      await tx.vendor.update({ where: { id }, data: input });
      await audit(tx, ctx, { action: "vendor.updated", entityType: "Vendor", entityId: id, summary: `Updated vendor ${existing.name}`, metadata: { fields: Object.keys(input) } });
    });
    return (await this.list(ctx, true)).find((v) => v.id === id)!;
  },
};
