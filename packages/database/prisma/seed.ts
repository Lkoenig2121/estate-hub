 
// EstateHub demo data. Run with `pnpm db:seed` (or automatically by `pnpm dev`
// with --if-empty). All demo accounts use the password: EstateHub123!
import bcrypt from "bcryptjs";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Prisma,
  prisma,
  type DocumentCategory,
  type ExpenseCategory,
  type InvoiceStatus,
  type MaintenanceCategory,
  type MaintenancePriority,
  type MaintenanceStatus,
  type PropertyType,
} from "../src/index";

const DEMO_PASSWORD = "EstateHub123!";
const D = (v: number | string) => new Prisma.Decimal(v);

// ───────────── deterministic randomness so every seed looks the same ─────────────
let rngState = 20261207;
const rand = () => {
  rngState = (rngState * 1664525 + 1013904223) % 4294967296;
  return rngState / 4294967296;
};
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
const between = (min: number, max: number) => Math.floor(min + rand() * (max - min + 1));

// ───────────── dates ─────────────
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
const now = new Date();
const today = utc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
const monthStart = (offset: number) => utc(now.getUTCFullYear(), now.getUTCMonth() + offset, 1);
const monthEnd = (start: Date) => utc(start.getUTCFullYear(), start.getUTCMonth() + 1, 0);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
const addMonths = (d: Date, n: number) => utc(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate());
const daysAgo = (n: number) => addDays(today, -n);
const ym = (d: Date) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

// ───────────── storage (local driver only) ─────────────
function repoRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    if (existsSync(resolve(dir, "pnpm-workspace.yaml"))) return dir;
    dir = dirname(dir);
  }
  return process.cwd();
}
const storageDir = (() => {
  const configured = process.env.STORAGE_LOCAL_DIR || "./storage";
  return isAbsolute(configured) ? configured : resolve(repoRoot(), configured);
})();
const canWriteFiles = (process.env.STORAGE_DRIVER ?? "local") === "local";

/** Minimal single-page PDF containing a few lines of text. */
function makePdf(title: string, lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const text = [`BT /F1 18 Tf 72 740 Td (${esc(title)}) Tj ET`]
    .concat(lines.map((l, i) => `BT /F1 11 Tf 72 ${700 - i * 18} Td (${esc(l)}) Tj ET`))
    .join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(body));
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body);
}

let docCounter = 0;
function writeDocument(orgId: string, title: string, lines: string[]) {
  const key = `org/${orgId}/documents/seed/${String(++docCounter).padStart(4, "0")}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`;
  const buf = makePdf(title, lines);
  if (canWriteFiles) {
    const path = resolve(storageDir, key);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, buf);
  }
  return { key, size: buf.length };
}

