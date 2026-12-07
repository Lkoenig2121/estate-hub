import { Prisma, prisma } from "@estatehub/database";
import { LEASE_EXPIRY_WINDOW_DAYS, type AnalyticsReport, type DashboardOverview } from "@estatehub/types";
import { addUtcDays, addUtcMonths, daysBetween, lastMonths, monthKey, startOfUtcDay, startOfUtcMonth } from "../../lib/dates";
import { fullName, isoDate } from "../../lib/mappers";
import { dec, money, percent } from "../../lib/money";
import { byProperty, propertyWhere } from "../../lib/scope";
import { financeRepository as finance, monthMap } from "../finance/finance.repository";
import { propertyRepository } from "../properties/property.repository";

type Ctx = Express.AccessContext;

const OPEN_MAINTENANCE = ["OPEN", "IN_PROGRESS", "SCHEDULED"] as const;

function scopeSql(ctx: Ctx, propertyId?: string) {
  const parts: Prisma.Sql[] = [];
  if (ctx.propertyIds) parts.push(Prisma.sql`"propertyId" = ANY(${ctx.propertyIds}::text[])`);
  if (propertyId) parts.push(Prisma.sql`"propertyId" = ${propertyId}`);
  return parts.length ? Prisma.sql`AND ${Prisma.join(parts, " AND ")}` : Prisma.empty;
}

async function maintenanceByMonth(ctx: Ctx, from: Date, propertyId?: string) {
  const [opened, completed, costs] = await Promise.all([
    prisma.$queryRaw<{ month: string; n: bigint }[]>`
      SELECT to_char(date_trunc('month', "createdAt"), 'YYYY-MM') AS month, COUNT(*) AS n FROM "MaintenanceRequest"
      WHERE "organizationId" = ${ctx.organizationId} AND "createdAt" >= ${from} ${scopeSql(ctx, propertyId)} GROUP BY 1`,
    prisma.$queryRaw<{ month: string; n: bigint }[]>`
      SELECT to_char(date_trunc('month', "completedAt"), 'YYYY-MM') AS month, COUNT(*) AS n FROM "MaintenanceRequest"
      WHERE "organizationId" = ${ctx.organizationId} AND "completedAt" >= ${from} ${scopeSql(ctx, propertyId)} GROUP BY 1`,
    prisma.$queryRaw<{ month: string; total: Prisma.Decimal | null }[]>`
      SELECT to_char(date_trunc('month', "incurredOn"), 'YYYY-MM') AS month, SUM("amount") AS total FROM "Expense"
      WHERE "organizationId" = ${ctx.organizationId} AND "category" = 'REPAIRS_MAINTENANCE' AND "incurredOn" >= ${from} ${scopeSql(ctx, propertyId)}
      GROUP BY 1`,
  ]);
  return {
    opened: new Map(opened.map((r) => [r.month, Number(r.n)])),
    completed: new Map(completed.map((r) => [r.month, Number(r.n)])),
    costs: new Map(costs.map((r) => [r.month, Number(r.total ?? 0)])),
  };
}

