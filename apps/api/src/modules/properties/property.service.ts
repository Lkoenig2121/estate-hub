import { prisma, type GeocodeSource, type Prisma } from "@estatehub/database";
import type {
  MapPropertiesResponse,
  PolygonGeoJSON,
  PropertyCreateInput,
  PropertyDetail,
  PropertyImageDto,
  PropertyMapQuery,
  PropertySummary,
  PropertyUpdateInput,
  propertyListQuery,
} from "@estatehub/types";
import type { z } from "zod";
import { audit } from "../../lib/audit";
import { AppError, badRequest, conflict, notFound, validationError } from "../../lib/errors";
import { moneyOrNull } from "../../lib/money";
import { paginate, pageMeta } from "../../lib/http";
import { propertyWhere } from "../../lib/scope";
import { formatAddress, geocoder } from "../../integrations/geocoding";
import { buildStorageKey, storage } from "../../integrations/storage";
import {
  propertyDetailInclude,
  propertyListInclude,
  propertyRepository as repo,
  type Stats,
} from "./property.repository";

type Ctx = Express.AccessContext;

export type GeocodingOutcome = "PROVIDED" | "GEOCODED" | "NOT_CONFIGURED" | "NOT_FOUND" | "FAILED" | "UNCHANGED";

const EMPTY_STATS: Stats = {
  unitCount: 0,
  occupiedUnits: 0,
  vacantUnits: 0,
  occupancyRate: 0,
  monthlyRent: "0.00",
  marketRent: "0.00",
  openMaintenance: 0,
  outstandingBalance: "0.00",
};

export function imageUrl(img: { id: string; propertyId: string; url: string | null; storageKey: string | null }): string | null {
  if (img.storageKey) return `/api/properties/${img.propertyId}/images/${img.id}/file`;
  return img.url;
}

const toImage = (img: Prisma.PropertyImageGetPayload<object>): PropertyImageDto => ({
  id: img.id,
  url: imageUrl(img) ?? "",
  caption: img.caption,
  isPrimary: img.isPrimary,
});

type SummaryRow = Prisma.PropertyGetPayload<{ include: typeof propertyListInclude }>;
type DetailRow = Prisma.PropertyGetPayload<{ include: typeof propertyDetailInclude }>;

function toSummary(p: SummaryRow | DetailRow, stats: Stats): PropertySummary {
  const primary = p.images[0];
  return {
    id: p.id,
    name: p.name,
    type: p.type,
    status: p.status,
    addressLine1: p.addressLine1,
    addressLine2: p.addressLine2,
    city: p.city,
    state: p.state,
    postalCode: p.postalCode,
    country: p.country,
    currentValue: moneyOrNull(p.currentValue),
    archivedAt: p.archivedAt?.toISOString() ?? null,
    imageUrl: primary ? imageUrl(primary) : null,
    hasCoordinates: Boolean(p.location),
    stats,
    createdAt: p.createdAt.toISOString(),
  };
}

function toDetail(p: DetailRow, stats: Stats): PropertyDetail {
  return {
    ...toSummary(p, stats),
    description: p.description,
    yearBuilt: p.yearBuilt,
    totalSqft: p.totalSqft,
    lotSizeSqft: p.lotSizeSqft,
    purchasePrice: moneyOrNull(p.purchasePrice),
    purchaseDate: p.purchaseDate?.toISOString() ?? null,
    location: p.location
      ? {
          latitude: p.location.latitude.toNumber(),
          longitude: p.location.longitude.toNumber(),
          source: p.location.source,
          formattedAddress: p.location.formattedAddress,
          placeId: p.location.placeId,
          geocodedAt: p.location.geocodedAt.toISOString(),
        }
      : null,
    boundary: p.boundary
      ? {
          geojson: p.boundary.geojson as unknown as PolygonGeoJSON,
          areaSqm: p.boundary.areaSqm,
          source: p.boundary.source,
          notes: p.boundary.notes,
          drawnBy: p.boundary.drawnBy ? `${p.boundary.drawnBy.firstName} ${p.boundary.drawnBy.lastName}` : null,
          updatedAt: p.boundary.updatedAt.toISOString(),
        }
      : null,
    images: p.images.map(toImage),
    updatedAt: p.updatedAt.toISOString(),
  };
}

/**
 * Determines coordinates for a property: explicit coordinates from the client
 * (Places autocomplete or a dropped pin) win; otherwise the address is geocoded
 * server-side. Geocoding problems never block saving the property – it is
 * stored without coordinates and the UI shows a missing-coordinates state.
 */
