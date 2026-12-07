# EstateHub API reference

Base URL: `http://localhost:8000/api` · JSON over HTTPS in production.

## Conventions

**Authentication.** Sign in with `POST /auth/login`; the API sets an `httpOnly` cookie `eh_session`
(browsers send it with `credentials: "include"`). API clients may instead send
`Authorization: Bearer <token>` using the `token` returned by login/register.

**Organization scope.** Everything except `/auth/*`, `/public/*`, `/platform/*` and `/webhooks/*`
runs in the session's active organization (`POST /auth/switch-organization`). Records from other
organizations — or, for property-restricted managers, other properties — respond `404`.

**Responses.**

```jsonc
// success
{ "success": true, "data": { ... }, "meta": { "page": 1, "pageSize": 25, "total": 42, "totalPages": 2 } }
// failure
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Some fields are invalid",
  "details": { "email": ["Enter a valid email address"] } } }
```

Error codes: `BAD_REQUEST` 400 · `UNAUTHENTICATED` 401 · `FORBIDDEN` / `NO_ORGANIZATION` 403 ·
`NOT_FOUND` 404 · `CONFLICT` 409 · `PAYLOAD_TOO_LARGE` 413 · `VALIDATION_ERROR` 422 ·
`RATE_LIMITED` 429 · `INTERNAL_ERROR` 500 · `INTEGRATION_ERROR` 502 · `INTEGRATION_NOT_CONFIGURED` 503.

**Lists** accept `page`, `pageSize` (≤200), `search`, `sort`, `order` (`asc|desc`) plus the filters
listed below. **Money** is a decimal string (`"1450.00"`); **dates** are `YYYY-MM-DD` or ISO-8601.
**Uploads** use `multipart/form-data` with `files` (one or more); endpoints that take structured
input alongside files expect it as JSON in a `data` field.

Permissions in brackets refer to the matrix in `packages/types/src/permissions.ts`.

## Auth & profile

| Method | Path | Description |
|---|---|---|
| POST | `/auth/register` | Create user + organization (caller becomes Owner). Body: `firstName, lastName, email, password, organizationName` |
| POST | `/auth/login` | `email, password` → session (+ `token`) |
| POST | `/auth/logout` | Revoke the session and clear the cookie |
| GET | `/auth/me` | Session: user, organization, role, permissions, memberships, tenantId |
| POST | `/auth/switch-organization` | `organizationId` (members, or any org for Super Admins) |
| PATCH | `/auth/profile` | `firstName, lastName, phone` |
| POST | `/auth/change-password` | `currentPassword, newPassword` (signs out other sessions) |
| GET | `/auth/invitations/:token` | Preview an invitation |
| POST | `/auth/invitations/accept` | `token, password` (+ `firstName, lastName` for new users) |

## Organization & administration

| Method | Path | Permission |
|---|---|---|
| GET / PATCH | `/organizations/current` | any member / `org:manage` |
| PUT | `/organizations/current/notification-settings` | `org:manage` |
| GET | `/organizations/current/billing` | `billing:manage` |
| GET | `/organizations/current/members` | `member:read` — members + pending invitations |
| POST | `/organizations/current/invitations` | `member:manage` — `email, role` (OWNER/MANAGER); returns `acceptUrl` |
| DELETE | `/organizations/current/invitations/:id` | `member:manage` |
| PATCH | `/organizations/current/members/:id` | `member:manage` — `role, status, propertyScope, propertyIds[]` |
| DELETE | `/organizations/current/members/:id` | `member:manage` |
| GET | `/audit-logs` | `audit:read` — filters `entityType, actorId, action` |
| GET | `/notifications` · POST `/notifications/:id/read` · POST `/notifications/read-all` | current user |
| GET | `/platform/organizations` | Super Admin only |

## Properties & map

| Method | Path | Notes |
|---|---|---|
| GET | `/properties` | [property:read] filters `type, status, includeArchived`; includes unit/occupancy/rent/balance stats |
| GET | `/properties/options` | id + name list for selects |
| POST | `/properties` | [property:write] geocodes the address (or uses `latitude/longitude/placeId`); response includes `geocoding`: `PROVIDED · GEOCODED · NOT_CONFIGURED · NOT_FOUND · FAILED` |
| GET | `/properties/:id` | detail with location, boundary, images, stats |
| PATCH | `/properties/:id` | [property:write] re-geocodes when the address changes, or with `regeocode: true` |
| DELETE | `/properties/:id` | [property:archive] archives (soft delete); 409 with active leases |
| POST | `/properties/:id/archive` · `/restore` | [property:archive] |
| GET | `/properties/map` | markers: filters `search, type` (comma list), `status, minOccupancy, maxOccupancy, bbox=south,west,north,east` (PostGIS); also returns `missingCoordinates` |
| GET | `/properties/:id/nearby?radiusKm=5` | PostGIS `ST_DWithin` |
| PUT / DELETE | `/properties/:id/boundary` | [property:boundary] `geojson` Polygon (closed ring, `[lng,lat]`), `notes`; invalid polygons → 422 |
| POST | `/properties/:id/images` | [property:write] multipart `files` (JPG/PNG/WebP ≤10 MB), optional `caption` |
| POST | `/properties/:id/images/:imageId/primary` · DELETE `/properties/:id/images/:imageId` | [property:write] |
| GET | `/properties/:id/images/:imageId/file` | streams an uploaded photo |

## Units, tenants, applications, leases