export const analyticsService = {
  async overview(ctx: Ctx): Promise<DashboardOverview> {
    const scope = { organizationId: ctx.organizationId, propertyIds: ctx.propertyIds };
    const base = byProperty(ctx);
    const today = startOfUtcDay();
    const monthStart = startOfUtcMonth();
    const nextMonth = addUtcMonths(monthStart, 1);
    const months = lastMonths(12);
    const from = months[0];

    const [properties, unitGroups, rent, collectedNow, unpaid, openMaint, urgentMaint, expiring, billed, collected, occupancy, maint, recent] =
      await Promise.all([
        prisma.property.findMany({ where: { ...propertyWhere(ctx), archivedAt: null }, select: { id: true, name: true } }),
        prisma.unit.groupBy({ by: ["status"], where: { ...base, archivedAt: null, property: { archivedAt: null } }, _count: { _all: true } }),
        prisma.lease.aggregate({ where: { ...base, status: "ACTIVE" }, _sum: { monthlyRent: true } }),
        prisma.payment.aggregate({ where: { ...base, status: "SUCCEEDED", paidAt: { gte: monthStart, lt: nextMonth } }, _sum: { amount: true } }),
        prisma.invoice.aggregate({ where: { ...base, status: { in: ["OPEN", "PARTIALLY_PAID", "OVERDUE"] } }, _sum: { amount: true, amountPaid: true } }),
        prisma.maintenanceRequest.count({ where: { ...base, status: { in: [...OPEN_MAINTENANCE] } } }),
        prisma.maintenanceRequest.count({ where: { ...base, status: { in: [...OPEN_MAINTENANCE] }, priority: { in: ["HIGH", "EMERGENCY"] } } }),
        prisma.lease.findMany({
          where: { ...base, status: "ACTIVE", endDate: { gte: today, lte: addUtcDays(today, LEASE_EXPIRY_WINDOW_DAYS) } },
          include: {
            property: { select: { name: true } },
            unit: { select: { unitNumber: true } },
            tenants: { include: { tenant: { select: { firstName: true, lastName: true } } }, orderBy: { isPrimary: "desc" }, take: 1 },
          },
          orderBy: { endDate: "asc" },
        }),
        finance.billedByMonth(scope, from, nextMonth),
        finance.collectedByMonth(scope, from, nextMonth),
        finance.occupancyByMonth(scope, from, 12),
        maintenanceByMonth(ctx, from),
        prisma.auditLog.findMany({
          where: { organizationId: ctx.organizationId, action: { not: "auth.login" } },
          include: { actor: { select: { firstName: true, lastName: true } } },
          orderBy: { createdAt: "desc" },
          take: 12,
        }),
      ]);

    const count = (status: string[]) => unitGroups.filter((g) => status.includes(g.status)).reduce((n, g) => n + g._count._all, 0);
    const totalUnits = unitGroups.reduce((n, g) => n + g._count._all, 0);
    const occupied = count(["OCCUPIED", "NOTICE_GIVEN"]);

    const stats = await propertyRepository.stats(ctx.organizationId, properties.map((p) => p.id));
    const perProperty = await finance.perProperty(scope, from, nextMonth);
    const billedM = monthMap(billed);
    const collectedM = monthMap(collected);

    return {
      kpis: {
        totalProperties: properties.length,
        totalUnits,
        occupiedUnits: occupied,
        vacantUnits: count(["VACANT"]),
        occupancyRate: percent(occupied, totalUnits),
        monthlyRevenue: money(rent._sum.monthlyRent),
        collectedThisMonth: money(collectedNow._sum.amount),
        outstandingRent: money(dec(unpaid._sum.amount).minus(dec(unpaid._sum.amountPaid))),
        openMaintenance: openMaint,
        urgentMaintenance: urgentMaint,
        expiringLeases: expiring.length,
      },
      revenue: months.map((m) => ({ month: monthKey(m), billed: billedM.get(monthKey(m)) ?? 0, collected: collectedM.get(monthKey(m)) ?? 0 })),
      occupancy: occupancy.map((o) => ({ month: o.month, occupancyRate: percent(Number(o.occupied), Number(o.units)) })),
      propertyPerformance: properties
        .map((p) => ({
          id: p.id,
          name: p.name,
          revenue: dec(perProperty.collected.find((r) => r.propertyId === p.id)?._sum.amount).toNumber(),
          expenses: dec(perProperty.expenses.find((r) => r.propertyId === p.id)?._sum.amount).toNumber(),
          occupancyRate: stats.get(p.id)?.occupancyRate ?? 0,
        }))
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 8),
      maintenanceActivity: months.map((m) => ({
        month: monthKey(m),
        opened: maint.opened.get(monthKey(m)) ?? 0,
        completed: maint.completed.get(monthKey(m)) ?? 0,
      })),
      upcomingExpirations: expiring.slice(0, 6).map((l) => ({
        leaseId: l.id,
        tenant: l.tenants[0] ? fullName(l.tenants[0].tenant) : "—",
        property: l.property.name,
        unit: l.unit.unitNumber,
        endDate: isoDate(l.endDate)!,
        daysLeft: daysBetween(today, l.endDate),
        monthlyRent: money(l.monthlyRent),
      })),
      recentActivity: recent.map((r) => ({
        id: r.id,
        summary: r.summary,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        actor: r.actor ? fullName(r.actor) : null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async report(ctx: Ctx, opts: { months: number; propertyId?: string }): Promise<AnalyticsReport> {
    const scope = { organizationId: ctx.organizationId, propertyIds: ctx.propertyIds, propertyId: opts.propertyId };
    const base = { ...byProperty(ctx), ...(opts.propertyId ? { propertyId: opts.propertyId } : {}) };
    const months = lastMonths(opts.months);
    const from = months[0];
    const nextMonth = addUtcMonths(startOfUtcMonth(), 1);
    const yearsFrom = new Date(Date.UTC(new Date().getUTCFullYear() - 2, 0, 1));
    const trailingFrom = addUtcMonths(startOfUtcMonth(), -11);

    const [properties, billed, collected, expenses, occupancy, maint, maintCats, yearlyRevenue, yearlyExpenses, rent, units, trailing] =
      await Promise.all([
        prisma.property.findMany({
          where: { ...propertyWhere(ctx), archivedAt: null, ...(opts.propertyId ? { id: opts.propertyId } : {}) },
          select: { id: true, name: true, type: true, currentValue: true, purchasePrice: true },
        }),
        finance.billedByMonth(scope, from, nextMonth),
        finance.collectedByMonth(scope, from, nextMonth),
        finance.expensesByMonth(scope, from, nextMonth),
        finance.occupancyByMonth(scope, from, opts.months),
        maintenanceByMonth(ctx, from, opts.propertyId),
        prisma.maintenanceRequest.groupBy({
          by: ["category"],
          where: { ...base, createdAt: { gte: from } },
          _count: { _all: true },
          _sum: { actualCost: true },
        }),
        finance.collectedByMonth(scope, yearsFrom, nextMonth),
        finance.expensesByMonth(scope, yearsFrom, nextMonth),
        prisma.lease.aggregate({ where: { ...base, status: "ACTIVE" }, _sum: { monthlyRent: true }, _count: { _all: true } }),
        prisma.unit.groupBy({ by: ["status"], where: { ...base, archivedAt: null }, _count: { _all: true } }),
        finance.perProperty(scope, trailingFrom, nextMonth),
      ]);

    const billedM = monthMap(billed);
    const collectedM = monthMap(collected);
    const expensesM = monthMap(expenses);
    const occM = new Map(occupancy.map((o) => [o.month, percent(Number(o.occupied), Number(o.units))]));

    const sumRows = (rows: { _sum: { amount: Prisma.Decimal | null } }[]) => rows.reduce((acc, r) => acc.plus(dec(r._sum.amount)), dec(0));
    const annualRevenue = sumRows(trailing.collected);
    const annualBilled = sumRows(trailing.billed);
    const annualExpenses = sumRows(trailing.expenses);
    const annualNoi = annualRevenue.minus(annualExpenses);
    const portfolioValue = properties.reduce((acc, p) => acc.plus(dec(p.currentValue)), dec(0));
    const purchaseCost = properties.reduce((acc, p) => acc.plus(dec(p.purchasePrice)), dec(0));

    const totalUnits = units.reduce((n, g) => n + g._count._all, 0);
    const occupiedUnits = units.filter((g) => ["OCCUPIED", "NOTICE_GIVEN"].includes(g.status)).reduce((n, g) => n + g._count._all, 0);
    const stats = await propertyRepository.stats(ctx.organizationId, properties.map((p) => p.id));

    const years = [0, 1, 2].map((i) => new Date().getUTCFullYear() - 2 + i);
    const yearTotal = (rows: { month: string; total: Prisma.Decimal | null }[], year: number) =>
      rows.filter((r) => r.month.startsWith(String(year))).reduce((n, r) => n + Number(r.total ?? 0), 0);

    return {
      portfolioValue: money(portfolioValue),
      purchaseCost: money(purchaseCost),
      annualRevenue: money(annualRevenue),
      annualExpenses: money(annualExpenses),
      annualNoi: money(annualNoi),
      capRate: portfolioValue.greaterThan(0) ? Math.round(annualNoi.div(portfolioValue).times(10000).toNumber()) / 100 : null,
      averageRentPerUnit: money(rent._count._all ? dec(rent._sum.monthlyRent).div(rent._count._all) : 0),
      vacancyRate: Math.round((100 - percent(occupiedUnits, totalUnits)) * 10) / 10,
      collectionRate: percent(annualRevenue.toNumber(), annualBilled.toNumber()),
      monthly: months.map((m) => {
        const k = monthKey(m);
        const revenue = collectedM.get(k) ?? 0;
        const exp = expensesM.get(k) ?? 0;
        const occ = occM.get(k) ?? 0;
        return {
          month: k,
          revenue,
          expenses: exp,
          noi: Math.round((revenue - exp) * 100) / 100,
          occupancyRate: occ,
          vacancyRate: Math.round((100 - occ) * 10) / 10,
          collectionRate: percent(revenue, billedM.get(k) ?? 0),
        };
      }),
      annual: years.map((year) => {
        const revenue = yearTotal(yearlyRevenue, year);
        const exp = yearTotal(yearlyExpenses, year);
        return { year, revenue, expenses: exp, noi: Math.round((revenue - exp) * 100) / 100 };
      }),
      maintenanceCosts: months.map((m) => ({ month: monthKey(m), cost: maint.costs.get(monthKey(m)) ?? 0, requests: maint.opened.get(monthKey(m)) ?? 0 })),
      maintenanceByCategory: maintCats
        .map((c) => ({ category: c.category, count: c._count._all, cost: dec(c._sum.actualCost).toNumber() }))
        .sort((a, b) => b.count - a.count),
      propertyPerformance: properties
        .map((p) => {
          const revenue = dec(trailing.collected.find((r) => r.propertyId === p.id)?._sum.amount).toNumber();
          const exp = dec(trailing.expenses.find((r) => r.propertyId === p.id)?._sum.amount).toNumber();
          return {
            id: p.id,
            name: p.name,
            type: p.type,
            value: dec(p.currentValue).toNumber(),
            revenue,
            expenses: exp,
            noi: Math.round((revenue - exp) * 100) / 100,
            occupancyRate: stats.get(p.id)?.occupancyRate ?? 0,
            units: stats.get(p.id)?.unitCount ?? 0,
          };
        })
        .sort((a, b) => b.noi - a.noi),
    };
  },
};
