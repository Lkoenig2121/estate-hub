import { prisma, type TransactionClient } from "@estatehub/database";
import {
  ROLE_PERMISSIONS,
  type LoginInput,
  type RegisterInput,
  type Role,
  type SessionInfo,
} from "@estatehub/types";
import { env } from "../../config/env";
import { audit } from "../../lib/audit";
import { AppError, badRequest, conflict, forbidden, unauthenticated } from "../../lib/errors";
import { hashPassword, randomToken, sha256, signSessionJwt, verifyPassword } from "../../lib/security";
import { authRepository as repo } from "./auth.repository";

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export interface IssuedSession {
  token: string;
  expiresAt: Date;
  sessionId: string;
  userId: string;
  activeOrganizationId: string | null;
}

let dummyHash: Promise<string> | null = null;
/** Compare against a real hash when the email is unknown so timing does not leak account existence. */
const getDummyHash = () => (dummyHash ??= hashPassword(randomToken()));

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_-]+/g, "-")
      .slice(0, 48) || "org"
  );
}

export async function uniqueSlug(name: string, db: TransactionClient | typeof prisma = prisma): Promise<string> {
  const base = slugify(name);
  if (!(await repo.slugExists(base, db))) return base;
  for (let i = 0; i < 5; i++) {
    const candidate = `${base}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
    if (!(await repo.slugExists(candidate, db))) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function issueSession(
  userId: string,
  activeOrganizationId: string | null,
  meta: RequestMeta,
  db: TransactionClient | typeof prisma = prisma,
): Promise<IssuedSession> {
  const secret = randomToken(32);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 86_400_000);
  const session = await repo.createSession(
    { userId, tokenHash: sha256(secret), activeOrganizationId, expiresAt, userAgent: meta.userAgent, ipAddress: meta.ipAddress },
    db,
  );
  return {
    token: signSessionJwt({ sid: secret, sub: userId }, expiresAt),
    expiresAt,
    sessionId: session.id,
    userId,
    activeOrganizationId,
  };
}

export const authService = {
  async register(input: RegisterInput, meta: RequestMeta) {
    if (await repo.findUserByEmail(input.email)) {
      throw conflict("An account with this email already exists. Sign in instead.");
    }
    const passwordHash = await hashPassword(input.password);

    return prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email: input.email, passwordHash, firstName: input.firstName, lastName: input.lastName, lastLoginAt: new Date() },
      });
      const organization = await tx.organization.create({
        data: { name: input.organizationName, slug: await uniqueSlug(input.organizationName, tx), email: input.email },
      });
      await tx.organizationMember.create({
        data: { organizationId: organization.id, userId: user.id, role: "OWNER" },
      });
      await audit(tx, { organizationId: organization.id, userId: user.id, ...meta }, {
        action: "organization.created",
        entityType: "Organization",
        entityId: organization.id,
        summary: `${user.firstName} ${user.lastName} created the organization ${organization.name}`,
      });
      return issueSession(user.id, organization.id, meta, tx);
    });
  },

  async login(input: LoginInput, meta: RequestMeta) {
    const user = await repo.findUserByEmail(input.email);
    const valid = await verifyPassword(input.password, user?.passwordHash ?? (await getDummyHash()));
    if (!user || !valid) throw new AppError(401, "UNAUTHENTICATED", "Incorrect email or password");
    if (!user.isActive) throw forbidden("This account has been deactivated");

    const memberships = await repo.activeMemberships(user.id);
    // Prefer a staff membership; tenants land in their portal.
    const preferred = memberships.find((m) => m.role !== "TENANT") ?? memberships[0] ?? null;

    let activeOrganizationId: string | null = preferred?.organizationId ?? null;
    if (!activeOrganizationId && user.isSuperAdmin) {
      // Platform admins without memberships start in the oldest organization.
      activeOrganizationId = (await prisma.organization.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } }))?.id ?? null;
    }

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const issued = await issueSession(user.id, activeOrganizationId, meta);
    if (activeOrganizationId) {
      await audit(prisma, { organizationId: activeOrganizationId, userId: user.id, ...meta }, {
        action: "auth.login",
        entityType: "User",
        entityId: user.id,
        summary: `${user.firstName} ${user.lastName} signed in`,
      });
    }
    return issued;
  },

  async logout(sessionId: string) {
    await repo.revokeSession(sessionId).catch(() => undefined);
  },

  async sessionInfo(auth: Pick<Express.AuthState, "userId" | "activeOrganizationId">): Promise<SessionInfo> {
    const user = await repo.findUserById(auth.userId);
    if (!user) throw unauthenticated();
    const memberships = await repo.activeMemberships(user.id);

    let organization: SessionInfo["organization"] = null;
    let role: Role | null = null;
    let tenantId: string | null = null;

    const activeId = auth.activeOrganizationId;
    const membership = memberships.find((m) => m.organizationId === activeId);
    if (membership) {
      organization = membership.organization;
      role = membership.role;
      if (membership.role === "TENANT") {
        const tenant = await prisma.tenant.findFirst({
          where: { organizationId: membership.organizationId, userId: user.id, archivedAt: null },
          select: { id: true },
        });
        tenantId = tenant?.id ?? null;
      }
    } else if (activeId && user.isSuperAdmin) {
      organization = await prisma.organization.findUnique({
        where: { id: activeId },
        select: { id: true, name: true, slug: true, currency: true, timezone: true },
      });
      role = organization ? "SUPER_ADMIN" : null;
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        isSuperAdmin: user.isSuperAdmin,
      },
      organization,
      role,
      permissions: role ? [...ROLE_PERMISSIONS[role]] : [],
      memberships: memberships.map((m) => ({
        organizationId: m.organizationId,
        organizationName: m.organization.name,
        slug: m.organization.slug,
        role: m.role,
      })),
      tenantId,
    };
  },

  async switchOrganization(auth: Express.AuthState, organizationId: string) {
    const membership = await prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: auth.userId } },
    });
    const allowed =
      (membership && membership.status === "ACTIVE") ||
      (auth.isSuperAdmin && (await prisma.organization.count({ where: { id: organizationId } })) > 0);
    if (!allowed) throw forbidden("You are not a member of that organization");
    await repo.setActiveOrganization(auth.sessionId, organizationId);
    return this.sessionInfo({ ...auth, activeOrganizationId: organizationId });
  },

  async updateProfile(userId: string, data: { firstName?: string; lastName?: string; phone?: string | null }) {
    await prisma.user.update({ where: { id: userId }, data });
  },

  async changePassword(auth: Express.AuthState, currentPassword: string, newPassword: string) {
    const user = await repo.findUserById(auth.userId);
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
      throw badRequest("Current password is incorrect", { currentPassword: ["Current password is incorrect"] });
    }
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });
      // Sign out every other device.
      await repo.revokeOtherSessions(user.id, auth.sessionId, tx);
    });
  },
};
