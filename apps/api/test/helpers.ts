import request from "supertest";
import { prisma, type MemberRole } from "@estatehub/database";
import { createApp } from "../src/app";
import { hashPassword } from "../src/lib/security";

export const app = createApp();
export const PASSWORD = "Password1234";

/** Empties every table. TRUNCATE does not fire the AuditLog row triggers. */
export async function resetDatabase() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'spatial_ref_sys')`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
}

export async function registerOwner(email: string, organizationName: string) {
  const res = await request(app)
    .post("/api/auth/register")
    .send({ firstName: "Test", lastName: "Owner", email, password: PASSWORD, organizationName })
    .expect(201);
  return { token: res.body.data.token as string, organizationId: res.body.data.organization.id as string, userId: res.body.data.user.id as string };
}

/** Creates a user with a membership directly, then signs in through the API. */
export async function addMember(organizationId: string, email: string, role: MemberRole, opts: { propertyIds?: string[]; tenantId?: string } = {}) {
  const user = await prisma.user.create({
    data: { email, firstName: role, lastName: "User", passwordHash: await hashPassword(PASSWORD) },
  });
  const member = await prisma.organizationMember.create({
    data: { organizationId, userId: user.id, role, propertyScope: opts.propertyIds ? "ASSIGNED" : "ALL" },
  });
  if (opts.propertyIds) {
    await prisma.propertyAssignment.createMany({ data: opts.propertyIds.map((propertyId) => ({ memberId: member.id, propertyId })) });
  }
  if (opts.tenantId) await prisma.tenant.update({ where: { id: opts.tenantId }, data: { userId: user.id } });
  return login(email);
}

export async function login(email: string) {
  const res = await request(app).post("/api/auth/login").send({ email, password: PASSWORD }).expect(200);
  return res.body.data.token as string;
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function createProperty(token: string, name = "Test Property") {
  const res = await request(app)
    .post("/api/properties")
    .set(auth(token))
    .send({ name, type: "MULTI_FAMILY", addressLine1: "100 Main St", city: "Austin", state: "TX", postalCode: "78701", latitude: 30.27, longitude: -97.74 })
    .expect(201);
  return res.body.data as { id: string; geocoding: string };
}

export async function createUnit(token: string, propertyId: string, unitNumber = "101", marketRent = "1500") {
  const res = await request(app).post("/api/units").set(auth(token)).send({ propertyId, unitNumber, marketRent, bedrooms: 2, bathrooms: 1 }).expect(201);
  return res.body.data as { id: string };
}

export async function createTenant(token: string, email: string) {
  const res = await request(app).post("/api/tenants").set(auth(token)).send({ firstName: "Tess", lastName: "Tenant", email }).expect(201);
  return res.body.data as { id: string };
}
