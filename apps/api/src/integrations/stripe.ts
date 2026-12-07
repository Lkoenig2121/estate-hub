import Stripe from "stripe";
import { env } from "../config/env";
import { notConfigured } from "../lib/errors";

/**
 * Stripe is optional. When STRIPE_SECRET_KEY is unset, online payment
 * endpoints answer 503 INTEGRATION_NOT_CONFIGURED and the UI hides the
 * "Pay online" action. Payment records are only marked SUCCEEDED from a
 * verified Stripe webhook – never at checkout creation time.
 */
export const stripe: Stripe | null = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY) : null;

export const stripeEnabled = () => stripe !== null;

export function requireStripe(): Stripe {
  if (!stripe) {
    throw notConfigured("Online payments are not configured. Set STRIPE_SECRET_KEY to enable Stripe.");
  }
  return stripe;
}

export function constructWebhookEvent(rawBody: Buffer, signature: string | undefined): Stripe.Event {
  const client = requireStripe();
  if (!env.STRIPE_WEBHOOK_SECRET) throw notConfigured("STRIPE_WEBHOOK_SECRET is not configured");
  if (!signature) throw notConfigured("Missing Stripe-Signature header");
  return client.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);
}
