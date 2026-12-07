// Response shapes returned by the EstateHub API (dates are ISO strings,
// money is a decimal string).
import type {
  ApplicationStatus,
  BillingPlan,
  BoundarySource,
  DocumentCategory,
  DocumentVisibility,
  ExpenseCategory,
  GeocodeSource,
  InvoiceStatus,
  LeaseStatus,
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
  MemberRole,
  MemberStatus,
  NotificationType,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  PropertyScope,
  PropertyStatus,
  PropertyType,
  Role,
  ScreeningStatus,
  TenantStatus,
  UnitStatus,
  WorkOrderStatus,
} from "./enums";
import type { Money } from "./api";
import type { Permission } from "./permissions";
import type { NotificationSettings, PolygonGeoJSON } from "./schemas";

export interface Ref {
  id: string;
  name: string;
}

// ───────────────────────────── Auth ─────────────────────────────

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  isSuperAdmin: boolean;
}

export interface MembershipSummary {
  organizationId: string;
  organizationName: string;
  slug: string;
  role: MemberRole;
}

export interface SessionInfo {
  user: AuthUser;
  organization: OrganizationSummary | null;
  role: Role | null;
  permissions: Permission[];
  memberships: MembershipSummary[];
  /** Set when the current user is a tenant in the active organization. */
  tenantId: string | null;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  currency: string;
  timezone: string;
}

export interface Organization extends OrganizationSummary {
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string;
  billingPlan: BillingPlan;
  stripeCustomerId: string | null;
  notificationSettings: NotificationSettings;
  createdAt: string;
  counts: { members: number; properties: number; units: number; tenants: number };
}

export interface Member {
  id: string;
  role: MemberRole;
  status: MemberStatus;
  propertyScope: PropertyScope;
  propertyIds: string[];
  createdAt: string;
  user: { id: string; email: string; firstName: string; lastName: string; lastLoginAt: string | null };
}

export interface PendingInvitation {
  id: string;
  email: string;
  role: MemberRole;
  expiresAt: string;
  createdAt: string;
  tenantId: string | null;
  invitedBy: string | null;
}

export interface InvitationPreview {
  email: string;
  role: MemberRole;
  organizationName: string;
  userExists: boolean;
  expiresAt: string;
}

export interface InvitationCreated {
  invitation: PendingInvitation;
  /** Accept link. Shown to the inviter because outbound email is not configured. */
  acceptUrl: string;
}

// ───────────────────────────── Properties ─────────────────────────────

export interface PropertyLocationDto {
  latitude: number;
  longitude: number;
  source: GeocodeSource;
  formattedAddress: string | null;
  placeId: string | null;
  geocodedAt: string;
}

export interface PropertyBoundaryDto {
  geojson: PolygonGeoJSON;
  areaSqm: number | null;
  source: BoundarySource;
  notes: string | null;
  drawnBy: string | null;
  updatedAt: string;
}

export interface PropertyImageDto {
  id: string;
  url: string;
  caption: string | null;
  isPrimary: boolean;
}

export interface PropertyStats {
  unitCount: number;
  occupiedUnits: number;
  vacantUnits: number;
  occupancyRate: number; // 0–100
  monthlyRent: Money; // scheduled rent from active leases
  marketRent: Money; // sum of unit market rents
  openMaintenance: number;
  outstandingBalance: Money;
}

export interface PropertySummary {
  id: string;
  name: string;
  type: PropertyType;
  status: PropertyStatus;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  currentValue: Money | null;
  archivedAt: string | null;
  imageUrl: string | null;
  hasCoordinates: boolean;
  stats: PropertyStats;
  createdAt: string;
}

export interface PropertyDetail extends PropertySummary {
  description: string | null;
  yearBuilt: number | null;
  totalSqft: number | null;
  lotSizeSqft: number | null;
  purchasePrice: Money | null;
  purchaseDate: string | null;
  location: PropertyLocationDto | null;
  boundary: PropertyBoundaryDto | null;
  images: PropertyImageDto[];
  updatedAt: string;
}

export interface MapProperty {
  id: string;
  name: string;
  type: PropertyType;
  status: PropertyStatus;
  address: string;
  latitude: number;
  longitude: number;
  imageUrl: string | null;
  unitCount: number;
  occupancyRate: number;
  monthlyIncome: Money;
  hasBoundary: boolean;
}

export interface MapPropertiesResponse {
  properties: MapProperty[];
  /** Properties matching the filters that have no coordinates yet. */
  missingCoordinates: { id: string; name: string; address: string }[];
}

