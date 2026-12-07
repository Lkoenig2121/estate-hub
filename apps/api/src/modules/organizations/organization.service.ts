import { prisma, type Prisma } from "@estatehub/database";
import {
  assignableRoles,
  notificationSettingsSchema,
  type Member,
  type NotificationSettings,
  type Organization,
  type Role,
  type updateMemberSchema,
  type updateOrganizationSchema,
} from "@estatehub/types";
import type { z } from "zod";
import { audit } from "../../lib/audit";
import { badRequest, forbidden, notFound } from "../../lib/errors";
import { stripeEnabled } from "../../integrations/stripe";
import { invitationService, toPendingInvitation } from "./invitation.service";

const memberInclude = {
  user: { select: { id: true, email: true, firstName: true, lastName: true, lastLoginAt: true } },
  propertyAssignments: { select: { propertyId: true } },
} satisfies Prisma.OrganizationMemberInclude;

type MemberRow = Prisma.OrganizationMemberGetPayload<{ include: typeof memberInclude }>;

const toMember = (m: MemberRow): Member => ({
  id: m.id,
  role: m.role,
  status: m.status,
  propertyScope: m.propertyScope,
  propertyIds: m.propertyAssignments.map((a) => a.propertyId),
  createdAt: m.createdAt.toISOString(),
  user: { ...m.user, lastLoginAt: m.user.lastLoginAt?.toISOString() ?? null },
});

