import type { ReactNode } from "react";
import { enumLabel } from "@estatehub/types";
import { cn } from "@/lib/cn";

export type Tone = "gray" | "green" | "blue" | "amber" | "red" | "violet" | "navy";

const tones: Record<Tone, string> = {
  gray: "bg-slate-100 text-slate-700 ring-slate-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  blue: "bg-brand-50 text-brand-700 ring-brand-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
  navy: "bg-navy-50 text-navy-700 ring-navy-200",
};

export function Badge({ tone = "gray", children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset", tones[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" aria-hidden />}
      {children}
    </span>
  );
}

/** One place that maps every workflow status in the product to a color. */
const STATUS_TONES: Record<string, Tone> = {
  // generic / property
  ACTIVE: "green",
  INACTIVE: "gray",
  ARCHIVED: "gray",
  UNDER_RENOVATION: "amber",
  SUSPENDED: "red",
  // units
  VACANT: "amber",
  OCCUPIED: "green",
  NOTICE_GIVEN: "violet",
  UNDER_MAINTENANCE: "blue",
  OFF_MARKET: "gray",
  // tenants
  PROSPECT: "blue",
  PAST: "gray",
  // applications
  DRAFT: "gray",
  SUBMITTED: "blue",
  UNDER_REVIEW: "violet",
  ADDITIONAL_INFO_REQUIRED: "amber",
  APPROVED: "green",
  REJECTED: "red",
  WITHDRAWN: "gray",
  // leases
  EXPIRED: "gray",
  TERMINATED: "red",
  RENEWED: "navy",
  // invoices / payments
  OPEN: "blue",
  PARTIALLY_PAID: "amber",
  PAID: "green",
  OVERDUE: "red",
  VOID: "gray",
  PENDING: "amber",
  PROCESSING: "blue",
  SUCCEEDED: "green",
  FAILED: "red",
  REFUNDED: "violet",
  CANCELED: "gray",
  // maintenance / work orders
  IN_PROGRESS: "violet",
  SCHEDULED: "blue",
  COMPLETED: "green",
  ISSUED: "blue",
  // priority
  LOW: "gray",
  MEDIUM: "blue",
  HIGH: "amber",
  EMERGENCY: "red",
  // screening
  NOT_REQUESTED: "gray",
  // visibility
  INTERNAL: "gray",
  TENANT: "blue",
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge tone={STATUS_TONES[status] ?? "gray"} className={className} dot>
      {enumLabel(status)}
    </Badge>
  );
}
