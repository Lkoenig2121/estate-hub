import type { Role } from "./enums";

/**
 * Permission matrix. The API enforces these with `requirePermission()`;
 * the web app uses the same matrix only to hide controls a user cannot use.
 */
export const PERMISSIONS = [
  "dashboard:view",
  "property:read",
  "property:write",
  "property:archive",
  "property:boundary",
  "unit:read",
  "unit:write",
  "tenant:read",
  "tenant:write",
  "tenant:invite",
  "application:read",
  "application:review",
  "lease:read",
  "lease:write",
  "finance:read",
  "finance:write",
  "maintenance:read",
  "maintenance:write",
  "vendor:write",
  "document:read",
  "document:write",
  "document:delete",
  "analytics:read",
  "org:manage",
  "member:read",
  "member:manage",
  "audit:read",
  "billing:manage",
  "portal:access",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const STAFF_COMMON: Permission[] = [
  "dashboard:view",
  "property:read",
  "property:write",
  "property:boundary",
  "unit:read",
  "unit:write",
  "tenant:read",
  "tenant:write",
  "tenant:invite",
  "application:read",
  "application:review",
  "lease:read",
  "lease:write",
  "finance:read",
  "finance:write",
  "maintenance:read",
  "maintenance:write",
  "vendor:write",
  "document:read",
  "document:write",
  "analytics:read",
  "member:read",
];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  SUPER_ADMIN: PERMISSIONS.filter((p) => p !== "portal:access"),
  OWNER: [
    ...STAFF_COMMON,
    "property:archive",
    "document:delete",
    "org:manage",
    "member:manage",
    "audit:read",
    "billing:manage",
  ],
  MANAGER: [...STAFF_COMMON, "property:archive", "document:delete"],
  TENANT: ["portal:access"],
};

export function hasPermission(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  SUPER_ADMIN: "Platform operator. Can access every organization for support and administration.",
  OWNER:
    "Full control of the organization: properties, finances, members, roles, billing and audit logs.",
  MANAGER:
    "Runs day-to-day operations: properties, units, tenants, leases, rent, maintenance and documents. Cannot manage members or billing.",
  TENANT: "Tenant portal only: own lease, invoices and payments, maintenance requests and shared documents.",
};

/** Roles that a given role is allowed to assign when inviting or editing members. */
export function assignableRoles(role: Role): Role[] {
  if (role === "SUPER_ADMIN" || role === "OWNER") return ["OWNER", "MANAGER", "TENANT"];
  if (role === "MANAGER") return ["TENANT"];
  return [];
}
