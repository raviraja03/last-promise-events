# API Contracts — `/api/v1`

**Date:** 2026-12-16
**Status:** Proposed. **None of these endpoints exist yet.** The live API is the website set listed in REPOSITORY_AUDIT.md §4, and it stays unchanged.
**Source of truth once implemented:** zod schemas in `packages/contracts`. This document describes them; the code wins if they ever disagree.

## 1. Conventions

| Topic | Rule |
|---|---|
| Base URL | `https://lastpromiseevents.com/api/v1`. Staging uses its own origin. The apps read it from `EXPO_PUBLIC_API_BASE_URL`. |
| Format | JSON, UTF-8. Request bodies are capped at 64 KB; uploads go directly to storage. |
| Naming | Bodies and responses use `camelCase` (the existing admin API's snake_case output is not copied into v1). |
| Authentication | `Authorization: Bearer <sessionToken>` on everything except `auth/*` (where noted) and public catalogue reads. |
| Client header | `X-Client: consumer/1.0.0 (ios 27.2)` or `partner/1.0.0 (android 15)`. If the version is below `MIN_SUPPORTED_*_VERSION`, the server answers `426 UPGRADE_REQUIRED`. |
| Idempotency | `Idempotency-Key: <uuid v4>` is **required** on `POST` creates: enquiries, quotations send/accept, bookings transitions, messages, reviews. A repeat with the same key and body returns the original response. |
| Request ID | Every response carries `X-Request-Id`, which is also echoed in error bodies. |
| Pagination | Cursor-based: `?limit=20&cursor=<opaque>` → `{ items, nextCursor }`, where `nextCursor` is null at the end. `limit` is at most 50. |
| Dates | Dates are ISO `YYYY-MM-DD`; timestamps are ISO-8601 UTC. |
| Money | `{ amountMinor: number, currency: "INR" }`. Values are integers in paise and are never floats. |
| Caching | `Cache-Control: no-store` on authenticated responses. Public catalogue: `public, max-age=60`. |

**Success envelope.**
- A single resource is returned as the object itself.
- Lists are `{ "items": [...], "nextCursor": "…" | null }`.
- Bodiless actions return `204`.

**Error envelope.**

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "Please review the highlighted fields.",
             "fields": { "email": ["Enter a valid email address."] } },
  "requestId": "req_…" }
```

| HTTP | `code` examples |
|---|---|
| 400 | `BAD_REQUEST`, `IDEMPOTENCY_KEY_REQUIRED` |
| 401 | `UNAUTHENTICATED`, `SESSION_EXPIRED`, `INVALID_CREDENTIALS` |
| 403 | `EMAIL_NOT_VERIFIED`, `ACCOUNT_SUSPENDED`, `INSUFFICIENT_ROLE` (only when the caller already knows the resource exists, for example a STAFF member in their own business) |
| 404 | `NOT_FOUND` (also returned for resources the caller may not access) |
| 409 | `CONFLICT`, `ALREADY_EXISTS`, `INVALID_TRANSITION`, `QUOTATION_EXPIRED` |
| 413 / 415 | `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE` |
| 422 | `VALIDATION_FAILED` (with `fields`) |
| 426 | `UPGRADE_REQUIRED` |
| 429 | `RATE_LIMITED`, plus a `Retry-After` header |
| 503 | `SERVICE_UNAVAILABLE` (for example, no database configured) |

The existing `apps/consumer/src/shared/api/apiClient.ts` reads top-level `message`, `error` and `code`. `@lp/api-client` will read `error.code`, `error.message` and `error.fields`.

## 2. Shared types (from `@lp/contracts`)

```ts
type Me = {
  id: string; email: string; emailVerified: boolean; platformRole: 'USER' | 'SUPPORT' | 'ADMIN';
  profile: { fullName: string; city: string | null; phone: string | null; avatarUrl: string | null;
             preferredContactMethod: 'email' | 'phone' | 'whatsapp' };
  memberships: Array<{ businessId: string; businessName: string; role: 'OWNER' | 'MANAGER' | 'STAFF';
                       businessStatus: 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
                       verificationStatus: 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'RESUBMISSION_REQUIRED';
                       permissions: string[] }>;   // derived server-side, display only
};
type Money = { amountMinor: number; currency: 'INR' };
type BusinessCard = { id; slug; displayName; city; primaryCategory: { slug; name };
                      logoUrl: string | null; rating: { average: number | null; count: number };
                      startingPrice: Money | null };
