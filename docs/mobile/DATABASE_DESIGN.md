# Database Design — Shared Business Model

**Date:** 2026-12-16
**Status:** Proposed. ⚠ No migration has been created or applied. Each migration below needs approval and must be reviewed before running.

## 1. Rules

1. **Additive only.**
   - The existing tables (`event_enquiries`, `enquiry_activity`, `admin_sessions`, `rate_limit_buckets`) and the migration `20261117090000_event_enquiries` are not modified or dropped.
   - No `DROP`, `TRUNCATE`, destructive `ALTER` or `prisma migrate reset` anywhere.
2. **Same conventions as the existing schema.**
   - UUID primary keys with `gen_random_uuid()`.
   - snake_case tables and columns, with camelCase Prisma fields via `@map`.
   - `timestamptz(6)`.
   - Statuses stored as `VARCHAR` and validated by zod, with a database `CHECK` constraint added in SQL.
3. **Money.**
   - Stored as `BIGINT` in minor units (paise) plus `currency CHAR(3) DEFAULT 'INR'`.
   - Never stored as float.
   - Quantities are `NUMERIC(10,2)`.
4. **Emails.** Stored lower-cased with a unique index, matching how `event_enquiries` normalises them.
5. **Soft delete where history matters.** Users, businesses and services use `status` and `deleted_at`. Quotations, bookings and history rows are never deleted.
6. **Every foreign key is indexed.** Composite indexes follow the list queries the apps make.
7. **Human-readable references.** `LP-ENQ-…`, `LP-QUO-…` and `LP-BKG-…` follow the existing `enquiry_reference` pattern.

## 2. Entity overview

```text
users ─1:1─ user_profiles
  │ 1:n user_sessions, auth_tokens, push_devices, notifications, saved_businesses, events
  │
  ├─ n:m ── business_members ── businesses ─1:n─ business_verifications ─1:n─ verification_documents
  │                                │ 1:n vendor_services ── n:1 service_categories (tree)
  │                                │ 1:n portfolio_items ─1:n─ portfolio_media ── media_assets
  │                                │ 1:n availability_blocks
  │                                └ n:m service_categories (business_categories)
  │
  events ─1:n─ enquiries ─n:1─ businesses
                  │ 1:n quotations ─1:n─ quotation_items
                  │                 └─1:1─ bookings ─1:n─ booking_status_history
                  │                              └─1:1─ reviews
                  └ 1:1 conversations ─1:n─ messages ; conversation_reads
audit_log (any actor/entity)

EXISTING, untouched: event_enquiries ─1:n─ enquiry_activity ; admin_sessions ; rate_limit_buckets
```

### Relationship to the existing `event_enquiries`

`event_enquiries` holds **enquiries to Last Promise itself**, from the website form, worked through the admin inbox. It stays exactly as it is.

The new `enquiries` table holds **consumer-to-vendor enquiries** made inside the platform.

Keeping them separate means:
- The live website and admin flow carry no migration risk.
- The two pipelines can keep different status sets.

An optional, later, additive link is a nullable `event_enquiries.user_id` that attaches a website enquiry to an account when the email matches a verified user. It is not needed for phase 1.

## 3. Tables

Legend: **PK** primary key, **FK** foreign key, **U** unique, **IX** index, `?` nullable.

### 3.1 Identity

**users**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| email | varchar(320) U | lower-cased |
| email_verified_at | timestamptz? | Login allowed before verification; enquiries, quotations and bookings require it. |
| password_hash | varchar(255) | `scrypt$salt$hash`, same scheme as the admin hash |
| phone | varchar(16)? | E.164, same regex as enquiries |
| phone_verified_at | timestamptz? | Future OTP; no provider yet |
| platform_role | varchar(10) | `USER` \| `SUPPORT` \| `ADMIN`, default `USER`; never writable through the API |
| status | varchar(12) | `ACTIVE` \| `SUSPENDED` \| `DELETED` |
| last_login_at | timestamptz? | |
| created_at, updated_at | timestamptz | |
| deleted_at | timestamptz? | On account deletion, personal data is scrubbed and the row kept for referential history |

