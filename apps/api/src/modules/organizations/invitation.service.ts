import { prisma, type MemberRole } from "@estatehub/database";
import type { AcceptInvitationInput, InvitationCreated, InvitationPreview, PendingInvitation } from "@estatehub/types";
import { env } from "../../config/env";
import { audit } from "../../lib/audit";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { hashPassword, randomToken, sha256, verifyPassword } from "../../lib/security";
import { issueSession, type RequestMeta } from "../auth/auth.service";

const INVITE_TTL_DAYS = 14;

type InvitationRow = {
  id: string;
  email: string;
  role: MemberRole;
  expiresAt: Date;
  createdAt: Date;
  tenantId: string | null;
  invitedBy: { firstName: string; lastName: string } | null;
};

export const toPendingInvitation = (i: InvitationRow): PendingInvitation => ({
  id: i.id,
  email: i.email,
  role: i.role,
  expiresAt: i.expiresAt.toISOString(),
  createdAt: i.createdAt.toISOString(),
  tenantId: i.tenantId,
  invitedBy: i.invitedBy ? `${i.invitedBy.firstName} ${i.invitedBy.lastName}` : null,
});

async function findUsable(token: string) {
  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash: sha256(token) },
    include: { organization: { select: { name: true } } },
  });
  if (!invitation || invitation.revokedAt || invitation.acceptedAt || invitation.expiresAt < new Date()) {
    throw notFound("Invitation (it may have expired or already been used)");
  }
  return invitation;
}

export const invitationService = {
  /**
   * Creates an invitation and returns the accept link. Outbound email is not
   * part of this build, so the link is shown to the inviter to share.
   */
  async create(
    ctx: Express.AccessContext,
    input: { email: string; role: MemberRole; tenantId?: string | null },
  ): Promise<InvitationCreated> {
    const existingMember = await prisma.organizationMember.findFirst({
      where: { organizationId: ctx.organizationId, user: { email: input.email } },
    });
    if (existingMember) throw conflict("This person is already a member of the organization");

    const token = randomToken(32);
    const invitation = await prisma.$transaction(async (tx) => {
      // Supersede older open invitations for the same email.
      await tx.invitation.updateMany({
        where: { organizationId: ctx.organizationId, email: input.email, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      const created = await tx.invitation.create({
        data: {
          organizationId: ctx.organizationId,
          email: input.email,
          role: input.role,
          tenantId: input.tenantId ?? null,
          tokenHash: sha256(token),
          invitedById: ctx.userId,
          expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000),
        },
        include: { invitedBy: { select: { firstName: true, lastName: true } } },
      });
      await audit(tx, ctx, {
        action: "member.invited",
        entityType: "Invitation",
        entityId: created.id,
        summary: `Invited ${input.email} as ${input.role.toLowerCase()}`,
        metadata: { email: input.email, role: input.role, tenantId: input.tenantId ?? null },
      });
      return created;
    });

    return {
      invitation: toPendingInvitation(invitation),
      acceptUrl: `${env.APP_URL.replace(/\/$/, "")}/invite/${token}`,
    };
  },

  async preview(token: string): Promise<InvitationPreview> {
    const invitation = await findUsable(token);
    const user = await prisma.user.findUnique({ where: { email: invitation.email }, select: { id: true } });
    return {
      email: invitation.email,
      role: invitation.role,
      organizationName: invitation.organization.name,
      userExists: Boolean(user),
      expiresAt: invitation.expiresAt.toISOString(),
    };
  },

  /** Accepts an invitation: signs into an existing account (password check) or creates one. */
  async accept(input: AcceptInvitationInput, meta: RequestMeta) {
    const invitation = await findUsable(input.token);
    if (!input.password) throw badRequest("Password is required", { password: ["Required"] });

    let user = await prisma.user.findUnique({ where: { email: invitation.email } });
    if (user) {
      if (!(await verifyPassword(input.password, user.passwordHash))) {
        throw badRequest("Incorrect password for the existing account", { password: ["Incorrect password"] });
      }
    }
    const passwordHash = user ? null : await hashPassword(input.password);

    return prisma.$transaction(async (tx) => {
      if (!user) {
        if (!input.firstName || !input.lastName) {
          throw badRequest("Name is required", { firstName: ["Required"], lastName: ["Required"] });
        }
        user = await tx.user.create({
          data: { email: invitation.email, passwordHash: passwordHash!, firstName: input.firstName, lastName: input.lastName },
        });
      }
      await tx.organizationMember.upsert({
        where: { organizationId_userId: { organizationId: invitation.organizationId, userId: user.id } },
        create: { organizationId: invitation.organizationId, userId: user.id, role: invitation.role },
        update: { role: invitation.role, status: "ACTIVE" },
      });
      if (invitation.tenantId) {
        await tx.tenant.update({ where: { id: invitation.tenantId }, data: { userId: user.id } });
      }
      await tx.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } });
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      await audit(tx, { organizationId: invitation.organizationId, userId: user.id, ...meta }, {
        action: "member.joined",
        entityType: "OrganizationMember",
        entityId: user.id,
        summary: `${user.firstName} ${user.lastName} accepted an invitation as ${invitation.role.toLowerCase()}`,
      });
      return issueSession(user.id, invitation.organizationId, meta, tx);
    });
  },

  async revoke(ctx: Express.AccessContext, invitationId: string) {
    const invitation = await prisma.invitation.findFirst({
      where: { id: invitationId, organizationId: ctx.organizationId, acceptedAt: null, revokedAt: null },
    });
    if (!invitation) throw notFound("Invitation");
    await prisma.$transaction([
      prisma.invitation.update({ where: { id: invitation.id }, data: { revokedAt: new Date() } }),
      audit(prisma, ctx, {
        action: "member.invitation_revoked",
        entityType: "Invitation",
        entityId: invitation.id,
        summary: `Revoked the invitation for ${invitation.email}`,
      }),
    ]);
  },
};
