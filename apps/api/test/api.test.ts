import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@estatehub/database";
import {
  addMember,
  app,
  auth,
  createProperty,
  createTenant,
  createUnit,
  login,
  registerOwner,
  resetDatabase,
} from "./helpers";

let ownerA: { token: string; organizationId: string; userId: string };
let ownerB: { token: string; organizationId: string; userId: string };
let propertyA1: string;
let propertyA2: string;

beforeAll(async () => {
  await resetDatabase();
  ownerA = await registerOwner("owner-a@test.dev", "Org A");
  ownerB = await registerOwner("owner-b@test.dev", "Org B");
  propertyA1 = (await createProperty(ownerA.token, "A One")).id;
  propertyA2 = (await createProperty(ownerA.token, "A Two")).id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("authentication", () => {
  it("rejects requests without a session", async () => {
    const res = await request(app).get("/api/properties").expect(401);
    expect(res.body).toMatchObject({ success: false, error: { code: "UNAUTHENTICATED" } });
  });

  it("returns the session with role and permissions", async () => {
    const res = await request(app).get("/api/auth/me").set(auth(ownerA.token)).expect(200);
    expect(res.body.data.role).toBe("OWNER");
    expect(res.body.data.organization.name).toBe("Org A");
    expect(res.body.data.permissions).toContain("member:manage");
  });

  it("rejects wrong passwords and duplicate registrations", async () => {
    await request(app).post("/api/auth/login").send({ email: "owner-a@test.dev", password: "WrongPass123" }).expect(401);
    await request(app)
      .post("/api/auth/register")
      .send({ firstName: "X", lastName: "Y", email: "owner-a@test.dev", password: "Password1234", organizationName: "Dup" })
      .expect(409);
  });

  it("sets an httpOnly session cookie on login", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "owner-b@test.dev", password: "Password1234" }).expect(200);
    const cookie = String(res.headers["set-cookie"]);
    expect(cookie).toContain("eh_session=");
    expect(cookie).toContain("HttpOnly");
  });

  it("revokes the server-side session on logout", async () => {
    const token = await login("owner-b@test.dev");
    await request(app).post("/api/auth/logout").set(auth(token)).expect(200);
    await request(app).get("/api/auth/me").set(auth(token)).expect(401);
  });

  it("returns field-level validation errors", async () => {
    const res = await request(app).post("/api/properties").set(auth(ownerA.token)).send({ name: "" }).expect(422);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.details)).toEqual(expect.arrayContaining(["name", "type", "city"]));
  });
});

describe("organization isolation", () => {
  it("never lists another organization's properties", async () => {
    const res = await request(app).get("/api/properties").set(auth(ownerB.token)).expect(200);
    expect(res.body.data).toHaveLength(0);
  });

  it("returns 404 for another organization's records, for reads and writes", async () => {
    await request(app).get(`/api/properties/${propertyA1}`).set(auth(ownerB.token)).expect(404);
    await request(app).patch(`/api/properties/${propertyA1}`).set(auth(ownerB.token)).send({ name: "Hacked" }).expect(404);
    await request(app).post("/api/units").set(auth(ownerB.token)).send({ propertyId: propertyA1, unitNumber: "X", marketRent: "1" }).expect(404);
    const p = await prisma.property.findUniqueOrThrow({ where: { id: propertyA1 } });
    expect(p.name).toBe("A One");
  });

  it("does not let a user switch into an organization they do not belong to", async () => {
    await request(app).post("/api/auth/switch-organization").set(auth(ownerB.token)).send({ organizationId: ownerA.organizationId }).expect(403);
  });
});

