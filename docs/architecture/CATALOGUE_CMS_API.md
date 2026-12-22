# Event catalogue, media and CMS API (Phase 5, D23)

This is the reference for the endpoints added in Release 1 Phase 5. The live, exact contract is the OpenAPI document: run `npm run openapi -w api` (it writes `apps/api/openapi.json`), or open `/api/docs` on a development API.

General conventions are in `API_DEVELOPMENT_GUIDE.md`: envelopes, error codes, pagination, validation and authentication. Decisions and their reasons are in `DECISION_LOG.md` §8 (D23).

**Not in this phase:** booking, holds, inventory counters, checkout, payments, fees, GST and refunds. Ticket types here are configuration only.

**Since Phase 7 (D25):** ticket types carry seat counters (`heldCount`, `soldCount`) and the staff event detail shows them with `available`. A capacity edit below held plus sold seats is refused (422 on `capacity`). Bookings, holds and payments are documented in `BOOKINGS_PAYMENTS_API.md`.

## 1. Permissions

All keys are registered with **no grants** for any role except Super Admin, which holds every permission by its flag. The proposed grants are in `RBAC_DRAFT_ROLE_MATRIX.md` (draft, not applied).

| Key | Risk | Scopes | Allows |
|---|---|---|---|
| `events.read` | normal | GLOBAL, CITY, EVENT | View events in any state, with history |
| `events.create` | normal | GLOBAL, CITY | Create and duplicate events (as drafts) |
| `events.update` | normal | GLOBAL, CITY, EVENT | Edit details, schedule and gallery; submit for review or withdraw |
| `events.publish` | high | GLOBAL, CITY, EVENT | Publish, unpublish, return to draft; also needed to edit a live event |
| `events.archive` | high | GLOBAL, CITY, EVENT | Archive (permanent) |
| `tickets.manage` | high | GLOBAL, CITY, EVENT | Add, edit, reprice and deactivate ticket types |
| `catalogue.manage` | normal | GLOBAL | Cities, categories, tags and venues |
| `media.upload` | normal | GLOBAL | Upload images and edit alt text |
| `cms.read` | normal | GLOBAL | View CMS content in any state |
| `cms.manage` | normal | GLOBAL | Create, edit and archive CMS content |
| `cms.publish` | high | GLOBAL | Publish and unpublish CMS content; also needed to edit live content |

**Scope rules:**

- An event belongs to its city. A CITY grant covers the events in that city, and an EVENT grant covers one event.
- Reading or changing an event outside the caller's scope returns **404**, so its existence is not revealed.
- Creating an event in, or moving one to, a city outside the caller's scope returns **403** with detail `OUT_OF_SCOPE`.
- Reference lists (cities, categories, tags, venues) accept `events.read` **or** `catalogue.manage`. The media library list accepts `media.upload`, `events.update` or `cms.manage`. Every write names exactly one permission.

## 2. Lifecycles

**Events:**

| Action | Route | From | To | Permission | Reason |
|---|---|---|---|---|---|
| Submit for review | `POST …/submit-review` | DRAFT | IN_REVIEW | `events.update` | — |
| Withdraw | `POST …/withdraw` | IN_REVIEW | DRAFT | `events.update` | — |
| Return to draft | `POST …/reject` | IN_REVIEW | DRAFT | `events.publish` | required |
| Publish | `POST …/publish` | IN_REVIEW, UNPUBLISHED | PUBLISHED | `events.publish` | — |
| Unpublish | `POST …/unpublish` | PUBLISHED | UNPUBLISHED | `events.publish` | required |
| Archive | `POST …/archive` | DRAFT, UNPUBLISHED | ARCHIVED (final) | `events.archive` | required |

- Edits are allowed in DRAFT, PUBLISHED and UNPUBLISHED. Content IN_REVIEW is frozen until it is withdrawn or returned.
- Submitting and publishing check that the event is complete. The checklist is returned as `readiness` on the detail endpoint:
  - a description of at least 50 characters
  - a venue
  - a cover image
  - a start in the future
  - at least one active ticket type
  - active ticket quantities within capacity
  - ticket sales ending by the event's end
- Each change is written to `event_status_history`, with its reason, and to the audit log.

**CMS (pages, banners, FAQs, testimonials):**

