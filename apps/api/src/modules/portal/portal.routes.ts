import { Router, type Request, type Response } from "express";
import { prisma } from "@estatehub/database";
import {
  documentListQuery,
  invoiceListQuery,
  maintenanceListQuery,
  paymentListQuery,
  portalMaintenanceSchema,
  type PortalDashboard,
} from "@estatehub/types";
import { z } from "zod";
import { stripeEnabled } from "../../integrations/stripe";
import { audit } from "../../lib/audit";
import { conflict, forbidden } from "../../lib/errors";
import { asyncHandler, created, ok, pageMeta, paginate } from "../../lib/http";
import { dec, money } from "../../lib/money";
import { ctxOf, requirePermission as can } from "../../middleware/auth";
import { documentUpload } from "../../middleware/upload";
import { parse, parseBody, parseQuery } from "../../middleware/validate";
import { multipartJson } from "../applications/public.routes";
import { documentService, tenantDocumentWhere } from "../documents/document.service";
import { invoiceInclude, toInvoice } from "../finance/invoice.service";
import { paymentService } from "../finance/payment.service";
import { leaseInclude, toLease } from "../leases/lease.service";
import { maintenanceService } from "../maintenance/maintenance.service";
import { tenantInclude, toTenant } from "../tenants/tenant.service";

/** The tenant id comes from the session (requireOrganization), never from the request. */
function tenantCtx(req: Request) {
  const ctx = ctxOf(req);
  if (ctx.role !== "TENANT" || !ctx.tenantId) throw forbidden("The tenant portal is only available to tenants");
  return { ctx, tenantId: ctx.tenantId };
}

const UNPAID = ["OPEN", "PARTIALLY_PAID", "OVERDUE"] as const;

async function currentLease(organizationId: string, tenantId: string) {
  return prisma.lease.findFirst({
    where: { organizationId, tenants: { some: { tenantId } }, status: { in: ["ACTIVE", "DRAFT"] } },
    include: { ...leaseInclude, property: { select: { id: true, name: true, addressLine1: true, city: true, state: true, postalCode: true } } },
    orderBy: [{ status: "asc" }, { startDate: "desc" }],
  });
}

const profileSchema = z.object({
  phone: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(40).nullable().optional()),
  emergencyContactName: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(120).nullable().optional()),
  emergencyContactPhone: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(40).nullable().optional()),
});

