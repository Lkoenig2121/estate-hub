import { Router, type Request, type Response } from "express";
import { prisma, type Prisma } from "@estatehub/database";
import { auditLogQuery, type AuditLogDto, type NotificationDto } from "@estatehub/types";
import { asyncHandler, ok, pageMeta, paginate } from "../../lib/http";
import { notFound } from "../../lib/errors";
import { ctxOf, requirePermission as can } from "../../middleware/auth";
import { parseQuery } from "../../middleware/validate";

// ───────────── Notifications (per user, per organization) ─────────────

const toNotification = (n: Prisma.NotificationGetPayload<object>): NotificationDto => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  link: n.link,
  readAt: n.readAt?.toISOString() ?? null,
  createdAt: n.createdAt.toISOString(),
});

export const notificationController = {
  async list(req: Request, res: Response) {
    const ctx = ctxOf(req);
    const where = { userId: ctx.userId, organizationId: ctx.organizationId };
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 50 }),
      prisma.notification.count({ where: { ...where, readAt: null } }),
    ]);
    return ok(res, { items: items.map(toNotification), unread });
  },
  async markRead(req: Request, res: Response) {
    const ctx = ctxOf(req);
    const result = await prisma.notification.updateMany({
      where: { id: req.params.id, userId: ctx.userId, organizationId: ctx.organizationId, readAt: null },
      data: { readAt: new Date() },
    });
    if (!result.count) {
      const exists = await prisma.notification.count({ where: { id: req.params.id, userId: ctx.userId } });
      if (!exists) throw notFound("Notification");
    }
    return ok(res, { read: true });
  },
  async markAllRead(req: Request, res: Response) {
    const ctx = ctxOf(req);
    const result = await prisma.notification.updateMany({
      where: { userId: ctx.userId, organizationId: ctx.organizationId, readAt: null },
      data: { readAt: new Date() },
    });
    return ok(res, { updated: result.count });
  },
};

export const notificationRoutes = Router();
notificationRoutes.get("/", asyncHandler(notificationController.list));
notificationRoutes.post("/read-all", asyncHandler(notificationController.markAllRead));
notificationRoutes.post("/:id/read", asyncHandler(notificationController.markRead));

// ───────────── Audit logs (read-only; rows are immutable) ─────────────

export const auditController = {
  async list(req: Request, res: Response) {
    const ctx = ctxOf(req);
    const q = parseQuery(req, auditLogQuery);
    const where: Prisma.AuditLogWhereInput = {
      organizationId: ctx.organizationId,
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.action ? { action: { startsWith: q.action } } : {}),
      ...(q.search
        ? { OR: [{ summary: { contains: q.search, mode: "insensitive" } }, { action: { contains: q.search, mode: "insensitive" } }] }
        : {}),
    };
    const [rows, total, entityTypes] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: { actor: { select: { id: true, firstName: true, lastName: true, email: true } } },
        orderBy: { createdAt: q.order },
        ...paginate(q.page, q.pageSize),
      }),
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where: { organizationId: ctx.organizationId },
        distinct: ["entityType"],
        select: { entityType: true },
      }),
    ]);
    const data: AuditLogDto[] = rows.map((r) => ({
      id: r.id,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      summary: r.summary,
      metadata: (r.metadata as Record<string, unknown> | null) ?? null,
      actor: r.actor ? { id: r.actor.id, name: `${r.actor.firstName} ${r.actor.lastName}`, email: r.actor.email } : null,
      ipAddress: r.ipAddress,
      createdAt: r.createdAt.toISOString(),
    }));
    return ok(res, data, { ...pageMeta(q.page, q.pageSize, total), entityTypes: entityTypes.map((e) => e.entityType).sort() });
  },
};

export const auditRoutes = Router();
auditRoutes.get("/", can("audit:read"), asyncHandler(auditController.list));
