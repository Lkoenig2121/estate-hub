import { Prisma, prisma, type TransactionClient } from "@estatehub/database";
import type { InvoiceDto, invoiceCreateSchema, invoiceListQuery } from "@estatehub/types";
import type { z } from "zod";
import { audit } from "../../lib/audit";
import { dayOfMonth, endOfUtcMonth, monthKey, startOfUtcDay, startOfUtcMonth } from "../../lib/dates";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { pageMeta, paginate } from "../../lib/http";
import { isoDate, toTenantRef } from "../../lib/mappers";
import { dec, money } from "../../lib/money";
import { byProperty, propertyWhere } from "../../lib/scope";
import { deriveInvoiceStatus } from "./invoice-status";

type Ctx = Express.AccessContext;

export const invoiceInclude = {
  property: { select: { id: true, name: true } },
  unit: { select: { id: true, unitNumber: true } },
  tenant: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.InvoiceInclude;

type Row = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;

export const toInvoice = (i: Row): InvoiceDto => ({
  id: i.id,
  number: i.number,
  status: i.status,
  description: i.description,
  property: i.property,
  unit: i.unit,
  tenant: toTenantRef(i.tenant),
  leaseId: i.leaseId,
  periodStart: isoDate(i.periodStart),
  periodEnd: isoDate(i.periodEnd),
  dueDate: isoDate(i.dueDate)!,
  amount: money(i.amount),
  amountPaid: money(i.amountPaid),
  balance: money(dec(i.amount).minus(dec(i.amountPaid))),
  issuedAt: i.issuedAt.toISOString(),
});

/** Next invoice numbers for a month, e.g. INV-202612-0007. */
async function nextNumbers(tx: TransactionClient, organizationId: string, month: Date, count: number): Promise<string[]> {
  const prefix = `INV-${monthKey(month).replace("-", "")}-`;
  const last = await tx.invoice.findFirst({
    where: { organizationId, number: { startsWith: prefix } },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  const start = last ? Number(last.number.slice(prefix.length)) + 1 : 1;
  return Array.from({ length: count }, (_, i) => `${prefix}${String(start + i).padStart(4, "0")}`);
}

/** Retries a transaction once on a unique-number race. */
async function withNumberRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt < 2 && err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
      throw err;
    }
  }
}

/** Recomputes amountPaid from succeeded payments and refreshes the status. */
export async function recalculateInvoice(tx: TransactionClient, invoiceId: string) {
  const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  const paid = await tx.payment.aggregate({ where: { invoiceId, status: "SUCCEEDED" }, _sum: { amount: true } });
  const amountPaid = dec(paid._sum.amount);
  const status = deriveInvoiceStatus({ current: invoice.status, amount: invoice.amount, amountPaid, dueDate: invoice.dueDate });
  return tx.invoice.update({ where: { id: invoiceId }, data: { amountPaid, status } });
}