```

## 3. Authentication and account

| Method | Path | Auth | Request → Response |
|---|---|---|---|
| POST | `/auth/register` | none | `{ email, password, fullName, phone?, acceptTerms: true }` → `202 { verificationRequired: true }`. If the email is already registered, the response is still `202` and the owner gets an email instead (prevents account enumeration). |
| POST | `/auth/email/verify` | none | `{ token }` → `204` |
| POST | `/auth/email/resend` | none | `{ email }` → `202` |
| POST | `/auth/sessions` | none | `{ email, password, app: 'CONSUMER' \| 'PARTNER', deviceName? }` → `201 { token, expiresAt, me: Me }`. Rate-limited per IP and per email. |
| DELETE | `/auth/sessions/current` | bearer | → `204` |
| DELETE | `/auth/sessions` | bearer | Revokes all other sessions → `204` |
| POST | `/auth/password/forgot` | none | `{ email }` → `202` (always) |
| POST | `/auth/password/reset` | none | `{ token, newPassword }` → `204`; revokes all sessions |
| POST | `/auth/password/change` | bearer | `{ currentPassword, newPassword }` → `204`; revokes other sessions |
| GET | `/me` | bearer | → `Me` |
| PATCH | `/me` | bearer | `{ fullName?, city?, phone?, preferredContactMethod?, avatarMediaId? }` → `Me` |
| DELETE | `/me` | bearer | `{ password }` → `204`; anonymises the account (DATABASE_DESIGN.md §5) |
| POST | `/devices` | bearer | `{ expoPushToken, platform, app }` → `204` (upsert) |
| DELETE | `/devices/{expoPushToken}` | bearer | → `204` |

**Password policy:**
- At least 12 characters, at most 128.
- Checked against a small built-in list of common passwords.
- Hashed with scrypt, using the same parameters as `scripts/hash-admin-password.mjs`.

## 4. Catalogue and discovery (Consumer)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/categories` | public | The category tree, active categories only |
| GET | `/businesses?q&category&city&sort=relevance\|rating\|newest&cursor&limit` | public | Returns `BusinessCard[]`, verified and published businesses only |
| GET | `/businesses/{slug}` | public | Full public profile. Contact fields are included only if the caller has an enquiry with this business. |
| GET | `/businesses/{slug}/services` | public | Published services only |
| GET | `/businesses/{slug}/portfolio` | public | Published items, with media URLs |
| GET | `/businesses/{slug}/reviews?cursor` | public | Published reviews |
| GET | `/me/saved-businesses?cursor` | bearer | `BusinessCard[]` |
| PUT / DELETE | `/me/saved-businesses/{businessId}` | bearer | `204` |

## 5. Events, enquiries, quotations, bookings (Consumer)

| Method | Path | Notes |
|---|---|---|
| GET / POST | `/events` | The caller's own events. POST body: `{ title, eventType, eventDate?, dateFlexible, city, location?, expectedGuests?, budgetRange?, notes? }` |
| GET / PATCH / DELETE | `/events/{id}` | DELETE is allowed only while there are no bookings; otherwise use `PATCH {status:'CANCELLED'}` |
| GET | `/enquiries?eventId&status&cursor` | The caller's own enquiries |
| POST | `/enquiries` | Idempotent. `{ businessId, eventId, vendorServiceId?, message }` → `201 Enquiry`. Requires a verified email. `409 ALREADY_EXISTS` returns `{ existingId }`. |
| GET | `/enquiries/{id}` | Includes `conversationId` and a summary of its quotations |
| POST | `/enquiries/{id}/withdraw` | `{ reason? }` |
| GET | `/quotations?enquiryId&status&cursor` | Only quotations that have been sent to the caller |
| GET | `/quotations/{id}` | Opening it marks it VIEWED (server side) |
| POST | `/quotations/{id}/accept` | Idempotent → `201 Booking` (PENDING_VENDOR_CONFIRMATION). `409 QUOTATION_EXPIRED` / `INVALID_TRANSITION`. |
| POST | `/quotations/{id}/decline` | `{ reason? }` |
| GET | `/bookings?upcoming&status&cursor` | |
| GET | `/bookings/{id}` | Includes the `history[]` |
| POST | `/bookings/{id}/cancel` | `{ reason }`. Allowed from PENDING_VENDOR_CONFIRMATION or CONFIRMED. |
| POST | `/bookings/{id}/review` | Idempotent. `{ rating 1–5, title?, body? }`. Only when COMPLETED, once per booking. |

## 6. Partner (business-scoped)

Every path is under `/businesses/{businessId}` and requires an `ACTIVE` membership. The role column gives the minimum role needed.