// ───────────────────────────── Units ─────────────────────────────

export interface LeaseBrief {
  id: string;
  status: LeaseStatus;
  startDate: string;
  endDate: string;
  monthlyRent: Money;
  tenants: Ref[];
}

export interface UnitDto {
  id: string;
  propertyId: string;
  property: Ref;
  unitNumber: string;
  bedrooms: number;
  bathrooms: string;
  squareFeet: number | null;
  marketRent: Money;
  securityDeposit: Money;
  status: UnitStatus;
  availableFrom: string | null;
  notes: string | null;
  archivedAt: string | null;
  currentLease: LeaseBrief | null;
  createdAt: string;
}

// ───────────────────────────── Tenants ─────────────────────────────

export interface TenantDto {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string | null;
  dateOfBirth: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  notes: string | null;
  status: TenantStatus;
  archivedAt: string | null;
  hasPortalAccount: boolean;
  currentLease: (LeaseBrief & { property: Ref; unit: { id: string; unitNumber: string } }) | null;
  outstandingBalance: Money;
  createdAt: string;
}

// ───────────────────────────── Applications ─────────────────────────────

export interface ApplicationDto {
  id: string;
  status: ApplicationStatus;
  property: Ref;
  unit: { id: string; unitNumber: string } | null;
  tenantId: string | null;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  dateOfBirth: string | null;
  currentAddress: string | null;
  employer: string | null;
  jobTitle: string | null;
  monthlyIncome: Money | null;
  desiredMoveIn: string | null;
  occupants: number;
  hasPets: boolean;
  petDetails: string | null;
  references: { name: string; relationship?: string | null; phone?: string | null; email?: string | null }[] | null;
  applicantNotes: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  decisionNotes: string | null;
  screeningStatus: ScreeningStatus;
  screeningProvider: string | null;
  screeningRef: string | null;
  incomeToRentRatio: number | null;
  createdAt: string;
}

// ───────────────────────────── Leases ─────────────────────────────

export interface LeaseDto {
  id: string;
  status: LeaseStatus;
  property: Ref;
  unit: { id: string; unitNumber: string };
  tenants: (Ref & { email: string; isPrimary: boolean })[];
  startDate: string;
  endDate: string;
  monthlyRent: Money;
  securityDeposit: Money;
  rentDueDay: number;
  renewedFromId: string | null;
  renewalId: string | null;
  terminatedAt: string | null;
  notes: string | null;
  daysUntilExpiry: number | null;
  outstandingBalance: Money;
  createdAt: string;
}

// ───────────────────────────── Financials ─────────────────────────────

export interface InvoiceDto {
  id: string;
  number: string;
  status: InvoiceStatus;
  description: string;
  property: Ref;
  unit: { id: string; unitNumber: string } | null;
  tenant: Ref | null;
  leaseId: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  dueDate: string;
  amount: Money;
  amountPaid: Money;
  balance: Money;
  issuedAt: string;
}

export interface PaymentDto {
  id: string;
  amount: Money;
  method: PaymentMethod;
  provider: PaymentProvider;
  status: PaymentStatus;
  reference: string | null;
  paidAt: string | null;
  notes: string | null;
  invoice: { id: string; number: string } | null;
  property: Ref;
  tenant: Ref | null;
  recordedBy: string | null;
  createdAt: string;
}

/** Stripe Checkout session started for an invoice (payment stays PENDING until the webhook confirms it). */
export interface CheckoutResult {
  paymentId: string;
  checkoutUrl: string | null;
}

export interface PaymentsConfig {
  stripeEnabled: boolean;
}

export interface ExpenseDto {
  id: string;
  category: ExpenseCategory;
  amount: Money;
  incurredOn: string;
  description: string;
  property: Ref;
  unit: { id: string; unitNumber: string } | null;
  vendor: Ref | null;
  workOrderId: string | null;
  createdAt: string;
}

export interface FinancialSummary {
  periodLabel: string;
  scheduledRent: Money;
  billed: Money;
  collected: Money;
  outstanding: Money;
  overdue: Money;
  operatingExpenses: Money;
  netOperatingIncome: Money;
  collectionRate: number;
  byProperty: {
    property: Ref;
    billed: Money;
    collected: Money;
    expenses: Money;
    noi: Money;
  }[];
  monthly: { month: string; billed: number; collected: number; expenses: number; noi: number }[];
  expensesByCategory: { category: ExpenseCategory; amount: number }[];
}

