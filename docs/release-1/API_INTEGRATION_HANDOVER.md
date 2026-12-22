# Release 1: API integration handover

**Audience:** the customer website and mobile app developer.
**From:** the Admin Panel and API track. Phase 12 (D30), 2026-12-22.
**Status:** contract ready for integration on staging. Every example below was captured from the production-like rehearsal (`STAGING_DEPLOYMENT_REPORT.md`) on 2026-12-22, with tokens redacted.

The API track does not change the customer website or the mobile app. Your integration goes through the contracts in this document. If you need something the API does not offer, raise it with the founder; do not work around it.

## 1. Base URLs

| Environment | Base URL | State |
|---|---|---|
| Staging | `https://staging-api.lastpromiseevents.com/api/v1` | **Hostname not confirmed yet** (DNS and server pending). Use it when the founder confirms it. |
| Production | `https://api.lastpromiseevents.com/api/v1` | Approved name (D13). **Not deployed. Do not call it until launch approval.** |
| Local | `http://localhost:4000/api/v1` | `npm run dev -w api` |

**Staging is not public.** Its nginx answers only allow-listed addresses (`deploy/nginx/staging/lpe-staging-allow.conf`). Send the founder the public IPs of your office, VPN and any staging website server, and the devices you test the app from, so they can be added.

**Not the same API as the website's legacy `/api/v1`.** The website's own Next.js routes (marketplace, enquiries) stay where they are (D2, RISK-T11). This handover covers the NestJS API only.

**Browser calls and CORS.** The API answers cross-origin requests only from origins in `CORS_ALLOWED_ORIGINS` (HTTPS only). Staging allows the staging admin site only. If the website calls the API from the browser, send the founder the exact origin(s) to add. Calls from the Next.js server or the mobile app need no CORS entry.

## 2. The OpenAPI document

- **File:** `apps/api/openapi.json` (OpenAPI 3, 224 paths, 262 operations). Regenerate it with `npm run openapi -w api`.
- **Drift check:** `apps/api/test/openapi-contract.test.ts` fails the build if the committed document no longer matches the code. It also fails if a staff route lacks a security declaration, or if a `/dev/` route appears.
- **Swagger UI** (`/api/docs`) is served in development only. Staging and production answer 404.
- **Your routes:** the `public`, `health` and `webhooks` tags. Everything under `/admin/` is staff-only and needs a staff session.

## 3. Authentication contract

Release 1 has **no customer accounts** (D8: deferred). Buyers book as guests. The website and the app do not hold a user session with this API.

