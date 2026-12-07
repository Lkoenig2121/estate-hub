import { z } from "zod";
import {
  APPLICATION_STATUSES,
  DOCUMENT_CATEGORIES,
  DOCUMENT_VISIBILITIES,
  EXPENSE_CATEGORIES,
  INVOICE_STATUSES,
  LEASE_STATUSES,
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_STATUSES,
  MEMBER_ROLES,
  MEMBER_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PROPERTY_SCOPES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  SCREENING_STATUSES,
  TENANT_STATUSES,
  UNIT_STATUSES,
  WORK_ORDER_STATUSES,
} from "./enums";

// ───────────────────────────── Primitives ─────────────────────────────

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Optional free text; "" becomes null so PATCH can clear a field. */
export const optionalText = (max = 2000) =>
  z.preprocess(blankToNull, z.string().trim().max(max).nullable().optional());

export const requiredText = (max = 200) => z.string().trim().min(1, "Required").max(max);

export const id = z.string().min(1).max(64);
export const optionalId = z.preprocess(blankToNull, id.nullable().optional());

/** Money as a decimal string with at most 2 decimals, e.g. "1450.00". */
export const money = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === "number" ? v.toFixed(2) : v.trim()))
  .pipe(z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter a valid amount (max 2 decimals)"));
export const positiveMoney = money.refine((v) => Number(v) > 0, "Amount must be greater than 0");
export const optionalMoney = z.preprocess(blankToNull, money.nullable().optional());

/** Accepts "YYYY-MM-DD" or ISO strings. */
export const dateInput = z.coerce.date({ invalid_type_error: "Enter a valid date" });
export const optionalDate = z.preprocess(blankToNull, dateInput.nullable().optional());

const optionalInt = (min = 0, max = 1_000_000) =>
  z.preprocess(blankToNull, z.coerce.number().int().min(min).max(max).nullable().optional());

export const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);
export const password = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128)
  .regex(/[a-zA-Z]/, "Include at least one letter")
  .regex(/[0-9]/, "Include at least one number");

// ───────────────────────────── Queries ─────────────────────────────

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  search: z.preprocess(blankToUndefined, z.string().trim().max(200).optional()),
  sort: z.preprocess(blankToUndefined, z.string().max(50).optional()),
  order: z.enum(["asc", "desc"]).default("desc"),
});
export type PaginationQuery = z.infer<typeof paginationQuery>;

const enumFilter = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(blankToUndefined, z.enum(values).optional());
const idFilter = z.preprocess(blankToUndefined, id.optional());
const boolFilter = z.preprocess(
  (v) => (v === "true" ? true : v === "false" ? false : undefined),
  z.boolean().optional(),
);

// ───────────────────────────── Auth ─────────────────────────────

