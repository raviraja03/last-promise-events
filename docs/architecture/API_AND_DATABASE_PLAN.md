# Release 1 — API and Database Plan

**Prepared:** 2026-12-18 · Release 1, Phase 0 · **Status:** Design baseline. ADR-004 (D3) and ADR-005 (D2, D5) are accepted (founder, 2026-12-18). The endpoint and RBAC details still depend on D6–D11.

This plan turns the ADRs into a concrete module, endpoint and entity inventory for R1. It is a **design baseline, not an implementation**. Exact columns are finalised in the phase that builds each module, through reviewed migrations.

**Conventions** (from the existing schema; ADR-005):
- UUID primary keys (`gen_random_uuid()`).
- `snake_case` tables and columns.
- `timestamptz` for time.
- VARCHAR + CHECK for statuses.
- Money as `BIGINT` paise + `currency CHAR(3)`.
- `created_at` and `updated_at` on every table, with `deleted_at` only where retention needs it.

## 1. Backend modules (`apps/api`, NestJS)

| Module | Owns (tables) | Depends on (services) | Phase |
|---|---|---|---|
| `health` | — | db, redis | 1 |
| `auth` | `user_sessions`, `refresh_tokens`, `auth_tokens` (OTP), `mfa_factors`, `staff_invitations` | users, audit, notifications | 2 |
| `users` | `users`, `user_profiles`, `user_consents` | audit | 2 |
| `rbac` | `permissions`, `roles`, `role_permissions`, `user_roles`, `user_permission_overrides`, `access_scopes`, `departments` | users, audit, auth (session revoke) | 2 |
| `audit` | `audit_logs` (append-only) | — | 2 |
| `media` | `media_assets` | rbac | 1, 4 |
| `catalogue` | `cities`, `event_categories`, `event_tags`, `venues` | media, rbac | 4 |
| `events` | **`catalogue_events`** (the marketplace `events` table is untouched, D2), `event_schedules`, `event_media`, `event_status_history`, `event_tag_links` | catalogue, media, rbac | 4 |
| `cms` | `cms_pages`, `banners`, `faqs`, `testimonials`, `blog_posts` | media, rbac | 4 |
| `tickets` | `ticket_types`, `ticket_inventory`, `tickets`, `check_ins` | events | 5, 6 |
| `bookings` | `orders`, `order_items`, `attendees`, `inventory_holds`, `order_status_history` | tickets, coupons, payments | 5 |
| `coupons` | `coupons`, `coupon_redemptions` | events | 5 |
| `payments` | `payments`, `payment_events`, `transaction_ledger`, `reconciliation_issues` | bookings (via domain events) | 5 |
| `refunds` | `refunds` | payments, bookings, tickets | 5 |
| `enquiries` | `event_enquiries` (existing), `enquiry_activity` (existing) | crm | 7 |
| `crm` | `leads`, `lead_sources`, `lead_assignments`, `lead_activities`, `crm_tasks`, `customers`, `companies` | enquiries, users | 7 |
| `proposals` (inside crm) | `proposals`, `proposal_items`, `proposal_revisions`, `contracts`, `documents` | crm, media | 7 |
| `operations` | `event_projects`, `event_tasks`, `run_of_show_items`, `event_budgets`, `event_expenses`, `vendors_internal`, `event_vendors`, `event_incidents`, `event_feedback` | events, crm, media | 8 |
| `finance` | `invoices`, `invoice_sequences`, `tax_rates` | payments, operations | 5, 8 |
| `notifications` | `notification_templates`, `notification_jobs`, `notification_deliveries`, `push_devices` (existing), `notification_preferences`. The existing marketplace `notifications` inbox table is untouched. Channels: email, push, SMS; **no WhatsApp in R1**. | users | 2, 9 |
| `support` | `support_tickets`, `support_messages` | users, bookings | 9 |
| `reviews` | `event_reviews`, `moderation_reports` | tickets (attendance) | 9 |
| `reports` | read models and views; `export_jobs` | all, read-only | 10 |
| `settings` | `system_settings`, `feature_flags` | rbac | 1, 10 |

**Cross-module rules:**
- Modules do not read each other's tables. The only exception is `reports`, through read-only views.
- Side effects after a commit go out as domain events through an outbox table (`outbox_events`) drained into BullMQ. This makes "enqueue after commit" reliable even if Redis is briefly down.

## 2. API standards (from TRD §6)