| Caller | How it authenticates | Notes |
|---|---|---|
| Anyone | Nothing | Catalogue, CMS, policies, media, health, support contact form |
| The buyer of one booking | `X-Booking-Token: <accessToken>` | Returned **once**, by `POST /public/bookings`. Store it with the reference (for example in the confirmation page's state or local storage). It cannot be recovered from the API. A wrong or missing token answers **404**, not 401, so a reference cannot be probed. |
| The customer of one support request | `X-Support-Token: <accessToken>` | Returned once, by `POST /public/support/tickets`. Same rules as the booking token. |
| Staff | `Authorization: Bearer <access token>` | Admin site only. Not for your apps. |

Tokens are bearer secrets. Send them in the header only, never in a URL, never in analytics, logs or error reports.

## 4. Envelope and error format

Every response is JSON with a `requestId` (also in the `X-Request-Id` response header). Send your own `X-Request-Id` (a UUID) to correlate logs; the API echoes it.

Success:

```json
{ "success": true, "data": { … }, "meta": { … }, "requestId": "4fe9e639-2401-4688-a5d8-c49853f4bf2b" }
```

Failure:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Some fields are missing or invalid.",
    "details": [
      { "path": "buyer.email", "message": "Invalid email address" },
      { "path": "items", "message": "Too small: expected array to have >=1 items" }
    ],
    "fields": {
      "buyer.email": "Invalid email address",
      "items": "Too small: expected array to have >=1 items"
    }
  },
  "requestId": "d8a23ba6-cc90-49fa-a832-85e11bc1fe79"
}
```

**Branch on `error.code`, never on `message`.** Messages may change. Codes are only ever added, never renamed. `fields` appears only on `VALIDATION_FAILED`; use it to show errors next to form fields. Some conflicts carry a more precise reason in `details[].code` (see §8).

| HTTP | `error.code` | Meaning for your app |
|---|---|---|
| 400 | `BAD_REQUEST` | Malformed request, for example an invalid cursor |
| 400 | `IDEMPOTENCY_KEY_REQUIRED` | The booking request had no `Idempotency-Key` |
| 400 | `INVALID_TOKEN` | A link or code is invalid or expired |
| 404 | `NOT_FOUND` | Not found, unpublished, or the booking/support token is wrong |
| 409 | `CONFLICT` | State conflict; read `details[].code` |
| 409 | `SOLD_OUT` | Not enough seats left |
| 409 | `INVALID_TRANSITION` | The booking cannot do that now (for example cancel an expired booking) |
| 413 | `PAYLOAD_TOO_LARGE` | Body too large |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Send `Content-Type: application/json` |
| 422 | `VALIDATION_FAILED` | Field errors in `fields` |
| 429 | `RATE_LIMITED` | Too many requests. Wait for `Retry-After` seconds. |
| 500 | `INTERNAL_ERROR` | Show a generic error and quote `requestId` to support |
| 503 | `SERVICE_UNAVAILABLE` | Temporarily down; retry later |

The full list is `apps/api/src/common/http/error-codes.ts`.

## 5. Pagination

Two styles. The OpenAPI document says which one each list uses.

| Style | Query | `meta` | Used by |
|---|---|---|---|
| Cursor | `?limit=20&cursor=<opaque>` (`limit` 1–100, default 20) | `{ "limit": 1, "nextCursor": "eyJzIjoi…" }`; `nextCursor: null` on the last page | Public lists: `GET /public/events`, `GET /public/blog` |
| Page | `?page=1&pageSize=20` (`pageSize` 1–100) | `{ "page", "pageSize", "totalItems", "totalPages" }` | Staff tables |

Treat the cursor as opaque: pass back exactly what you received. A tampered or stale cursor answers 400 `BAD_REQUEST`.

## 6. Versioning policy

- The version is in the path: `/api/v1`. Release 1 ships **v1** only.
- Within v1 we **only add**: new endpoints, new optional request fields, new response fields, new error codes. Your client must ignore response fields it does not know.
- A breaking change (removing or renaming a field, changing a type or meaning, making an optional input required) goes to **`/api/v2`**, announced to you in writing before it ships. **Proposed, for the founder to confirm:** v1 then stays available for at least 90 days.
- Changes are recorded in `docs/architecture/DECISION_LOG.md` and visible as a diff of `apps/api/openapi.json`.
- `426 UPGRADE_REQUIRED` exists for the mobile app to force an update. Release 1 never sends it.

**Phase 12 addition (additive):** `GET /public/events` items and `GET /public/events/{slug}` now carry `id`. That is the `eventId` the booking request needs. Before this, a client could not book from the public API alone.

## 7. Catalogue

`GET /public/events?limit=1`:

```json
{
  "success": true,
  "data": [
    {
      "id": "7438fcaf-4513-4ded-bc7c-437081e30235",
      "slug": "e2e-night-261222140560bc",
      "title": "E2E Night 261222140560bc",
      "summary": "End-to-end staging check",
      "startsAt": "2026-12-22T16:05:43.810Z",
      "endsAt": "2026-12-22T20:05:43.810Z",
      "timezone": "Asia/Kolkata",
      "category": { "slug": "e2e-concerts-261222140560bc", "name": "E2E Concerts 261222140560bc" },
      "city": { "slug": "e2e-city-261222140560bc", "name": "E2E City 261222140560bc" },
      "venue": { "name": "E2E Hall 261222140560bc", "locality": null },
      "coverUrl": "/api/v1/public/media/be8a9ec9-db54-4b62-9040-27adf11fdbe3",
      "fromPriceMinor": 50000,
      "currency": "INR"
    }
  ],
  "meta": { "limit": 1, "nextCursor": "eyJzIjoiMjAyNi0xMi0yMlQxNjowNTo0My44MTBaIiwiaSI6Ijc0MzhmY2FmLTQ1MTMtNGRlZC1iYzdjLTQzNzA4MWUzMDIzNSJ9" },
  "requestId": "bde2cc1f-6a7f-4080-9d84-d332bb28e5c7"
}
```

Filters: `q`, `category`, `city` (slugs), `dateFrom`, `dateTo`, `priceMin`, `priceMax` (paise), `includePast`. `GET /public/events/{slug}` adds the description, venue address, cover, schedule, gallery, tags, SEO fields and the **active ticket types**:

```json
"ticketTypes": [
  { "id": "9e00b907-8b54-4d9f-903d-5d86ca89dfef", "name": "General", "kind": "GENERAL", "description": null,
    "priceMinor": 50000, "currency": "INR", "minPerOrder": 1, "maxPerOrder": 10,
    "salesStartAt": null, "salesEndAt": null, "onSale": true }
]
```

**Money is always integer paise** (`…Minor`, `50000` = ₹500.00) with `currency: "INR"`. Times are ISO 8601 UTC; show them in the event's `timezone`.

Media: `coverUrl` is a path on the API host (`/api/v1/public/media/{id}`). Prefix it with the API origin. Images are cacheable for a year (`immutable`).

Other public content: `GET /public/cities`, `/categories`, `/tags`, `/pages/{slug}`, `/policies/{slug}` (privacy, terms, refund: **texts not yet approved**, D15), `/blog`, `/blog/{slug}`, `/faqs`, `/banners`, `/testimonials`. See `docs/architecture/CATALOGUE_CMS_API.md`.

## 8. Booking contract

Detail: `docs/architecture/BOOKINGS_PAYMENTS_API.md`.

**Flow:** create (seats held 10 minutes) → checkout → buyer pays at the gateway → the gateway's webhook confirms on the server → you poll the booking → tickets.

### 8.1 Create

`POST /public/bookings` with `Idempotency-Key: <a new UUID per booking attempt>`:

```json
{
  "eventId": "7438fcaf-4513-4ded-bc7c-437081e30235",
  "buyer": { "name": "Asha Example", "email": "asha@example.com", "phone": "+919800000001" },
  "items": [{ "ticketTypeId": "9e00b907-8b54-4d9f-903d-5d86ca89dfef", "quantity": 1 }]
}
```

`201`:

```json
{
  "success": true,
  "data": {
    "booking": {
      "reference": "LPB-E7500Q2S",
      "status": "PENDING_PAYMENT",
      "event": { "id": "7438fcaf-…", "title": "E2E Night 261222140560bc", "slug": "e2e-night-261222140560bc",
                 "startsAt": "2026-12-22T16:05:43.810Z", "endsAt": "2026-12-22T20:05:43.810Z",
                 "timezone": "Asia/Kolkata", "cityId": "1b4a8845-…" },
      "buyer": { "name": "Asha Example", "email": "asha@example.com", "phone": "+919800000001" },
      "items": [{ "ticketTypeId": "9e00b907-…", "ticketTypeName": "General", "ticketKind": "GENERAL",
                  "unitPriceMinor": 50000, "quantity": 1, "lineTotalMinor": 50000 }],
      "ticketCount": 1,
      "subtotalMinor": 50000, "feeMinor": 0, "taxMinor": 0, "totalMinor": 50000, "currency": "INR",
      "pricingProvisional": true,
      "holdExpiresAt": "2026-12-22T14:35:06.300Z",
      "confirmedAt": null, "cancelledAt": null, "expiredAt": null,
      "createdAt": "2026-12-22T14:25:07.713Z"
    },
    "accessToken": "<returned once: store it>",
    "checkout": {
      "provider": "fake",
      "providerOrderId": "fake_order_OjXRR7A7gTPd",
      "amountMinor": 50000,
      "currency": "INR",
      "simulator": "/api/v1/dev/fake-gateway/orders/fake_order_OjXRR7A7gTPd/pay"
    },
    "replayed": false
  },
  "requestId": "af3182ce-9fc1-46a3-96b8-48ff241f8827"
}
```

Rules:

- **Prices come from the server.** Never send amounts. `pricingProvisional: true` and zero fee and tax until D11 (fees, GST) is decided. Show the total as provisional if the founder asks you to.
- **Idempotency.** A retry with the same key and the same body returns the same booking with `replayed: true` (`201`). Generate a new key only for a new attempt, not for a network retry.
- **Limits.** At most 20 tickets per booking, and each ticket type's `minPerOrder`/`maxPerOrder`. One open (unpaid) booking per buyer per event: a second answers 409 `CONFLICT` with `details[].code` `ACTIVE_BOOKING_EXISTS`; pay or cancel the first. Reusing an `Idempotency-Key` with a different body answers 409 `IDEMPOTENCY_KEY_REUSED`.
- **Holds** last 10 minutes (`holdExpiresAt`). An unpaid booking then becomes `EXPIRED` and its seats return to sale.
- **Errors:** 400 `IDEMPOTENCY_KEY_REQUIRED`; 422 `VALIDATION_FAILED`; 404 "This event is not available" (unknown or unpublished); 409 `SOLD_OUT` (`details[].path` names the line); 409 `CONFLICT` with `details[].code` `EVENT_NOT_ON_SALE` or `EVENT_ENDED`.

### 8.2 Read, checkout, cancel

All three need `X-Booking-Token`.

| Call | Returns |
|---|---|
| `GET /public/bookings/{reference}` | The booking (the `booking` object above) |
| `POST /public/bookings/{reference}/checkout` | The `checkout` object: starts or resumes payment. Same gateway order on retry. |
| `POST /public/bookings/{reference}/cancel` | The cancelled booking. Unpaid bookings only. |

Booking `status` values: `PENDING_PAYMENT`, `PAYMENT_FAILED` (retry checkout), `CONFIRMED`, `CANCELLED`, `EXPIRED`.

**A paid booking cannot be cancelled yet.** Refunds wait for D11. The API answers:

```json
{
  "success": false,
  "error": {
    "code": "CONFLICT",
    "message": "This booking is paid. Cancelling it needs a refund, which is not available yet (D11).",
    "details": [{ "path": "status", "message": "…", "code": "REFUND_REQUIRED" }]
  },
  "requestId": "a5ce5d29-ae21-474d-9998-6e29f7667283"
}
```

Show the buyer the support route instead (§11).

## 9. Payment contract

- **Only a test-mode gateway exists** (`provider: "fake"`). D6 (real gateway) is open. **Production refuses to start with it**, so no real money can move.
- **Never trust the browser for payment status.** The booking becomes `CONFIRMED` only when the gateway's **signed server-to-server webhook** (`POST /webhooks/<provider>`) arrives. Your app polls `GET /public/bookings/{reference}` after the buyer returns from the gateway, every 2–3 seconds for up to a minute, then offers "check again".
- **Staging test mode:** `POST {checkout.simulator}` with `{"outcome": "captured"}` (or `"failed"`) plays the gateway's part and delivers a signed webhook. It exists on staging only. Production answers 404 and its nginx blocks the path.
- **When the real gateway arrives** (D6), the `checkout` object gains that gateway's fields (for example a key ID and order ID for its checkout widget), and `simulator` disappears. That is an additive change. The confirm-by-webhook and poll flow stays the same. We will send you the new fields before they ship.
- **Card details never touch our API or your app.** The gateway's own page or widget collects them.

## 10. Tickets and the ticket validation contract

`GET /public/bookings/{reference}/tickets` (`X-Booking-Token`), once `CONFIRMED`:

```json
{
  "success": true,
  "data": {
    "status": "CONFIRMED",
    "tickets": [
      {
        "number": "LPB-E7500Q2S-01",
        "ticketTypeName": "General",
        "holderName": "Asha Example",
        "status": "VALID",
        "checkedInAt": null,
        "qr": { "payload": "LPT1.<token: redacted>", "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" …>" }
      }
    ]
  },
  "requestId": "…"
}
```

- **One ticket per seat.** Show `qr.svg` as is (it is a complete SVG), or render `qr.payload` with any QR library. The payload holds only a random token. The API stores just its hash, so a lost payload cannot be rebuilt: the ticket is reissued by staff, which voids the old code.
- **No transfers and no attendee names** in Release 1 (D26). `holderName` is the buyer.
- Ticket `status`: `VALID`, `CHECKED_IN`, `CANCELLED`.
- The tickets also arrive by e-mail (`ticket.delivered`, one QR image per ticket attached).
- **Validation at the gate is staff-only.** Staff scan with the admin site (`POST /admin/check-in/events/{eventId}/scan`, permission `checkin.scan`). The answer is one verdict: `ADMITTED` (once), `DUPLICATE`, `INVALID`, `WRONG_EVENT`, `CANCELLED`, `NOT_OPEN` or `CLOSED`. The gate opens 4 hours before the start. **Customer apps never validate tickets**, and there is no offline mode. Detail: `docs/architecture/TICKETING_CHECKIN_API.md`.

## 11. Support

| Call | Auth | Notes |
|---|---|---|
| `POST /public/support/tickets` | none | `{name, email?, phone?, subject, category, message}`. `message` is at least 5 characters. Without an e-mail the customer gets no e-mail updates and must keep the token. Returns the ticket and its `accessToken` once. 5 a minute. |
| `POST /public/support/bookings/{reference}/tickets` | `X-Booking-Token` | Same, linked to the booking |
| `GET /public/support/tickets/{number}` | `X-Support-Token` | The conversation. Staff internal notes are never included. |
| `POST /public/support/tickets/{number}/messages` | `X-Support-Token` | `{message}`. 10 a minute. |

`201` example:

```json
{
  "success": true,
  "data": {
    "ticket": {
      "number": "LPS-E4RDX08T", "subject": "Ticket question", "category": "BOOKING", "status": "NEW",
      "createdAt": "2026-12-22T14:25:13.353Z", "resolvedAt": null, "resolution": null, "orderReference": null,
      "messages": [{ "from": "CUSTOMER", "body": "Where are my tickets?", "createdAt": "2026-12-22T14:25:13.358Z" }]
    },
    "accessToken": "<returned once: store it>"
  },
  "requestId": "b63a69b0-faa2-4a05-804d-182d682cc82f"
}
```

## 12. Notification contracts

The API sends every Release 1 message itself, by **e-mail**, through the worker. Your apps do not send them and must not duplicate them.

| Template | Recipient | When |
|---|---|---|
| `booking.confirmed` | Buyer | Booking confirmed |
| `payment.captured` | Buyer | Payment captured |
| `ticket.delivered` | Buyer | Tickets issued (QR images attached) |
| `booking.cancelled` | Buyer | Booking cancelled |
| `support.ticket_received`, `support.reply`, `support.ticket_resolved` | Customer | Support updates |

**Locked:** SMS (DLT registration, D7), WhatsApp (not approved), `event.reminder` (founder approval), `refund.updated` (D11), and **push**. For push, the proposed payload is `title` (≤ 65 characters), `body` (≤ 240), and data fields `template` and the booking reference, with no other personal data. There is **no device-registration endpoint yet**. It needs customer accounts (D8) and the founder's approval. Detail: `docs/architecture/NOTIFICATIONS_SUPPORT_API.md` §6.

## 13. Rate limits

Per client IP. Over the limit, the API answers 429 `RATE_LIMITED` with `Retry-After`. nginx's own limit also answers 429, but with a plain body and no `Retry-After`: **treat any 429 as "slow down", whatever the body**, and wait a few seconds.

| Route | API limit | nginx limit (staging and production) |
|---|---|---|
| `POST /public/bookings` | 10 a minute | 30 a minute, burst 20 (checkout zone) |
| Booking read | 60 a minute | 30 a minute, burst 20 (all `/public/bookings` routes share the checkout zone) |
| Booking checkout and cancel | 20 a minute | as above |
| Support: create / read / message | 5 / 60 / 10 a minute | 10 a minute, burst 5 |
| Everything else | 120 a minute | 300 a minute |

The API sees the real client IP only through this track's nginx (it overwrites `X-Forwarded-For`). If the website's server calls the API on behalf of many buyers, all of them share the server's IP and its limits. Tell the founder before going live if you plan that, so the limits can be agreed.

## 14. Health

- `GET /api/v1/health/live`: 200 while the process runs.
- `GET /api/v1/health/ready`: 200 only when the database, Redis and object storage answer. On the public hosts it is restricted to the monitoring allow-list (nginx). Use `/live` for a simple status check.

## 15. What to test on staging (suggested)

1. List and open an event; book 1 ticket; pay in test mode with `captured`; poll until `CONFIRMED`; show the tickets; check the e-mails.
2. Pay with `failed`; see `PAYMENT_FAILED`; retry checkout; pay.
3. Book the last seat in two browsers; one gets 409 `SOLD_OUT`.
4. Leave a booking unpaid for 10 minutes; see `EXPIRED`.
5. Cancel an unpaid booking. Try to cancel a paid one (409, `REFUND_REQUIRED`).
6. Raise a support request; read it back with the token; reply.
7. Show a validation error from `fields`; show a 429 politely.

Report contract defects with the `requestId`. Product questions go to the founder.