export const invoiceService = {
  async list(ctx: Ctx, q: z.infer<typeof invoiceListQuery>) {
    const where: Prisma.InvoiceWhereInput = {
      ...byProperty(ctx),
      ...(q.status ? { status: q.status } : {}),
      ...(q.propertyId ? { propertyId: q.propertyId } : {}),
      ...(q.tenantId ? { tenantId: q.tenantId } : {}),
      ...(q.leaseId ? { leaseId: q.leaseId } : {}),
      ...(q.search
        ? {
            OR: [
              { number: { contains: q.search, mode: "insensitive" } },
              { description: { contains: q.search, mode: "insensitive" } },
              { tenant: { lastName: { contains: q.search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.invoice.findMany({ where, include: invoiceInclude, orderBy: [{ dueDate: q.order }, { number: "desc" }], ...paginate(q.page, q.pageSize) }),
      prisma.invoice.count({ where }),
    ]);
    return { data: rows.map(toInvoice), meta: pageMeta(q.page, q.pageSize, total) };
  },

  async get(ctx: Ctx, id: string) {
    const invoice = await prisma.invoice.findFirst({ where: { id, ...byProperty(ctx) }, include: invoiceInclude });
    if (!invoice) throw notFound("Invoice");
    return toInvoice(invoice);
  },

  async create(ctx: Ctx, input: z.infer<typeof invoiceCreateSchema>) {
    const property = await prisma.property.findFirst({ where: { id: input.propertyId, ...propertyWhere(ctx) } });
    if (!property) throw notFound("Property");
    let tenantId = input.tenantId ?? null;
    let unitId = input.unitId ?? null;
    if (input.leaseId) {
      const lease = await prisma.lease.findFirst({
        where: { id: input.leaseId, organizationId: ctx.organizationId, propertyId: input.propertyId },
        include: { tenants: { orderBy: { isPrimary: "desc" }, take: 1 } },
      });
      if (!lease) throw badRequest("The lease does not belong to this property", { leaseId: ["Invalid lease"] });
      tenantId ??= lease.tenants[0]?.tenantId ?? null;
      unitId ??= lease.unitId;
    }
    if (tenantId && !(await prisma.tenant.count({ where: { id: tenantId, organizationId: ctx.organizationId } }))) {
      throw badRequest("Tenant not found", { tenantId: ["Invalid tenant"] });
    }
    if (unitId && !(await prisma.unit.count({ where: { id: unitId, propertyId: input.propertyId } }))) {
      throw badRequest("Unit not found on this property", { unitId: ["Invalid unit"] });
    }

    const invoice = await withNumberRetry(() =>
      prisma.$transaction(async (tx) => {
        const [number] = await nextNumbers(tx, ctx.organizationId, input.dueDate, 1);
        const created = await tx.invoice.create({
          data: {
            organizationId: ctx.organizationId,
            number,
            leaseId: input.leaseId ?? null,
            tenantId,
            propertyId: input.propertyId,
            unitId,
            description: input.description,
            amount: input.amount,
            dueDate: input.dueDate,
            periodStart: input.periodStart ?? null,
            periodEnd: input.periodEnd ?? null,
            status: deriveInvoiceStatus({ current: "OPEN", amount: input.amount, amountPaid: 0, dueDate: input.dueDate }),
          },
        });
        await audit(tx, ctx, {
          action: "invoice.created",
          entityType: "Invoice",
          entityId: created.id,
          summary: `Created invoice ${created.number} for $${input.amount} at ${property.name}`,
        });
        return created;
      }),
    );
    return this.get(ctx, invoice.id);
  },

  /** Creates the month's rent invoice for every active lease that does not have one yet. */
  async generateForPeriod(ctx: Ctx, period: Date) {
    const periodStart = startOfUtcMonth(period);
    const periodEnd = endOfUtcMonth(period);
    const leases = await prisma.lease.findMany({
      where: {
        ...byProperty(ctx),
        status: "ACTIVE",
        startDate: { lte: periodEnd },
        endDate: { gte: periodStart },
        invoices: { none: { periodStart } },
      },
      include: { tenants: { orderBy: { isPrimary: "desc" }, take: 1 }, unit: { select: { unitNumber: true } } },
    });
    if (!leases.length) return { created: 0 };
    const label = periodStart.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

    const count = await withNumberRetry(() =>
      prisma.$transaction(async (tx) => {
        const numbers = await nextNumbers(tx, ctx.organizationId, periodStart, leases.length);
        const result = await tx.invoice.createMany({
          data: leases.map((l, i) => {
            const dueDate = dayOfMonth(periodStart, l.rentDueDay);
            return {
              organizationId: ctx.organizationId,
              number: numbers[i],
              leaseId: l.id,
              tenantId: l.tenants[0]?.tenantId ?? null,
              propertyId: l.propertyId,
              unitId: l.unitId,
              description: `Rent – Unit ${l.unit.unitNumber} – ${label}`,
              amount: l.monthlyRent,
              dueDate,
              periodStart,
              periodEnd,
              status: deriveInvoiceStatus({ current: "OPEN", amount: l.monthlyRent, amountPaid: 0, dueDate }),
            };
          }),
          skipDuplicates: true,
        });
        await audit(tx, ctx, {
          action: "invoice.generated",
          entityType: "Invoice",
          summary: `Generated ${result.count} rent invoice(s) for ${label}`,
          metadata: { period: isoDate(periodStart) },
        });
        return result.count;
      }),
    );
    return { created: count };
  },

  async void(ctx: Ctx, id: string) {
    const invoice = await prisma.invoice.findFirst({ where: { id, ...byProperty(ctx) } });
    if (!invoice) throw notFound("Invoice");
    if (dec(invoice.amountPaid).greaterThan(0)) throw conflict("Invoices with payments cannot be voided");
    if (invoice.status === "VOID") return this.get(ctx, id);
    await prisma.$transaction(async (tx) => {
      await tx.invoice.update({ where: { id }, data: { status: "VOID" } });
      await audit(tx, ctx, { action: "invoice.voided", entityType: "Invoice", entityId: id, summary: `Voided invoice ${invoice.number}` });
    });
    return this.get(ctx, id);
  },
};

/** System job: flag unpaid invoices that are past due. */
export async function markOverdueInvoices() {
  const today = startOfUtcDay();
  const result = await prisma.invoice.updateMany({
    where: { status: { in: ["OPEN", "PARTIALLY_PAID"] }, dueDate: { lt: today } },
    data: { status: "OVERDUE" },
  });
  return result.count;
}