describe("role and property-scope enforcement", () => {
  it("limits a property-scoped manager to assigned properties, even with explicit filters", async () => {
    await createUnit(ownerA.token, propertyA2, "B-1");
    const token = await addMember(ownerA.organizationId, "scoped@test.dev", "MANAGER", { propertyIds: [propertyA1] });
    const list = await request(app).get("/api/properties").set(auth(token)).expect(200);
    expect(list.body.data.map((p: { id: string }) => p.id)).toEqual([propertyA1]);
    await request(app).get(`/api/properties/${propertyA2}`).set(auth(token)).expect(404);
    const units = await request(app).get(`/api/units?propertyId=${propertyA2}`).set(auth(token)).expect(200);
    expect(units.body.data).toHaveLength(0);
  });

  it("forbids managers from administrative endpoints", async () => {
    const token = await addMember(ownerA.organizationId, "manager@test.dev", "MANAGER");
    await request(app).get("/api/audit-logs").set(auth(token)).expect(403);
    await request(app).post("/api/organizations/current/invitations").set(auth(token)).send({ email: "x@test.dev", role: "OWNER" }).expect(403);
  });

  it("keeps tenants out of staff APIs and inside their own portal data", async () => {
    const tenant = await createTenant(ownerA.token, "portal-tenant@test.dev");
    const token = await addMember(ownerA.organizationId, "portal-tenant@test.dev", "TENANT", { tenantId: tenant.id });
    await request(app).get("/api/properties").set(auth(token)).expect(403);
    await request(app).get("/api/tenants").set(auth(token)).expect(403);
    const dash = await request(app).get("/api/portal/dashboard").set(auth(token)).expect(200);
    expect(dash.body.data.tenant.id).toBe(tenant.id);
    // Staff cannot use the portal endpoints.
    await request(app).get("/api/portal/dashboard").set(auth(ownerA.token)).expect(403);
  });
});

describe("leases and payments", () => {
  let unitId: string;
  let tenantId: string;
  let leaseId: string;

  it("creates an active lease, occupies the unit and blocks a second active lease", async () => {
    unitId = (await createUnit(ownerA.token, propertyA1, "101", "1500")).id;
    tenantId = (await createTenant(ownerA.token, "lessee@test.dev")).id;
    const body = { unitId, tenantIds: [tenantId], startDate: "2026-01-01", endDate: "2026-12-31", monthlyRent: "1500", securityDeposit: "1500" };
    const res = await request(app).post("/api/leases").set(auth(ownerA.token)).send(body).expect(201);
    leaseId = res.body.data.id;
    const unit = await request(app).get(`/api/units/${unitId}`).set(auth(ownerA.token)).expect(200);
    expect(unit.body.data.status).toBe("OCCUPIED");
    await request(app).post("/api/leases").set(auth(ownerA.token)).send(body).expect(409);
  });

  it("generates one rent invoice per lease per month (idempotent)", async () => {
    const first = await request(app).post("/api/invoices/generate").set(auth(ownerA.token)).send({ period: "2026-03-01" }).expect(200);
    expect(first.body.data.created).toBe(1);
    const second = await request(app).post("/api/invoices/generate").set(auth(ownerA.token)).send({ period: "2026-03-01" }).expect(200);
    expect(second.body.data.created).toBe(0);
  });

  it("applies manual payments with exact decimals and refuses overpayment", async () => {
    const list = await request(app).get(`/api/invoices?leaseId=${leaseId}`).set(auth(ownerA.token)).expect(200);
    const invoiceId = list.body.data[0].id;
    await request(app).post("/api/payments").set(auth(ownerA.token)).send({ invoiceId, amount: "1500.01", method: "CHECK", paidAt: "2026-03-02" }).expect(400);
    await request(app).post("/api/payments").set(auth(ownerA.token)).send({ invoiceId, amount: "500.10", method: "CHECK", paidAt: "2026-03-02" }).expect(201);
    let inv = await request(app).get(`/api/invoices/${invoiceId}`).set(auth(ownerA.token)).expect(200);
    expect(inv.body.data.balance).toBe("999.90");
    await request(app).post("/api/payments").set(auth(ownerA.token)).send({ invoiceId, amount: "999.90", method: "BANK_TRANSFER", paidAt: "2026-03-03" }).expect(201);
    inv = await request(app).get(`/api/invoices/${invoiceId}`).set(auth(ownerA.token)).expect(200);
    expect(inv.body.data).toMatchObject({ status: "PAID", balance: "0.00", amountPaid: "1500.00" });
  });

  it("reports Stripe as not configured instead of pretending to charge", async () => {
    const list = await request(app).get(`/api/invoices?leaseId=${leaseId}`).set(auth(ownerA.token)).expect(200);
    const res = await request(app).post("/api/payments/checkout").set(auth(ownerA.token)).send({ invoiceId: list.body.data[0].id }).expect(503);
    expect(res.body.error.code).toBe("INTEGRATION_NOT_CONFIGURED");
  });

  it("renews a lease into a new active lease starting the next day", async () => {
    const res = await request(app).post(`/api/leases/${leaseId}/renew`).set(auth(ownerA.token)).send({ endDate: "2027-12-31", monthlyRent: "1550" }).expect(201);
    expect(res.body.data).toMatchObject({ status: "ACTIVE", startDate: "2027-01-01", monthlyRent: "1550.00", renewedFromId: leaseId });
    const old = await request(app).get(`/api/leases/${leaseId}`).set(auth(ownerA.token)).expect(200);
    expect(old.body.data.status).toBe("RENEWED");
  });

  it("frees the unit when a lease is terminated", async () => {
    const lease = await prisma.lease.findFirstOrThrow({ where: { unitId, status: "ACTIVE" } });
    await request(app).post(`/api/leases/${lease.id}/terminate`).set(auth(ownerA.token)).send({ terminatedAt: "2027-02-15" }).expect(200);
    const unit = await request(app).get(`/api/units/${unitId}`).set(auth(ownerA.token)).expect(200);
    expect(unit.body.data.status).toBe("VACANT");
  });
});