export const registerSchema = z.object({
  firstName: requiredText(80),
  lastName: requiredText(80),
  email,
  password,
  organizationName: requiredText(120),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Required").max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const switchOrganizationSchema = z.object({ organizationId: id });

export const acceptInvitationSchema = z.object({
  token: z.string().min(20).max(200),
  firstName: requiredText(80).optional(),
  lastName: requiredText(80).optional(),
  password: password.optional(),
});
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

export const updateProfileSchema = z.object({
  firstName: requiredText(80).optional(),
  lastName: requiredText(80).optional(),
  phone: optionalText(40),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: password,
});

// ─────────────────────── Organization & members ───────────────────────

export const updateOrganizationSchema = z.object({
  name: requiredText(120).optional(),
  email: z.preprocess(blankToNull, email.nullable().optional()),
  phone: optionalText(40),
  addressLine1: optionalText(200),
  city: optionalText(100),
  state: optionalText(100),
  postalCode: optionalText(20),
  country: z.string().trim().length(2).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  currency: z.string().trim().length(3).toUpperCase().optional(),
});

export const notificationSettingsSchema = z.object({
  leaseExpiringDays: z.coerce.number().int().min(7).max(180).default(60),
  emailOnMaintenance: z.boolean().default(true),
  emailOnPayment: z.boolean().default(true),
  emailOnApplication: z.boolean().default(true),
  weeklyDigest: z.boolean().default(false),
});
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const inviteMemberSchema = z.object({
  email,
  role: z.enum(MEMBER_ROLES),
});

export const updateMemberSchema = z.object({
  role: z.enum(MEMBER_ROLES).optional(),
  status: z.enum(MEMBER_STATUSES).optional(),
  propertyScope: z.enum(PROPERTY_SCOPES).optional(),
  propertyIds: z.array(id).max(1000).optional(),
});

// ───────────────────────────── Properties ─────────────────────────────

const coordinates = {
  latitude: z.preprocess(blankToNull, z.coerce.number().min(-90).max(90).nullable().optional()),
  longitude: z.preprocess(blankToNull, z.coerce.number().min(-180).max(180).nullable().optional()),
  placeId: optionalText(300),
};

export const propertyCreateSchema = z.object({
  name: requiredText(160),
  type: z.enum(PROPERTY_TYPES),
  status: z.enum(PROPERTY_STATUSES).exclude(["ARCHIVED"]).default("ACTIVE"),
  addressLine1: requiredText(200),
  addressLine2: optionalText(200),
  city: requiredText(100),
  state: requiredText(100),
  postalCode: requiredText(20),
  country: z.string().trim().length(2).toUpperCase().default("US"),
  description: optionalText(5000),
  yearBuilt: optionalInt(1700, 2100),
  totalSqft: optionalInt(0, 100_000_000),
  lotSizeSqft: optionalInt(0, 1_000_000_000),
  purchasePrice: optionalMoney,
  purchaseDate: optionalDate,
  currentValue: optionalMoney,
  ...coordinates,
});
export type PropertyCreateInput = z.infer<typeof propertyCreateSchema>;

export const propertyUpdateSchema = propertyCreateSchema
  .partial()
  .extend({ regeocode: z.boolean().optional() });
export type PropertyUpdateInput = z.infer<typeof propertyUpdateSchema>;

export const propertyListQuery = paginationQuery.extend({
  type: enumFilter(PROPERTY_TYPES),
  status: enumFilter(PROPERTY_STATUSES),
  includeArchived: boolFilter,
});

export const propertyMapQuery = z.object({
  search: z.preprocess(blankToUndefined, z.string().trim().max(200).optional()),
  type: z.preprocess(
    (v) => (typeof v === "string" && v ? v.split(",") : undefined),
    z.array(z.enum(PROPERTY_TYPES)).optional(),
  ),
  status: enumFilter(PROPERTY_STATUSES),
  minOccupancy: z.preprocess(blankToUndefined, z.coerce.number().min(0).max(100).optional()),
  maxOccupancy: z.preprocess(blankToUndefined, z.coerce.number().min(0).max(100).optional()),
  /** Bounding box "south,west,north,east" – filtered with PostGIS. */
  bbox: z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(/^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$/, "bbox must be south,west,north,east")
      .optional(),
  ),
});
export type PropertyMapQuery = z.infer<typeof propertyMapQuery>;

/** GeoJSON Polygon with WGS84 [lng, lat] positions; first and last ring point must match. */
export const polygonSchema = z
  .object({
    type: z.literal("Polygon"),
    coordinates: z
      .array(z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(4).max(2000))
      .min(1)
      .max(1),
  })
  .refine((p) => {
    const ring = p.coordinates[0];
    const first = ring[0];
    const last = ring[ring.length - 1];
    return first[0] === last[0] && first[1] === last[1];
  }, "Polygon ring must be closed (first point equals last point)");
export type PolygonGeoJSON = z.infer<typeof polygonSchema>;

export const boundarySaveSchema = z.object({
  geojson: polygonSchema,
  notes: optionalText(1000),
});

// ───────────────────────────── Units ─────────────────────────────

export const unitCreateSchema = z.object({
  propertyId: id,
  unitNumber: requiredText(40),
  bedrooms: z.coerce.number().int().min(0).max(50).default(0),
  bathrooms: z.coerce.number().min(0).max(50).multipleOf(0.5).default(1),
  squareFeet: optionalInt(0, 10_000_000),
  marketRent: money,
  securityDeposit: money.default("0"),
  status: z.enum(UNIT_STATUSES).default("VACANT"),
  availableFrom: optionalDate,
  notes: optionalText(2000),
});
export type UnitCreateInput = z.infer<typeof unitCreateSchema>;
export const unitUpdateSchema = unitCreateSchema.omit({ propertyId: true }).partial();

export const unitListQuery = paginationQuery.extend({
  propertyId: idFilter,
  status: enumFilter(UNIT_STATUSES),
  includeArchived: boolFilter,
});

// ───────────────────────────── Tenants ─────────────────────────────

export const tenantCreateSchema = z.object({
  firstName: requiredText(80),
  lastName: requiredText(80),
  email,
  phone: optionalText(40),
  dateOfBirth: optionalDate,
  emergencyContactName: optionalText(120),
  emergencyContactPhone: optionalText(40),
  notes: optionalText(5000),
  status: z.enum(TENANT_STATUSES).default("ACTIVE"),
});
export type TenantCreateInput = z.infer<typeof tenantCreateSchema>;
export const tenantUpdateSchema = tenantCreateSchema.partial();

export const tenantListQuery = paginationQuery.extend({
  status: enumFilter(TENANT_STATUSES),
  propertyId: idFilter,
  includeArchived: boolFilter,
});

// ───────────────────────────── Applications ─────────────────────────────

export const applicationCreateSchema = z.object({
  propertyId: id,
  unitId: optionalId,
  firstName: requiredText(80),
  lastName: requiredText(80),
  email,
  phone: optionalText(40),
  dateOfBirth: optionalDate,
  currentAddress: optionalText(300),
  employer: optionalText(160),
  jobTitle: optionalText(160),
  monthlyIncome: optionalMoney,
  desiredMoveIn: optionalDate,
  occupants: z.coerce.number().int().min(1).max(20).default(1),
  hasPets: z.boolean().default(false),
  petDetails: optionalText(500),
  references: z
    .array(z.object({ name: requiredText(120), relationship: optionalText(80), phone: optionalText(40), email: z.preprocess(blankToNull, email.nullable().optional()) }))
    .max(5)
    .optional(),
  applicantNotes: optionalText(5000),
  /** Submit immediately instead of saving as a draft. */
  submit: z.boolean().default(false),
});
export type ApplicationCreateInput = z.infer<typeof applicationCreateSchema>;
export const applicationUpdateSchema = applicationCreateSchema.omit({ submit: true }).partial();

export const applicationDecisionSchema = z.object({
  status: z.enum(APPLICATION_STATUSES),
  decisionNotes: optionalText(5000),
});

export const applicationScreeningSchema = z.object({
  screeningStatus: z.enum(SCREENING_STATUSES),
  screeningProvider: optionalText(120),
  screeningRef: optionalText(200),
});

export const applicationListQuery = paginationQuery.extend({
  status: enumFilter(APPLICATION_STATUSES),
  propertyId: idFilter,
});

// ───────────────────────────── Leases ─────────────────────────────

const leaseBase = z.object({
  unitId: id,
  tenantIds: z.array(id).min(1, "Select at least one tenant").max(10),
  primaryTenantId: optionalId,
  startDate: dateInput,
  endDate: dateInput,
  monthlyRent: money,
  securityDeposit: money.default("0"),
  rentDueDay: z.coerce.number().int().min(1).max(28).default(1),
  status: z.enum(["DRAFT", "ACTIVE"]).default("ACTIVE"),
  notes: optionalText(5000),
});
export const leaseCreateSchema = leaseBase.refine((l) => l.endDate > l.startDate, {
  message: "End date must be after start date",
  path: ["endDate"],
});
export type LeaseCreateInput = z.infer<typeof leaseCreateSchema>;

export const leaseUpdateSchema = z
  .object({
    startDate: dateInput.optional(),
    endDate: dateInput.optional(),
    monthlyRent: money.optional(),
    securityDeposit: money.optional(),
    rentDueDay: z.coerce.number().int().min(1).max(28).optional(),
    status: z.enum(LEASE_STATUSES).optional(),
    notes: optionalText(5000),
  })
  .refine((l) => !l.startDate || !l.endDate || l.endDate > l.startDate, {
    message: "End date must be after start date",
    path: ["endDate"],
  });

export const leaseRenewSchema = z.object({
  endDate: dateInput,
  monthlyRent: money,
  securityDeposit: money.optional(),
  notes: optionalText(5000),
});

export const leaseTerminateSchema = z.object({
  terminatedAt: dateInput,
  notes: optionalText(5000),
});

export const leaseListQuery = paginationQuery.extend({
  status: enumFilter(LEASE_STATUSES),
  propertyId: idFilter,
  tenantId: idFilter,
  expiringWithinDays: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(365).optional()),
});

