import { prisma, type Prisma } from "@estatehub/database";
import type { PaymentDto, RecordPaymentInput, paymentListQuery } from "@estatehub/types";
import type Stripe from "stripe";
import type { z } from "zod";
import { env } from "../../config/env";
import { requireStripe, stripeEnabled } from "../../integrations/stripe";
import { audit } from "../../lib/audit";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { pageMeta, paginate } from "../../lib/http";
import { fullName, toTenantRef } from "../../lib/mappers";
import { dec, money } from "../../lib/money";
import { notifyStaff, notifyTenant } from "../../lib/notify";
import { byProperty } from "../../lib/scope";
import { recalculateInvoice } from "./invoice.service";

type Ctx = Express.AccessContext;

export const paymentInclude = {
  invoice: { select: { id: true, number: true } },
  property: { select: { id: true, name: true } },
  tenant: { select: { id: true, firstName: true, lastName: true } },
  recordedBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.PaymentInclude;

type Row = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

export const toPayment = (p: Row): PaymentDto => ({
  id: p.id,
  amount: money(p.amount),
  method: p.method,
  provider: p.provider,
  status: p.status,
  reference: p.reference,
  paidAt: p.paidAt?.toISOString() ?? null,
  notes: p.notes,
  invoice: p.invoice,
  property: p.property,
  tenant: toTenantRef(p.tenant),
  recordedBy: p.recordedBy ? fullName(p.recordedBy) : null,
  createdAt: p.createdAt.toISOString(),
});

export const paymentService = {
  config: () => ({ stripeEnabled: stripeEnabled() }),

  async list(ctx: Ctx, q: z.infer<typeof paymentListQuery>, extra: Prisma.PaymentWhereInput = {}) {
    const where: Prisma.PaymentWhereInput = {
      ...byProperty(ctx),
      ...(q.status ? { status: q.status } : {}),
      ...(q.propertyId ? { propertyId: q.propertyId } : {}),
      ...(q.tenantId ? { tenantId: q.tenantId } : {}),
      ...(q.leaseId ? { leaseId: q.leaseId } : {}),
      ...(q.method ? { method: q.method } : {}),
      ...(q.search
        ? {
            OR: [
              { reference: { contains: q.search, mode: "insensitive" } },
              { invoice: { number: { contains: q.search, mode: "insensitive" } } },
              { tenant: { lastName: { contains: q.search, mode: "insensitive" } } },
            ],
          }
        : {}),
      // Caller-imposed restrictions (e.g. the portal tenant) always win.
      ...extra,
    };
    const [rows, total] = await Promise.all([
      prisma.payment.findMany({ where, include: paymentInclude, orderBy: [{ paidAt: { sort: q.order, nulls: "first" } }, { createdAt: q.order }], ...paginate(q.page, q.pageSize) }),
      prisma.payment.count({ where }),
    ]);
    return { data: rows.map(toPayment), meta: pageMeta(q.page, q.pageSize, total) };
  },

  /**
   * Records a payment that was received outside EstateHub (cash, check, bank
   * transfer). This does not move money – it documents money already received.
   */
  async recordManual(ctx: Ctx, input: RecordPaymentInput) {
    const invoice = await prisma.invoice.findFirst({ where: { id: input.invoiceId, ...byProperty(ctx) } });
    if (!invoice) throw notFound("Invoice");
    if (invoice.status === "VOID" || invoice.status === "DRAFT") throw conflict(`Cannot record a payment on a ${invoice.status.toLowerCase()} invoice`);
    const balance = dec(invoice.amount).minus(dec(invoice.amountPaid));
    if (balance.lessThanOrEqualTo(0)) throw conflict("This invoice is already paid in full");
    if (dec(input.amount).greaterThan(balance)) {
      throw badRequest(`Amount exceeds the open balance of $${money(balance)}`, { amount: [`Maximum $${money(balance)}`] });
    }
    if (input.paidAt > new Date()) throw badRequest("Payment date cannot be in the future", { paidAt: ["Cannot be in the future"] });

    const payment = await prisma.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: {
          organizationId: ctx.organizationId,
          invoiceId: invoice.id,
          leaseId: invoice.leaseId,
          tenantId: invoice.tenantId,
          propertyId: invoice.propertyId,
          amount: input.amount,
          method: input.method,
          provider: "MANUAL",
          status: "SUCCEEDED",
          reference: input.reference,
          notes: input.notes,
          paidAt: input.paidAt,
          recordedById: ctx.userId,
        },
        include: paymentInclude,
      });
      await recalculateInvoice(tx, invoice.id);
      await audit(tx, ctx, {
        action: "payment.recorded",
        entityType: "Payment",
        entityId: created.id,
        summary: `Recorded a ${input.method.replace("_", " ").toLowerCase()} payment of $${input.amount} for invoice ${invoice.number}`,
        metadata: { invoiceId: invoice.id, amount: input.amount, method: input.method },
      });
      if (invoice.tenantId) {
        await notifyTenant(tx, ctx.organizationId, invoice.tenantId, {
          type: "PAYMENT_RECEIVED",
          title: "Payment recorded",
          body: `A payment of $${input.amount} was applied to invoice ${invoice.number}.`,
          link: "/portal/payments",
        });
      }
      return created;
    });
    return toPayment(payment);
  },

  /**
   * Starts a Stripe Checkout session for an invoice. A PENDING payment row is
   * created; it is only marked SUCCEEDED by the verified Stripe webhook.
   */
  async createCheckout(ctx: Ctx, invoiceId: string, opts: { tenantOnly: boolean }) {
    const client = requireStripe();
    const invoice = await prisma.invoice.findFirst({
      where: {
        id: invoiceId,
        ...byProperty(ctx),
        ...(opts.tenantOnly ? { tenantId: ctx.tenantId ?? "__none__" } : {}),
      },
      include: { property: { select: { name: true } }, organization: { select: { currency: true } } },
    });
    if (!invoice) throw notFound("Invoice");
    if (!["OPEN", "PARTIALLY_PAID", "OVERDUE"].includes(invoice.status)) throw conflict("This invoice is not payable");
    const balance = dec(invoice.amount).minus(dec(invoice.amountPaid));
    const base = env.APP_URL.replace(/\/$/, "");
    const returnPath = opts.tenantOnly ? "/portal/payments" : "/financials/payments";

    const session = await client.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card", "us_bank_account"],
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: invoice.organization.currency.toLowerCase(),
            unit_amount: balance.times(100).toDecimalPlaces(0).toNumber(),
            product_data: { name: `${invoice.number} – ${invoice.description}`, description: invoice.property.name },
          },
        },
      ],
      metadata: { organizationId: ctx.organizationId, invoiceId: invoice.id },
      success_url: `${base}${returnPath}?checkout=success`,
      cancel_url: `${base}${returnPath}?checkout=canceled`,
    });

    const payment = await prisma.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: {
          organizationId: ctx.organizationId,
          invoiceId: invoice.id,
          leaseId: invoice.leaseId,
          tenantId: invoice.tenantId,
          propertyId: invoice.propertyId,
          amount: balance,
          method: "CARD",
          provider: "STRIPE",
          status: "PENDING",
          providerPaymentId: session.id,
          recordedById: ctx.userId,
        },
      });
      await audit(tx, ctx, {
        action: "payment.checkout_started",
        entityType: "Payment",
        entityId: created.id,
        summary: `Started Stripe checkout for invoice ${invoice.number} ($${money(balance)})`,
      });
      return created;
    });
    return { paymentId: payment.id, checkoutUrl: session.url };
  },

  /** Applies a verified Stripe webhook event. Idempotent. */
  async handleStripeEvent(event: Stripe.Event) {
    if (!event.type.startsWith("checkout.session.")) return;
    const session = event.data.object as Stripe.Checkout.Session;
    const payment = await prisma.payment.findUnique({ where: { providerPaymentId: session.id } });
    if (!payment || payment.status === "SUCCEEDED") return;

    let status: "SUCCEEDED" | "FAILED" | "CANCELED" | "PROCESSING" | null = null;
    if (event.type === "checkout.session.completed") status = session.payment_status === "paid" ? "SUCCEEDED" : "PROCESSING";
    if (event.type === "checkout.session.async_payment_succeeded") status = "SUCCEEDED";
    if (event.type === "checkout.session.async_payment_failed") status = "FAILED";
    if (event.type === "checkout.session.expired") status = "CANCELED";
    if (!status) return;

    await prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { id: payment.id },
        data: { status, ...(status === "SUCCEEDED" ? { paidAt: new Date(), reference: (session.payment_intent as string) ?? null } : {}) },
      });
      if (payment.invoiceId) await recalculateInvoice(tx, payment.invoiceId);
      await audit(tx, { organizationId: payment.organizationId, userId: null, ipAddress: null, userAgent: "stripe-webhook" }, {
        action: `payment.${status!.toLowerCase()}`,
        entityType: "Payment",
        entityId: payment.id,
        summary: `Stripe reported payment ${status!.toLowerCase()} ($${money(payment.amount)})`,
        metadata: { event: event.type, eventId: event.id },
      });
      if (status === "SUCCEEDED") {
        await notifyStaff(tx, payment.organizationId, {
          type: "PAYMENT_RECEIVED",
          title: "Online payment received",
          body: `$${money(payment.amount)} received via Stripe.`,
          link: "/financials/payments",
        });
      }
    });
  },
};