async function resolveLocation(input: {
  latitude?: number | null;
  longitude?: number | null;
  placeId?: string | null;
  address: string;
}): Promise<{ outcome: GeocodingOutcome; location: Parameters<typeof repo.saveLocation>[2] | null }> {
  if (input.latitude != null && input.longitude != null) {
    const source: GeocodeSource = input.placeId ? "GOOGLE_PLACES" : "MANUAL";
    return {
      outcome: "PROVIDED",
      location: { latitude: input.latitude, longitude: input.longitude, source, placeId: input.placeId ?? null, formattedAddress: input.address },
    };
  }
  if (!geocoder.configured) return { outcome: "NOT_CONFIGURED", location: null };
  try {
    const result = await geocoder.geocode(input.address);
    if (!result) return { outcome: "NOT_FOUND", location: null };
    return { outcome: "GEOCODED", location: { ...result, source: "GOOGLE_GEOCODING" } };
  } catch (err) {
    if (err instanceof AppError) return { outcome: "FAILED", location: null };
    throw err;
  }
}

async function findScoped(ctx: Ctx, id: string) {
  const property = await prisma.property.findFirst({ where: { id, ...propertyWhere(ctx) }, include: propertyDetailInclude });
  if (!property) throw notFound("Property");
  return property;
}

const ADDRESS_FIELDS = ["addressLine1", "addressLine2", "city", "state", "postalCode", "country"] as const;

