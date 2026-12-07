import { prisma, type TransactionClient } from "@estatehub/database";

type Db = TransactionClient | typeof prisma;

export const authRepository = {
  findUserByEmail: (email: string, db: Db = prisma) => db.user.findUnique({ where: { email } }),

  findUserById: (id: string, db: Db = prisma) => db.user.findUnique({ where: { id } }),

  activeMemberships: (userId: string, db: Db = prisma) =>
    db.organizationMember.findMany({
      where: { userId, status: "ACTIVE" },
      include: { organization: { select: { id: true, name: true, slug: true, currency: true, timezone: true } } },
      orderBy: { createdAt: "asc" },
    }),

  findSession: (id: string, db: Db = prisma) => db.session.findUnique({ where: { id } }),

  createSession: (
    data: { userId: string; tokenHash: string; activeOrganizationId: string | null; expiresAt: Date; userAgent: string | null; ipAddress: string | null },
    db: Db = prisma,
  ) => db.session.create({ data }),

  revokeSession: (id: string, db: Db = prisma) =>
    db.session.update({ where: { id }, data: { revokedAt: new Date() } }),

  revokeOtherSessions: (userId: string, keepSessionId: string, db: Db = prisma) =>
    db.session.updateMany({ where: { userId, id: { not: keepSessionId }, revokedAt: null }, data: { revokedAt: new Date() } }),

  setActiveOrganization: (sessionId: string, organizationId: string | null, db: Db = prisma) =>
    db.session.update({ where: { id: sessionId }, data: { activeOrganizationId: organizationId } }),

  slugExists: async (slug: string, db: Db = prisma) => (await db.organization.count({ where: { slug } })) > 0,
};