export const organizationService = {
  async get(ctx: Express.AccessContext): Promise<Organization> {
    const org = await prisma.organization.findUnique({
      where: { id: ctx.organizationId },
      include: {
        _count: {
          select: {
            members: { where: { status: "ACTIVE" } },
            properties: { where: { archivedAt: null } },
            units: { where: { archivedAt: null } },
            tenants: { where: { archivedAt: null } },
          },
        },
      },
    });
    if (!org) throw notFound("Organization");
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      currency: org.currency,
      timezone: org.timezone,
      email: org.email,
      phone: org.phone,
      addressLine1: org.addressLine1,
      city: org.city,
      state: org.state,
      postalCode: org.postalCode,
      country: org.country,
      billingPlan: org.billingPlan,
      stripeCustomerId: org.stripeCustomerId,
      notificationSettings: notificationSettingsSchema.parse(org.notificationSettings ?? {}),
      createdAt: org.createdAt.toISOString(),
      counts: org._count,
    };
  },

  async update(ctx: Express.AccessContext, input: z.infer<typeof updateOrganizationSchema>) {
    await prisma.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: ctx.organizationId }, data: input });
      await audit(tx, ctx, {
        action: "organization.updated",
        entityType: "Organization",
        entityId: ctx.organizationId,
        summary: "Updated organization settings",
        metadata: { fields: Object.keys(input) },
      });
    });
    return this.get(ctx);
  },

  async updateNotificationSettings(ctx: Express.AccessContext, input: NotificationSettings) {
    await prisma.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: ctx.organizationId }, data: { notificationSettings: input } });
      await audit(tx, ctx, {
        action: "organization.notification_settings_updated",
        entityType: "Organization",
        entityId: ctx.organizationId,
        summary: "Updated notification settings",
        metadata: input,
      });
    });
    return this.get(ctx);
  },

  billing(org: Organization) {
    // Billing architecture: plan stored on the organization, Stripe customer id
    // reserved for subscription billing. No subscription is charged in this build.
    return {
      plan: org.billingPlan,
      stripeCustomerId: org.stripeCustomerId,
      stripeConfigured: stripeEnabled(),
      usage: { properties: org.counts.properties, units: org.counts.units, members: org.counts.members },
    };
  },

  async listMembers(ctx: Express.AccessContext) {
    const [members, invitations] = await Promise.all([
      prisma.organizationMember.findMany({
        where: { organizationId: ctx.organizationId },
        include: memberInclude,
        orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      }),
      prisma.invitation.findMany({
        where: { organizationId: ctx.organizationId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        include: { invitedBy: { select: { firstName: true, lastName: true } } },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    return { members: members.map(toMember), invitations: invitations.map(toPendingInvitation) };
  },

  async inviteMember(ctx: Express.AccessContext, input: { email: string; role: Role }) {
    if (input.role === "SUPER_ADMIN" || !assignableRoles(ctx.role).includes(input.role)) {
      throw forbidden(`You cannot invite members with the ${input.role.toLowerCase()} role`);
    }
    if (input.role === "TENANT") {
      throw badRequest("Invite tenants from their tenant profile so the portal account is linked to their lease");
    }
    return invitationService.create(ctx, { email: input.email, role: input.role });
  },

  async updateMember(ctx: Express.AccessContext, memberId: string, input: z.infer<typeof updateMemberSchema>) {
    const member = await prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId: ctx.organizationId },
      include: memberInclude,
    });
    if (!member) throw notFound("Member");
    if (member.userId === ctx.userId && (input.role || input.status)) {
      throw badRequest("You cannot change your own role or status");
    }
    if (input.role && !assignableRoles(ctx.role).includes(input.role)) {
      throw forbidden("You cannot assign that role");
    }
    // Never leave the organization without an active owner.
    if (member.role === "OWNER" && ((input.role && input.role !== "OWNER") || input.status === "SUSPENDED")) {
      const owners = await prisma.organizationMember.count({
        where: { organizationId: ctx.organizationId, role: "OWNER", status: "ACTIVE" },
      });
      if (owners <= 1) throw badRequest("The organization must keep at least one active owner");
    }
    if (input.propertyIds) {
      const valid = await prisma.property.count({
        where: { organizationId: ctx.organizationId, id: { in: input.propertyIds } },
      });
      if (valid !== new Set(input.propertyIds).size) throw badRequest("One or more properties do not exist");
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.organizationMember.update({
        where: { id: member.id },
        data: { role: input.role, status: input.status, propertyScope: input.propertyScope },
      });
      if (input.propertyIds) {
        await tx.propertyAssignment.deleteMany({ where: { memberId: member.id } });
        await tx.propertyAssignment.createMany({
          data: [...new Set(input.propertyIds)].map((propertyId) => ({ memberId: member.id, propertyId })),
        });
      }
      if (input.status === "SUSPENDED") {
        await tx.session.updateMany({
          where: { userId: member.userId, activeOrganizationId: ctx.organizationId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      const changes: string[] = [];
      if (input.role && input.role !== member.role) changes.push(`role ${member.role} → ${input.role}`);
      if (input.status && input.status !== member.status) changes.push(`status ${member.status} → ${input.status}`);
      if (input.propertyScope && input.propertyScope !== member.propertyScope) changes.push(`property access ${input.propertyScope}`);
      if (input.propertyIds) changes.push(`${input.propertyIds.length} assigned properties`);
      await audit(tx, ctx, {
        action: input.role && input.role !== member.role ? "member.role_changed" : "member.updated",
        entityType: "OrganizationMember",
        entityId: member.id,
        summary: `Updated ${member.user.firstName} ${member.user.lastName}: ${changes.join(", ") || "no changes"}`,
        metadata: { before: { role: member.role, status: member.status, propertyScope: member.propertyScope }, after: input },
      });
      return tx.organizationMember.findUniqueOrThrow({ where: { id: member.id }, include: memberInclude });
    });
    return toMember(updated);
  },

  async removeMember(ctx: Express.AccessContext, memberId: string) {
    const member = await prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId: ctx.organizationId },
      include: { user: true },
    });
    if (!member) throw notFound("Member");
    if (member.userId === ctx.userId) throw badRequest("You cannot remove yourself");
    if (member.role === "OWNER") {
      const owners = await prisma.organizationMember.count({
        where: { organizationId: ctx.organizationId, role: "OWNER", status: "ACTIVE" },
      });
      if (owners <= 1) throw badRequest("The organization must keep at least one active owner");
    }
    await prisma.$transaction(async (tx) => {
      await tx.organizationMember.delete({ where: { id: member.id } });
      await tx.session.updateMany({
        where: { userId: member.userId, activeOrganizationId: ctx.organizationId },
        data: { activeOrganizationId: null },
      });
      await audit(tx, ctx, {
        action: "member.removed",
        entityType: "OrganizationMember",
        entityId: member.id,
        summary: `Removed ${member.user.firstName} ${member.user.lastName} (${member.role.toLowerCase()}) from the organization`,
      });
    });
  },

  /** Super Admin only: every organization on the platform. */
  async listAll() {
    const orgs = await prisma.organization.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { members: true, properties: true } } },
    });
    return orgs.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      billingPlan: o.billingPlan,
      members: o._count.members,
      properties: o._count.properties,
      createdAt: o.createdAt.toISOString(),
    }));
  },
};
