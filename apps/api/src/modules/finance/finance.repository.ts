import { Prisma, prisma } from "@estatehub/database";

/**
 * Monthly aggregates over a date range, scoped to an organization and
 * (optionally) a set of properties. Months are returned as "YYYY-MM".
 */
type Scope = { organizationId: string; propertyIds: string[] | null; propertyId?: string };

function propertyFilter(scope: Scope, column = Prisma.sql`"propertyId"`) {
  const parts: Prisma.Sql[] = [];
  if (scope.propertyIds) parts.push(Prisma.sql`${column} = ANY(${scope.propertyIds}::text[])`);
  if (scope.propertyId) parts.push(Prisma.sql`${column} = ${scope.propertyId}`);
  return parts.length ? Prisma.sql`AND ${Prisma.join(parts, " AND ")}` : Prisma.empty;
}

type MonthRow = { month: string; total: Prisma.Decimal | null; count?: bigint };

export const financeRepository = {
  /** Billed rent/charges by due-date month (excludes void/draft). */
  billedByMonth(scope: Scope, from: Date, to: Date) {
    return prisma.$queryRaw<MonthRow[]>`
      SELECT to_char(date_trunc('month', "dueDate"), 'YYYY-MM') AS month, SUM("amount") AS total
      FROM "Invoice"
      WHERE "organizationId" = ${scope.organizationId} AND "status" NOT IN ('VOID', 'DRAFT')
        AND "dueDate" >= ${from} AND "dueDate" < ${to} ${propertyFilter(scope)}
      GROUP BY 1 ORDER BY 1`;
  },

  /** Money actually received (succeeded payments) by payment month. */
  collectedByMonth(scope: Scope, from: Date, to: Date) {
    return prisma.$queryRaw<MonthRow[]>`
      SELECT to_char(date_trunc('month', "paidAt"), 'YYYY-MM') AS month, SUM("amount") AS total
      FROM "Payment"
      WHERE "organizationId" = ${scope.organizationId} AND "status" = 'SUCCEEDED'
        AND "paidAt" >= ${from} AND "paidAt" < ${to} ${propertyFilter(scope)}
      GROUP BY 1 ORDER BY 1`;
  },

  /** Operating expenses (capital improvements excluded) by month. */
  expensesByMonth(scope: Scope, from: Date, to: Date) {
    return prisma.$queryRaw<MonthRow[]>`
      SELECT to_char(date_trunc('month', "incurredOn"), 'YYYY-MM') AS month, SUM("amount") AS total
      FROM "Expense"
      WHERE "organizationId" = ${scope.organizationId} AND "category" <> 'CAPITAL_IMPROVEMENT'
        AND "incurredOn" >= ${from} AND "incurredOn" < ${to} ${propertyFilter(scope)}
      GROUP BY 1 ORDER BY 1`;
  },

  /**
   * Occupancy at the end of each month, reconstructed from lease history:
   * a unit counts as occupied when a non-draft lease covers that date.
   */
  occupancyByMonth(scope: Scope, from: Date, months: number) {
    return prisma.$queryRaw<{ month: string; units: bigint; occupied: bigint }[]>`
      WITH m AS (
        SELECT (date_trunc('month', ${from}::timestamp) + (n || ' month')::interval + interval '1 month - 1 day')::date AS month_end
        FROM generate_series(0, ${months - 1}) AS n
      )
      SELECT to_char(m.month_end, 'YYYY-MM') AS month,
        (SELECT COUNT(*) FROM "Unit" u
          WHERE u."organizationId" = ${scope.organizationId} ${propertyFilter(scope, Prisma.sql`u."propertyId"`)}
            AND u."createdAt"::date <= m.month_end AND (u."archivedAt" IS NULL OR u."archivedAt"::date > m.month_end)) AS units,
        (SELECT COUNT(DISTINCT l."unitId") FROM "Lease" l
          WHERE l."organizationId" = ${scope.organizationId} ${propertyFilter(scope, Prisma.sql`l."propertyId"`)}
            AND l."status" <> 'DRAFT' AND l."startDate" <= m.month_end
            AND COALESCE(l."terminatedAt"::date, l."endDate") >= m.month_end) AS occupied
      FROM m ORDER BY m.month_end`;
  },

  /** Revenue, expenses per property over a range (for performance tables). */
  async perProperty(scope: Scope, from: Date, to: Date) {
    const where = {
      organizationId: scope.organizationId,
      ...(scope.propertyIds ? { propertyId: { in: scope.propertyIds } } : {}),
      ...(scope.propertyId ? { propertyId: scope.propertyId } : {}),
    };
    const [billed, collected, expenses] = await Promise.all([
      prisma.invoice.groupBy({
        by: ["propertyId"],
        where: { ...where, status: { notIn: ["VOID", "DRAFT"] }, dueDate: { gte: from, lt: to } },
        _sum: { amount: true },
      }),
      prisma.payment.groupBy({
        by: ["propertyId"],
        where: { ...where, status: "SUCCEEDED", paidAt: { gte: from, lt: to } },
        _sum: { amount: true },
      }),
      prisma.expense.groupBy({
        by: ["propertyId"],
        where: { ...where, category: { not: "CAPITAL_IMPROVEMENT" }, incurredOn: { gte: from, lt: to } },
        _sum: { amount: true },
      }),
    ]);
    return { billed, collected, expenses };
  },
};

export const monthMap = (rows: MonthRow[]) => new Map(rows.map((r) => [r.month, Number(r.total ?? 0)]));