| Method | Path | Min role | Notes |
|---|---|---|---|
| POST | `/businesses` (no prefix) | any verified user | `{ displayName, primaryCategoryId, city, serviceAreas[], description?, contactEmail?, contactPhone? }` → `201`. The caller becomes OWNER and the business starts as DRAFT. |
| GET / PATCH | `` (the business itself) | STAFF / MANAGER | Read-only fields: `slug`, `status`, `verificationStatus`, rating |
| GET | `/dashboard` | STAFF | Counts only |
| GET / POST | `/verification` | OWNER | POST `{ documents: [{ documentType, mediaId, referenceLast4? }] }` → status PENDING |
| GET / POST | `/services` | STAFF / MANAGER | |
| PATCH / DELETE | `/services/{serviceId}` | MANAGER | DELETE archives the service |
| GET / POST | `/portfolio` | STAFF / MANAGER | |
| PATCH / DELETE | `/portfolio/{itemId}` | MANAGER | `{ mediaIds[] }` sets the image order |
| GET | `/enquiries?status&cursor` | STAFF | Leads |
| GET | `/enquiries/{enquiryId}` | STAFF | Marks NEW as VIEWED |
| POST | `/enquiries/{enquiryId}/decline` | MANAGER | `{ reason }` |
| GET / POST | `/quotations` | STAFF / MANAGER | POST `{ enquiryId, items: [{ vendorServiceId?, description, quantity, unitPriceMinor }], discountMinor?, taxMinor?, taxNote?, validUntil?, terms? }` creates a DRAFT; the server computes the totals |
| PATCH | `/quotations/{qid}` | MANAGER | DRAFT only |
| POST | `/quotations/{qid}/send` | MANAGER | Idempotent. Earlier versions become SUPERSEDED. Sends a notification to the consumer. |
| POST | `/quotations/{qid}/withdraw` | MANAGER | |
| GET | `/bookings?from&to&status&cursor` | STAFF | |
| GET | `/bookings/{bid}` | STAFF | |
| POST | `/bookings/{bid}/confirm` \| `/decline` \| `/complete` \| `/cancel` | MANAGER | `{ reason? }`; state machine enforced |
| POST | `/reviews/{reviewId}/reply` | MANAGER | Once per review |
| GET | `/calendar?from&to` | STAFF | Bookings and blocks |
| POST / DELETE | `/availability-blocks[/{id}]` | MANAGER | |
| GET / POST | `/members` | STAFF / OWNER | POST `{ email, role }` sends an invitation (MANAGER may invite STAFF only) |
| PATCH / DELETE | `/members/{memberId}` | OWNER | At least one OWNER must remain |
| POST | `/invitations/accept` (no prefix) | bearer | `{ token }` |

## 7. Messaging and notifications (both apps)

| Method | Path | Notes |
|---|---|---|
| GET | `/conversations?as=consumer` or `?businessId=` | Threads ordered by `lastMessageAt`, with `unreadCount` |
| GET | `/conversations/{id}/messages?cursor` | Participants only (the consumer, or members of the business) |
| POST | `/conversations/{id}/messages` | Idempotent. `{ body, attachmentMediaId? }` |
| POST | `/conversations/{id}/read` | `204` |
| GET | `/notifications?app&cursor` | |
| POST | `/notifications/read` | `{ ids?: string[], all?: true }` |
| GET / PUT | `/me/notification-preferences` | Per-type toggles per app |

Push payloads contain `{ type, entityType, entityId }` only. The app fetches the details over the API.

## 8. Uploads

| Method | Path | Notes |
|---|---|---|
| POST | `/uploads` | `{ purpose: 'AVATAR' \| 'BUSINESS_LOGO' \| 'BUSINESS_COVER' \| 'PORTFOLIO' \| 'VERIFICATION_DOCUMENT' \| 'MESSAGE_ATTACHMENT', businessId?, mimeType, byteSize }` → `{ mediaId, uploadUrl, headers, expiresAt }`. The server picks the bucket, PUBLIC or PRIVATE, from `purpose`. Allowed: images (jpeg, png, webp, heic) up to 10 MB, and PDF up to 10 MB for verification documents only. |
| POST | `/uploads/{mediaId}/complete` | The server checks the object's size and type, then marks it READY |

## 9. Admin (website, cookie session, not mobile)

| Path | Purpose |
|---|---|
| `GET /api/admin/verifications`, `POST /api/admin/verifications/{id}/decision` | Verification queue: `{ decision: 'APPROVED' \| 'REJECTED' \| 'RESUBMISSION_REQUIRED', reason? }` |
| `PATCH /api/admin/businesses/{id}` | Suspend or unsuspend |
| `PATCH /api/admin/reviews/{id}` | Hide or publish |

These reuse the existing admin session and same-origin checks.

## 10. Versioning policy

- **Within v1, changes are additive only:** new optional fields and new endpoints.
- **Breaking changes get a new prefix**, `/api/v2`. v1 is kept until `MIN_SUPPORTED_*_VERSION` has moved past every v1-only build.
- **Clients tolerate unknown fields** and unknown enum values (shown as "Other" or hidden).