// ───────────── reference data ─────────────
const IMG = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=70`;

interface PropertySeed {
  name: string;
  type: PropertyType;
  address: [string, string, string, string]; // line1, city, state, zip
  coords: [number, number] | null;
  units: { prefix: string; count: number; beds: [number, number]; baths: number; sqft: [number, number]; rent: [number, number] };
  yearBuilt: number;
  purchase: [number, string]; // price, date
  value: number;
  image: string;
  boundary?: boolean;
  description: string;
}

const AUSTIN: PropertySeed[] = [
  {
    name: "Riverside Commons", type: "MULTI_FAMILY", address: ["1800 E Riverside Dr", "Austin", "TX", "78741"], coords: [30.239403, -97.726812],
    units: { prefix: "", count: 12, beds: [1, 2], baths: 1, sqft: [650, 980], rent: [1350, 1750] }, yearBuilt: 1998,
    purchase: [2_350_000, "2019-04-15"], value: 3_150_000, image: IMG("photo-1545324418-cc1a3fa10c00"), boundary: true,
    description: "Twelve-unit garden-style community near Lady Bird Lake with covered parking and on-site laundry.",
  },
  {
    name: "Mueller Townhomes", type: "MULTI_FAMILY", address: ["4600 Mueller Blvd", "Austin", "TX", "78723"], coords: [30.298412, -97.704611],
    units: { prefix: "TH-", count: 8, beds: [2, 3], baths: 2.5, sqft: [1250, 1650], rent: [2350, 2850] }, yearBuilt: 2014,
    purchase: [3_900_000, "2020-08-01"], value: 4_600_000, image: IMG("photo-1560518883-ce09059eeffa"), boundary: true,
    description: "Modern townhomes in the Mueller development, steps from the park and Thinkery.",
  },
  {
    name: "Hyde Park Bungalow", type: "SINGLE_FAMILY", address: ["4205 Avenue F", "Austin", "TX", "78751"], coords: [30.304921, -97.729612],
    units: { prefix: "", count: 1, beds: [3, 3], baths: 2, sqft: [1480, 1480], rent: [2950, 2950] }, yearBuilt: 1936,
    purchase: [610_000, "2018-02-20"], value: 845_000, image: IMG("photo-1568605114967-8130f3a36994"),
    description: "Restored 1930s craftsman bungalow with a detached studio.",
  },
  {
    name: "Barton Hills Duplex", type: "MULTI_FAMILY", address: ["2104 Barton Hills Dr", "Austin", "TX", "78704"], coords: [30.255412, -97.778093],
    units: { prefix: "", count: 2, beds: [2, 2], baths: 1.5, sqft: [1050, 1100], rent: [2100, 2250] }, yearBuilt: 1972,
    purchase: [720_000, "2021-06-10"], value: 890_000, image: IMG("photo-1580587771525-78b9dba3b914"),
    description: "Side-by-side duplex a short walk from the Barton Creek Greenbelt.",
  },
  {
    name: "South Congress Retail Center", type: "COMMERCIAL", address: ["1500 S Congress Ave", "Austin", "TX", "78704"], coords: [30.249621, -97.749712],
    units: { prefix: "Suite ", count: 4, beds: [0, 0], baths: 1, sqft: [1400, 2600], rent: [5200, 8400] }, yearBuilt: 1985,
    purchase: [4_100_000, "2017-11-30"], value: 5_400_000, image: IMG("photo-1486406146926-c627a92ad1ab"), boundary: true,
    description: "Street-front retail on SoCo with four tenant suites and rear surface parking.",
  },
  {
    name: "Domain Office Plaza", type: "COMMERCIAL", address: ["11501 Alterra Pkwy", "Austin", "TX", "78758"], coords: [30.401612, -97.724418],
    units: { prefix: "Suite ", count: 6, beds: [0, 0], baths: 2, sqft: [2200, 4800], rent: [7800, 14500] }, yearBuilt: 2008,
    purchase: [8_200_000, "2022-01-14"], value: 8_750_000, image: IMG("photo-1497366216548-37526070297c"),
    description: "Class B office building near The Domain with flexible suite sizes.",
  },
  {
    name: "Burleson Road Flex Warehouse", type: "INDUSTRIAL", address: ["4800 Burleson Rd", "Austin", "TX", "78744"], coords: [30.210512, -97.715521],
    units: { prefix: "Bay ", count: 3, beds: [0, 0], baths: 1, sqft: [6000, 9500], rent: [6800, 9900] }, yearBuilt: 2001,
    purchase: [3_300_000, "2020-03-03"], value: 4_050_000, image: IMG("photo-1586528116311-ad8dd3c8310d"),
    description: "Light-industrial flex space with grade-level and dock-high doors near the airport.",
  },
  {
    name: "Cedar Park Family Home", type: "SINGLE_FAMILY", address: ["1203 Cypress Creek Rd", "Cedar Park", "TX", "78613"], coords: [30.488712, -97.818623],
    units: { prefix: "", count: 1, beds: [4, 4], baths: 3, sqft: [2450, 2450], rent: [3150, 3150] }, yearBuilt: 2006,
    purchase: [430_000, "2019-09-27"], value: 565_000, image: IMG("photo-1512917774080-9991f1c4c750"),
    description: "Two-story family home with a large backyard in Leander ISD.",
  },
  {
    name: "Lamar Union Lofts", type: "MIXED_USE", address: ["1100 S Lamar Blvd", "Austin", "TX", "78704"], coords: [30.255712, -97.763314],
    units: { prefix: "", count: 6, beds: [0, 2], baths: 1, sqft: [700, 1800], rent: [1900, 4600] }, yearBuilt: 2016,
    purchase: [3_750_000, "2021-10-05"], value: 4_200_000, image: IMG("photo-1502672260266-1c1ef2d93688"),
    description: "Ground-floor retail with lofts above on South Lamar.",
  },
  {
    name: "Round Rock Ranch House", type: "SINGLE_FAMILY", address: ["2208 Sunrise Rd", "Round Rock", "TX", "78664"], coords: [30.523214, -97.669012],
    units: { prefix: "", count: 1, beds: [3, 3], baths: 2, sqft: [1720, 1720], rent: [2250, 2250] }, yearBuilt: 1994,
    purchase: [295_000, "2016-05-18"], value: 455_000, image: IMG("photo-1564013799919-ab600027ffc6"),
    description: "Single-story ranch home on a corner lot.",
  },
  {
    // Deliberately without coordinates: demonstrates the missing-coordinate state on the map.
    name: "Pflugerville Starter Home", type: "SINGLE_FAMILY", address: ["15 Pecan St", "Pflugerville", "TX", "78660"], coords: null,
    units: { prefix: "", count: 1, beds: [3, 3], baths: 2, sqft: [1380, 1380], rent: [1950, 1950] }, yearBuilt: 2003,
    purchase: [260_000, "2023-02-01"], value: 330_000, image: IMG("photo-1600585154340-be6161a56a0c"),
    description: "Recently acquired starter home. Address not yet geocoded.",
  },
];

const SEATTLE: PropertySeed[] = [
  {
    name: "Ballard Court Apartments", type: "MULTI_FAMILY", address: ["5400 Ballard Ave NW", "Seattle", "WA", "98107"], coords: [47.667812, -122.383614],
    units: { prefix: "", count: 6, beds: [1, 2], baths: 1, sqft: [600, 900], rent: [1850, 2400] }, yearBuilt: 1962,
    purchase: [2_100_000, "2019-07-11"], value: 2_650_000, image: IMG("photo-1545324418-cc1a3fa10c00"),
    description: "Mid-century walk-up near Ballard Avenue.",
  },
  {
    name: "Fremont Craftsman", type: "SINGLE_FAMILY", address: ["3611 Woodland Park Ave N", "Seattle", "WA", "98103"], coords: [47.651012, -122.341512],
    units: { prefix: "", count: 1, beds: [3, 3], baths: 2, sqft: [1650, 1650], rent: [3600, 3600] }, yearBuilt: 1924,
    purchase: [780_000, "2020-10-02"], value: 960_000, image: IMG("photo-1568605114967-8130f3a36994"),
    description: "Classic craftsman near Gas Works Park.",
  },
];

const FIRST = ["Jordan", "Avery", "Maya", "Ethan", "Sofia", "Liam", "Harper", "Noah", "Isabella", "Lucas", "Mia", "Elijah", "Amelia", "James", "Evelyn", "Benjamin", "Aria", "Daniel", "Chloe", "Mateo", "Layla", "Henry", "Zoe", "Samuel", "Nora", "David", "Grace", "Carlos", "Priya", "Wei", "Fatima", "Omar", "Hannah", "Diego", "Aisha", "Ryan", "Elena", "Tyler", "Leah", "Marcus", "Camila", "Andre", "Julia", "Kevin", "Rosa", "Nathan", "Ines", "Victor"];
const LAST = ["Mitchell", "Nguyen", "Patel", "Garcia", "Johnson", "Kim", "Martinez", "Brown", "Lopez", "Wilson", "Anderson", "Thomas", "Hernandez", "Moore", "Jackson", "Lee", "Thompson", "White", "Harris", "Clark", "Lewis", "Robinson", "Walker", "Young", "Allen", "King", "Wright", "Scott", "Torres", "Hill", "Flores", "Green", "Adams", "Baker", "Rivera", "Campbell", "Chen", "Okafor", "Novak", "Silva"];
const COMMERCIAL_TENANTS = ["Hill Country Coffee Co.", "Barton Yoga Studio", "Lone Star Dental Group", "Pecan Street Books", "Atlas Robotics LLC", "BrightPath Analytics", "Caliche Logistics", "Bluebonnet Insurance Agency", "Mesa Architecture", "Riverbend Physical Therapy", "Copperline Fabrication", "Tejas Print Works", "Granite Ridge Consulting"];

const MAINT: { title: string; category: MaintenanceCategory; description: string }[] = [
  { title: "Kitchen sink leaking under cabinet", category: "PLUMBING", description: "Water pooling under the kitchen sink; the P-trap seems loose." },
  { title: "AC not cooling", category: "HVAC", description: "Thermostat set to 72°F but the unit blows warm air. Outside temps are high." },
  { title: "Dishwasher not draining", category: "APPLIANCE", description: "Standing water remains at the bottom after each cycle." },
  { title: "Breaker trips when using microwave", category: "ELECTRICAL", description: "Kitchen breaker trips whenever the microwave and kettle run together." },
  { title: "Ants in kitchen", category: "PEST_CONTROL", description: "Trail of ants along the back counter and near the pantry." },
  { title: "Front door lock sticking", category: "GENERAL", description: "Key is hard to turn; deadbolt sometimes won't engage." },
  { title: "Water heater making noise", category: "PLUMBING", description: "Loud popping noises from the water heater closet." },
  { title: "Roof leak after storm", category: "STRUCTURAL", description: "Ceiling stain spreading in the hallway after last night's storm." },
  { title: "Sprinkler head broken", category: "LANDSCAPING", description: "Sprinkler near the driveway is spraying onto the sidewalk." },
  { title: "Garbage disposal jammed", category: "APPLIANCE", description: "Disposal hums but doesn't spin." },
  { title: "Loading dock door won't close", category: "GENERAL", description: "Bay roll-up door stops two feet from the ground." },
  { title: "Parking lot light out", category: "ELECTRICAL", description: "Pole light at the northeast corner of the lot is out." },
  { title: "Toilet running constantly", category: "PLUMBING", description: "Upstairs toilet runs every few minutes." },
  { title: "Furnace filter replacement", category: "HVAC", description: "Quarterly filter replacement and system check." },
  { title: "Window won't latch", category: "GENERAL", description: "Bedroom window latch broken; window can't be secured." },
];

/**
 * Re-creates missing demo PDF files for seeded documents (e.g. after the local
 * ./storage folder was deleted). Database rows are left untouched except for
 * the recorded file size.
 */
async function restoreSeedFiles() {
  if (!canWriteFiles) {
    console.log("[seed] --restore-files only applies to STORAGE_DRIVER=local");
    return;
  }
  const docs = await prisma.document.findMany({ where: { storageKey: { contains: "/documents/seed/" } } });
  let restored = 0;
  for (const d of docs) {
    const path = resolve(storageDir, d.storageKey);
    if (existsSync(path)) continue;
    const buf = makePdf(d.name.replace(/\.pdf$/, ""), ["Demo document regenerated by the EstateHub seed script."]);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, buf);
    await prisma.document.update({ where: { id: d.id }, data: { sizeBytes: buf.length } });
    restored++;
  }
  console.log(`[seed] Restored ${restored} missing demo file(s) in ${storageDir}`);
}

async function main() {
  if (process.argv.includes("--restore-files")) return restoreSeedFiles();
  const ifEmpty = process.argv.includes("--if-empty");
  if (ifEmpty && (await prisma.organization.count()) > 0) {
    console.log("[seed] Database already has data – skipping (run `pnpm db:seed` after `pnpm db:reset` to reseed).");
    return;
  }
  if (!ifEmpty && (await prisma.organization.count()) > 0) {
    console.log("[seed] Database is not empty. Run `pnpm db:reset` to drop everything and reseed.");
    return;
  }

  console.log("[seed] Creating demo data…");
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const mkUser = (email: string, firstName: string, lastName: string, extra: Partial<Prisma.UserCreateInput> = {}) =>
    prisma.user.create({ data: { email, firstName, lastName, passwordHash, lastLoginAt: daysAgo(between(0, 5)), ...extra } });

  const superAdmin = await mkUser("admin@estatehub.dev", "Sam", "Okoro", { isSuperAdmin: true });
  const owner = await mkUser("owner@estatehub.dev", "Olivia", "Bennett", { phone: "(512) 555-0142" });
  const manager = await mkUser("manager@estatehub.dev", "Marcus", "Reyes", { phone: "(512) 555-0187" });
  const scopedManager = await mkUser("priya@estatehub.dev", "Priya", "Shah", { phone: "(512) 555-0110" });
  const tenantUser = await mkUser("tenant@estatehub.dev", "Jordan", "Mitchell", { phone: "(512) 555-0199" });
  const cascadeOwner = await mkUser("owner@cascade.dev", "Hannah", "Lindqvist");

  const lonestar = await prisma.organization.create({
    data: {
      name: "Lone Star Property Group",
      slug: "lone-star-property-group",
      email: "office@lonestarpg.example",
      phone: "(512) 555-0100",
      addressLine1: "300 W 6th St, Suite 1500",
      city: "Austin",
      state: "TX",
      postalCode: "78701",
      billingPlan: "PROFESSIONAL",
      notificationSettings: { leaseExpiringDays: 60, emailOnMaintenance: true, emailOnPayment: true, emailOnApplication: true, weeklyDigest: true },
      createdAt: daysAgo(720),
    },
  });
  const cascade = await prisma.organization.create({
    data: { name: "Cascade Residential", slug: "cascade-residential", city: "Seattle", state: "WA", timezone: "America/Los_Angeles", billingPlan: "STARTER", createdAt: daysAgo(400) },
  });

  await prisma.organizationMember.createMany({
    data: [
      { organizationId: lonestar.id, userId: owner.id, role: "OWNER" },
      { organizationId: lonestar.id, userId: manager.id, role: "MANAGER" },
      { organizationId: lonestar.id, userId: scopedManager.id, role: "MANAGER", propertyScope: "ASSIGNED" },
      { organizationId: lonestar.id, userId: tenantUser.id, role: "TENANT" },
      { organizationId: cascade.id, userId: cascadeOwner.id, role: "OWNER" },
    ],
  });

  const lonestarCtx = await seedOrganization(lonestar.id, AUSTIN, { actorId: owner.id, managerId: manager.id, tenantUserId: tenantUser.id });
  await seedOrganization(cascade.id, SEATTLE, { actorId: cascadeOwner.id, managerId: cascadeOwner.id, tenantUserId: null });

  // Priya only manages three properties.
  const priyaMember = await prisma.organizationMember.findUniqueOrThrow({
    where: { organizationId_userId: { organizationId: lonestar.id, userId: scopedManager.id } },
  });
  await prisma.propertyAssignment.createMany({
    data: lonestarCtx.propertyIds.slice(0, 3).map((propertyId) => ({ memberId: priyaMember.id, propertyId })),
  });

  // A pending invitation, for the users screen.
  await prisma.invitation.create({
    data: {
      organizationId: lonestar.id,
      email: "new.manager@lonestarpg.example",
      role: "MANAGER",
      tokenHash: "seed-placeholder-" + Date.now(),
      invitedById: owner.id,
      expiresAt: addDays(today, 10),
    },
  });

  console.log(`[seed] Done. Storage: ${canWriteFiles ? storageDir : "s3 (seed documents skipped)"}`);
  console.log("\nDemo accounts (password: EstateHub123!)");
  console.table([
    { email: superAdmin.email, role: "Super Admin (platform)" },
    { email: owner.email, role: "Property Owner – Lone Star Property Group" },
    { email: manager.email, role: "Property Manager – all properties" },
    { email: scopedManager.email, role: "Property Manager – 3 assigned properties" },
    { email: tenantUser.email, role: "Tenant – portal" },
    { email: cascadeOwner.email, role: "Property Owner – Cascade Residential" },
  ]);
}

async function seedOrganization(
  organizationId: string,
  seeds: PropertySeed[],
  people: { actorId: string; managerId: string; tenantUserId: string | null },
) {
  const propertyIds: string[] = [];
  const unitRows: { id: string; propertyId: string; unitNumber: string; rent: number; deposit: number; commercial: boolean }[] = [];
  const isCommercial = (t: PropertyType) => t === "COMMERCIAL" || t === "INDUSTRIAL";

  // ── properties, locations, images, boundaries, units ──
  for (const [index, s] of seeds.entries()) {
    const property = await prisma.property.create({
      data: {
        organizationId,
        name: s.name,
        type: s.type,
        status: index === 9 ? "UNDER_RENOVATION" : "ACTIVE",
        addressLine1: s.address[0],
        city: s.address[1],
        state: s.address[2],
        postalCode: s.address[3],
        description: s.description,
        yearBuilt: s.yearBuilt,
        totalSqft: s.units.count * Math.round((s.units.sqft[0] + s.units.sqft[1]) / 2),
        purchasePrice: D(s.purchase[0]),
        purchaseDate: new Date(s.purchase[1]),
        currentValue: D(s.value),
        createdAt: daysAgo(600 - index * 20),
        images: { create: [{ organizationId, url: s.image, isPrimary: true, caption: "Exterior", sortOrder: 0 }] },
      },
    });
    propertyIds.push(property.id);

    if (s.coords) {
      const [lat, lng] = s.coords;
      await prisma.propertyLocation.create({
        data: { propertyId: property.id, latitude: D(lat.toFixed(6)), longitude: D(lng.toFixed(6)), source: "SEED", formattedAddress: `${s.address.join(", ")}` },
      });
      await prisma.$executeRaw`UPDATE "PropertyLocation" SET "point" = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography WHERE "propertyId" = ${property.id}`;

      if (s.boundary) {
        const dLat = 0.00045;
        const dLng = 0.0006;
        const ring: [number, number][] = [
          [lng - dLng, lat - dLat],
          [lng + dLng, lat - dLat],
          [lng + dLng * 1.1, lat + dLat],
          [lng - dLng * 0.9, lat + dLat * 1.1],
          [lng - dLng, lat - dLat],
        ].map(([x, y]) => [Number(x.toFixed(6)), Number(y.toFixed(6))] as [number, number]);
        const geojson = { type: "Polygon", coordinates: [ring] };
        await prisma.propertyBoundary.create({
          data: { propertyId: property.id, geojson, source: "USER_DRAWN", drawnById: people.actorId, notes: "Approximate outline traced from aerial imagery." },
        });
        const json = JSON.stringify(geojson);
        await prisma.$executeRaw`UPDATE "PropertyBoundary" SET "geometry" = ST_SetSRID(ST_GeomFromGeoJSON(${json}), 4326), "areaSqm" = ST_Area(ST_SetSRID(ST_GeomFromGeoJSON(${json}), 4326)::geography) WHERE "propertyId" = ${property.id}`;
      }
    }

    for (let u = 0; u < s.units.count; u++) {
      const beds = between(s.units.beds[0], s.units.beds[1]);
      const rent = Math.round(between(s.units.rent[0], s.units.rent[1]) / 25) * 25;
      const unitNumber = s.units.count === 1 ? "Main" : `${s.units.prefix}${s.units.prefix ? u + 1 : (Math.floor(u / 4) + 1) * 100 + (u % 4) + 1}`;
      const unit = await prisma.unit.create({
        data: {
          organizationId,
          propertyId: property.id,
          unitNumber,
          bedrooms: beds,
          bathrooms: D(s.units.baths),
          squareFeet: between(s.units.sqft[0], s.units.sqft[1]),
          marketRent: D(rent),
          securityDeposit: D(isCommercial(s.type) ? rent * 2 : rent),
          status: "VACANT",
          createdAt: daysAgo(600 - index * 20),
        },
      });
      unitRows.push({ id: unit.id, propertyId: property.id, unitNumber, rent, deposit: isCommercial(s.type) ? rent * 2 : rent, commercial: isCommercial(s.type) });
    }
  }

  // ── tenants + leases ──
  const usedEmails = new Set<string>();
  const makeTenant = async (commercial: boolean, forceUser?: string | null) => {
    let first = pick(FIRST);
    let last = pick(LAST);
    if (forceUser) {
      first = "Jordan";
      last = "Mitchell";
    }
    const company = commercial ? pick(COMMERCIAL_TENANTS) : null;
    let email = commercial
      ? `${first.toLowerCase()}@${company!.toLowerCase().replace(/[^a-z]/g, "")}.example`
      : `${first.toLowerCase()}.${last.toLowerCase()}@example.com`;
    if (forceUser) email = "tenant@estatehub.dev";
    while (usedEmails.has(email)) email = email.replace("@", `${between(1, 99)}@`);
    usedEmails.add(email);
    return prisma.tenant.create({
      data: {
        organizationId,
        userId: forceUser ?? null,
        firstName: first,
        lastName: last,
        email,
        phone: `(${commercial ? 737 : 512}) 555-${String(between(1000, 9999))}`,
        emergencyContactName: commercial ? null : `${pick(FIRST)} ${last}`,
        emergencyContactPhone: commercial ? null : `(512) 555-${String(between(1000, 9999))}`,
        notes: company ? `Business: ${company}` : null,
        status: "ACTIVE",
        createdAt: daysAgo(between(30, 500)),
      },
    });
  };

  interface LeaseRec { id: string; unitId: string; propertyId: string; tenantId: string; rent: number; start: Date; end: Date; dueDay: number; status: "ACTIVE" | "EXPIRED" }
  const leases: LeaseRec[] = [];
  const tenantIds: string[] = [];
  let primaryTenantAssigned = false;

  for (const [i, unit] of unitRows.entries()) {
    // ~12% vacancy; keep the very first residential unit occupied for the portal tenant.
    const vacant = rand() < 0.12 && !(people.tenantUserId && !primaryTenantAssigned && !unit.commercial);
    const isPortalTenant = Boolean(people.tenantUserId) && !primaryTenantAssigned && !unit.commercial && !vacant;
    // Current lease starts 1–13 months ago; vacant units turned over 0–2 months ago.
    const monthsAgo = isPortalTenant ? 10 : vacant ? between(0, 2) : between(1, 13);
    const start = monthStart(-monthsAgo);

    // Prior lease that ended the day before (gives realistic occupancy history and rent rolls).
    if (rand() < 0.85) {
      const prevTenant = await makeTenant(unit.commercial);
      tenantIds.push(prevTenant.id);
      const prevTerm = unit.commercial ? 36 : 12;
      const prevStart = addMonths(start, -prevTerm);
      const prevEnd = addDays(start, -1);
      const prevRent = Math.round((unit.rent * 0.96) / 25) * 25;
      const prev = await prisma.lease.create({
        data: {
          organizationId, propertyId: unit.propertyId, unitId: unit.id, status: "EXPIRED", startDate: prevStart, endDate: prevEnd,
          monthlyRent: D(prevRent), securityDeposit: D(unit.deposit), rentDueDay: 1,
          tenants: { create: [{ tenantId: prevTenant.id, isPrimary: true }] },
        },
      });
      await prisma.tenant.update({ where: { id: prevTenant.id }, data: { status: "PAST" } });
      leases.push({ id: prev.id, unitId: unit.id, propertyId: unit.propertyId, tenantId: prevTenant.id, rent: prevRent, start: prevStart, end: prevEnd, dueDay: 1, status: "EXPIRED" });
    }
    if (vacant) {
      await prisma.unit.update({ where: { id: unit.id }, data: { status: "VACANT", availableFrom: addDays(today, between(0, 30)) } });
      continue;
    }

    const tenant = await makeTenant(unit.commercial, isPortalTenant ? people.tenantUserId : null);
    if (isPortalTenant) primaryTenantAssigned = true;
    tenantIds.push(tenant.id);

    // Start 1–13 months ago; some leases end within the next 90 days.
    const term = unit.commercial ? 36 : 12;
    let end = addDays(addMonths(start, term), -1);
    if (end < today) end = addDays(addMonths(start, term + 12), -1); // renewed in place
    const dueDay = unit.commercial ? 1 : pick([1, 1, 1, 5]);
    const lease = await prisma.lease.create({
      data: {
        organizationId, propertyId: unit.propertyId, unitId: unit.id, status: "ACTIVE", startDate: start, endDate: end,
        monthlyRent: D(unit.rent), securityDeposit: D(unit.deposit), rentDueDay: dueDay,
        tenants: { create: [{ tenantId: tenant.id, isPrimary: true }] },
        createdAt: addDays(start, -14),
      },
    });
    const noticeGiven = end.getTime() - today.getTime() < 45 * 86_400_000 && rand() < 0.5;
    await prisma.unit.update({ where: { id: unit.id }, data: { status: noticeGiven ? "NOTICE_GIVEN" : "OCCUPIED" } });
    leases.push({ id: lease.id, unitId: unit.id, propertyId: unit.propertyId, tenantId: tenant.id, rent: unit.rent, start, end, dueDay, status: "ACTIVE" });
    if (i % 7 === 3) await prisma.unit.update({ where: { id: unit.id }, data: { notes: "Pet-friendly unit. Carpet replaced last year." } });
  }

  // ── invoices + payments (last 12 months) ──
  const invoiceCounters = new Map<string, number>();
  const nextNumber = (period: Date) => {
    const key = ym(period);
    const n = (invoiceCounters.get(key) ?? 0) + 1;
    invoiceCounters.set(key, n);
    return `INV-${key}-${String(n).padStart(4, "0")}`;
  };
  const invoiceData: Prisma.InvoiceCreateManyInput[] = [];
  const paymentData: Prisma.PaymentCreateManyInput[] = [];
  const unitNumberById = new Map(unitRows.map((u) => [u.id, u.unitNumber]));
  const lateTenants = new Set(tenantIds.filter(() => rand() < 0.1));

  for (const lease of leases) {
    for (let m = -11; m <= 0; m++) {
      const pStart = monthStart(m);
      const pEnd = monthEnd(pStart);
      if (pEnd < lease.start || pStart > lease.end) continue;
      const due = utc(pStart.getUTCFullYear(), pStart.getUTCMonth(), lease.dueDay);
      const id = `inv_${lease.id}_${m + 11}`;
      const amount = lease.rent;
      const isLate = lateTenants.has(lease.tenantId);
      const isCurrent = m === 0;
      const isLastMonth = m === -1;

      let paid = 0;
      if (!isCurrent) paid = isLate && isLastMonth ? (rand() < 0.5 ? 0 : Math.round(amount / 2)) : rand() < 0.97 ? amount : Math.round(amount * 0.5);
      else paid = due <= today && rand() < 0.65 ? amount : 0;

      let status: InvoiceStatus = "OPEN";
      if (paid >= amount) status = "PAID";
      else if (due < today) status = "OVERDUE";
      else if (paid > 0) status = "PARTIALLY_PAID";

      invoiceData.push({
        id, organizationId, number: nextNumber(pStart), leaseId: lease.id, tenantId: lease.tenantId, propertyId: lease.propertyId, unitId: lease.unitId,
        description: `Rent – Unit ${unitNumberById.get(lease.unitId)} – ${pStart.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}`,
        periodStart: pStart, periodEnd: pEnd, dueDate: due, amount: D(amount), amountPaid: D(paid), status, issuedAt: addDays(due, -10), createdAt: addDays(due, -10),
      });
      if (paid > 0) {
        const paidAt = addDays(due, isLate ? between(5, 20) : between(0, 4));
        paymentData.push({
          organizationId, invoiceId: id, leaseId: lease.id, tenantId: lease.tenantId, propertyId: lease.propertyId,
          amount: D(paid), method: pick(["BANK_TRANSFER", "BANK_TRANSFER", "CHECK", "CHECK", "CASH"] as const), provider: "MANUAL", status: "SUCCEEDED",
          reference: `REF-${between(100000, 999999)}`, paidAt: paidAt > now ? now : paidAt, recordedById: people.managerId, createdAt: paidAt > now ? now : paidAt,
          notes: "Recorded manually – received outside EstateHub",
        });
      }
    }
  }
  await prisma.invoice.createMany({ data: invoiceData });
  await prisma.payment.createMany({ data: paymentData });

  // ── vendors ──
  const vendorSeeds = [
    ["Capital City Plumbing", "Plumbing", 95], ["Arctic Air HVAC", "HVAC", 110], ["Volt Electric Services", "Electrical", 105],
    ["GreenScape Landscaping", "Landscaping", 55], ["Guardian Pest Control", "Pest control", 75], ["Handy Pro General Contractors", "General contractor", 85],
  ] as const;
  const vendors: Prisma.VendorGetPayload<object>[] = [];
  for (const [name, trade, rate] of vendorSeeds) {
    vendors.push(
      await prisma.vendor.create({
        data: { organizationId, name, trade, company: name, email: `dispatch@${name.toLowerCase().replace(/[^a-z]/g, "")}.example`, phone: `(512) 555-${between(1000, 9999)}`, hourlyRate: D(rate) },
      }),
    );
  }
  const vendorFor = (cat: MaintenanceCategory) =>
    vendors.find((v) =>
      (cat === "PLUMBING" && v.trade === "Plumbing") || (cat === "HVAC" && v.trade === "HVAC") || (cat === "ELECTRICAL" && v.trade === "Electrical") ||
      (cat === "LANDSCAPING" && v.trade === "Landscaping") || (cat === "PEST_CONTROL" && v.trade === "Pest control"),
    ) ?? vendors[5];

  // ── expenses ──
  const expenseData: Prisma.ExpenseCreateManyInput[] = [];
  for (const [pi, propertyId] of propertyIds.entries()) {
    const units = unitRows.filter((u) => u.propertyId === propertyId);
    const gross = units.reduce((n, u) => n + u.rent, 0);
    for (let m = -11; m <= 0; m++) {
      const d = (day: number) => utc(monthStart(m).getUTCFullYear(), monthStart(m).getUTCMonth(), day);
      if (d(1) > today) continue;
      const add = (category: ExpenseCategory, amount: number, day: number, description: string, vendorId?: string) => {
        if (d(day) <= today) expenseData.push({ organizationId, propertyId, category, amount: D(Math.round(amount * 100) / 100), incurredOn: d(day), description, vendorId: vendorId ?? null });
      };
      add("MANAGEMENT_FEES", gross * 0.08, 5, "Property management fee (8%)");
      add("UTILITIES", 60 + units.length * between(35, 70), 12, "Common-area electric, water & trash");
      if (units.length > 1 || m % 2 === 0) add("LANDSCAPING", 120 + units.length * 15, 18, "Grounds maintenance", vendors[3].id);
      if (m % 3 === 0) add("INSURANCE", 450 + gross * 0.04, 1, "Quarterly property insurance premium");
      if (m % 3 === -1 && units.length > 3) add("CLEANING", 220 + units.length * 10, 22, "Common-area cleaning");
      if (monthStart(m).getUTCMonth() === 0) add("PROPERTY_TAX", seeds[pi].value * 0.019, 28, "Annual property tax (Travis CAD)");
      if (rand() < 0.15) add("MARKETING", between(150, 450), 9, "Listing syndication & photography");
    }
    if (pi === 1) expenseData.push({ organizationId, propertyId, category: "CAPITAL_IMPROVEMENT", amount: D(18500), incurredOn: monthStart(-4), description: "Roof replacement – Building B" });
  }
  await prisma.expense.createMany({ data: expenseData });

  // ── maintenance requests + work orders ──
  const activeLeases = leases.filter((l) => l.status === "ACTIVE");
  const statuses: MaintenanceStatus[] = ["COMPLETED", "COMPLETED", "COMPLETED", "COMPLETED", "IN_PROGRESS", "SCHEDULED", "OPEN", "OPEN", "CANCELED"];
  const priorities: MaintenancePriority[] = ["LOW", "MEDIUM", "MEDIUM", "MEDIUM", "HIGH", "HIGH", "EMERGENCY"];
  let woCounter = 1000;
  const requestCount = Math.max(6, Math.round(activeLeases.length * 0.55));
  for (let i = 0; i < requestCount; i++) {
    const lease = activeLeases[i % activeLeases.length];
    const template = MAINT[i % MAINT.length];
    const status = i < 4 ? (["OPEN", "IN_PROGRESS", "SCHEDULED", "OPEN"] as MaintenanceStatus[])[i] : pick(statuses);
    const created = status === "COMPLETED" ? daysAgo(between(20, 330)) : daysAgo(between(0, 18));
    const vendor = vendorFor(template.category);
    const estimate = between(120, 950);
    const actual = status === "COMPLETED" ? Math.round(estimate * (0.8 + rand() * 0.5)) : null;
    const completedAt = status === "COMPLETED" ? addDays(created, between(1, 9)) : null;
    const request = await prisma.maintenanceRequest.create({
      data: {
        organizationId, propertyId: lease.propertyId, unitId: lease.unitId, tenantId: lease.tenantId,
        title: template.title, description: template.description, category: template.category,
        priority: i === 0 ? "EMERGENCY" : pick(priorities), status,
        assignedVendorId: status === "OPEN" ? null : vendor.id,
        permissionToEnter: rand() < 0.6,
        scheduledFor: status === "SCHEDULED" ? addDays(today, between(1, 6)) : null,
        completedAt, estimatedCost: D(estimate), actualCost: actual ? D(actual) : null,
        submittedById: i === 1 && people.tenantUserId ? people.tenantUserId : people.managerId,
        createdAt: created, updatedAt: completedAt ?? created,
      },
    });
    if (status !== "OPEN" && status !== "CANCELED") {
      const number = `WO-${String(++woCounter).padStart(5, "0")}`;
      const wo = await prisma.workOrder.create({
        data: {
          organizationId, number, maintenanceRequestId: request.id, vendorId: vendor.id,
          description: `${template.title}. ${template.description}`,
          status: status === "COMPLETED" ? "COMPLETED" : status === "SCHEDULED" ? "ISSUED" : "IN_PROGRESS",
          scheduledDate: status === "SCHEDULED" ? addDays(today, between(1, 6)) : addDays(created, 1),
          completedDate: completedAt, estimatedCost: D(estimate), actualCost: actual ? D(actual) : null, createdAt: addDays(created, 1),
        },
      });
      if (actual && completedAt) {
        await prisma.expense.create({
          data: { organizationId, propertyId: lease.propertyId, unitId: lease.unitId, vendorId: vendor.id, workOrderId: wo.id, category: "REPAIRS_MAINTENANCE", amount: D(actual), incurredOn: completedAt, description: `${number}: ${template.title}` },
        });
      }
    }
  }

  // ── applications ──
  const vacantUnits = await prisma.unit.findMany({ where: { organizationId, status: "VACANT" }, take: 6 });
  const appStatuses = ["SUBMITTED", "UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED", "APPROVED", "REJECTED", "SUBMITTED", "DRAFT", "WITHDRAWN"] as const;
  for (const [i, status] of appStatuses.entries()) {
    const unit = vacantUnits[i % Math.max(1, vacantUnits.length)];
    if (!unit) break;
    const first = pick(FIRST);
    const last = pick(LAST);
    const income = Math.round(Number(unit.marketRent) * (2 + rand() * 2.5));
    const submittedAt = status === "DRAFT" ? null : daysAgo(between(1, 25));
    await prisma.tenantApplication.create({
      data: {
        organizationId, propertyId: unit.propertyId, unitId: unit.id, status,
        firstName: first, lastName: last, email: `${first.toLowerCase()}.${last.toLowerCase()}.applicant${i}@example.com`,
        phone: `(512) 555-${between(1000, 9999)}`, currentAddress: `${between(100, 9999)} ${pick(["Oak", "Elm", "Guadalupe", "Lamar", "Manor"])} St, Austin, TX`,
        employer: pick(["Dell Technologies", "Austin ISD", "St. David's HealthCare", "Indeed", "UT Austin", "Self-employed"]),
        jobTitle: pick(["Software Engineer", "Teacher", "Registered Nurse", "Account Manager", "Research Associate", "Designer"]),
        monthlyIncome: D(income), desiredMoveIn: addDays(today, between(10, 45)), occupants: between(1, 3), hasPets: rand() < 0.4,
        petDetails: rand() < 0.4 ? "One cat, 8 years old" : null,
        references: [{ name: `${pick(FIRST)} ${pick(LAST)}`, relationship: "Previous landlord", phone: `(512) 555-${between(1000, 9999)}` }],
        submittedAt, reviewedAt: ["APPROVED", "REJECTED", "UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED"].includes(status) ? daysAgo(between(0, 5)) : null,
        reviewedById: ["APPROVED", "REJECTED", "UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED"].includes(status) ? people.managerId : null,
        decisionNotes: status === "REJECTED" ? "Income below 2.5× rent requirement." : status === "ADDITIONAL_INFO_REQUIRED" ? "Please upload the two most recent pay stubs." : null,
        screeningStatus: status === "APPROVED" ? "COMPLETED" : status === "UNDER_REVIEW" ? "PENDING" : "NOT_REQUESTED",
        createdAt: submittedAt ?? daysAgo(2),
      },
    });
  }

  // ── documents ──
  const docs: { name: string; category: DocumentCategory; visibility: "INTERNAL" | "TENANT"; propertyId?: string; tenantId?: string; leaseId?: string; lines: string[] }[] = [];
  for (const lease of activeLeases.slice(0, 14)) {
    docs.push({
      name: `Residential Lease Agreement – Unit ${unitNumberById.get(lease.unitId)}.pdf`, category: "RENTAL_AGREEMENT", visibility: "TENANT",
      propertyId: lease.propertyId, tenantId: lease.tenantId, leaseId: lease.id,
      lines: [`Term: ${lease.start.toISOString().slice(0, 10)} to ${lease.end.toISOString().slice(0, 10)}`, `Monthly rent: $${lease.rent}`, "Demo document generated by the EstateHub seed script."],
    });
  }
  for (const [i, propertyId] of propertyIds.entries()) {
    docs.push({ name: `Property Insurance Policy ${new Date().getUTCFullYear()} – ${seeds[i].name}.pdf`, category: "PROPERTY_INSURANCE", visibility: "INTERNAL", propertyId, lines: ["Carrier: Demo Mutual Insurance", `Insured value: $${seeds[i].value.toLocaleString()}`] });
    if (i % 2 === 0) docs.push({ name: `Warranty Deed – ${seeds[i].name}.pdf`, category: "OWNERSHIP", visibility: "INTERNAL", propertyId, lines: [`Recorded: ${seeds[i].purchase[1]}`, `Consideration: $${seeds[i].purchase[0].toLocaleString()}`] });
    if (i % 3 === 0) docs.push({ name: `Annual Inspection Report – ${seeds[i].name}.pdf`, category: "INSPECTION_REPORT", visibility: "INTERNAL", propertyId, lines: ["Overall condition: Good", "Smoke detectors tested: Pass"] });
  }
  docs.push({ name: "Plumbing invoice #4471.pdf", category: "MAINTENANCE_INVOICE", visibility: "INTERNAL", propertyId: propertyIds[0], lines: ["Capital City Plumbing", "Replace P-trap and supply lines: $285.00"] });
  for (const d of docs) {
    const file = writeDocument(organizationId, d.name.replace(/\.pdf$/, ""), d.lines);
    await prisma.document.create({
      data: {
        organizationId, name: d.name, category: d.category, visibility: d.visibility, storageKey: file.key, mimeType: "application/pdf", sizeBytes: file.size,
        propertyId: d.propertyId, tenantId: d.tenantId, leaseId: d.leaseId, uploadedById: people.managerId, createdAt: daysAgo(between(5, 300)),
      },
    });
  }

  // ── notifications + audit trail ──
  const staff = [people.actorId, people.managerId].filter((v, i, a) => a.indexOf(v) === i);
  for (const userId of staff) {
    await prisma.notification.createMany({
      data: [
        { organizationId, userId, type: "APPLICATION_SUBMITTED", title: "New rental application", body: "A new application was submitted for a vacant unit.", link: "/applications", createdAt: daysAgo(1) },
        { organizationId, userId, type: "MAINTENANCE_CREATED", title: "New emergency maintenance request", body: MAINT[0].title, link: "/maintenance", createdAt: daysAgo(0) },
        { organizationId, userId, type: "PAYMENT_OVERDUE", title: "Overdue rent", body: "Several invoices are past due.", link: "/financials/payments", createdAt: daysAgo(2), readAt: daysAgo(1) },
      ],
    });
  }
  if (people.tenantUserId) {
    await prisma.notification.create({
      data: { organizationId, userId: people.tenantUserId, type: "SYSTEM", title: "Welcome to your tenant portal", body: "Pay rent, submit maintenance requests and view documents here.", link: "/portal/dashboard", createdAt: daysAgo(30) },
    });
  }
  const auditSeeds = [
    ["property.created", "Property", `Created property ${seeds[0].name}`, 300],
    ["member.invited", "Invitation", "Invited new.manager@lonestarpg.example as manager", 3],
    ["lease.created", "Lease", "Created active lease for a unit", 12],
    ["payment.recorded", "Payment", "Recorded a bank transfer payment", 2],
    ["maintenance.status_changed", "MaintenanceRequest", "Moved a request from open to in progress", 1],
    ["document.uploaded", "Document", "Uploaded an inspection report", 6],
    ["expense.created", "Expense", "Recorded a repairs & maintenance expense", 4],
  ] as const;
  for (const [action, entityType, summary, ago] of auditSeeds) {
    await prisma.auditLog.create({ data: { organizationId, actorId: people.managerId, action, entityType, summary, createdAt: addDays(now, -ago) } });
  }

  console.log(`[seed] ${seeds.length} properties, ${unitRows.length} units, ${leases.length} leases, ${invoiceData.length} invoices, ${paymentData.length} payments, ${docs.length} documents`);
  return { propertyIds };
}

main()
  .catch((err) => {
    console.error("[seed] failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