// ───────────────────────────── Financials ─────────────────────────────

export const invoiceCreateSchema = z.object({
  leaseId: optionalId,
  propertyId: id,
  unitId: optionalId,
  tenantId: optionalId,
  description: requiredText(300),
  amount: positiveMoney,
  dueDate: dateInput,
  periodStart: optionalDate,
  periodEnd: optionalDate,
});

export const generateInvoicesSchema = z.object({
  /** First day of the month to bill, e.g. "2026-12-01". */
  period: dateInput,
});

export const invoiceListQuery = paginationQuery.extend({
  status: enumFilter(INVOICE_STATUSES),
  propertyId: idFilter,
  tenantId: idFilter,
  leaseId: idFilter,
});

export const recordPaymentSchema = z.object({
  invoiceId: id,
  amount: positiveMoney,
  method: z.enum(PAYMENT_METHODS).exclude(["CARD", "ACH"]),
  paidAt: dateInput,
  reference: optionalText(120),
  notes: optionalText(1000),
});
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export const paymentIntentSchema = z.object({ invoiceId: id });

export const paymentListQuery = paginationQuery.extend({
  status: enumFilter(PAYMENT_STATUSES),
  leaseId: idFilter,
  propertyId: idFilter,
  tenantId: idFilter,
  method: enumFilter(PAYMENT_METHODS),
});

