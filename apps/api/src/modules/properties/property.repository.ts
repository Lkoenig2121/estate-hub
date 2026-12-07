import { Prisma, prisma, type GeocodeSource, type TransactionClient } from "@estatehub/database";
import type { PolygonGeoJSON } from "@estatehub/types";
import { dec, money, percent } from "../../lib/money";

type Db = TransactionClient | typeof prisma;

export const propertyDetailInclude = {
  location: true,
  boundary: { include: { drawnBy: { select: { firstName: true, lastName: true } } } },
  images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }] },
} satisfies Prisma.PropertyInclude;

export const propertyListInclude = {
  location: { select: { latitude: true, longitude: true } },
  images: { where: { isPrimary: true }, take: 1 },
} satisfies Prisma.PropertyInclude;

export interface Stats {
  unitCount: number;
  occupiedUnits: number;
  vacantUnits: number;
  occupancyRate: number;
  monthlyRent: string;
  marketRent: string;
  openMaintenance: number;
  outstandingBalance: string;
}

const OCCUPIED = new Set(["OCCUPIED", "NOTICE_GIVEN"]);
const OPEN_MAINTENANCE = ["OPEN", "IN_PROGRESS", "SCHEDULED"] as const;
const UNPAID = ["OPEN", "PARTIALLY_PAID", "OVERDUE"] as const;