- **Base and format.** Base path `/api/v1`, JSON. OpenAPI 3 is generated from zod contracts (`@lp/contracts`) and published at `/api/v1/docs` on non-production only, with the JSON spec kept as a CI artefact.
- **Success shape.** `{ "success": true, "data": …, "meta"?: { nextCursor } , "requestId": "…" }`.
- **Error shape.** `{ "success": false, "error": { "code", "message", "details": [] }, "requestId" }`. Codes: `VALIDATION_FAILED`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INVALID_TRANSITION`, `RATE_LIMITED`, `IDEMPOTENCY_KEY_REQUIRED`, `SOLD_OUT`, `PAYMENT_REQUIRED`, `SERVICE_UNAVAILABLE`, `INTERNAL_ERROR`.
- **Audiences.** `/api/v1/public/*` needs no auth. `/api/v1/me/*` and other customer routes need a customer session. `/api/v1/admin/*` needs a staff session, MFA where required, and a permission. `/api/v1/webhooks/*` is signature-verified.
- **Idempotency.** An `Idempotency-Key` (UUID) is required on checkout, payment, refund, coupon-redeem and check-in POSTs.
- **Pagination.** Cursor pagination, maximum limit 100, allow-listed `sort` and filters.
- **Rate limits** (Redis, with the DB fallback), by IP and by subject. Defaults to tune in Phase 11:
  - auth and OTP: 5 per 15 min per identifier
  - checkout: 10 per min per user
  - coupon validate: 20 per hour per user
  - enquiry: 5 per hour per IP
  - scan: 120 per min per device

## 3. Endpoint inventory (R1)

`perm` names the permission required. `scope` names the scope type applied. Customer endpoints act only on the caller's own records, enforced in the query.

### 3.1 Platform

| Method | Path | Auth | Phase |
|---|---|---|---|
| GET | `/health/live`, `/health/ready` | public (ready: internal network only) | 1 |
| GET | `/api/v1/public/config` (feature flags for clients, min app version) | public | 1 |

### 3.2 Auth and identity (customer)

| Method | Path | Notes | Phase |
|---|---|---|---|
| POST | `/api/v1/auth/otp/request` | `{channel: email\|sms, destination, purpose: LOGIN\|VERIFY}`. Anti-enumeration. Rate-limited. | 2 |
| POST | `/api/v1/auth/otp/verify` | Returns the session (access + refresh). Creates the account on first login if D8 allows. | 2 |
| POST | `/api/v1/auth/password/login` | Optional password login (existing flow). | 2 |
| POST | `/api/v1/auth/register` | Existing flow, kept if D8 keeps passwords. | 2 |
| POST | `/api/v1/auth/password/forgot`, `/reset`, `/change` | Existing flows, ported. | 2 |
| POST | `/api/v1/auth/refresh` | Rotating refresh token with reuse detection. | 2 |
| DELETE | `/api/v1/auth/sessions/current` | Logout. Removes the session's push token. | 2 |
| GET | `/api/v1/me/sessions` · DELETE `/api/v1/me/sessions/:id` | The customer's own devices. | 2 |
| GET/PATCH/DELETE | `/api/v1/me` | Profile and account deletion (existing). | 2 |
| GET/PUT | `/api/v1/me/consents` | Versioned consents. | 2 |
| GET/PUT | `/api/v1/me/notification-preferences` | | 9 |
| POST/DELETE | `/api/v1/me/push-devices` | Register or unregister an Expo/FCM/APNs token. | 9 |

### 3.3 Auth (staff)

| Method | Path | Notes | Phase |
|---|---|---|---|
| POST | `/api/v1/admin/auth/login` | Email + password, then an MFA challenge. | 2 |
| POST | `/api/v1/admin/auth/mfa/verify`, `/mfa/enroll`, `/mfa/confirm` | TOTP. Recovery codes. | 2 |
| POST | `/api/v1/admin/auth/invitations/:token/accept` | Sets the password and enrols MFA. | 2 |
| POST | `/api/v1/admin/auth/refresh`, `/logout`, `/reauth` (step-up) | | 2 |
| GET | `/api/v1/admin/me` | Profile + **effective permissions and scopes** (for UI gating only). | 2 |

### 3.4 RBAC and users (admin)

| Method | Path | perm | Phase |
|---|---|---|---|
| GET/POST | `/api/v1/admin/users` (staff), GET `/admin/customers` | `users.read` / `users.create`, `customers.read` (masked) | 2 |
| GET/PATCH | `/api/v1/admin/users/:id` | `users.read` / `users.update` | 2 |
| POST | `/api/v1/admin/users/:id/{activate,deactivate,suspend}` | `users.status.manage` (reason required; last-Super-Admin guard) | 2 |
| GET | `/api/v1/admin/permissions` | `rbac.permissions.read` | 2 |
| GET/POST | `/api/v1/admin/roles` · POST `/admin/roles/:id/clone` | `rbac.roles.read` / `rbac.roles.manage` | 2 |
| GET/PATCH | `/api/v1/admin/roles/:id` · PUT `/admin/roles/:id/permissions` | `rbac.roles.manage` (delegation ceiling) | 2 |
| GET/POST/DELETE | `/api/v1/admin/users/:id/roles` | `rbac.assignments.manage` (reason, effective dates) | 2 |
| GET/POST/DELETE | `/api/v1/admin/users/:id/overrides` | `rbac.overrides.manage` (reason, expiry) | 2 |
| GET/POST/DELETE | `/api/v1/admin/users/:id/scopes` | `rbac.scopes.manage` | 2 |
| POST | `/api/v1/admin/rbac/preview` | `rbac.preview` takes `{userId, proposedChanges?}` and returns the effective permissions and scopes plus a diff | 2 |
| GET | `/api/v1/admin/users/:id/sessions` · DELETE `/admin/users/:id/sessions[/:sid]` | `users.sessions.read` / `users.sessions.revoke` | 2 |
| GET | `/api/v1/admin/audit-logs` | `audit.read` (filters: actor, target, action, date) | 2 (basic), 10 (search) |

### 3.5 Catalogue, events and CMS

| Method | Path | Auth / perm | scope | Phase |
|---|---|---|---|---|
| GET | `/api/v1/public/cities`, `/categories`, `/tags` | public | — | 4 |
| GET | `/api/v1/public/events` (q, category, city, dateFrom, dateTo, priceMin, priceMax, sort, cursor) | public | published only | 4 |
| GET | `/api/v1/public/events/:slug` (with ticket types and availability) | public | published only | 4 |
| GET | `/api/v1/public/pages/:slug`, `/faqs`, `/banners`, `/testimonials`, `/blog[/:slug]`, `/policies/:key` | public | published only | 4 |
| CRUD | `/api/v1/admin/cities`, `/categories`, `/tags`, `/venues` | `catalogue.*` | city | 4 |
| GET/POST | `/api/v1/admin/events` · GET/PATCH `/admin/events/:id` | `events.read` / `events.create` / `events.update` | city, event | 4 |
| POST | `/api/v1/admin/events/:id/{duplicate,submit-review,publish,unpublish,postpone,cancel,complete,archive}` | `events.publish` / `events.cancel` / … (reason for cancel and postpone) | city, event | 4 |
| POST | `/api/v1/admin/media/uploads` (presigned PUT) · POST `/admin/media/:id/confirm` | `media.upload` | — | 4 |
| CRUD | `/api/v1/admin/cms/{pages,banners,faqs,testimonials,blog,policies}` + `/publish` | `cms.*` | — | 4 |

### 3.6 Tickets, booking, payments, refunds

| Method | Path | Auth / perm | Notes | Phase |
|---|---|---|---|---|
| CRUD | `/api/v1/admin/events/:id/ticket-types` | `tickets.manage` (scope: event) | Price change is high-risk and audited | 5 |
| POST | `/api/v1/admin/ticket-types/:id/inventory-adjustments` | `inventory.adjust` | Never below `sold+held` | 5 |
| POST | `/api/v1/checkout/quote` | customer or guest | Server-computed prices, fees, tax and coupon | 5 |
| POST | `/api/v1/orders` | customer (verified contact), **Idempotency-Key** | Creates the hold + PENDING_PAYMENT order + gateway order. Returns the checkout params. | 5 |
| GET | `/api/v1/orders/:id` · GET `/api/v1/me/orders` | owner | The client polls status. Redirects never set state. | 5 |
| POST | `/api/v1/orders/:id/cancel` | owner | Only before payment. Releases the hold. | 5 |
| GET | `/api/v1/me/tickets` · `/api/v1/me/tickets/:id` (QR payload) | owner | The QR holds the opaque token only | 5 |
| POST | `/api/v1/coupons/validate` | customer, rate-limited | | 5 |
| POST | `/api/v1/webhooks/razorpay` | signature | Raw body. Idempotent on the provider event ID. | 5 |
| POST | `/api/v1/me/orders/:id/refund-requests` | owner, Idempotency-Key | Policy evaluated server-side | 5 |
| GET | `/api/v1/admin/orders`, `/admin/orders/:id`, `/admin/tickets` | `bookings.read` (scope: city, event; PII masked without `customers.pii.read`) | | 5 |
| POST | `/api/v1/admin/orders/:id/resend-tickets` | `bookings.support` | | 5 |
| GET | `/api/v1/admin/payments`, `/admin/reconciliation-issues` | `payments.read` | | 5 |
| POST | `/api/v1/admin/reconciliation-issues/:id/resolve` | `payments.reconcile` | | 5 |
| GET/POST | `/api/v1/admin/refunds` · POST `/admin/refunds/:id/{approve,reject}` | `payments.refund` (+ threshold approver) | Reason required. Audited. | 5 |
| CRUD | `/api/v1/admin/coupons` | `coupons.manage` | | 5 |

### 3.7 Check-in and guests

| Method | Path | perm | scope | Phase |
|---|---|---|---|---|
| POST | `/api/v1/admin/check-in/scan` `{eventId, token, deviceId}` | `checkin.scan` | **event** | 6 |
| GET | `/api/v1/admin/events/:id/attendees?q=` (manual lookup) | `checkin.lookup` | event | 6 |
| POST | `/api/v1/admin/tickets/:id/check-in` (manual, reason) · `/undo` (reason) | `checkin.manual` / `checkin.undo` | event | 6 |
| CRUD | `/api/v1/admin/events/:id/guests` · POST `/guests/import` | `guests.manage` | event | 6 |
| POST | `/api/v1/public/rsvp/:token` | RSVP token | — | 6 |

### 3.8 Enquiries, CRM and proposals

| Method | Path | Auth / perm | scope | Phase |
|---|---|---|---|---|
| POST | `/api/v1/public/enquiries` | public, rate-limited, idempotent (port of `/api/enquiries`; adds UTM) | — | 7 |
| GET/POST | `/api/v1/admin/leads` · GET/PATCH `/admin/leads/:id` | `leads.read` / `leads.create` / `leads.update` | **assigned lead**, city | 7 |
| POST | `/api/v1/admin/leads/:id/assign` · `/stage` | `leads.assign` / `leads.update` | assigned lead | 7 |
| CRUD | `/api/v1/admin/leads/:id/activities`, `/admin/crm/tasks` | `leads.update`, `crm.tasks.*` | assigned lead / owned record | 7 |
| CRUD | `/api/v1/admin/customers`, `/admin/companies` · POST `/admin/customers/merge` | `customers.*` | — | 7 |
| CRUD | `/api/v1/admin/leads/:id/proposals` · POST `/admin/proposals/:id/{revise,send,mark-accepted,mark-rejected}` | `proposals.*` (`proposals.approve` for discounts above the threshold) | assigned lead | 7 |
| GET/POST | `/api/v1/public/proposals/:token` (client view and accept) | signed, expiring token | — | 7 |
| CRUD | `/api/v1/admin/contracts`, `/admin/documents` | `contracts.*` | assigned lead | 7 |

### 3.9 Operations and finance

| Method | Path | perm | scope | Phase |
|---|---|---|---|---|
| CRUD | `/api/v1/admin/projects` (from a won lead or an owned event) | `operations.projects.*` | event | 8 |
| CRUD | `/api/v1/admin/projects/:id/{tasks,run-of-show,vendors,incidents,feedback}` | `operations.*` | event | 8 |
| CRUD | `/api/v1/admin/vendors` (internal records) | `vendors.manage` | — | 8 |
| GET/PUT | `/api/v1/admin/projects/:id/budget` | `finance.budget.*` | event | 8 |
| CRUD | `/api/v1/admin/expenses` · POST `/:id/{approve,reject,mark-paid}` | `finance.expenses.*` | event | 8 |
| POST | `/api/v1/admin/projects/:id/close` | `operations.close` | event | 8 |
| GET | `/api/v1/admin/invoices` · POST `/admin/invoices` · GET `/me/orders/:id/receipt` | `finance.invoices.*` / owner | — | 5, 8 |
| GET/PUT | `/api/v1/admin/settings/tax` | `settings.tax.manage` | — | 5 |

### 3.10 Notifications, support, reviews, reports, settings

**R1 notification channels:** email, push and SMS (SMS for OTP and critical messages, once DLT is live). **WhatsApp is out of R1** (C3, founder instruction 2). The `channel` enum does not include it until a revised scope approves it.

| Method | Path | perm | Phase |
|---|---|---|---|
| CRUD | `/api/v1/admin/notification-templates` · POST `/:id/test-send` | `notifications.templates.manage` | 9 |
| GET | `/api/v1/admin/notification-deliveries` | `notifications.logs.read` | 9 |
| POST | `/api/v1/admin/events/:id/broadcasts` | `notifications.broadcast` (event scope; reason) | 9 |
| POST/GET | `/api/v1/me/support-tickets`, `/me/support-tickets/:id/messages` | owner | 9 |
| CRUD | `/api/v1/admin/support-tickets` · POST `/:id/{assign,escalate,resolve}` | `support.*` | 9 |
| POST | `/api/v1/me/tickets/:id/review` · POST `/api/v1/reports` (abuse report) | owner (attended only) | 9 |
| GET/POST | `/api/v1/admin/moderation` · POST `/:id/decide` | `moderation.*` | 9 |
| GET | `/api/v1/admin/reports/{dashboard,bookings,funnel,events,crm,finance}` | `reports.read` (scope-filtered) | 10 |
| POST | `/api/v1/admin/exports` `{report, filters, purpose}` · GET `/admin/exports/:id/download` | `reports.export` (purpose; signed short-lived URL; audited) | 10 |
| GET/PUT | `/api/v1/admin/settings` · CRUD `/admin/feature-flags` | `settings.manage`, `settings.flags.manage` | 10 |

## 4. Entity relationships (R1 core)

```mermaid
erDiagram
  users ||--o| user_profiles : has
  users ||--o{ user_sessions : has
  users ||--o{ user_consents : gives
  users ||--o{ user_roles : assigned
  roles ||--o{ user_roles : grants
  roles ||--o{ role_permissions : contains
  permissions ||--o{ role_permissions : in
  users ||--o{ user_permission_overrides : has
  permissions ||--o{ user_permission_overrides : on
  users ||--o{ access_scopes : limited_by
  users ||--o{ audit_logs : acts

  cities ||--o{ venues : contains
  cities ||--o{ catalogue_events : hosts
  venues ||--o{ catalogue_events : at
  event_categories ||--o{ catalogue_events : classifies
  catalogue_events ||--o{ event_schedules : has
  catalogue_events ||--o{ event_media : has
  catalogue_events ||--o{ event_status_history : logs
  catalogue_events ||--o{ ticket_types : sells
  ticket_types ||--|| ticket_inventory : tracks

  users ||--o{ orders : places
  orders ||--o{ order_items : contains
  ticket_types ||--o{ order_items : priced_as
  orders ||--o{ inventory_holds : reserves
  orders ||--o{ attendees : names
  attendees ||--o| tickets : receives
  order_items ||--o{ tickets : issues
  tickets ||--o{ check_ins : scanned
  orders ||--o{ payments : paid_by
  payments ||--o{ payment_events : receives
  payments ||--o{ refunds : refunded_by
  coupons ||--o{ coupon_redemptions : used
  orders ||--o| coupon_redemptions : applies
  orders ||--o{ transaction_ledger : records

  event_enquiries ||--o| leads : becomes
  customers ||--o{ leads : raises
  companies ||--o{ customers : employs
  leads ||--o{ lead_activities : logs
  leads ||--o{ lead_assignments : assigned
  leads ||--o{ proposals : receives
  proposals ||--o{ proposal_items : lists
  proposals ||--o| contracts : formalised_by
  leads ||--o| event_projects : converts_to
  catalogue_events ||--o| event_projects : operated_by
  event_projects ||--o{ event_tasks : has
  event_projects ||--o{ run_of_show_items : schedules
  event_projects ||--o| event_budgets : budgets
  event_projects ||--o{ event_expenses : spends
  event_projects ||--o{ event_vendors : engages
  vendors_internal ||--o{ event_vendors : assigned
  event_projects ||--o{ event_incidents : records
```

**Key constraints** (DB level, not only application level):

| Table | Constraint |
|---|---|
| `ticket_inventory` | `CHECK (sold >= 0 AND held >= 0 AND sold + held <= capacity)` |
| `tickets` | `token_hash` **UNIQUE**. `status IN ('VALID','CHECKED_IN','VOID','REFUNDED')`. One `CHECKED_IN` transition, enforced by a conditional update. |
| `check_ins` | **UNIQUE** (`ticket_id`) where `undone_at IS NULL` (partial unique index), so a duplicate check-in is impossible even under races |
| `payments` | **UNIQUE** (`provider`, `provider_payment_id`), **UNIQUE** (`provider`, `provider_order_id`) |
| `payment_events` | **UNIQUE** (`provider`, `provider_event_id`) |
| `refunds` | **UNIQUE** (`idempotency_key_hash`). `CHECK (amount_minor > 0)`. Sum of refunds ≤ amount captured, enforced in a transaction with `FOR UPDATE` on the payment. |
| `orders` | **UNIQUE** (`user_id`, `idempotency_key_hash`). Totals frozen. `CHECK (total_minor >= 0)`. |
| `coupon_redemptions` | **UNIQUE** (`coupon_id`, `order_id`). Usage limit enforced by a conditional `UPDATE coupons SET used = used + 1 WHERE used < max_uses`. |
| `user_roles` | `CHECK (effective_to IS NULL OR effective_to > effective_from)` |
| `audit_logs` | No `UPDATE` or `DELETE` grant for the runtime role |

**Indexes** (beyond PKs and FKs):
- `catalogue_events (status, city_id, starts_at)`
- `catalogue_events` full-text search (`tsvector` on title and description, a GIN index)
- `orders (user_id, created_at desc)`
- `orders (status, created_at)` for the reconciliation sweep
- `inventory_holds (status, expires_at)`
- `tickets (event_id, status)`
- `leads (assignee_id, stage, updated_at)`
- `audit_logs (target_type, target_id, created_at)`, `audit_logs (actor_user_id, created_at)`
- `payment_events (processed_at) WHERE processed_at IS NULL`

## 5. RBAC schema (PostgreSQL)

```sql
CREATE TABLE permissions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key           varchar(100) NOT NULL UNIQUE,          -- e.g. 'payments.refund'
  module        varchar(40)  NOT NULL,
  resource      varchar(40),
  action        varchar(30)  NOT NULL,                 -- read|create|update|delete|publish|approve|assign|cancel|refund|checkin|export|manage|...
  risk_level    varchar(10)  NOT NULL DEFAULT 'normal' CHECK (risk_level IN ('normal','high','critical')),
  allowed_scopes varchar(20)[] NOT NULL,               -- which scope types make sense for this permission
  deprecated_at timestamptz,
  description   varchar(300) NOT NULL
);

CREATE TABLE departments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key varchar(40) UNIQUE NOT NULL, name varchar(120) NOT NULL);

CREATE TABLE roles (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key             varchar(60) NOT NULL UNIQUE,
  name            varchar(120) NOT NULL,
  description     varchar(500),
  is_template     boolean NOT NULL DEFAULT false,     -- seeded PRD template (still editable)
  is_super_admin  boolean NOT NULL DEFAULT false,     -- exactly one role; not a wildcard grant
  status          varchar(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_by      uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX roles_single_super_admin ON roles ((true)) WHERE is_super_admin;

CREATE TABLE role_permissions (
  role_id       uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE RESTRICT,
  scope_type    varchar(20) NOT NULL CHECK (scope_type IN ('GLOBAL','DEPARTMENT','CITY','EVENT','ASSIGNED_LEAD','OWNED_RECORD')),
  granted_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id, scope_type)
);

CREATE TABLE user_roles (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  role_id        uuid NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  assigned_by    uuid NOT NULL REFERENCES users(id),
  reason         varchar(500) NOT NULL,
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_to   timestamptz,
  revoked_at     timestamptz, revoked_by uuid REFERENCES users(id), revoke_reason varchar(500),
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to > effective_from)
);
CREATE INDEX user_roles_active_idx ON user_roles (user_id) WHERE revoked_at IS NULL;

CREATE TABLE user_permission_overrides (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  permission_id uuid NOT NULL REFERENCES permissions(id),
  effect        varchar(5) NOT NULL CHECK (effect IN ('ALLOW','DENY')),
  scope_type    varchar(20) NOT NULL,
  scope_ids     uuid[],                                 -- NULL = all ids of scope_type (GLOBAL/derived scopes)
  reason        varchar(500) NOT NULL,
  expires_at    timestamptz,
  created_by    uuid NOT NULL REFERENCES users(id),
  revoked_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE access_scopes (                            -- concrete scope assignments for a user
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  scope_type varchar(20) NOT NULL CHECK (scope_type IN ('DEPARTMENT','CITY','EVENT')),
  scope_id   uuid NOT NULL,
  granted_by uuid NOT NULL REFERENCES users(id),
  reason     varchar(500),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, scope_type, scope_id)
);

ALTER TABLE users ADD COLUMN user_type varchar(10) NOT NULL DEFAULT 'CUSTOMER' CHECK (user_type IN ('CUSTOMER','STAFF')),
                  ADD COLUMN permissions_version integer NOT NULL DEFAULT 0,
                  ADD COLUMN mfa_required boolean NOT NULL DEFAULT false;

CREATE TABLE audit_logs (
  id               bigserial PRIMARY KEY,
  occurred_at      timestamptz NOT NULL DEFAULT now(),
  actor_user_id    uuid, actor_type varchar(10) NOT NULL CHECK (actor_type IN ('STAFF','CUSTOMER','SYSTEM','WEBHOOK')),
  actor_role_keys  varchar(60)[],
  action           varchar(100) NOT NULL,              -- e.g. 'rbac.role.permissions_changed'
  permission_key   varchar(100),
  target_type      varchar(40) NOT NULL, target_id varchar(64) NOT NULL,
  before           jsonb, after jsonb,                 -- sensitive fields redacted
  reason           varchar(1000),
  request_id       varchar(40), ip_hash varchar(64), user_agent varchar(300)
);
```

**Existing tables and migration notes:**
- The existing `audit_log` (singular) is kept read-only and backfilled into `audit_logs` by a view, or migrated in Phase 2.
- The `users.platform_role` column is retired after the migration: it is not dropped, only stops being used.

**Seed** (idempotent, every environment):
- the permission registry
- the 10 role templates with their draft default grants (approved under D9)
- departments

### 5.1 Default role templates (draft for D9 approval)

| Role | Default scope | Indicative grants |
|---|---|---|
| Super Admin | global | Flag-based all, including RBAC and Super Admin assignment |
| Admin | global | Everything except Super Admin assignment, constrained by the delegation ceiling. No `payments.refund` above the threshold without a second approver. |
| Event Manager | **event** (assigned), city | `events.*` (no publish without review, per D9), `tickets.manage`, `operations.*`, `checkin.*`, `guests.manage`, `bookings.read` (masked) |
| Sales Manager | city / department | `leads.*` including assign, `proposals.*` including approve under threshold, `customers.*`, `reports.read` (CRM) |
| Sales Executive | **assigned lead** | `leads.read/update`, `proposals.create/update/send`, `crm.tasks.*` (owned record) |
| Finance Manager | global | `payments.read`, `payments.refund`, `payments.reconcile`, `finance.*`, `reports.read/export` (finance). **No `rbac.*`.** |
| Marketing/Content Manager | global | `cms.*`, `events.read`, `catalogue.*` (no publish of events unless granted), `notifications.templates.manage` |
| Support Executive | global (masked) | `customers.read` (masked), `bookings.read`, `bookings.support`, `support.*`, refund **request** (not approve). **No export.** |
| Check-in Staff | **event** | `checkin.scan`, `checkin.lookup`, `checkin.manual` (undo is not granted by default) |
| Viewer | as assigned | `*.read` explicitly listed (no wildcard), masked PII, no export |

### 5.2 Permission evaluation

The full algorithm is in ADR-007 §2. In short:
1. Inactive user or missing MFA → DENY.
2. Collect the effective grants: active role grants plus unexpired ALLOW overrides.
3. A matching unexpired DENY override → DENY (explicit deny wins).
4. No grant → DENY (deny by default).
5. With a resource: ALLOW if any grant's scope contains it. GLOBAL ⊇ CITY ⊇ EVENT; DEPARTMENT; ASSIGNED_LEAD via `leads.assignee_id`; OWNED_RECORD via `owner_id`. On a list, return the union of the scopes as a SQL filter.
6. Audit the decision for high-risk permissions.

**Delegation check on every RBAC write:**
- `granted ⊆ actor.effective` (including scope).
- No self-modification.
- Only Super Admin assigns Super Admin.
- The last-active-Super-Admin check runs under `SELECT … FOR UPDATE`.

### 5.3 Admin-web RBAC management architecture

- **Screens:**
  - Users: list, detail, invite, status
  - Roles: list, editor with a permission grid grouped by module, scope pickers and a risk badge; clone
  - User access: role assignments with effective dates and reason, overrides with reason and expiry, scopes
  - **Preview panel**: proposed vs current effective permissions, rendered from `/admin/rbac/preview` before the user confirms
  - Sessions
  - Audit log
- **Data flow.** Server components fetch from the API with the staff session. Mutations go through the BFF route handlers, which add CSRF and forward with `Idempotency-Key`. Every high-risk mutation opens a confirm dialog with a **required reason** and step-up re-authentication where policy requires it.
- **Permission-aware UI.** Navigation and buttons come from `/admin/me` effective permissions. **This is UX only**: the API enforces everything, and the tests call the API directly.

## 6. Workflows

### 6.1 Ticket booking and payment

```mermaid
sequenceDiagram
  participant C as Client (web/mobile)
  participant API as API (bookings/payments)
  participant DB as PostgreSQL
  participant GW as Razorpay
  participant W as Worker
  C->>API: POST /checkout/quote
  API-->>C: priced lines, fees, tax, total (server-computed)
  C->>API: POST /orders (Idempotency-Key)
  API->>DB: TX: conditional UPDATE ticket_inventory held+=n; INSERT order PENDING_PAYMENT, items, attendees, hold(expires_at)
  API->>GW: create gateway order (amount = order.total)  [outside TX]
  API->>DB: store provider_order_id
  API-->>C: checkout params
  API->>W: schedule hold-expiry at expires_at (via outbox)
  C->>GW: hosted checkout
  GW-->>C: redirect / deep link (display only)
  C->>API: GET /orders/:id (poll)
  GW->>API: webhook payment.captured (signed)
  API->>DB: INSERT payment_events (UNIQUE) → TX: lock order+payment, verify amount, hold→sold, order PAID, ledger row
  API->>W: (outbox) ticket-issuance, confirmation email/push
  W->>DB: INSERT tickets (opaque tokens) → order CONFIRMED
  Note over W,DB: hold-expiry job: if hold ACTIVE → release (held-=n), order EXPIRED
  Note over API,GW: reconciliation job every 15 min fetches stale PENDING_PAYMENT from GW
```

**Duplicate-payment prevention:**
- An order has at most one **captured** payment. A second capture for the same order (the customer paid twice) creates a `reconciliation_issue` and an automatic refund of the duplicate.
- The `Idempotency-Key` on `POST /orders` makes client retries return the same order.

### 6.2 Refund

`request (policy snapshot) → approve (perm + threshold) → provider createRefund (idempotent; outside TX) → webhook refund.processed → ledger, order PARTIALLY_REFUNDED|REFUNDED, tickets VOID → notify`.

Event cancellation creates bulk refund requests through a job, with per-order idempotency.

### 6.3 Check-in

```text
scan(token, eventId, deviceId):
  authz: checkin.scan with EVENT scope containing eventId
  t = SELECT … FROM tickets WHERE token_hash = hmac(token)          -- 404 if unknown
  if t.event_id ≠ eventId → WRONG_EVENT ; if t.status ≠ 'VALID' → REJECT(reason)
  TX: UPDATE tickets SET status='CHECKED_IN' WHERE id=t.id AND status='VALID'
      → 0 rows ⇒ ALREADY_CHECKED_IN (return the first check-in time and gate)
      INSERT check_ins (ticket_id, staff_id, device_id, at) — partial UNIQUE backstop
  audit (manual check-ins and undo always audited with reason)
```

### 6.4 Lead to proposal to project

`enquiry (public) → lead (auto, source attributed) → assign (manual or round-robin) → stages → activities and follow-up reminders (crm.followups) → proposal v1..n (server-computed totals, validity) → client accept via signed link (evidence: IP hash, timestamp, version) → contract → WON → event_project created → tasks, run of show, budget → closure`.

## 7. Migration strategy

1. **Phase 1, read-only first.** With founder authorisation, run `prisma migrate status` and per-table row counts against production and staging to learn which migrations are applied and whether marketplace tables hold real data (RISK-D04).
2. **Move without change.** Move `prisma/` to `packages/db` with **no SQL change**. The migration history and checksums are preserved, so `migrate status` must still report "up to date".
3. **No renames: R1 uses non-colliding names (founder D2, ADR-005 §4).** Existing tables, constraints, indexes and migrations are not renamed, altered destructively or dropped. The 32 existing tables were checked against this plan; only `events` collides, so the R1 catalogue table is **`catalogue_events`** (Prisma model `CatalogueEvent`).

   | Existing table | R1 handling |
   |---|---|
   | `users`, `user_profiles`, `user_sessions`, `auth_tokens`, `push_devices`, `media_assets` | **Reused.** Extended with additive, nullable or defaulted columns only, so the marketplace routes keep working. |
   | `audit_log` (existing, singular) | **Reused.** §5's `audit_logs` design is applied to it as additive columns. A new table is created only if the additive route proves impossible (decided in Phase 2, no rename either way). |
   | `event_enquiries`, `enquiry_activity` | Reused (R1 lead intake). |
   | `events`, `bookings`, `enquiries`, `notifications`, `reviews` and the other marketplace tables | **Untouched.** R1 uses `catalogue_events`, `orders`, `leads`, `notification_deliveries` and `event_reviews`. |
   | `admin_sessions` | Kept until the admin-web cut-over. It is retired by flag, not dropped (see item 7). |
4. **Expand → migrate → contract** for every change to existing tables. Never drop a column in the same release that stops using it.
5. **Each migration PR includes:**
   - the SQL
   - a rollback note: a reverse migration, or "forward-fix only" with the reason
   - the data-volume and lock impact
   - the backup step

   `migrate deploy` runs only as an approved release step after a verified backup.
6. **Seeds:** idempotent upserts keyed by stable keys (permissions, roles, departments, cities, categories). Demo data is local and staging only, and never contains real PII.
7. **The legacy env admin** is replaced by `seed:super-admin` (interactive, no committed values). `admin_sessions` is retired (disabled, not dropped) after the admin-web cut-over is approved.
8. **Uploads** move from local disk to S3. A one-off script copies files and rewrites `storage_key`, and it is verified by checksum before the local copies are removed (that removal needs founder approval).