export const expenseCreateSchema = z.object({
  propertyId: id,
  unitId: optionalId,
  vendorId: optionalId,
  workOrderId: optionalId,
  category: z.enum(EXPENSE_CATEGORIES),
  amount: positiveMoney,
  incurredOn: dateInput,
  description: requiredText(300),
});
export const expenseUpdateSchema = expenseCreateSchema.partial();
export const expenseListQuery = paginationQuery.extend({
  category: enumFilter(EXPENSE_CATEGORIES),
  propertyId: idFilter,
  from: z.preprocess(blankToUndefined, dateInput.optional()),
  to: z.preprocess(blankToUndefined, dateInput.optional()),
});

// ───────────────────────────── Maintenance ─────────────────────────────

export const maintenanceCreateSchema = z.object({
  propertyId: id,
  unitId: optionalId,
  tenantId: optionalId,
  title: requiredText(160),
  description: requiredText(5000),
  category: z.enum(MAINTENANCE_CATEGORIES).default("GENERAL"),
  priority: z.enum(MAINTENANCE_PRIORITIES).default("MEDIUM"),
  permissionToEnter: z.boolean().default(false),
  assignedVendorId: optionalId,
  scheduledFor: optionalDate,
  estimatedCost: optionalMoney,
});
export type MaintenanceCreateInput = z.infer<typeof maintenanceCreateSchema>;