export const propertyRepository = {
  /** Aggregated unit/lease/maintenance/receivable stats for many properties in 4 queries. */
  async stats(organizationId: string, propertyIds: string[]): Promise<Map<string, Stats>> {
    const result = new Map<string, Stats>();
    if (!propertyIds.length) return result;
    const scope = { organizationId, propertyId: { in: propertyIds } };

    const [units, leases, maintenance, invoices] = await Promise.all([
      prisma.unit.groupBy({
        by: ["propertyId", "status"],
        where: { ...scope, archivedAt: null },
        _count: { _all: true },
        _sum: { marketRent: true },
      }),
      prisma.lease.groupBy({ by: ["propertyId"], where: { ...scope, status: "ACTIVE" }, _sum: { monthlyRent: true } }),
      prisma.maintenanceRequest.groupBy({
        by: ["propertyId"],
        where: { ...scope, status: { in: [...OPEN_MAINTENANCE] } },
        _count: { _all: true },
      }),
      prisma.invoice.groupBy({
        by: ["propertyId"],
        where: { ...scope, status: { in: [...UNPAID] } },
        _sum: { amount: true, amountPaid: true },
      }),
    ]);

    for (const id of propertyIds) {
      const rows = units.filter((u) => u.propertyId === id);
      const unitCount = rows.reduce((n, r) => n + r._count._all, 0);
      const occupiedUnits = rows.filter((r) => OCCUPIED.has(r.status)).reduce((n, r) => n + r._count._all, 0);
      const vacantUnits = rows.filter((r) => r.status === "VACANT").reduce((n, r) => n + r._count._all, 0);
      const marketRent = rows.reduce((acc, r) => acc.plus(dec(r._sum.marketRent)), dec(0));
      const inv = invoices.find((i) => i.propertyId === id);
      result.set(id, {
        unitCount,
        occupiedUnits,
        vacantUnits,
        occupancyRate: percent(occupiedUnits, unitCount),
        monthlyRent: money(leases.find((l) => l.propertyId === id)?._sum.monthlyRent),
        marketRent: money(marketRent),
        openMaintenance: maintenance.find((m) => m.propertyId === id)?._count._all ?? 0,
        outstandingBalance: money(dec(inv?._sum.amount).minus(dec(inv?._sum.amountPaid))),
      });
    }
    return result;
  },

  /** Upserts the location row and keeps the PostGIS point in sync. */
  async saveLocation(
    db: Db,
    propertyId: string,
    loc: { latitude: number; longitude: number; source: GeocodeSource; formattedAddress?: string | null; placeId?: string | null },
  ) {
    const data = {
      latitude: new Prisma.Decimal(loc.latitude.toFixed(6)),
      longitude: new Prisma.Decimal(loc.longitude.toFixed(6)),
      source: loc.source,
      formattedAddress: loc.formattedAddress ?? null,
      placeId: loc.placeId ?? null,
      geocodedAt: new Date(),
    };
    await db.propertyLocation.upsert({ where: { propertyId }, create: { propertyId, ...data }, update: data });
    await db.$executeRaw`
      UPDATE "PropertyLocation"
      SET "point" = ST_SetSRID(ST_MakePoint(${loc.longitude}, ${loc.latitude}), 4326)::geography
      WHERE "propertyId" = ${propertyId}`;
  },

  async isValidPolygon(geojson: PolygonGeoJSON): Promise<{ valid: boolean; reason: string | null }> {
    const rows = await prisma.$queryRaw<{ valid: boolean; reason: string | null }[]>`
      SELECT ST_IsValid(g) AS valid, CASE WHEN ST_IsValid(g) THEN NULL ELSE ST_IsValidReason(g) END AS reason
      FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geojson)}), 4326) AS g) s`;
    return rows[0] ?? { valid: false, reason: "Unknown geometry error" };
  },

  /** Stores the polygon as GeoJSON + PostGIS geometry and computes its geodesic area. */
  async saveBoundary(db: Db, propertyId: string, geojson: PolygonGeoJSON, notes: string | null | undefined, userId: string) {
    const json = JSON.stringify(geojson);
    await db.propertyBoundary.upsert({
      where: { propertyId },
      create: { propertyId, geojson, notes: notes ?? null, drawnById: userId, source: "USER_DRAWN" },
      update: { geojson, notes: notes ?? null, drawnById: userId, source: "USER_DRAWN" },
    });
    await db.$executeRaw`
      UPDATE "PropertyBoundary"
      SET "geometry" = ST_SetSRID(ST_GeomFromGeoJSON(${json}), 4326),
          "areaSqm" = ST_Area(ST_SetSRID(ST_GeomFromGeoJSON(${json}), 4326)::geography)
      WHERE "propertyId" = ${propertyId}`;
  },

  /** Property ids (from `candidateIds`) whose point falls inside the bounding box. */
  async idsWithinBbox(candidateIds: string[], bbox: [number, number, number, number]): Promise<Set<string>> {
    if (!candidateIds.length) return new Set();
    const [south, west, north, east] = bbox;
    const rows = await prisma.$queryRaw<{ propertyId: string }[]>`
      SELECT "propertyId" FROM "PropertyLocation"
      WHERE "propertyId" = ANY(${candidateIds}::text[])
        AND ST_Intersects("point", ST_MakeEnvelope(${west}, ${south}, ${east}, ${north}, 4326)::geography)`;
    return new Set(rows.map((r) => r.propertyId));
  },

  /** Other properties of the organization within `radiusMeters` (PostGIS ST_DWithin on geography). */
  async nearby(organizationId: string, propertyId: string, radiusMeters: number, allowedIds: string[] | null) {
    return prisma.$queryRaw<{ id: string; name: string; distanceMeters: number }[]>`
      SELECT p.id, p.name, ST_Distance(l.point, origin.point) AS "distanceMeters"
      FROM "Property" p
      JOIN "PropertyLocation" l ON l."propertyId" = p.id
      CROSS JOIN (SELECT point FROM "PropertyLocation" WHERE "propertyId" = ${propertyId}) origin
      WHERE p."organizationId" = ${organizationId}
        AND p.id <> ${propertyId}
        AND p."archivedAt" IS NULL
        AND (${allowedIds === null} OR p.id = ANY(${allowedIds ?? []}::text[]))
        AND ST_DWithin(l.point, origin.point, ${radiusMeters})
      ORDER BY "distanceMeters" ASC
      LIMIT 20`;
  },
};