| Action | From | To | Permission | Reason |
|---|---|---|---|---|
| Publish | DRAFT, UNPUBLISHED | PUBLISHED | `cms.publish` | — |
| Unpublish | PUBLISHED | UNPUBLISHED | `cms.publish` | required |
| Archive | DRAFT, UNPUBLISHED | ARCHIVED (final) | `cms.manage` | required |

Pages need a body before publishing, and testimonials need `consentConfirmed`.

**Shared rules:**

- Every write to an event or CMS item sends the `version` it edited. A stale version returns **409 `CONFLICT`** with detail `STALE_VERSION`.
- A lifecycle step from the wrong state returns **409** with detail `INVALID_TRANSITION`.
- Validation failures return **422 `VALIDATION_FAILED`** with `fields`, keyed by field name. A publishing refusal lists the failing checks there.

## 3. Admin endpoints (`/api/v1/admin/…`, staff session required)

### Catalogue reference data

| Method and path | Permission | Notes |
|---|---|---|
| `GET /cities` | `events.read` or `catalogue.manage` | Includes inactive cities |
| `POST /cities`, `PATCH /cities/{id}` | `catalogue.manage` | `name`, `state`, IANA `timezone` (default Asia/Kolkata), optional `slug`, `isActive` |
| `GET /categories` | `events.read` or `catalogue.manage` | A tree: categories with `children` |
| `POST /categories`, `PATCH /categories/{id}` | `catalogue.manage` | Two levels only; `parentId` makes a subcategory |
| `GET /tags` | `events.read` or `catalogue.manage` | |
| `POST /tags`, `PATCH /tags/{id}` | `catalogue.manage` | |
| `GET /venues`, `GET /venues/{id}` | `events.read` or `catalogue.manage` | List filters: `q`, `cityId`, `active`; page-based |
| `POST /venues`, `PATCH /venues/{id}` | `catalogue.manage` | 6-digit PIN; latitude and longitude both or neither; `https` map link; facilities; capacity. The city cannot change. |

### Events

| Method and path | Permission | Notes |
|---|---|---|
| `GET /events` | `events.read` | Scope-filtered. Filters: `q` (title, summary, slug, tag), `status` (comma list), `cityId`, `categoryId` (includes subcategories), `startsFrom`, `startsTo` |
| `POST /events` | `events.create` | Created as DRAFT. Times are ISO 8601 with an offset. The time zone defaults to the city's. An event lasts at most 31 days. |
| `GET /events/{id}` | `events.read` | With schedule, gallery, tags, ticket types and `readiness` |
| `GET /events/{id}/history` | `events.read` | `statusHistory` and `audit` |
| `PATCH /events/{id}` | `events.update` (+ `events.publish` if live) | Send `version` |
| `PUT /events/{id}/schedule` | `events.update` (+ `events.publish` if live) | Replaces all sessions (at most 50), each within the event's times |
| `PUT /events/{id}/gallery` | `events.update` (+ `events.publish` if live) | Up to 30 items: `{kind: "IMAGE", mediaId}` or `{kind: "VIDEO", videoUrl}` (YouTube or Vimeo, https) |
| `POST /events/{id}/duplicate` | `events.create` | New DRAFT with the schedule, gallery, tags and ticket types |
| `POST /events/{id}/{action}` | see §2 | Body `{version, reason?}` |
| `POST /events/{id}/ticket-types` | `tickets.manage` | `name`, `kind` (GENERAL, VIP, EARLY_BIRD, GROUP, COMPLIMENTARY), `priceMinor` (paise; complimentary = 0), `capacity`, `minPerOrder`, `maxPerOrder`, optional sales window, `isActive` |
| `PATCH /events/{id}/ticket-types/{ticketTypeId}` | `tickets.manage` | Price changes are audited as `event.ticket_price_changed`. A live event must keep one active ticket type. Capacity cannot go below held plus sold seats (D25). |

### Media

| Method and path | Permission | Notes |
|---|---|---|
| `POST /media?fileName=…&altText=…` | `media.upload` | **Raw body** (`Content-Type: image/jpeg`, `image/png`, `image/webp` or `application/octet-stream`). The type is read from the bytes. Limits: `MEDIA_MAX_BYTES` (default 5 MiB; else 413), 12,000 px a side and 50 megapixels. Other types get 415. 60 uploads per minute. |
| `GET /media`, `GET /media/{id}` | `media.upload`, `events.update` or `cms.manage` | Library, newest first; `q` searches file names |
| `PATCH /media/{id}` | `media.upload` | `{altText}` |