export const propertyService = {
  async list(ctx: Ctx, q: z.infer<typeof propertyListQuery>) {
    const where: Prisma.PropertyWhereInput = {
      ...propertyWhere(ctx),
      ...(q.includeArchived ? {} : { archivedAt: null }),
      ...(q.type ? { type: q.type } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.search
        ? {
            OR: [
              { name: { contains: q.search, mode: "insensitive" } },
              { addressLine1: { contains: q.search, mode: "insensitive" } },
              { city: { contains: q.search, mode: "insensitive" } },
              { postalCode: { startsWith: q.search } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.PropertyOrderByWithRelationInput =
      q.sort === "name" || q.sort === "city" || q.sort === "type" || q.sort === "createdAt" || q.sort === "currentValue"
        ? { [q.sort]: q.order }
        : { name: "asc" };
    const [rows, total] = await Promise.all([
      prisma.property.findMany({ where, include: propertyListInclude, orderBy, ...paginate(q.page, q.pageSize) }),
      prisma.property.count({ where }),
    ]);
    const stats = await repo.stats(ctx.organizationId, rows.map((r) => r.id));
    return { data: rows.map((r) => toSummary(r, stats.get(r.id) ?? EMPTY_STATS)), meta: pageMeta(q.page, q.pageSize, total) };
  },

  /** Lightweight list for select inputs. */
  async options(ctx: Ctx) {
    return prisma.property.findMany({
      where: { ...propertyWhere(ctx), archivedAt: null },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  },

  async get(ctx: Ctx, id: string): Promise<PropertyDetail> {
    const property = await findScoped(ctx, id);
    const stats = await repo.stats(ctx.organizationId, [id]);
    return toDetail(property, stats.get(id) ?? EMPTY_STATS);
  },

  async create(ctx: Ctx, input: PropertyCreateInput) {
    const { latitude, longitude, placeId, ...fields } = input;
    const address = formatAddress(fields);
    const { outcome, location } = await resolveLocation({ latitude, longitude, placeId, address });

    const property = await prisma.$transaction(async (tx) => {
      const created = await tx.property.create({ data: { ...fields, organizationId: ctx.organizationId } });
      if (location) await repo.saveLocation(tx, created.id, location);
      // Managers restricted to assigned properties get access to what they create.
      if (ctx.propertyIds) {
        const member = await tx.organizationMember.findUnique({
          where: { organizationId_userId: { organizationId: ctx.organizationId, userId: ctx.userId } },
        });
        if (member) await tx.propertyAssignment.create({ data: { memberId: member.id, propertyId: created.id } });
      }
      await audit(tx, ctx, {
        action: "property.created",
        entityType: "Property",
        entityId: created.id,
        summary: `Created property ${created.name}`,
        metadata: { type: created.type, geocoding: outcome },
      });
      return created;
    });
    const scoped = ctx.propertyIds ? { ...ctx, propertyIds: [...ctx.propertyIds, property.id] } : ctx;
    return { ...(await this.get(scoped, property.id)), geocoding: outcome };
  },

  async update(ctx: Ctx, id: string, input: PropertyUpdateInput) {
    const existing = await findScoped(ctx, id);
    if (existing.archivedAt) throw conflict("Archived properties cannot be edited. Restore it first.");
    const { latitude, longitude, placeId, regeocode, ...fields } = input;

    const addressChanged = ADDRESS_FIELDS.some((f) => fields[f] !== undefined && fields[f] !== existing[f]);
    let outcome: GeocodingOutcome = "UNCHANGED";
    let location: Awaited<ReturnType<typeof resolveLocation>>["location"] = null;
    if ((latitude != null && longitude != null) || addressChanged || regeocode) {
      const merged = { ...existing, ...fields } as typeof existing;
      ({ outcome, location } = await resolveLocation({ latitude, longitude, placeId, address: formatAddress(merged) }));
    }

    await prisma.$transaction(async (tx) => {
      await tx.property.update({ where: { id }, data: fields });
      if (location) await repo.saveLocation(tx, id, location);
      await audit(tx, ctx, {
        action: "property.updated",
        entityType: "Property",
        entityId: id,
        summary: `Updated property ${fields.name ?? existing.name}`,
        metadata: { fields: Object.keys(fields), geocoding: outcome },
      });
    });
    return { ...(await this.get(ctx, id)), geocoding: outcome };
  },

  async archive(ctx: Ctx, id: string) {
    const property = await findScoped(ctx, id);
    if (property.archivedAt) return this.get(ctx, id);
    const activeLeases = await prisma.lease.count({ where: { propertyId: id, status: "ACTIVE" } });
    if (activeLeases) {
      throw conflict(`This property has ${activeLeases} active lease(s). End or transfer them before archiving.`);
    }
    await prisma.$transaction(async (tx) => {
      await tx.property.update({ where: { id }, data: { archivedAt: new Date(), status: "ARCHIVED" } });
      await audit(tx, ctx, { action: "property.archived", entityType: "Property", entityId: id, summary: `Archived property ${property.name}` });
    });
    return this.get(ctx, id);
  },

  async restore(ctx: Ctx, id: string) {
    const property = await findScoped(ctx, id);
    await prisma.$transaction(async (tx) => {
      await tx.property.update({ where: { id }, data: { archivedAt: null, status: "ACTIVE" } });
      await audit(tx, ctx, { action: "property.restored", entityType: "Property", entityId: id, summary: `Restored property ${property.name}` });
    });
    return this.get(ctx, id);
  },

  async map(ctx: Ctx, q: PropertyMapQuery): Promise<MapPropertiesResponse> {
    const rows = await prisma.property.findMany({
      where: {
        ...propertyWhere(ctx),
        archivedAt: null,
        ...(q.type?.length ? { type: { in: q.type } } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(q.search
          ? {
              OR: [
                { name: { contains: q.search, mode: "insensitive" } },
                { addressLine1: { contains: q.search, mode: "insensitive" } },
                { city: { contains: q.search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: { ...propertyListInclude, boundary: { select: { id: true } } },
      orderBy: { name: "asc" },
    });

    const located = rows.filter((r) => r.location);
    let inBox: Set<string> | null = null;
    if (q.bbox) {
      const box = q.bbox.split(",").map(Number) as [number, number, number, number];
      inBox = await repo.idsWithinBbox(located.map((r) => r.id), box);
    }
    const stats = await repo.stats(ctx.organizationId, rows.map((r) => r.id));
    const occupancyOk = (id: string) => {
      const rate = stats.get(id)?.occupancyRate ?? 0;
      return (q.minOccupancy === undefined || rate >= q.minOccupancy) && (q.maxOccupancy === undefined || rate <= q.maxOccupancy);
    };

    return {
      properties: located
        .filter((r) => (!inBox || inBox.has(r.id)) && occupancyOk(r.id))
        .map((r) => {
          const s = stats.get(r.id) ?? EMPTY_STATS;
          return {
            id: r.id,
            name: r.name,
            type: r.type,
            status: r.status,
            address: formatAddress({ ...r, country: null }),
            latitude: r.location!.latitude.toNumber(),
            longitude: r.location!.longitude.toNumber(),
            imageUrl: r.images[0] ? imageUrl(r.images[0]) : null,
            unitCount: s.unitCount,
            occupancyRate: s.occupancyRate,
            monthlyIncome: s.monthlyRent,
            hasBoundary: Boolean(r.boundary),
          };
        }),
      missingCoordinates: rows
        .filter((r) => !r.location && occupancyOk(r.id))
        .map((r) => ({ id: r.id, name: r.name, address: formatAddress({ ...r, country: null }) })),
    };
  },

  async nearby(ctx: Ctx, id: string, radiusKm: number) {
    const property = await findScoped(ctx, id);
    if (!property.location) return [];
    const rows = await repo.nearby(ctx.organizationId, id, radiusKm * 1000, ctx.propertyIds);
    return rows.map((r) => ({ ...r, distanceMeters: Math.round(Number(r.distanceMeters)) }));
  },

  async saveBoundary(ctx: Ctx, id: string, geojson: PolygonGeoJSON, notes: string | null | undefined) {
    const property = await findScoped(ctx, id);
    const check = await repo.isValidPolygon(geojson);
    if (!check.valid) {
      throw validationError({ geojson: [`The outline is not a valid polygon (${check.reason}). Avoid crossing edges.`] });
    }
    await prisma.$transaction(async (tx) => {
      await repo.saveBoundary(tx, id, geojson, notes, ctx.userId);
      await audit(tx, ctx, {
        action: property.boundary ? "property.boundary_updated" : "property.boundary_created",
        entityType: "Property",
        entityId: id,
        summary: `Saved a user-drawn boundary for ${property.name} (not a verified parcel boundary)`,
        metadata: { points: geojson.coordinates[0].length - 1 },
      });
    });
    return (await this.get(ctx, id)).boundary;
  },

  async deleteBoundary(ctx: Ctx, id: string) {
    const property = await findScoped(ctx, id);
    if (!property.boundary) throw notFound("Boundary");
    await prisma.$transaction(async (tx) => {
      await tx.propertyBoundary.delete({ where: { propertyId: id } });
      await audit(tx, ctx, { action: "property.boundary_deleted", entityType: "Property", entityId: id, summary: `Removed the boundary of ${property.name}` });
    });
  },

  async addImages(ctx: Ctx, id: string, files: Express.Multer.File[], caption?: string | null) {
    const property = await findScoped(ctx, id);
    if (!files.length) throw badRequest("Attach at least one image");
    const keys: { key: string; file: Express.Multer.File }[] = [];
    for (const file of files) {
      const key = buildStorageKey(ctx.organizationId, `properties/${id}`, file.mimetype);
      await storage.put(key, file.buffer, file.mimetype);
      keys.push({ key, file });
    }
    try {
      await prisma.$transaction(async (tx) => {
        const hasPrimary = (await tx.propertyImage.count({ where: { propertyId: id, isPrimary: true } })) > 0;
        const maxSort = await tx.propertyImage.aggregate({ where: { propertyId: id }, _max: { sortOrder: true } });
        let sort = (maxSort._max.sortOrder ?? 0) + 1;
        for (const [index, { key }] of keys.entries()) {
          await tx.propertyImage.create({
            data: {
              organizationId: ctx.organizationId,
              propertyId: id,
              storageKey: key,
              caption: caption ?? null,
              isPrimary: !hasPrimary && index === 0,
              sortOrder: sort++,
            },
          });
        }
        await audit(tx, ctx, {
          action: "property.images_uploaded",
          entityType: "Property",
          entityId: id,
          summary: `Uploaded ${keys.length} photo(s) to ${property.name}`,
        });
      });
    } catch (err) {
      await Promise.all(keys.map(({ key }) => storage.delete(key).catch(() => undefined)));
      throw err;
    }
    return (await this.get(ctx, id)).images;
  },

  async setPrimaryImage(ctx: Ctx, id: string, imageId: string) {
    await findScoped(ctx, id);
    const image = await prisma.propertyImage.findFirst({ where: { id: imageId, propertyId: id } });
    if (!image) throw notFound("Image");
    await prisma.$transaction([
      prisma.propertyImage.updateMany({ where: { propertyId: id }, data: { isPrimary: false } }),
      prisma.propertyImage.update({ where: { id: imageId }, data: { isPrimary: true } }),
    ]);
    return (await this.get(ctx, id)).images;
  },

  async deleteImage(ctx: Ctx, id: string, imageId: string) {
    const property = await findScoped(ctx, id);
    const image = await prisma.propertyImage.findFirst({ where: { id: imageId, propertyId: id } });
    if (!image) throw notFound("Image");
    await prisma.$transaction(async (tx) => {
      await tx.propertyImage.delete({ where: { id: imageId } });
      if (image.isPrimary) {
        const next = await tx.propertyImage.findFirst({ where: { propertyId: id }, orderBy: { sortOrder: "asc" } });
        if (next) await tx.propertyImage.update({ where: { id: next.id }, data: { isPrimary: true } });
      }
      await audit(tx, ctx, { action: "property.image_deleted", entityType: "Property", entityId: id, summary: `Deleted a photo of ${property.name}` });
    });
    if (image.storageKey) await storage.delete(image.storageKey).catch(() => undefined);
    return (await this.get(ctx, id)).images;
  },

  async imageFile(ctx: Ctx, id: string, imageId: string) {
    await findScoped(ctx, id);
    const image = await prisma.propertyImage.findFirst({ where: { id: imageId, propertyId: id, organizationId: ctx.organizationId } });
    if (!image?.storageKey) throw notFound("Image");
    return { ...(await storage.get(image.storageKey)), storageKey: image.storageKey };
  },
};