IX: `(status)`.

**user_profiles**
- `user_id` (PK and FK → users).
- Personal details: `full_name` varchar(160), `avatar_media_id?` FK → media_assets, `city?` varchar(120).
- Preferences: `preferred_contact_method` (`email` | `phone` | `whatsapp`, the existing enum), `marketing_opt_in` bool default false, `updated_at`.

**user_sessions**
- `id`, `user_id` FK, `token_hash` varchar(64) U.
- Client details: `app` (`CONSUMER` | `PARTNER` | `WEB`), `platform` (`ios` | `android` | `web`), `device_name?` varchar(120), `client_version?` varchar(40), `ip_hash?` varchar(64).
- Timestamps: `created_at`, `last_used_at`, `expires_at`, `absolute_expires_at`, `revoked_at?`.

IX: `(user_id, revoked_at)`, `(expires_at)`.

**auth_tokens** (single-use tokens)
- `id`, `user_id?` FK, `purpose` (`EMAIL_VERIFY` | `PASSWORD_RESET` | `BUSINESS_INVITE`), `token_hash` U, `email` varchar(320).
- `business_id?` FK and `business_role?` are for invitations.
- Lifecycle: `expires_at`, `consumed_at?`, `created_at`.

IX: `(user_id, purpose)`, `(expires_at)`.

**push_devices**
- `id`, `user_id` FK, `session_id?` FK → user_sessions (ON DELETE SET NULL).
- Device: `app`, `platform`, `expo_push_token` varchar(255) U.
- State: `enabled` bool, `last_seen_at`, `created_at`.

### 3.2 Businesses and verification

**businesses**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| slug | varchar(80) U | public URL and deep link |
| display_name | varchar(160) | |
| legal_name | varchar(200)? | |
| description | varchar(5000)? | |
| primary_category_id | uuid FK → service_categories | |
| city | varchar(120) | |
| service_areas | text[] | cities served |
| contact_email, contact_phone | varchar? | shown to consumers only after an enquiry exists (privacy) |
| website_url | varchar(300)? | |
| logo_media_id, cover_media_id | uuid? FK → media_assets | |
| status | varchar(12) | `DRAFT` \| `ACTIVE` \| `SUSPENDED` \| `ARCHIVED` |
| verification_status | varchar(24) | `UNVERIFIED` \| `PENDING` \| `VERIFIED` \| `REJECTED` \| `RESUBMISSION_REQUIRED`. Denormalised from the latest verification row; written by the server only. |
| rating_avg | numeric(3,2)? | maintained when a review is published or hidden |
| rating_count | int default 0 | |
| published_at | timestamptz? | |
| created_at, updated_at, deleted_at? | timestamptz | |

IX:
- `(status, verification_status, city)` for discovery.
- `(primary_category_id, city)`.
- Text search later: `pg_trgm` on `display_name`. Adding the extension needs approval.

**Visibility rule.** A business is visible to consumers only when `status = 'ACTIVE' AND verification_status = 'VERIFIED' AND published_at IS NOT NULL`.

**business_categories** — `business_id` FK, `category_id` FK, PK on the pair.

**business_members**
- `id`, `business_id` FK, `user_id` FK.
- Membership: `role` (`OWNER` | `MANAGER` | `STAFF`), `status` (`INVITED` | `ACTIVE` | `REMOVED`).
- Audit: `invited_by_user_id?`, `created_at`, `updated_at`.

U `(business_id, user_id)`; IX `(user_id, status)`. Invariant, enforced in the service inside a transaction: at least one `ACTIVE OWNER` per business.

**business_verifications** (append-only submissions)
- `id`, `business_id` FK, `submitted_by_user_id` FK.
- Review: `status` (`SUBMITTED` | `IN_REVIEW` | `APPROVED` | `REJECTED` | `RESUBMISSION_REQUIRED`), `reviewed_by_user_id?`, `reviewed_at?`, `decision_reason?` varchar(2000).
- `created_at`.

