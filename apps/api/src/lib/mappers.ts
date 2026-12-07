import type { Prisma } from "@estatehub/database";
import type { LeaseBrief, Ref } from "@estatehub/types";
import { money } from "./money";

export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;

export const propertyRef = { select: { id: true, name: true } } as const;
export const unitRef = { select: { id: true, unitNumber: true } } as const;
export const tenantRef = { select: { id: true, firstName: true, lastName: true } } as const;

export const toTenantRef = (t: { id: string; firstName: string; lastName: string } | null | undefined): Ref | null =>
  t ? { id: t.id, name: fullName(t) } : null;

export const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
/** Date-only columns → "YYYY-MM-DD". */
export const isoDate = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export const leaseBriefInclude = {
  tenants: { include: { tenant: tenantRef }, orderBy: { isPrimary: "desc" } },
} satisfies Prisma.LeaseInclude;

export type LeaseWithTenants = Prisma.LeaseGetPayload<{ include: typeof leaseBriefInclude }>;

export const toLeaseBrief = (l: LeaseWithTenants): LeaseBrief => ({
  id: l.id,
  status: l.status,
  startDate: isoDate(l.startDate)!,
  endDate: isoDate(l.endDate)!,
  monthlyRent: money(l.monthlyRent),
  tenants: l.tenants.map((lt) => ({ id: lt.tenant.id, name: fullName(lt.tenant) })),
});
