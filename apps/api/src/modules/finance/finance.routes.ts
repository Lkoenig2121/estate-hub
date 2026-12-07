import { Router, type Request, type Response } from "express";
import {
  analyticsRangeQuery,
  expenseCreateSchema,
  expenseListQuery,
  expenseUpdateSchema,
  generateInvoicesSchema,
  invoiceCreateSchema,
  invoiceListQuery,
  paymentIntentSchema,
  paymentListQuery,
  recordPaymentSchema,
} from "@estatehub/types";
import { asyncHandler, created, ok } from "../../lib/http";
import { ctxOf, requirePermission as can } from "../../middleware/auth";
import { parseBody, parseQuery } from "../../middleware/validate";
import { expenseService } from "./expense.service";
import { invoiceService } from "./invoice.service";
import { paymentService } from "./payment.service";
import { summaryService } from "./summary.service";

export const financeController = {
  async summary(req: Request, res: Response) {
    const q = parseQuery(req, analyticsRangeQuery);
    return ok(res, await summaryService.summary(ctxOf(req), { months: q.months, propertyId: q.propertyId }));
  },
  // Invoices
  async listInvoices(req: Request, res: Response) {
    const { data, meta } = await invoiceService.list(ctxOf(req), parseQuery(req, invoiceListQuery));
    return ok(res, data, meta);
  },
  async getInvoice(req: Request, res: Response) {
    return ok(res, await invoiceService.get(ctxOf(req), req.params.id));
  },
  async createInvoice(req: Request, res: Response) {
    return created(res, await invoiceService.create(ctxOf(req), parseBody(req, invoiceCreateSchema)));
  },
  async generateInvoices(req: Request, res: Response) {
    const { period } = parseBody(req, generateInvoicesSchema);
    return ok(res, await invoiceService.generateForPeriod(ctxOf(req), period));
  },
  async voidInvoice(req: Request, res: Response) {
    return ok(res, await invoiceService.void(ctxOf(req), req.params.id));
  },
  // Payments
  async paymentsConfig(_req: Request, res: Response) {
    return ok(res, paymentService.config());
  },
  async listPayments(req: Request, res: Response) {
    const { data, meta } = await paymentService.list(ctxOf(req), parseQuery(req, paymentListQuery));
    return ok(res, data, meta);
  },
  async recordPayment(req: Request, res: Response) {
    return created(res, await paymentService.recordManual(ctxOf(req), parseBody(req, recordPaymentSchema)));
  },
  async checkout(req: Request, res: Response) {
    const { invoiceId } = parseBody(req, paymentIntentSchema);
    return created(res, await paymentService.createCheckout(ctxOf(req), invoiceId, { tenantOnly: false }));
  },
  // Expenses
  async listExpenses(req: Request, res: Response) {
    const { data, meta } = await expenseService.list(ctxOf(req), parseQuery(req, expenseListQuery));
    return ok(res, data, meta);
  },
  async getExpense(req: Request, res: Response) {
    return ok(res, await expenseService.get(ctxOf(req), req.params.id));
  },
  async createExpense(req: Request, res: Response) {
    return created(res, await expenseService.create(ctxOf(req), parseBody(req, expenseCreateSchema)));
  },
  async updateExpense(req: Request, res: Response) {
    return ok(res, await expenseService.update(ctxOf(req), req.params.id, parseBody(req, expenseUpdateSchema)));
  },
  async deleteExpense(req: Request, res: Response) {
    await expenseService.remove(ctxOf(req), req.params.id);
    return ok(res, { deleted: true });
  },
};

const c = financeController;

export const financeRoutes = Router();
financeRoutes.get("/summary", can("finance:read"), asyncHandler(c.summary));

export const invoiceRoutes = Router();
invoiceRoutes.get("/", can("finance:read"), asyncHandler(c.listInvoices));
invoiceRoutes.post("/", can("finance:write"), asyncHandler(c.createInvoice));
invoiceRoutes.post("/generate", can("finance:write"), asyncHandler(c.generateInvoices));
invoiceRoutes.get("/:id", can("finance:read"), asyncHandler(c.getInvoice));
invoiceRoutes.post("/:id/void", can("finance:write"), asyncHandler(c.voidInvoice));

export const paymentRoutes = Router();
paymentRoutes.get("/config", asyncHandler(c.paymentsConfig));
paymentRoutes.get("/", can("finance:read"), asyncHandler(c.listPayments));
paymentRoutes.post("/", can("finance:write"), asyncHandler(c.recordPayment));
paymentRoutes.post("/checkout", can("finance:write"), asyncHandler(c.checkout));

export const expenseRoutes = Router();
expenseRoutes.get("/", can("finance:read"), asyncHandler(c.listExpenses));
expenseRoutes.post("/", can("finance:write"), asyncHandler(c.createExpense));
expenseRoutes.get("/:id", can("finance:read"), asyncHandler(c.getExpense));
expenseRoutes.patch("/:id", can("finance:write"), asyncHandler(c.updateExpense));
expenseRoutes.delete("/:id", can("finance:write"), asyncHandler(c.deleteExpense));