IX: `(business_id, created_at desc)`, `(status, created_at)` for the admin queue.

**verification_documents**
- `id`, `verification_id` FK, `media_id` FK (a **private** media asset).
- Document: `document_type` (`GST_CERTIFICATE` | `PAN` | `BUSINESS_REGISTRATION` | `ID_PROOF` | `OTHER`; the final list depends on MB7), `reference_last4?` varchar(4).
- `created_at`.

Full document numbers are **not** stored. The documents themselves are the record, held in private storage.

### 3.3 Catalogue

**service_categories**
- `id`, `parent_id?` (self FK), `slug` U, `name` varchar(120), `description?`.
- `icon_key?` varchar(60), `sort_order` int, `active` bool.

**The seed list must come from the business (MB7).** The website's five service lines (weddings, corporate, private, destination, digital) are *event types*, not vendor categories, and must not be reused as the taxonomy without a decision.

**vendor_services**
- `id`, `business_id` FK, `category_id` FK.
- Description: `title` varchar(160), `description?` varchar(5000).
- Pricing: `pricing_type` (`FIXED` | `STARTING_FROM` | `RANGE` | `ON_REQUEST`), `price_min_minor?` bigint, `price_max_minor?` bigint, `currency` char(3), `price_unit?` (`PER_EVENT` | `PER_DAY` | `PER_GUEST` | `PER_HOUR`).
- State: `status` (`DRAFT` | `PUBLISHED` | `ARCHIVED`), `sort_order`, `created_at`, `updated_at`.

IX: `(business_id, status)`, `(category_id, status)`.

**portfolio_items**
- `id`, `business_id` FK.
- Content: `title` varchar(160), `description?`, `event_type?` varchar(120), `city?`, `event_date?` date.
- State: `status` (`DRAFT` | `PUBLISHED` | `ARCHIVED`), `sort_order`, timestamps.

**portfolio_media** — `portfolio_item_id` FK, `media_id` FK, `sort_order`, `caption?`. PK on (`portfolio_item_id`, `media_id`).

**media_assets**
- `id`, `uploaded_by_user_id` FK, `business_id?` FK.
- Storage: `visibility` (`PUBLIC` | `PRIVATE`), `storage_key` varchar(400) U.
- File details: `mime_type`, `byte_size` int, `width?`, `height?`.
- State: `status` (`PENDING_UPLOAD` | `READY` | `REJECTED`), `created_at`.

**Legal note (MB8).** Portfolio images are the vendor's responsibility and are covered by the vendor terms. Last Promise does not seed any portfolio content.

**saved_businesses** — `user_id` FK, `business_id` FK, `created_at`. PK on the pair. This backs the existing "Saved" tab.

### 3.4 Events, enquiries, messaging