// ───────────────────────────── Maintenance ─────────────────────────────

export interface VendorDto {
  id: string;
  name: string;
  company: string | null;
  trade: string;
  email: string | null;
  phone: string | null;
  hourlyRate: Money | null;
  notes: string | null;
  isActive: boolean;
  openWorkOrders: number;
}

export interface MaintenanceDto {
  id: string;
  title: string;
  description: string;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  property: Ref;
  unit: { id: string; unitNumber: string } | null;
  tenant: Ref | null;
  assignedVendor: Ref | null;
  permissionToEnter: boolean;
  scheduledFor: string | null;
  completedAt: string | null;
  estimatedCost: Money | null;
  actualCost: Money | null;
  submittedBy: string | null;
  photoCount: number;
  workOrderCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkOrderDto {
  id: string;
  number: string;
  status: WorkOrderStatus;
  description: string;
  maintenanceRequest: { id: string; title: string; priority: MaintenancePriority };
  property: Ref;
  unit: { id: string; unitNumber: string } | null;
  vendor: Ref | null;
  scheduledDate: string | null;
  completedDate: string | null;
  estimatedCost: Money | null;
  actualCost: Money | null;
  notes: string | null;
  createdAt: string;
}

// ───────────────────────────── Documents ─────────────────────────────

export interface DocumentDto {
  id: string;
  name: string;
  description: string | null;
  category: DocumentCategory;
  visibility: DocumentVisibility;
  mimeType: string;
  sizeBytes: number;
  property: Ref | null;
  unit: { id: string; unitNumber: string } | null;
  tenant: Ref | null;
  leaseId: string | null;
  applicationId: string | null;
  maintenanceRequestId: string | null;
  workOrderId: string | null;
  uploadedBy: string | null;
  expiresAt: string | null;
  createdAt: string;
  /** Relative API path that streams the file after a permission check. */
  downloadPath: string;
}

// ───────────────────────────── System ─────────────────────────────

export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface AuditLogDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  metadata: Record<string, unknown> | null;
  actor: { id: string; name: string; email: string } | null;
  ipAddress: string | null;
  createdAt: string;
}

// ───────────────────────────── Analytics ─────────────────────────────

export interface DashboardOverview {
  kpis: {
    totalProperties: number;
    totalUnits: number;
    occupiedUnits: number;
    vacantUnits: number;
    occupancyRate: number;
    monthlyRevenue: Money; // scheduled rent from active leases
    collectedThisMonth: Money;
    outstandingRent: Money;
    openMaintenance: number;
    urgentMaintenance: number;
    expiringLeases: number;
  };
  revenue: { month: string; billed: number; collected: number }[];
  occupancy: { month: string; occupancyRate: number }[];
  propertyPerformance: { id: string; name: string; revenue: number; occupancyRate: number; expenses: number }[];
  maintenanceActivity: { month: string; opened: number; completed: number }[];
  upcomingExpirations: { leaseId: string; tenant: string; property: string; unit: string; endDate: string; daysLeft: number; monthlyRent: Money }[];
  recentActivity: { id: string; summary: string; action: string; entityType: string; entityId: string | null; actor: string | null; createdAt: string }[];
}

export interface AnalyticsReport {
  portfolioValue: Money;
  purchaseCost: Money;
  annualRevenue: Money;
  annualExpenses: Money;
  annualNoi: Money;
  capRate: number | null;
  averageRentPerUnit: Money;
  vacancyRate: number;
  collectionRate: number;
  monthly: { month: string; revenue: number; expenses: number; noi: number; occupancyRate: number; vacancyRate: number; collectionRate: number }[];
  annual: { year: number; revenue: number; expenses: number; noi: number }[];
  maintenanceCosts: { month: string; cost: number; requests: number }[];
  maintenanceByCategory: { category: MaintenanceCategory; count: number; cost: number }[];
  propertyPerformance: {
    id: string;
    name: string;
    type: PropertyType;
    value: number;
    revenue: number;
    expenses: number;
    noi: number;
    occupancyRate: number;
    units: number;
  }[];
}

// ───────────────────────────── Portal ─────────────────────────────

export interface PortalDashboard {
  tenant: TenantDto;
  lease: LeaseDto | null;
  property: { id: string; name: string; address: string } | null;
  balance: Money;
  nextInvoice: InvoiceDto | null;
  openRequests: number;
  recentPayments: PaymentDto[];
  stripeEnabled: boolean;
}
