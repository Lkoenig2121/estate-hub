import { prisma, type Prisma } from "@estatehub/database";
import type { ExpenseDto, expenseCreateSchema, expenseListQuery, expenseUpdateSchema } from "@estatehub/types";
import type { z } from "zod";
import { audit } from "../../lib/audit";
import { badRequest, notFound } from "../../lib/errors";
import { pageMeta, paginate } from "../../lib/http";
import { isoDate } from "../../lib/mappers";
import { money } from "../../lib/money";
import { byProperty, propertyWhere } from "../../lib/scope";

type Ctx = Express.AccessContext;

const include = {
  property: { select: { id: true, name: true } },
  unit: { select: { id: true, unitNumber: true } },
  vendor: { select: { id: true, name: true } },
} satisfies Prisma.ExpenseInclude;

type Row = Prisma.ExpenseGetPayload<{ include: typeof include }>;

const toExpense = (e: Row): ExpenseDto => ({
  id: e.id,
  category: e.category,
  amount: money(e.amount),
  incurredOn: isoDate(e.incurredOn)!,
  description: e.description,
  property: e.property,
  unit: e.unit,
  vendor: e.vendor,
  workOrderId: e.workOrderId,
  createdAt: e.createdAt.toISOString(),
});

async function validateRefs(
  ctx: Ctx,
  refs: { propertyId?: string; unitId?: string | null; vendorId?: string | null; workOrderId?: string | null },
  propertyId: string,
) {
  if (refs.propertyId && !(await prisma.property.count({ where: { id: refs.propertyId, ...propertyWhere(ctx) } }))) {
    throw notFound("Property");
  }
  if (refs.unitId && !(await prisma.unit.count({ where: { id: refs.unitId, propertyId } }))) {
    throw badRequest("Unit not found on this property", { unitId: ["Invalid unit"] });
  }
  if (refs.vendorId && !(await prisma.vendor.count({ where: { id: refs.vendorId, organizationId: ctx.organizationId } }))) {
    throw badRequest("Vendor not found", { vendorId: ["Invalid vendor"] });
  }
  if (refs.workOrderId && !(await prisma.workOrder.count({ where: { id: refs.workOrderId, organizationId: ctx.organizationId } }))) {
    throw badRequest("Work order not found", { workOrderId: ["Invalid work order"] });
  }
}

export const expenseService = {
  async list(ctx: Ctx, q: z.infer<typeof expenseListQuery>) {
    const where: Prisma.ExpenseWhereInput = {
      ...byProperty(ctx),
      ...(q.category ? { category: q.category } : {}),
      ...(q.propertyId ? { propertyId: q.propertyId } : {}),
      ...(q.from || q.to ? { incurredOn: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
      ...(q.search ? { description: { contains: q.search, mode: "insensitive" } } : {}),
    };
    const [rows, total, totals] = await Promise.all([
      prisma.expense.findMany({ where, include, orderBy: [{ incurredOn: q.order }, { createdAt: "desc" }], ...paginate(q.page, q.pageSize) }),
      prisma.expense.count({ where }),
      prisma.expense.aggregate({ where, _sum: { amount: true } }),
    ]);
    return { data: rows.map(toExpense), meta: { ...pageMeta(q.page, q.pageSize, total), totalAmount: money(totals._sum.amount) } };
  },

  async get(ctx: Ctx, id: string) {
    const row = await prisma.expense.findFirst({ where: { id, ...byProperty(ctx) }, include });
    if (!row) throw notFound("Expense");
    return toExpense(row);
  },

  async create(ctx: Ctx, input: z.infer<typeof expenseCreateSchema>) {
    await validateRefs(ctx, input, input.propertyId);
    const expense = await prisma.$transaction(async (tx) => {
      const created = await tx.expense.create({ data: { ...input, organizationId: ctx.organizationId } });
      await audit(tx, ctx, {
        action: "expense.created",
        entityType: "Expense",
        entityId: created.id,
        summary: `Recorded a $${input.amount} ${input.category.replace(/_/g, " ").toLowerCase()} expense`,
      });
      return created;
    });
    return this.get(ctx, expense.id);
  },

  async update(ctx: Ctx, id: string, input: z.infer<typeof expenseUpdateSchema>) {
    const existing = await prisma.expense.findFirst({ where: { id, ...byProperty(ctx) } });
    if (!existing) throw notFound("Expense");
    await validateRefs(ctx, input, input.propertyId ?? existing.propertyId);
    await prisma.$transaction(async (tx) => {
      await tx.expense.update({ where: { id }, data: input });
      await audit(tx, ctx, { action: "expense.updated", entityType: "Expense", entityId: id, summary: `Updated expense: ${existing.description}`, metadata: { fields: Object.keys(input) } });
    });
    return this.get(ctx, id);
  },

  async remove(ctx: Ctx, id: string) {
    const existing = await prisma.expense.findFirst({ where: { id, ...byProperty(ctx) } });
    if (!existing) throw notFound("Expense");
    await prisma.$transaction(async (tx) => {
      await tx.expense.delete({ where: { id } });
      await audit(tx, ctx, {
        action: "expense.deleted",
        entityType: "Expense",
        entityId: id,
        summary: `Deleted the $${money(existing.amount)} expense "${existing.description}"`,
        metadata: { amount: money(existing.amount), category: existing.category },
      });
    });
  },
};
