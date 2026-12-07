# EstateHub

Real estate management SaaS for property owners, property managers and tenants:
properties, units, tenants, applications, leases, rent and expenses, maintenance,
documents, analytics, administration and a tenant portal — with a Google Maps
property explorer backed by PostGIS.

- **Web:** Next.js 15 (App Router) · TypeScript · Tailwind CSS · Lucide · Recharts · Google Maps JS API
- **API:** Node.js · Express · TypeScript · Zod · REST
- **Data:** PostgreSQL 16 + PostGIS 3.5 · Prisma ORM
- **Integrations:** Google Geocoding / Places, Stripe Checkout (optional), local or S3-compatible object storage
- **Tooling:** pnpm workspaces · Docker Compose · Vitest · Supertest · ESLint · tsup

---

## Quick start

Prerequisites: Node.js ≥ 20.10, pnpm 8+, Docker.

```bash
pnpm install          # also creates .env from .env.example with a random JWT_SECRET
docker compose up -d  # PostgreSQL + PostGIS on localhost:5432
pnpm dev              # applies migrations, seeds demo data if the DB is empty, starts API + web
```

| Service | URL |
|---|---|
| Web app | http://localhost:3000 |
| API | http://localhost:8000 (health: `/health`) |
| PostgreSQL | localhost:5432 (`estatehub` / `estatehub`) |

### Demo accounts

All seeded accounts use the password **`EstateHub123!`** (the login page has one-click buttons).

