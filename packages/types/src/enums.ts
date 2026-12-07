// String-literal mirrors of the Prisma enums, usable in the browser.
// Keep in sync with packages/database/prisma/schema.prisma.

const values = <const T extends readonly string[]>(...v: T) => v;

export const MEMBER_ROLES = values("OWNER", "MANAGER", "TENANT");
export type MemberRole = (typeof MEMBER_ROLES)[number];

/** Effective role in an organization; SUPER_ADMIN is a platform-level flag on the user. */
export const ROLES = values("SUPER_ADMIN", "OWNER", "MANAGER", "TENANT");
export type Role = (typeof ROLES)[number];

export const MEMBER_STATUSES = values("ACTIVE", "SUSPENDED");
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const PROPERTY_SCOPES = values("ALL", "ASSIGNED");
export type PropertyScope = (typeof PROPERTY_SCOPES)[number];

export const BILLING_PLANS = values("FREE", "STARTER", "PROFESSIONAL", "ENTERPRISE");
export type BillingPlan = (typeof BILLING_PLANS)[number];

export const PROPERTY_TYPES = values("SINGLE_FAMILY", "MULTI_FAMILY", "COMMERCIAL", "INDUSTRIAL", "MIXED_USE");
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const PROPERTY_STATUSES = values("ACTIVE", "UNDER_RENOVATION", "INACTIVE", "ARCHIVED");
export type PropertyStatus = (typeof PROPERTY_STATUSES)[number];

export const GEOCODE_SOURCES = values("GOOGLE_GEOCODING", "GOOGLE_PLACES", "MANUAL", "SEED");
export type GeocodeSource = (typeof GEOCODE_SOURCES)[number];

export const UNIT_STATUSES = values("VACANT", "OCCUPIED", "NOTICE_GIVEN", "UNDER_MAINTENANCE", "OFF_MARKET");
export type UnitStatus = (typeof UNIT_STATUSES)[number];

export const TENANT_STATUSES = values("PROSPECT", "ACTIVE", "PAST");
export type TenantStatus = (typeof TENANT_STATUSES)[number];

export const APPLICATION_STATUSES = values(
  "DRAFT",
  "SUBMITTED",
  "UNDER_REVIEW",
  "ADDITIONAL_INFO_REQUIRED",
  "APPROVED",
  "REJECTED",
  "WITHDRAWN",
);
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const SCREENING_STATUSES = values("NOT_REQUESTED", "PENDING", "COMPLETED", "FAILED");
export type ScreeningStatus = (typeof SCREENING_STATUSES)[number];

export const LEASE_STATUSES = values("DRAFT", "ACTIVE", "EXPIRED", "TERMINATED", "RENEWED");
export type LeaseStatus = (typeof LEASE_STATUSES)[number];

export const INVOICE_STATUSES = values("DRAFT", "OPEN", "PARTIALLY_PAID", "PAID", "OVERDUE", "VOID");
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const PAYMENT_METHODS = values("CASH", "CHECK", "BANK_TRANSFER", "CARD", "ACH", "OTHER");
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_PROVIDERS = values("MANUAL", "STRIPE");
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_STATUSES = values("PENDING", "PROCESSING", "SUCCEEDED", "FAILED", "REFUNDED", "CANCELED");
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const EXPENSE_CATEGORIES = values(
  "REPAIRS_MAINTENANCE",
  "UTILITIES",
  "INSURANCE",
  "PROPERTY_TAX",
  "MANAGEMENT_FEES",
  "LANDSCAPING",
  "CLEANING",
  "LEGAL_PROFESSIONAL",
  "MARKETING",
  "CAPITAL_IMPROVEMENT",
  "OTHER",
);
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const MAINTENANCE_CATEGORIES = values(
  "PLUMBING",
  "ELECTRICAL",
  "HVAC",
  "APPLIANCE",
  "STRUCTURAL",
  "PEST_CONTROL",
  "LANDSCAPING",
  "GENERAL",
  "OTHER",
);
export type MaintenanceCategory = (typeof MAINTENANCE_CATEGORIES)[number];

export const MAINTENANCE_PRIORITIES = values("LOW", "MEDIUM", "HIGH", "EMERGENCY");
export type MaintenancePriority = (typeof MAINTENANCE_PRIORITIES)[number];

export const MAINTENANCE_STATUSES = values("OPEN", "IN_PROGRESS", "SCHEDULED", "COMPLETED", "CANCELED");
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];

/** Columns of the maintenance Kanban board, in order. */
export const MAINTENANCE_BOARD_COLUMNS = values("OPEN", "IN_PROGRESS", "SCHEDULED", "COMPLETED");

export const WORK_ORDER_STATUSES = values("DRAFT", "ISSUED", "IN_PROGRESS", "COMPLETED", "CANCELED");
export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];

export const DOCUMENT_CATEGORIES = values(
  "RENTAL_AGREEMENT",
  "LEASE_RENEWAL",
  "INSPECTION_REPORT",
  "PROPERTY_INSURANCE",
  "OWNERSHIP",
  "TENANT_APPLICATION",
  "MAINTENANCE_INVOICE",
  "MAINTENANCE_PHOTO",
  "IDENTIFICATION",
  "OTHER",
);
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const DOCUMENT_VISIBILITIES = values("INTERNAL", "TENANT");
export type DocumentVisibility = (typeof DOCUMENT_VISIBILITIES)[number];

export const NOTIFICATION_TYPES = values(
  "LEASE_EXPIRING",
  "PAYMENT_RECEIVED",
  "PAYMENT_OVERDUE",
  "MAINTENANCE_CREATED",
  "MAINTENANCE_UPDATED",
  "APPLICATION_SUBMITTED",
  "DOCUMENT_UPLOADED",
  "MEMBER_INVITED",
  "SYSTEM",
);
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Human-readable label for any SCREAMING_SNAKE enum value. */
export function enumLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const overrides: Record<string, string> = {
    OWNER: "Property Owner",
    MANAGER: "Property Manager",
    SUPER_ADMIN: "Super Admin",
    HVAC: "HVAC",
    ACH: "ACH",
    ADDITIONAL_INFO_REQUIRED: "Additional Info Required",
    REPAIRS_MAINTENANCE: "Repairs & Maintenance",
    LEGAL_PROFESSIONAL: "Legal & Professional",
    MIXED_USE: "Mixed-use",
    SINGLE_FAMILY: "Single-family",
    MULTI_FAMILY: "Multi-family",
  };
  if (overrides[value]) return overrides[value];
  return value
    .toLowerCase()
    .split("_")
    .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");
}

export const BOUNDARY_SOURCES = values("USER_DRAWN", "IMPORTED");
export type BoundarySource = (typeof BOUNDARY_SOURCES)[number];