### CMS (`/cms/pages`, `/cms/banners`, `/cms/faqs`, `/cms/testimonials`)

Each collection has the same routes:

- `GET` list and `GET /{id}`: `cms.read`. Filters: `q`, `status`, and `kind` for pages.
- `GET /{id}/history`: `cms.read`.
- `POST` and `PATCH /{id}`: `cms.manage`, plus `cms.publish` if the item is live.
- `POST /{id}/publish` and `/{id}/unpublish`: `cms.publish`.
- `POST /{id}/archive`: `cms.manage`.

| Collection | Fields |
|---|---|
| pages | `kind` (PAGE, POLICY, BLOG_POST; fixed at creation), `slug`, `title`, `summary`, `body` (text or Markdown, ≤ 100,000 characters), `coverMediaId`, `seoTitle` (≤ 70), `seoDescription` (≤ 160) |
| banners | `title`, `subtitle`, `mediaId` (required), `linkUrl` (a site path or `https://` only), `placement` (HOME_HERO, HOME_SECONDARY), `sortOrder`, display window `startsAt`/`endsAt` |
| faqs | `question`, `answer`, `topic`, `sortOrder` |
| testimonials | `authorName`, `authorTitle`, `quote`, `mediaId`, `consentConfirmed`, `sortOrder` |

## 4. Public endpoints (`/api/v1/public/…`, no session)

Public endpoints are read-only and return published content only, without staff fields (creator, editor, version or status history). They are limited to 120 requests per minute per IP, and media to 600.

| Method and path | Notes |
|---|---|
| `GET /events` | Published events, soonest first, cursor-paginated (`cursor`, `limit`). Filters: `q`, `category` (slug, includes subcategories), `city` (slug), `dateFrom`, `dateTo`, `priceMin`, `priceMax` (paise), `includePast`. Each item has `id` (the `eventId` that `POST /public/bookings` takes; added in Phase 12) and `fromPriceMinor`. The detail (`GET /events/{slug}`) also has `id`. |
| `GET /events/{slug}` | One published event with venue, schedule, gallery, active ticket types (`onSale` per type) and SEO fields. Unpublished or archived events return 404. |
| `GET /cities`, `GET /categories`, `GET /tags` | Active reference data |
| `GET /media/{id}` | Image bytes. Headers: `Cache-Control: public, max-age=31536000, immutable`, an ETag, `nosniff`, and `Cross-Origin-Resource-Policy: cross-origin` |
| `GET /pages/{slug}`, `GET /policies/{slug}` | A published page or policy |
| `GET /blog`, `GET /blog/{slug}` | Published blog posts (cursor) |
| `GET /faqs`, `GET /testimonials` | Published, in `sortOrder` |
| `GET /banners?placement=…` | Published banners inside their display window |

## 5. Audit actions

Every write records who did it, the before and after values, the reason (where given) and the request ID. The actions are:

- **Catalogue:** `city.created`, `city.updated`, `category.created`, `category.updated`, `tag.created`, `tag.updated`, `venue.created`, `venue.updated`.
- **Media:** `media.uploaded`, `media.alt_text_changed`.
- **Events:** `event.created`, `event.updated`, `event.duplicated`, `event.schedule_replaced`, `event.gallery_replaced`, `event.<action>` for each lifecycle step, `event.ticket_type_created`, `event.ticket_type_updated`, `event.ticket_price_changed`.
- **CMS:** `cms_page.*`, `cms_banner.*`, `cms_faq.*`, `cms_testimonial.*` (`created`, `updated`, and each lifecycle step).

Refusals are audited as `access.denied` (Phase 4).

## 6. Database

The migration is `prisma/migrations/20261221090000_catalogue_cms/`. It is additive (15 new tables, no change to an existing table) and has been applied only to local test databases (RISK-T17).

The new tables are:

- `cities`, `event_categories`, `event_tags`, `venues`
- `media_files`
- `catalogue_events`, `event_schedules`, `event_media`, `event_tag_links`, `event_status_history`, `ticket_types`
- `cms_pages`, `banners`, `faqs`, `testimonials`

The marketplace tables `events` and `media_assets` are untouched. CHECK constraints are listed in D23.12.
