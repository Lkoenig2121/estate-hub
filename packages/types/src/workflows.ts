import type { ApplicationStatus, LeaseStatus, MaintenanceStatus, WorkOrderStatus } from "./enums";

/** Allowed rental application status transitions (reviewer + applicant actions). */
export const APPLICATION_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  DRAFT: ["SUBMITTED", "WITHDRAWN"],
  SUBMITTED: ["UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED", "APPROVED", "REJECTED", "WITHDRAWN"],
  UNDER_REVIEW: ["ADDITIONAL_INFO_REQUIRED", "APPROVED", "REJECTED", "WITHDRAWN"],
  ADDITIONAL_INFO_REQUIRED: ["SUBMITTED", "UNDER_REVIEW", "REJECTED", "WITHDRAWN"],
  APPROVED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export function canTransitionApplication(from: ApplicationStatus, to: ApplicationStatus): boolean {
  return APPLICATION_TRANSITIONS[from].includes(to);
}

export const LEASE_TRANSITIONS: Record<LeaseStatus, LeaseStatus[]> = {
  DRAFT: ["ACTIVE", "TERMINATED"],
  ACTIVE: ["EXPIRED", "TERMINATED", "RENEWED"],
  EXPIRED: ["RENEWED"],
  TERMINATED: [],
  RENEWED: [],
};

export const MAINTENANCE_TRANSITIONS: Record<MaintenanceStatus, MaintenanceStatus[]> = {
  OPEN: ["IN_PROGRESS", "SCHEDULED", "COMPLETED", "CANCELED"],
  IN_PROGRESS: ["OPEN", "SCHEDULED", "COMPLETED", "CANCELED"],
  SCHEDULED: ["OPEN", "IN_PROGRESS", "COMPLETED", "CANCELED"],
  COMPLETED: ["OPEN", "IN_PROGRESS"], // re-open if the fix did not hold
  CANCELED: ["OPEN"],
};

export const WORK_ORDER_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  DRAFT: ["ISSUED", "CANCELED"],
  ISSUED: ["IN_PROGRESS", "COMPLETED", "CANCELED"],
  IN_PROGRESS: ["COMPLETED", "CANCELED"],
  COMPLETED: [],
  CANCELED: [],
};

/** Days before lease end at which a lease counts as "expiring soon". */
export const LEASE_EXPIRY_WINDOW_DAYS = 90;
