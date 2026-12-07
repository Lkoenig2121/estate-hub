import type { InvoiceStatus } from "@estatehub/types";
import { dec } from "../../lib/money";
import { startOfUtcDay } from "../../lib/dates";

/**
 * Derives an invoice's status from what has been paid and its due date.
 * VOID and DRAFT are manual states and are never changed automatically.
 */
export function deriveInvoiceStatus(input: {
  current: InvoiceStatus;
  amount: string | number | { toString(): string };
  amountPaid: string | number | { toString(): string };
  dueDate: Date;
  today?: Date;
}): InvoiceStatus {
  if (input.current === "VOID" || input.current === "DRAFT") return input.current;
  const amount = dec(input.amount.toString());
  const paid = dec(input.amountPaid.toString());
  if (paid.greaterThanOrEqualTo(amount)) return "PAID";
  const today = startOfUtcDay(input.today ?? new Date());
  if (input.dueDate < today) return "OVERDUE";
  if (paid.greaterThan(0)) return "PARTIALLY_PAID";
  return "OPEN";
}
