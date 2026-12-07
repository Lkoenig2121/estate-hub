import type { Prisma } from "@estatehub/database";

type Ctx = Pick<Express.AccessContext, "organizationId" | "propertyIds">;

/*
 * Organization isolation. Every repository query starts from one of these
 * filters, so a member can never read or write another organization's rows,
 * and managers with an ASSIGNED property scope only see their properties.
 *
 * The property restriction is placed under `AND` on purpose: callers spread
 * these objects next to their own `id` / `propertyId` filters, and a plain
 * key would let one silently overwrite the other. `AND` always intersects.
 * Callers must therefore not set their own top-level `AND`.
 */

export function propertyWhere(ctx: Ctx): Prisma.PropertyWhereInput {
  return {
    organizationId: ctx.organizationId,
    ...(ctx.propertyIds ? { AND: [{ id: { in: ctx.propertyIds } }] } : {}),
  };
}

/** For models that carry both `organizationId` and a required `propertyId`. */
export function byProperty(ctx: Ctx): { organizationId: string; AND?: { propertyId: { in: string[] } }[] } {
  return {
    organizationId: ctx.organizationId,
    ...(ctx.propertyIds ? { AND: [{ propertyId: { in: ctx.propertyIds } }] } : {}),
  };
}

/** Tenants have no property column: scope through their leases. */
export function tenantWhere(ctx: Ctx): Prisma.TenantWhereInput {
  return {
    organizationId: ctx.organizationId,
    ...(ctx.propertyIds ? { AND: [{ leases: { some: { lease: { propertyId: { in: ctx.propertyIds } } } } }] } : {}),
  };
}

/** Documents not attached to a property (org-wide) are visible only with full scope. */
export function documentWhere(ctx: Ctx): Prisma.DocumentWhereInput {
  return byProperty(ctx);
}

export function canAccessProperty(ctx: Ctx, propertyId: string): boolean {
  return !ctx.propertyIds || ctx.propertyIds.includes(propertyId);
}
