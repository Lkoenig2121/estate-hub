import { describe, expect, it } from "vitest";
import {
  APPLICATION_TRANSITIONS,
  ROLE_PERMISSIONS,
  canTransitionApplication,
  hasPermission,
  leaseCreateSchema,
  money,
  polygonSchema,
  propertyCreateSchema,
} from "@estatehub/types";
import { deriveInvoiceStatus } from "../src/modules/finance/invoice-status";
import { byProperty, propertyWhere } from "../src/lib/scope";
import { percent } from "../src/lib/money";

const today = new Date("2026-12-15T00:00:00Z");
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("deriveInvoiceStatus", () => {
  it("is PAID when the full amount is paid, even if past due", () => {
    expect(deriveInvoiceStatus({ current: "OVERDUE", amount: "1500.00", amountPaid: "1500.00", dueDate: d("2026-12-01"), today })).toBe("PAID");
  });
  it("is OVERDUE when unpaid after the due date", () => {
    expect(deriveInvoiceStatus({ current: "OPEN", amount: "1500", amountPaid: "0", dueDate: d("2026-12-01"), today })).toBe("OVERDUE");
  });
  it("is PARTIALLY_PAID before the due date with a partial payment", () => {
    expect(deriveInvoiceStatus({ current: "OPEN", amount: "1500", amountPaid: "500", dueDate: d("2026-12-20"), today })).toBe("PARTIALLY_PAID");
  });
  it("stays OPEN when due today and unpaid", () => {
    expect(deriveInvoiceStatus({ current: "OPEN", amount: "1500", amountPaid: "0", dueDate: d("2026-12-15"), today })).toBe("OPEN");
  });
  it("never changes VOID or DRAFT invoices", () => {
    expect(deriveInvoiceStatus({ current: "VOID", amount: "10", amountPaid: "10", dueDate: d("2026-01-01"), today })).toBe("VOID");
    expect(deriveInvoiceStatus({ current: "DRAFT", amount: "10", amountPaid: "0", dueDate: d("2026-01-01"), today })).toBe("DRAFT");
  });
  it("uses exact decimal arithmetic (no float rounding)", () => {
    expect(deriveInvoiceStatus({ current: "OPEN", amount: "0.30", amountPaid: "0.30", dueDate: d("2026-12-20"), today })).toBe("PAID");
  });
});

describe("permissions", () => {
  it("tenants can only use the portal", () => {
    expect(ROLE_PERMISSIONS.TENANT).toEqual(["portal:access"]);
    expect(hasPermission("TENANT", "property:read")).toBe(false);
  });
  it("managers run operations but cannot manage members, billing or audit", () => {
    expect(hasPermission("MANAGER", "finance:write")).toBe(true);
    expect(hasPermission("MANAGER", "member:manage")).toBe(false);
    expect(hasPermission("MANAGER", "audit:read")).toBe(false);
    expect(hasPermission("MANAGER", "billing:manage")).toBe(false);
  });
  it("owners and super admins can administer the organization", () => {
    for (const role of ["OWNER", "SUPER_ADMIN"] as const) {
      expect(hasPermission(role, "member:manage")).toBe(true);
      expect(hasPermission(role, "audit:read")).toBe(true);
    }
    expect(hasPermission("SUPER_ADMIN", "portal:access")).toBe(false);
  });
  it("denies everything without a role", () => {
    expect(hasPermission(null, "dashboard:view")).toBe(false);
  });
});

describe("application workflow", () => {
  it("allows review and decision transitions", () => {
    expect(canTransitionApplication("SUBMITTED", "UNDER_REVIEW")).toBe(true);
    expect(canTransitionApplication("UNDER_REVIEW", "APPROVED")).toBe(true);
  });
  it("makes decisions final", () => {
    expect(APPLICATION_TRANSITIONS.APPROVED).toEqual([]);
    expect(canTransitionApplication("REJECTED", "APPROVED")).toBe(false);
    expect(canTransitionApplication("DRAFT", "APPROVED")).toBe(false);
  });
});

describe("validation schemas", () => {
  it("normalizes money and rejects more than 2 decimals or negatives", () => {
    expect(money.parse(1450)).toBe("1450.00");
    expect(money.parse("99.5")).toBe("99.5");
    expect(money.safeParse("10.999").success).toBe(false);
    expect(money.safeParse("-5").success).toBe(false);
  });
  it("requires closed polygon rings", () => {
    const open = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] };
    const closed = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] };
    expect(polygonSchema.safeParse(open).success).toBe(false);
    expect(polygonSchema.safeParse(closed).success).toBe(true);
  });
  it("rejects leases that end before they start", () => {
    const r = leaseCreateSchema.safeParse({ unitId: "u", tenantIds: ["t"], startDate: "2026-12-01", endDate: "2026-11-01", monthlyRent: "1000" });
    expect(r.success).toBe(false);
  });
  it("turns empty optional strings into null and rejects ARCHIVED on create", () => {
    const base = { name: "A", type: "COMMERCIAL", addressLine1: "1 Main", city: "Austin", state: "TX", postalCode: "78701" };
    expect(propertyCreateSchema.parse({ ...base, description: "" }).description).toBeNull();
    expect(propertyCreateSchema.safeParse({ ...base, status: "ARCHIVED" }).success).toBe(false);
  });
});

describe("scope helpers", () => {
  it("keep the property restriction even when a caller adds its own filter", () => {
    const ctx = { organizationId: "org1", propertyIds: ["p1"] };
    expect({ ...byProperty(ctx), propertyId: "p2" }).toEqual({ organizationId: "org1", AND: [{ propertyId: { in: ["p1"] } }], propertyId: "p2" });
    expect({ id: "p2", ...propertyWhere(ctx) }).toEqual({ id: "p2", organizationId: "org1", AND: [{ id: { in: ["p1"] } }] });
  });
  it("percent handles empty denominators", () => {
    expect(percent(5, 0)).toBe(0);
    expect(percent(43, 45)).toBe(95.6);
  });
});
