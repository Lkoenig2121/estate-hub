import type { NextFunction, Request, Response } from "express";
import { prisma } from "@estatehub/database";
import { ROLE_PERMISSIONS, hasPermission, type Permission, type Role } from "@estatehub/types";
import { AppError, forbidden, unauthenticated } from "../lib/errors";
import { SESSION_COOKIE, sha256, verifySessionJwt } from "../lib/security";

function readToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7).trim();
  const cookie = req.cookies?.[SESSION_COOKIE];
  return typeof cookie === "string" && cookie ? cookie : null;
}

const TOUCH_INTERVAL_MS = 5 * 60_000;

/** Verifies the session JWT *and* the server-side session row (revocable). */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = readToken(req);
    if (!token) throw unauthenticated();
    const claims = verifySessionJwt(token);
    if (!claims) throw unauthenticated("Your session is invalid or has expired");

    const session = await prisma.session.findUnique({
      where: { tokenHash: sha256(claims.sid) },
      include: { user: { select: { id: true, isActive: true, isSuperAdmin: true } } },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt < new Date() ||
      session.userId !== claims.sub ||
      !session.user.isActive
    ) {
      throw unauthenticated("Your session is invalid or has expired");
    }

    if (Date.now() - session.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
      await prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: new Date() } });
    }

    req.auth = {
      userId: session.userId,
      sessionId: session.id,
      isSuperAdmin: session.user.isSuperAdmin,
      activeOrganizationId: session.activeOrganizationId,
    };
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Resolves the active organization for the session and the caller's role in it.
 * Every org-scoped route runs behind this; services only ever see `req.ctx`.
 */
export async function requireOrganization(req: Request, _res: Response, next: NextFunction) {
  try {
    const auth = req.auth;
    if (!auth) throw unauthenticated();
    const organizationId = auth.activeOrganizationId;
    if (!organizationId) {
      throw new AppError(403, "NO_ORGANIZATION", "Select or create an organization to continue");
    }

    let role: Role;
    let propertyIds: string[] | null = null;
    let tenantId: string | null = null;

    const membership = await prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: auth.userId } },
      include: { propertyAssignments: { select: { propertyId: true } } },
    });

    if (membership && membership.status === "ACTIVE") {
      role = membership.role;
      if (membership.role === "MANAGER" && membership.propertyScope === "ASSIGNED") {
        propertyIds = membership.propertyAssignments.map((a) => a.propertyId);
      }
      if (membership.role === "TENANT") {
        const tenant = await prisma.tenant.findFirst({
          where: { organizationId, userId: auth.userId, archivedAt: null },
          select: { id: true },
        });
        if (!tenant) throw forbidden("Your tenant profile is not linked to this organization");
        tenantId = tenant.id;
      }
    } else if (auth.isSuperAdmin) {
      role = "SUPER_ADMIN";
    } else {
      throw new AppError(403, "NO_ORGANIZATION", "You are not an active member of this organization");
    }

    req.ctx = {
      userId: auth.userId,
      organizationId,
      role,
      permissions: ROLE_PERMISSIONS[role],
      propertyIds,
      tenantId,
      ipAddress: req.ip ?? null,
      userAgent: req.get("user-agent")?.slice(0, 300) ?? null,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export const requirePermission =
  (...permissions: Permission[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    const ctx = req.ctx;
    if (!ctx) return next(unauthenticated());
    if (!permissions.every((p) => hasPermission(ctx.role, p))) return next(forbidden());
    next();
  };

/** Narrow helper for controllers: the access context is guaranteed by the middleware chain. */
export function ctxOf(req: Request): Express.AccessContext {
  if (!req.ctx) throw unauthenticated();
  return req.ctx;
}