describe("geography (PostGIS)", () => {
  it("stores the property point and filters the map by bounding box", async () => {
    const inside = await request(app).get("/api/properties/map?bbox=30.2,-97.8,30.3,-97.7").set(auth(ownerA.token)).expect(200);
    expect(inside.body.data.properties.length).toBeGreaterThan(0);
    const outside = await request(app).get("/api/properties/map?bbox=40,-80,41,-79").set(auth(ownerA.token)).expect(200);
    expect(outside.body.data.properties).toHaveLength(0);
  });

  it("saves a valid boundary with a computed area and rejects self-intersecting outlines", async () => {
    const ok = await request(app)
      .put(`/api/properties/${propertyA1}/boundary`)
      .set(auth(ownerA.token))
      .send({ geojson: { type: "Polygon", coordinates: [[[-97.741, 30.269], [-97.739, 30.269], [-97.739, 30.271], [-97.741, 30.271], [-97.741, 30.269]]] } })
      .expect(200);
    expect(ok.body.data.areaSqm).toBeGreaterThan(40_000);
    const bowtie = await request(app)
      .put(`/api/properties/${propertyA1}/boundary`)
      .set(auth(ownerA.token))
      .send({ geojson: { type: "Polygon", coordinates: [[[-97.741, 30.269], [-97.739, 30.271], [-97.739, 30.269], [-97.741, 30.271], [-97.741, 30.269]]] } })
      .expect(422);
    expect(bowtie.body.error.details.geojson[0]).toMatch(/not a valid polygon/);
  });
});

describe("audit log", () => {
  it("records important actions", async () => {
    const res = await request(app).get("/api/audit-logs?pageSize=200").set(auth(ownerA.token)).expect(200);
    const actions = res.body.data.map((a: { action: string }) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["organization.created", "property.created", "lease.created", "payment.recorded"]));
  });

  it("is append-only at the database level", async () => {
    const row = await prisma.auditLog.findFirstOrThrow({ where: { organizationId: ownerA.organizationId } });
    await expect(prisma.auditLog.update({ where: { id: row.id }, data: { summary: "tampered" } })).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
  });
});