export const portalController = {
  async dashboard(req: Request, res: Response) {
    const { ctx, tenantId } = tenantCtx(req);
    const [tenant, lease, unpaid, nextInvoice, openRequests, payments] = await Promise.all([
      prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, include: tenantInclude }),
      currentLease(ctx.organizationId, tenantId),
      prisma.invoice.aggregate({ where: { organizationId: ctx.organizationId, tenantId, status: { in: [...UNPAID] } }, _sum: { amount: true, amountPaid: true } }),
      prisma.invoice.findFirst({ where: { organizationId: ctx.organizationId, tenantId, status: { in: [...UNPAID] } }, include: invoiceInclude, orderBy: { dueDate: "asc" } }),
      prisma.maintenanceRequest.count({ where: { organizationId: ctx.organizationId, tenantId, status: { in: ["OPEN", "IN_PROGRESS", "SCHEDULED"] } } }),
      paymentService.list(ctx, { page: 1, pageSize: 5, order: "desc" }, { tenantId }),
    ]);
    const balance = money(dec(unpaid._sum.amount).minus(dec(unpaid._sum.amountPaid)));
    const body: PortalDashboard = {
      tenant: toTenant(tenant, balance),
      lease: lease ? toLease(lease) : null,
      property: lease
        ? { id: lease.property.id, name: lease.property.name, address: `${lease.property.addressLine1}, ${lease.property.city}, ${lease.property.state} ${lease.property.postalCode}` }
        : null,
      balance,
      nextInvoice: nextInvoice ? toInvoice(nextInvoice) : null,
      openRequests,
      recentPayments: payments.data,
      stripeEnabled: stripeEnabled(),
    };
    return ok(res, body);
  },

  async lease(req: Request, res: Response) {
    const { ctx, tenantId } = tenantCtx(req);
    const leases = await prisma.lease.findMany({
      where: { organizationId: ctx.organizationId, tenants: { some: { tenantId } }, status: { not: "DRAFT" } },
      include: leaseInclude,
      orderBy: { startDate: "desc" },
    });
    const current = leases.find((l) => l.status === "ACTIVE") ?? null;
    return ok(res, { current: current ? toLease(current) : null, history: leases.filter((l) => l !== current).map((l) => toLease(l)) });
  },

  async invoices(req: Request, res: Response) {
    const { ctx, tenantId } = tenantCtx(req);
    const q = parseQuery(req, invoiceListQuery);
    const where = { organizationId: ctx.organizationId, tenantId, status: q.status ?? { not: "DRAFT" as const } };
    const [rows, total] = await Promise.all([
      prisma.invoice.findMany({ where, include: invoiceInclude, orderBy: { dueDate: "desc" }, ...paginate(q.page, q.pageSize) }),
      prisma.invoice.count({ where }),
    ]);
    return ok(res, rows.map(toInvoice), pageMeta(q.page, q.pageSize, total));
  },

  async payments(req: Request, res: Response) {
    const { ctx, tenantId } = tenantCtx(req);
    const q = parseQuery(req, paymentListQuery);
    const { data, meta } = await paymentService.list(ctx, { ...q, tenantId: undefined, propertyId: undefined, leaseId: undefined }, { tenantId });
    return ok(res, data, meta);
  },

  async checkout(req: Request, res: Response) {
    const { ctx } = tenantCtx(req);
    return created(res, await paymentService.createCheckout(ctx, req.params.id, { tenantOnly: true }));
  },

  async listMaintenance(req: Request, res: Response) {
    const { ctx, tenantId } = tenantCtx(req);
    const q = parseQuery(req, maintenanceListQuery);
    const { data, meta } = await maintenanceService.list(ctx, { ...q, tenantId: undefined, propertyId: undefined, vendorId: undefined, unitId: undefined }, { tenantId });
    return ok(res, data, meta);
  },

  async getMaintenance(req: Request, res: Response) {
    const { ctx, tenantId } = tenantCtx(req);
    return ok(res, await maintenanceService.get(ctx, req.params.id, { tenantId }));
  },

  async createMaintenance(req: Request, res: Response) {
    const { ctx, tenantId } = tenantCtx(req);
    const input = parse(portalMaintenanceSchema, req.is("multipart/form-data") ? multipartJson(req) : req.body);
    const lease = await currentLease(ctx.organizationId, tenantId);
    if (!lease || lease.status !== "ACTIVE") throw conflict("You need an active lease to submit maintenance requests");
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const result = await maintenanceService.create(
      ctx,
      { ...input, propertyId: lease.propertyId, unitId: lease.unitId, tenantId, assignedVendorId: null, scheduledFor: null, estimatedCost: null },
      files,
    );
    return created(res, result);
  },

  async addMaintenancePhotos(req: Request, res: Response) {
    const { ctx, tenantId } = tenantCtx(req);
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    return created(res, await maintenanceService.addPhotos(ctx, req.params.id, files, { tenantId }));
  },

  async documents(req: Request, res: Response) {
    const { ctx, tenantId } = tenantCtx(req);
    const q = parseQuery(req, documentListQuery);
    const { data, meta } = await documentService.list(
      ctx,
      { ...q, propertyId: undefined, unitId: undefined, tenantId: undefined, leaseId: undefined, applicationId: undefined },
      tenantDocumentWhere(ctx.organizationId, tenantId),
    );
    return ok(res, data, meta);
  },

  async profile(req: Request, res: Response) {
    const { tenantId } = tenantCtx(req);
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, include: tenantInclude });
    return ok(res, toTenant(tenant));
  },

  async updateProfile(req: Request, res: Response) {
    const { ctx, tenantId } = tenantCtx(req);
    const input = parseBody(req, profileSchema);
    await prisma.$transaction(async (tx) => {
      await tx.tenant.update({ where: { id: tenantId }, data: input });
      if (input.phone !== undefined) await tx.user.update({ where: { id: ctx.userId }, data: { phone: input.phone } });
      await audit(tx, ctx, { action: "tenant.profile_updated", entityType: "Tenant", entityId: tenantId, summary: "Tenant updated their contact details", metadata: { fields: Object.keys(input) } });
    });
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, include: tenantInclude });
    return ok(res, toTenant(tenant));
  },
};

const c = portalController;

export const portalRoutes = Router();
portalRoutes.use(can("portal:access"));
portalRoutes.get("/dashboard", asyncHandler(c.dashboard));
portalRoutes.get("/lease", asyncHandler(c.lease));
portalRoutes.get("/invoices", asyncHandler(c.invoices));
portalRoutes.post("/invoices/:id/checkout", asyncHandler(c.checkout));
portalRoutes.get("/payments", asyncHandler(c.payments));
portalRoutes.get("/maintenance", asyncHandler(c.listMaintenance));
portalRoutes.post("/maintenance", documentUpload.array("files", 5), asyncHandler(c.createMaintenance));
portalRoutes.get("/maintenance/:id", asyncHandler(c.getMaintenance));
portalRoutes.post("/maintenance/:id/photos", documentUpload.array("files", 5), asyncHandler(c.addMaintenancePhotos));
portalRoutes.get("/documents", asyncHandler(c.documents));
portalRoutes.get("/profile", asyncHandler(c.profile));
portalRoutes.patch("/profile", asyncHandler(c.updateProfile));