**events** (a consumer's planned event)
- `id`, `owner_user_id` FK.
- Details: `title` varchar(160), `event_type` varchar(120), `event_date?` date, `date_flexible` bool, `city` varchar(120), `location?` varchar(180), `expected_guests?` int, `budget_range?` (the existing `budgetRanges` enum), `notes?` varchar(5000).
- State: `status` (`PLANNING` | `BOOKED` | `COMPLETED` | `CANCELLED`), timestamps.

IX: `(owner_user_id, event_date)`.

**enquiries** (consumer → business)
- `id`, `reference` varchar(32) U, `idempotency_key_hash` varchar(64) U.
- Parties: `event_id` FK, `consumer_user_id` FK, `business_id` FK, `vendor_service_id?` FK.
- `message` varchar(5000).
- `status`: `NEW` \| `VIEWED` \| `RESPONDED` \| `QUOTED` \| `BOOKED` \| `DECLINED` \| `WITHDRAWN` \| `CLOSED`.
- `contact_shared_at?` records when the consumer's contact details became visible to the vendor.
- Lifecycle: `declined_reason?`, `created_at`, `updated_at`.

U `(event_id, business_id)` (one open thread per event per vendor). IX `(business_id, status, created_at desc)` (partner leads list), `(consumer_user_id, created_at desc)`.

**conversations**
- `id`, `enquiry_id` U FK, `business_id` FK, `consumer_user_id` FK.
- `last_message_at`, `created_at`.

IX: `(business_id, last_message_at desc)`, `(consumer_user_id, last_message_at desc)`.

**messages**
- `id`, `conversation_id` FK, `sender_user_id` FK.
- Content: `sender_side` (`CONSUMER` | `BUSINESS` | `SYSTEM`), `body` varchar(4000), `attachment_media_id?`.
- `created_at`.

IX: `(conversation_id, created_at desc)`.

**conversation_reads** — `conversation_id`, `user_id`, `last_read_at`. PK on the pair.

### 3.5 Quotations and bookings

**quotations**
- `id`, `reference` U, `enquiry_id` FK, `business_id` FK, `consumer_user_id` FK.
- `version` int (1, 2, … per enquiry).
- `status`: `DRAFT` \| `SENT` \| `VIEWED` \| `ACCEPTED` \| `DECLINED` \| `EXPIRED` \| `WITHDRAWN` \| `SUPERSEDED`.
- Amounts: `currency`, `subtotal_minor`, `discount_minor`, `tax_minor`, `total_minor` (bigint), `tax_note?` varchar(200).
- Terms: `valid_until?` date, `terms?` varchar(5000).
- Lifecycle: `created_by_user_id`, `sent_at?`, `responded_at?`, `created_at`, `updated_at`.

U `(enquiry_id, version)`. IX `(business_id, status)`, `(consumer_user_id, status)`.

Rules:
- Totals are computed on the server from the items. Client-supplied totals are ignored.
- Sending version *n* sets every earlier `SENT` or `VIEWED` version to `SUPERSEDED`.
- A sent quotation is immutable; changes require a new version.

**quotation_items**
- `id`, `quotation_id` FK, `vendor_service_id?` FK.
- Line: `description` varchar(300), `quantity` numeric(10,2), `unit_price_minor` bigint, `line_total_minor` bigint.
- `sort_order`.

**bookings**
- `id`, `reference` U, `quotation_id` U FK (exactly one booking per accepted quotation).
- Parties: `enquiry_id` FK, `event_id` FK, `business_id` FK, `consumer_user_id` FK.
- `status`: `PENDING_VENDOR_CONFIRMATION` \| `CONFIRMED` \| `COMPLETED` \| `CANCELLED_BY_CONSUMER` \| `CANCELLED_BY_VENDOR` \| `DISPUTED`.
- Service: `service_date` date, `service_end_date?`.
- Amount: `total_minor`, `currency`.
- Cancellation: `cancelled_reason?`.
- Timestamps: `created_at`, `updated_at`.

IX: `(business_id, service_date)`, `(consumer_user_id, service_date)`.

**Payments are out of scope (MB7).** A booking records the agreement only; no money moves through the platform in phase 1.

**booking_status_history** (append-only)
- `id`, `booking_id` FK.
- Change: `from_status?`, `to_status`, `changed_by_user_id?`, `changed_by_side` (`CONSUMER` | `BUSINESS` | `ADMIN` | `SYSTEM`), `reason?`.
- `created_at`.

IX: `(booking_id, created_at)`.

**availability_blocks** (partner calendar)
- `id`, `business_id` FK.
- Period: `starts_on` date, `ends_on` date.
- `kind` (`BOOKED` | `BLOCKED` | `TENTATIVE`), `booking_id?` FK, `note?`.
- `created_by_user_id`, `created_at`.

IX: `(business_id, starts_on)`. Overlap warning only in phase 1. Vendors can take several events a day, so there is no hard exclusion constraint.

**Booking state machine (server-enforced):**

```text
quotation ACCEPTED (by consumer) ──► booking PENDING_VENDOR_CONFIRMATION
PENDING_VENDOR_CONFIRMATION ──vendor confirm──► CONFIRMED  (+ availability_block BOOKED, event.status=BOOKED)
PENDING_VENDOR_CONFIRMATION ──vendor decline──► CANCELLED_BY_VENDOR
CONFIRMED ──consumer cancel──► CANCELLED_BY_CONSUMER   CONFIRMED ──vendor cancel──► CANCELLED_BY_VENDOR
CONFIRMED ──(service_date passed) vendor or system──► COMPLETED
any active ──admin──► DISPUTED / resolved state
```

Every transition happens in one transaction: update the booking, insert the history row, write the notification rows and the audit log.

### 3.6 Notifications, reviews, audit

**notifications**
- `id`, `user_id` FK, `app` (`CONSUMER` | `PARTNER`), `business_id?`.
- Content: `type` varchar(60) (e.g. `ENQUIRY_RECEIVED`, `QUOTATION_SENT`, `BOOKING_CONFIRMED`), `title` varchar(160), `body` varchar(500).
- Target and delivery: `data` jsonb (IDs only), `read_at?`, `pushed_at?`, `created_at`.

IX: `(user_id, app, read_at, created_at desc)`.

**reviews**
- `id`, `booking_id` U FK, `business_id` FK, `author_user_id` FK.
- Content: `rating` smallint CHECK 1–5, `title?` varchar(160), `body?` varchar(3000).
- `status` (`PENDING_MODERATION` | `PUBLISHED` | `HIDDEN` | `REMOVED`).
- Vendor reply: `vendor_reply?` varchar(2000), `vendor_replied_at?`.
- Timestamps: `created_at`, `updated_at`.

Only the booking's consumer may write it, and only after the booking is `COMPLETED`. The moderation policy depends on MB7.

**audit_log**
- `id` bigserial, `actor_user_id?`, `actor_type` (`USER` | `ADMIN` | `SYSTEM`).
- Action: `action` varchar(80), `entity_type` varchar(40), `entity_id` uuid.
- `metadata` jsonb (no secrets or full personal data), `created_at`.

IX: `(entity_type, entity_id, created_at)`.

## 4. Migration sequence (each one separately approved)

| # | Migration name | Tables | Required by |
|---|---|---|---|
| 1 | `identity_foundation` | users, user_profiles, user_sessions, auth_tokens, push_devices, audit_log | Auth in both apps |
| 2 | `businesses_and_verification` | media_assets, service_categories, businesses, business_categories, business_members, business_verifications, verification_documents | Partner onboarding |
| 3 | `catalog` | vendor_services, portfolio_items, portfolio_media, saved_businesses | Discovery, partner catalogue |
| 4 | `events_enquiries_messaging` | events, enquiries, conversations, messages, conversation_reads | My Events, Enquiries, Leads, Inbox |
| 5 | `quotations` | quotations, quotation_items | Quotations |
| 6 | `bookings` | bookings, booking_status_history, availability_blocks | Bookings, Calendar |
| 7 | `notifications_reviews` | notifications, reviews | Notifications, Reviews |

Procedure for each migration:
1. **Write it.** Edit `prisma/schema.prisma`, then run `npx prisma migrate dev --create-only --name <name>` against a **local** database only.
2. **Review the SQL.** Add `CHECK` constraints by hand, and confirm there are no `DROP` or destructive `ALTER` statements.
3. **Commit.**
4. **Apply to staging** with `npm run db:migrate`.
5. **Apply to production** with `npm run db:migrate`, only after a verified backup.

`prisma migrate reset` and `db push` are **never** used against shared databases.

## 5. Data protection notes

- **What counts as personal data.** Names, emails, phones, messages and verification documents.
- **Least exposure.** Consumer contact details are shared with a vendor only through an enquiry the consumer sends, recorded in `enquiries.contact_shared_at`. Vendors never browse consumers.
- **Account deletion.** It scrubs `users.email` (replaced with `deleted+<id>@invalid`), the profile and push devices, and revokes all sessions. Bookings, quotations and reviews stay for the vendor's records, attributed to "Deleted user".
- **Retention.** Verification documents are kept for the period set by the legal decision (MB8), then deleted from storage by the cron sweep.