| Method | Path | Notes |
|---|---|---|
| GET / POST | `/units` | filters `propertyId, status, includeArchived` · create: `propertyId, unitNumber, bedrooms, bathrooms, squareFeet, marketRent, securityDeposit, status, availableFrom, notes` |
| GET / PATCH / DELETE | `/units/:id` | DELETE archives; `POST /units/:id/archive` · `/restore` |
| GET / POST | `/tenants` | filters `status, propertyId, includeArchived` · `GET /tenants/options` |
| GET / PATCH / DELETE | `/tenants/:id` | DELETE archives (409 with an active lease) |
| POST | `/tenants/:id/invite` | [tenant:invite] creates a portal invitation, returns `acceptUrl` |
| GET / POST | `/applications` | filters `status, propertyId`; `meta.statusCounts`; POST with `submit: true` submits immediately |
| GET / PATCH | `/applications/:id` | editable until decided |
| POST | `/applications/:id/status` | [application:review] `status, decisionNotes`; enforced transitions; `APPROVED` creates/links a tenant |
| PUT | `/applications/:id/screening` | `screeningStatus, screeningProvider, screeningRef` |
| GET / POST | `/leases` | filters `status, propertyId, tenantId, expiringWithinDays` · create: `unitId, tenantIds[], primaryTenantId, startDate, endDate, monthlyRent, securityDeposit, rentDueDay, status (ACTIVE|DRAFT)` |
| GET / PATCH | `/leases/:id` | GET includes `renewalSuggestion`; PATCH supports `status: ACTIVE` (activate draft) / `EXPIRED` |
| POST | `/leases/:id/renew` | `endDate, monthlyRent, securityDeposit?` → new ACTIVE lease starting the next day |
| POST | `/leases/:id/terminate` | `terminatedAt, notes` → frees unit, voids unpaid future invoices |

## Financials

| Method | Path | Notes |
|---|---|---|
| GET | `/financials/summary?months=12&propertyId=` | scheduled rent, billed, collected, outstanding, overdue, opex, NOI, collection rate, monthly series, by property, by category |
| GET / POST | `/invoices` | filters `status, propertyId, tenantId, leaseId` · create one-off: `propertyId, unitId?, leaseId?, tenantId?, description, amount, dueDate` |
| POST | `/invoices/generate` | `period` (first of month) — one rent invoice per active lease, idempotent |
| GET | `/invoices/:id` · POST `/invoices/:id/void` | void only without payments |
| GET | `/payments` | filters `status, method, propertyId, tenantId, leaseId` |
| POST | `/payments` | [finance:write] record a payment received outside EstateHub: `invoiceId, amount, method (CASH|CHECK|BANK_TRANSFER|OTHER), paidAt, reference, notes`; refuses overpayment |
| GET | `/payments/config` | `{ stripeEnabled }` |
| POST | `/payments/checkout` | `invoiceId` → Stripe Checkout URL (503 when Stripe is not configured) |
| GET / POST | `/expenses` | filters `category, propertyId, from, to`; `meta.totalAmount` |
| GET / PATCH / DELETE | `/expenses/:id` | |
| POST | `/webhooks/stripe` | raw body, `Stripe-Signature` verified |

## Maintenance, work orders, vendors

| Method | Path | Notes |
|---|---|---|
| GET | `/maintenance` | filters `status, priority, propertyId, unitId, tenantId, vendorId` |
| POST | `/maintenance` | JSON, or multipart (`data` + photo `files`) |
| GET / PATCH | `/maintenance/:id` | PATCH `status` follows the board transitions; COMPLETED sets `completedAt` |
| POST | `/maintenance/:id/photos` | multipart `files` |
| GET / POST | `/work-orders` | filters `status, vendorId, maintenanceRequestId`; creating one advances an OPEN request |
| GET / PATCH | `/work-orders/:id` | completing with `actualCost` books a Repairs & Maintenance expense once |
| GET / POST | `/vendors` · PATCH `/vendors/:id` | `includeInactive=true` |

## Documents

| Method | Path | Notes |
|---|---|---|
| GET | `/documents` | [document:read] filters `category, propertyId, unitId, tenantId, leaseId, maintenanceRequestId, applicationId`; `meta.categoryCounts` |
| POST | `/documents` | [document:write] multipart: `files` + `category, visibility (INTERNAL|TENANT), name, description, propertyId, unitId, tenantId, leaseId, applicationId, maintenanceRequestId, workOrderId, expiresAt` |
| GET / PATCH | `/documents/:id` | metadata |
| DELETE | `/documents/:id` | [document:delete] removes the row and the stored object |
| GET | `/documents/:id/download?inline=1` | streams the file after a staff-scope or tenant-visibility check |

## Analytics

| Method | Path | Notes |
|---|---|---|
| GET | `/analytics/overview` | dashboard KPIs, revenue/occupancy/maintenance series, property performance, expirations, activity |
| GET | `/analytics/report?months=12&propertyId=` | portfolio value, annual revenue/NOI, cap rate, vacancy, collection, monthly/annual series, maintenance costs, per-property performance |

## Tenant portal (role TENANT, `portal:access`)

The tenant is taken from the session; tenants cannot query other tenants' data.

| Method | Path |
|---|---|
| GET | `/portal/dashboard` · `/portal/lease` · `/portal/invoices` · `/portal/payments` · `/portal/documents` |
| POST | `/portal/invoices/:id/checkout` (Stripe) |
| GET / POST | `/portal/maintenance` (POST: JSON or multipart with photos) · GET `/portal/maintenance/:id` · POST `/portal/maintenance/:id/photos` |
| GET / PATCH | `/portal/profile` (`phone, emergencyContactName, emergencyContactPhone`) |

## Public (no authentication, rate-limited)

| Method | Path | Notes |
|---|---|---|
| GET | `/public/properties/:id` | listing info + available units for the application form |
| POST | `/public/applications` | multipart: `data` (application JSON incl. `propertyId`) + up to 5 `files`; creates a SUBMITTED application and notifies staff |