| Email | Role | What to look at |
|---|---|---|
| `owner@estatehub.dev` | Property Owner – Lone Star Property Group | Everything, incl. users, roles, audit log, billing |
| `manager@estatehub.dev` | Property Manager (all properties) | Operations; no member/billing/audit access |
| `priya@estatehub.dev` | Property Manager (3 assigned properties) | Property-level access restriction |
| `tenant@estatehub.dev` | Tenant | Tenant portal at `/portal/dashboard` |
| `admin@estatehub.dev` | Super Admin (platform) | Can switch into any organization (org switcher) |
| `owner@cascade.dev` | Owner of a second organization | Organization isolation (sees none of Lone Star's data) |

The seed creates 2 organizations, 13 properties around Austin TX and Seattle WA (one deliberately
without coordinates), 52 units, leases with history, 12 months of invoices/payments/expenses,
vendors, maintenance requests and work orders, applications, PDF documents, notifications and
audit entries.

---

## Environment variables

One `.env` at the repository root is read by the API, the database package and the web app
(see [`.env.example`](./.env.example)). Never commit real secrets — `.env` is git-ignored.

| Variable | Used by | Required | Description |
|---|---|---|---|
| `DATABASE_URL` | API, Prisma | yes | PostgreSQL connection string |
| `TEST_DATABASE_URL` | API tests | for tests | Separate database for integration tests (`estatehub_test`, created by Docker init) |
| `PORT` | API | no (8000) | API port |
| `JWT_SECRET` | API | yes | ≥16 chars; signs session tokens. The API refuses to start in production with the example value |
| `SESSION_TTL_DAYS` | API | no (7) | Session lifetime |
| `CORS_ORIGINS` | API | no | Comma-separated browser origins allowed to call the API (default `http://localhost:3000`) |
| `APP_URL` | API | no | Public web URL, used in invitation links and Stripe redirect URLs |
| `GOOGLE_MAPS_SERVER_KEY` | API | optional | Server key for the **Geocoding API**. Without it, addresses are not geocoded server-side |
| `STORAGE_DRIVER` | API | no (`local`) | `local` or `s3` |
| `STORAGE_LOCAL_DIR` | API, seed | no (`./storage`) | Local file storage, relative to the repo root |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | API | if `s3` | S3 / R2 / MinIO configuration (`S3_ENDPOINT` enables path-style) |
| `STRIPE_SECRET_KEY` | API | optional | Enables online rent payment via Stripe Checkout |
| `STRIPE_WEBHOOK_SECRET` | API | with Stripe | Verifies `POST /api/webhooks/stripe` |
| `NEXT_PUBLIC_API_URL` | Web | no | API base URL (default `http://localhost:8000`) |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Web | optional | Browser key for **Maps JavaScript API** + **Places API (New)** |
| `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` | Web | optional | Map ID for advanced markers; falls back to Google's `DEMO_MAP_ID` |

### Google Maps setup

1. In Google Cloud, enable **Maps JavaScript API**, **Places API (New)**, **Geocoding API** and **Street View** (part of Maps JS).
2. Create a **browser key** restricted by HTTP referrer (`http://localhost:3000/*`, your production domain) → `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`.
3. Create a **server key** restricted by IP address, limited to the Geocoding API → `GOOGLE_MAPS_SERVER_KEY`.
4. Optional: create a Map ID (JavaScript, vector or raster) → `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`.
5. Restart `pnpm dev` (Next.js inlines `NEXT_PUBLIC_*` values at startup).

Without keys the app still works: maps show a "Google Maps is not configured" state with setup
instructions, properties are saved without coordinates, and a pin can be placed once a browser
key exists. An invalid/restricted key is detected (`gm_authFailure`) and shown as an error state.

### Stripe setup (optional)

Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, then forward webhooks locally:

```bash
stripe listen --forward-to localhost:8000/api/webhooks/stripe
```

"Pay online" creates a Stripe Checkout Session and a `PENDING` payment. The payment is only marked
`SUCCEEDED` (and the invoice updated) when a **verified** `checkout.session.completed` /
`async_payment_succeeded` webhook arrives. Without Stripe, staff record payments received outside
EstateHub; these are labelled "Recorded", never as processed card payments.

---

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Migrate + seed-if-empty, then run API (8000) and web (3000) in watch mode |
| `pnpm build` | Generate Prisma client, build API (tsup) and web (Next.js) |
| `pnpm test` | API unit + integration tests (against `TEST_DATABASE_URL`) and web unit tests |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript across all packages |
| `pnpm db:migrate` | Create/apply a migration after editing `schema.prisma` (dev) |
| `pnpm db:deploy` | Apply migrations (CI/production) |
| `pnpm db:seed` | Seed demo data into an empty database |
| `pnpm db:reset` | **Destroys all data**, re-applies migrations and reseeds (dev only) |
| `pnpm db:studio` | Prisma Studio |
| `pnpm --filter @estatehub/database seed:restore-files` | Regenerate seeded demo PDFs if `./storage` was deleted |

---

## Architecture

```
estatehub/
├── apps/
│   ├── api/                      Express REST API
│   │   ├── src/
│   │   │   ├── config/env.ts     Zod-validated environment
│   │   │   ├── middleware/       authenticate, requireOrganization, requirePermission, validate, upload, errors
│   │   │   ├── lib/              scope (org isolation), audit, notify, money, dates, security, mappers
│   │   │   ├── integrations/     storage (local | S3), geocoding (Google), stripe
│   │   │   ├── modules/<domain>/ *.routes.ts → *.controller → *.service.ts → *.repository.ts
│   │   │   ├── jobs/scheduler.ts overdue invoices, lease expiry, expiry notifications (hourly)
│   │   │   ├── routes.ts, app.ts, index.ts
│   │   └── test/                 Vitest unit + Supertest integration tests
│   └── web/                      Next.js App Router frontend
│       └── src/
│           ├── app/(auth)        login, register, invite/[token]
│           ├── app/(app)         staff application (sidebar layout)
│           ├── app/portal        tenant portal (separate layout)
│           ├── app/apply         public rental application form
│           ├── components/       ui kit, charts, maps, and domain components (units, leases, finance, …)
│           ├── hooks/            useApi, useAction, useListState, option lookups
│           └── lib/              api client, formatting, Google Maps loader
├── packages/
│   ├── database/                 Prisma schema, migrations, client, seed
│   ├── types/                    Shared enums, permission matrix, workflows, Zod schemas, DTOs
│   └── config/                   Shared tsconfig + ESLint presets
├── scripts/                      ensure-env, Postgres init (test database)
├── docker-compose.yml
└── docs/API.md                   Endpoint reference
```

**Shared contract.** `@estatehub/types` holds the Zod input schemas (validated by the API, reused by
forms), response DTOs, enums and the role → permission matrix, so the frontend and backend cannot drift.

**Layering.** Routes attach middleware and permissions; controllers parse/validate and shape HTTP;
services own business rules, transactions, audit entries and notifications; repositories hold
non-trivial queries (aggregations, PostGIS SQL).

### Security model

- **Sessions:** login issues an HS256 JWT containing an opaque session secret; only its SHA-256 is
  stored in `Session`. Every request verifies the signature *and* the server-side row, so logout,
  password change and member suspension revoke sessions immediately. Delivered as an `httpOnly`,
  `SameSite=Lax` cookie (`Secure` in production); `Authorization: Bearer` also works for API clients.
- **Passwords:** bcrypt (cost 12), timing-equalized login, rate-limited auth endpoints.
- **Organization isolation (backend-enforced):** `requireOrganization` resolves the active
  organization and role from the session — never from the request body. Every query starts from a
  scope helper (`lib/scope.ts`) that filters by `organizationId` and, for property-restricted
  managers, by assigned properties. The restriction is placed under `AND` so a caller-supplied
  filter can never override it (covered by tests). Cross-organization IDs return 404.
- **Roles:** Super Admin (platform flag; can enter any organization), Property Owner, Property
  Manager (optionally limited to assigned properties), Tenant (portal only; tenant identity comes
  from the session). The UI hides what a role cannot do, but the API enforces it.
- **Documents:** files are streamed through `/api/documents/:id/download` after a permission
  check — staff by property scope, tenants only for `TENANT`-visible documents linked to them.
- **Audit log:** important actions write an `AuditLog` row in the same transaction. A database
  trigger rejects `UPDATE`/`DELETE` on `AuditLog` (append-only).

### Data model highlights

`User`, `Session`, `Organization`, `OrganizationMember`, `PropertyAssignment`, `Invitation`,
`Property`, `PropertyImage`, `PropertyLocation` (lat/lng + PostGIS `geography(Point)` with GiST
index), `PropertyBoundary` (GeoJSON + PostGIS `geometry(Polygon)`, area via `ST_Area`), `Unit`,
`Tenant`, `TenantApplication`, `Lease` + `LeaseTenant`, `Invoice`, `Payment`, `Expense`, `Vendor`,
`MaintenanceRequest`, `WorkOrder`, `Document`, `Notification`, `AuditLog`.

All money is `Decimal(12,2)` and serialized as strings. Database constraints include: one active
lease per unit (partial unique index), one rent invoice per lease per period, non-negative
amounts, `endDate > startDate`, valid coordinates.

### Geography (PostGIS)

- Property points are written with `ST_MakePoint` and queried with `ST_Intersects` for the map's
  "search this area" (bounding box) and `ST_DWithin` for nearby properties.
- Boundaries are validated with `ST_IsValid` (self-intersecting outlines are rejected with the
  reason) and their geodesic area is stored.
- **Boundaries are user-drawn outlines for reference only — never presented as legally verified
  parcel boundaries.** The UI says so wherever they appear.
- Drawing uses a custom click-to-add-vertex tool on an editable `google.maps.Polygon`, because
  Google's Drawing Library (DrawingManager) is deprecated and slated for removal.

---

## Testing

```bash
pnpm test
```

- **API unit tests** (`apps/api/test/unit.test.ts`): invoice status derivation with exact decimals,
  permission matrix, application workflow, Zod schemas, scope-helper precedence.
- **API integration tests** (`apps/api/test/api.test.ts`, Supertest against a real
  PostgreSQL/PostGIS `estatehub_test` database — the setup refuses to run against any database whose
  name lacks `_test`): authentication and session revocation, validation errors, cross-organization
  isolation for reads and writes, property-scoped managers, manager/tenant permission boundaries,
  lease occupancy and the one-active-lease rule, idempotent invoice generation, partial/full
  payments and overpayment refusal, Stripe-not-configured behavior, renewal and termination,
  PostGIS bbox filtering, boundary validation/area, audit log contents and immutability.
- **Web unit tests** (`apps/web/src/lib/format.test.ts`): formatting and API client helpers.

---

## Known limitations

- **Email:** no outbound email provider. Invitation links are shown to the inviter to share;
  notification preferences are stored and notifications are delivered in-app only.
- **Payments:** Stripe Checkout is implemented but optional and was not exercised against a live
  Stripe account; refunds and payment reversal are not implemented. Rent invoices are full-month
  (no proration), and late fees are created manually as one-off invoices.
- **Screening:** applications have provider-agnostic screening fields but no screening vendor is integrated.
- **Maps:** requires your own Google keys; Street View availability depends on Google imagery.
  Map-explorer boundaries are shown on each property's Map tab, not on the portfolio map.
- **Scheduler:** jobs run in-process hourly; use a dedicated worker/cron when running multiple API instances.
- **Billing:** the plan and Stripe customer are modelled per organization, but no subscription is charged.
- **Roles:** the four roles are fixed (custom roles would build on the same permission keys).
- A property-restricted manager cannot see a tenant until that tenant has a lease on one of their properties.
- Organizations cannot be deleted through the app (audit history is retained by design).
# estate-hub
