import { Router, type Request, type Response } from "express";
import { asyncHandler, ok } from "../../lib/http";
import { badRequest } from "../../lib/errors";
import { constructWebhookEvent } from "../../integrations/stripe";
import { paymentService } from "../finance/payment.service";

/** Mounted with express.raw() so the Stripe signature can be verified. */
export const webhookRoutes = Router();

webhookRoutes.post(
  "/stripe",
  asyncHandler(async (req: Request, res: Response) => {
    let event;
    try {
      event = constructWebhookEvent(req.body as Buffer, req.get("stripe-signature"));
    } catch (err) {
      if ((err as { code?: string }).code === "INTEGRATION_NOT_CONFIGURED") throw err;
      throw badRequest("Invalid Stripe signature");
    }
    await paymentService.handleStripeEvent(event);
    return ok(res, { received: true });
  }),
);
