import { prisma } from "@estatehub/database";
import type { FinancialSummary } from "@estatehub/types";
import { addUtcMonths, lastMonths, monthKey, startOfUtcMonth } from "../../lib/dates";
import { dec, money, percent } from "../../lib/money";
import { byProperty, propertyWhere } from "../../lib/scope";
import { financeRepository as repo, monthMap } from "./finance.repository";

type Ctx = Express.AccessContext;

export const summaryService = {
  /**
   * Cash-basis financial summary for the current month plus a monthly trend.
   * NOI = rent collected − operating expenses (capital improvements excluded).
   */
  async summary(ctx: Ctx, opts: { months: number; propertyId?: string }): Promise<FinancialSummary> {
    const scope = { organizationId: ctx.organizationId, propertyIds: ctx.propertyIds, propertyId: opts.propertyId };
    const base = { ...byProperty(ctx), ...(opts.propertyId ? { propertyId: opts.propertyId } : {}) };
    const monthStart = startOfUtcMonth();
    const nextMonth = addUtcMonths(monthStart, 1);
    const months = lastMonths(opts.months);
    const rangeStart = months[0];

    const [scheduled, billedNow, collectedNow, unpaid, overdue, expensesNow, billed, collected, expenses, byCategory, perProperty, properties] =
      await Promise.all([
        prisma.lease.aggregate({ where: { ...base, status: "ACTIVE" }, _sum: { monthlyRent: true } }),
        prisma.invoice.aggregate({ where: { ...base, status: { notIn: ["VOID", "DRAFT"] }, dueDate: { gte: monthStart, lt: nextMonth } }, _sum: { amount: true } }),
        prisma.payment.aggregate({ where: { ...base, status: "SUCCEEDED", paidAt: { gte: monthStart, lt: nextMonth } }, _sum: { amount: true } }),
        prisma.invoice.aggregate({ where: { ...base, status: { in: ["OPEN", "PARTIALLY_PAID", "OVERDUE"] } }, _sum: { amount: true, amountPaid: true } }),
        prisma.invoice.aggregate({ where: { ...base, status: "OVERDUE" }, _sum: { amount: true, amountPaid: true } }),
        prisma.expense.aggregate({ where: { ...base, category: { not: "CAPITAL_IMPROVEMENT" }, incurredOn: { gte: monthStart, lt: nextMonth } }, _sum: { amount: true } }),
        repo.billedByMonth(scope, rangeStart, nextMonth),
        repo.collectedByMonth(scope, rangeStart, nextMonth),
        repo.expensesByMonth(scope, rangeStart, nextMonth),
        prisma.expense.groupBy({ by: ["category"], where: { ...base, incurredOn: { gte: rangeStart, lt: nextMonth } }, _sum: { amount: true } }),
        repo.perProperty(scope, rangeStart, nextMonth),
        prisma.property.findMany({ where: { ...propertyWhere(ctx), ...(opts.propertyId ? { id: opts.propertyId } : {}) }, select: { id: true, name: true } }),
      ]);

    const billedM = monthMap(billed);
    const collectedM = monthMap(collected);
    const expensesM = monthMap(expenses);
    const collectedNowD = dec(collectedNow._sum.amount);
    const expensesNowD = dec(expensesNow._sum.amount);
    const billedNowD = dec(billedNow._sum.amount);

    const find = <T extends { propertyId: string }>(rows: T[], id: string) => rows.find((r) => r.propertyId === id);

    return {
      periodLabel: monthStart.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
      scheduledRent: money(scheduled._sum.monthlyRent),
      billed: money(billedNowD),
      collected: money(collectedNowD),
      outstanding: money(dec(unpaid._sum.amount).minus(dec(unpaid._sum.amountPaid))),
      overdue: money(dec(overdue._sum.amount).minus(dec(overdue._sum.amountPaid))),
      operatingExpenses: money(expensesNowD),
      netOperatingIncome: money(collectedNowD.minus(expensesNowD)),
      collectionRate: percent(collectedNowD.toNumber(), billedNowD.toNumber()),
      byProperty: properties
        .map((p) => {
          const b = dec(find(perProperty.billed, p.id)?._sum.amount);
          const c = dec(find(perProperty.collected, p.id)?._sum.amount);
          const e = dec(find(perProperty.expenses, p.id)?._sum.amount);
          return { property: p, billed: money(b), collected: money(c), expenses: money(e), noi: money(c.minus(e)) };
        })
        .sort((a, b) => Number(b.collected) - Number(a.collected)),
      monthly: months.map((m) => {
        const key = monthKey(m);
        const c = collectedM.get(key) ?? 0;
        const e = expensesM.get(key) ?? 0;
        return { month: key, billed: billedM.get(key) ?? 0, collected: c, expenses: e, noi: Math.round((c - e) * 100) / 100 };
      }),
      expensesByCategory: byCategory
        .map((r) => ({ category: r.category, amount: dec(r._sum.amount).toNumber() }))
        .sort((a, b) => b.amount - a.amount),
    };
  },
};