export const maintenanceUpdateSchema = maintenanceCreateSchema
  .omit({ propertyId: true })
  .partial()
  .extend({
    status: z.enum(MAINTENANCE_STATUSES).optional(),
    actualCost: optionalMoney,
    completedAt: optionalDate,
  });

export const portalMaintenanceSchema = z.object({
  title: requiredText(160),
  description: requiredText(5000),
  category: z.enum(MAINTENANCE_CATEGORIES).default("GENERAL"),
  priority: z.enum(MAINTENANCE_PRIORITIES).exclude(["EMERGENCY"]).default("MEDIUM"),
  permissionToEnter: z.boolean().default(false),
});

export const maintenanceListQuery = paginationQuery.extend({
  status: enumFilter(MAINTENANCE_STATUSES),
  unitId: idFilter,
  priority: enumFilter(MAINTENANCE_PRIORITIES),
  propertyId: idFilter,
  tenantId: idFilter,
  vendorId: idFilter,
});

export const workOrderCreateSchema = z.object({
  maintenanceRequestId: id,
  vendorId: optionalId,
  description: requiredText(5000),
  status: z.enum(WORK_ORDER_STATUSES).default("ISSUED"),
  scheduledDate: optionalDate,
  estimatedCost: optionalMoney,
  notes: optionalText(5000),
});
export const workOrderUpdateSchema = workOrderCreateSchema
  .omit({ maintenanceRequestId: true })
  .partial()
  .extend({ actualCost: optionalMoney, completedDate: optionalDate });

export const workOrderListQuery = paginationQuery.extend({
  status: enumFilter(WORK_ORDER_STATUSES),
  vendorId: idFilter,
  maintenanceRequestId: idFilter,
});

export const vendorCreateSchema = z.object({
  name: requiredText(120),
  company: optionalText(160),
  trade: requiredText(80),
  email: z.preprocess(blankToNull, email.nullable().optional()),
  phone: optionalText(40),
  hourlyRate: optionalMoney,
  notes: optionalText(2000),
  isActive: z.boolean().default(true),
});
export const vendorUpdateSchema = vendorCreateSchema.partial();

// ───────────────────────────── Documents ─────────────────────────────

/** Multipart text fields accompanying a document upload. */
export const documentUploadSchema = z.object({
  name: z.preprocess(blankToUndefined, z.string().trim().max(200).optional()),
  description: optionalText(1000),
  category: z.enum(DOCUMENT_CATEGORIES),
  visibility: z.enum(DOCUMENT_VISIBILITIES).default("INTERNAL"),
  propertyId: optionalId,
  unitId: optionalId,
  tenantId: optionalId,
  leaseId: optionalId,
  applicationId: optionalId,
  maintenanceRequestId: optionalId,
  workOrderId: optionalId,
  expiresAt: optionalDate,
});
export type DocumentUploadInput = z.infer<typeof documentUploadSchema>;

export const documentUpdateSchema = z.object({
  name: requiredText(200).optional(),
  description: optionalText(1000),
  category: z.enum(DOCUMENT_CATEGORIES).optional(),
  visibility: z.enum(DOCUMENT_VISIBILITIES).optional(),
  expiresAt: optionalDate,
});

export const documentListQuery = paginationQuery.extend({
  category: enumFilter(DOCUMENT_CATEGORIES),
  unitId: idFilter,
  propertyId: idFilter,
  tenantId: idFilter,
  leaseId: idFilter,
  maintenanceRequestId: idFilter,
  applicationId: idFilter,
});

// ───────────────────────────── Misc ─────────────────────────────

export const auditLogQuery = paginationQuery.extend({
  entityType: z.preprocess(blankToUndefined, z.string().max(60).optional()),
  actorId: idFilter,
  action: z.preprocess(blankToUndefined, z.string().max(80).optional()),
});

export const analyticsRangeQuery = z.object({
  months: z.coerce.number().int().min(1).max(36).default(12),
  propertyId: idFilter,
});
