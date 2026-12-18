# LAST PROMISE EVENTS --- TECHNICAL REQUIREMENTS DOCUMENT

**Version:** 1.0 \| **Date:** 17 December 2026 \| **Status:** Proposed
baseline\
**Related:** PRD v2.0 \| **Launch:** Jaipur

## 1. Technical objectives

Deliver customer web, Android, iOS and admin web on shared authoritative
APIs; support all four releases without premature complexity; guarantee
correctness of inventory/payments/tickets; enforce centralized RBAC;
launch with observability, backups and safe deployments.

## 2. Recommended technology stack

  -----------------------------------------------------------------------
  Layer                               Recommendation
  ----------------------------------- -----------------------------------
  Customer Web                        Next.js + TypeScript (SEO/SSR)

  Admin Web                           Separate Next.js + TypeScript app

  Android/iOS                         React Native + Expo + TypeScript

  Backend                             NestJS + TypeScript modular
                                      monolith

  API                                 REST + OpenAPI

  Database                            PostgreSQL

  ORM                                 Prisma (confirm in Phase 0; TypeORM
                                      acceptable if repo standardized)

  Cache/Queue                         Redis + BullMQ

  Media                               S3-compatible object storage + CDN

  Payments                            Razorpay proposed

  Push                                FCM + APNs / Expo Notifications

  Email/SMS                           Transactional email and
                                      India-compliant OTP/SMS provider

  Monitoring                          Sentry, structured logs, uptime
                                      monitoring

  CI/CD                               GitHub Actions

  Hosting                             Ubuntu VPS or managed cloud;
                                      validate current repository and
                                      expected load

  Proxy                               Nginx
  -----------------------------------------------------------------------

Use supported stable versions, lockfiles and repository evidence. Do not
invent version numbers. Confirm choices through ADRs.

## 3. Architecture

``` text
Customer Web (Next.js) ─┐
Android/iOS (Expo) ─────┼── HTTPS REST ── NestJS API (modular monolith)
Admin Web (Next.js) ────┘                      │
                    ┌──────────────────────────┼──────────────────┐
                    ▼                          ▼                  ▼
                PostgreSQL                 Redis/BullMQ       Object Storage
                                               │
                                         Worker Processes
                                               │
                                  Payment / Email / SMS / Push / Maps
```

The admin app is a separate protected frontend, not a customer role
toggle. All clients use the same API and server-side authorization.
Start with a modular monolith; extract services only when scale/team
ownership requires it.

## 4. Monorepo proposal

``` text
last-promise-events/
├── apps/
│   ├── customer-web/
│   ├── admin-web/
│   ├── mobile/
│   ├── api/
│   └── worker/
├── packages/
│   ├── api-client/
│   ├── contracts/
│   ├── config/
│   ├── design-tokens/
│   ├── validation/
│   └── utilities/
├── infrastructure/{docker,nginx,scripts,monitoring}/
├── docs/{PRD.md,TRD.md,RELEASE_1_MILESTONES.md,ADR,API,runbooks}/
└── .github/workflows/
```

pnpm workspaces + Turborepo are suggested if compatible with the
existing repo. Share API contracts, validation and design tokens; do not
force platform-specific UI into shared packages.

## 5. Backend domain modules

`auth`, `users`, `rbac`, `customers`, `catalogue`, `events`, `tickets`,
`bookings`, `payments`, `refunds`, `coupons`, `enquiries`, `crm`,
`operations`, `vendors` (internal R1 records), `cms`, `notifications`,
`support`, `reviews`, `reports`, `audit`, `settings`, `health`.

Each module owns DTO validation, controllers, services, persistence
access and tests. Avoid direct cross-module repository access.

## 6. API standards

-   Base path `/api/v1`; REST JSON; OpenAPI generated/versioned.
-   UTC ISO-8601 timestamps; store/display event timezone explicitly.
-   Standard errors include code, safe message, field details and
    request ID.
-   Cursor pagination for high-volume feeds; allowlisted filters/sorts.
-   Validate all input at boundaries; rate-limit auth, OTP, checkout,
    coupons, enquiry and ticket scan.
-   Use idempotency keys for financial/booking operations.
-   Never return stack traces, secrets or unnecessary personal data.
    Example:

``` json
{
  "success": false,
  "error": {
    "code": "FORBIDDEN",
    "message": "You do not have permission to perform this action.",
    "details": []
  },
  "requestId": "correlation-id"
}
```

## 7. Authentication and session requirements

Separate customer and staff authorization policies even if identity
records are shared. Use short-lived access credentials and rotating
refresh/session lifecycle. Web: HttpOnly, Secure, SameSite cookies and
CSRF protection. Mobile: Keychain/Keystore secure storage. Passwords:
Argon2id or equivalent modern hash. OTP expiry, hashing at rest where
practical, rate limits and anti-enumeration. MFA required for privileged
admin roles. Record device/session and revoke on password reset,
suspension, compromise or critical permission change. Never log
credentials, OTPs or tokens.

## 8. RBAC technical design --- mandatory R1

### Tables

  -----------------------------------------------------------------------------
  Table                               Purpose
  ----------------------------------- -----------------------------------------
  users                               Identity and status

  roles                               Role key, name, system flag, status

  permissions                         Stable permission key, module, resource,
                                      action

  role_permissions                    Role-to-permission mapping and scope
                                      constraints

  user_roles                          Assignment, assigner, effective start/end

  user_permission_overrides           Explicit allow/deny, reason, expiry,
                                      scope

  access_scopes                       City/event/lead/department/owned-record
                                      scope

  sessions                            Session/device, expiry, revocation

  audit_logs                          Actor, action, target, before/after,
                                      reason, request ID, timestamp
  -----------------------------------------------------------------------------

Permission keys: `events.read`, `events.create`, `events.publish`,
`bookings.read`, `payments.refund`, `reports.export`,
`rbac.roles.manage`.

Actions: read/list/detail, create, update, delete/archive, publish,
approve/reject, assign, cancel, refund, check-in,
import/export/download, settings and user/role/permission
administration.

Scopes: global, department, city, event, assigned lead, owned record.

### Authorization algorithm

1.  Authenticate.
2.  Load active role assignments.
3.  Resolve grants and explicit overrides.
4.  Apply deterministic precedence; deny by default.
5.  Verify resource scope before fetching/returning protected data.
6.  Authorize service operation.
7.  Audit sensitive operation.

Recommended precedence: explicit deny overrides role allow. Explicit
allow must not exceed the delegator's own grant/delegation ceiling. No
self-escalation; protect the last active Super Admin; require reason for
high-risk changes; preview effective permissions; revoke affected
sessions/cache after critical changes. Frontend gating is UX only.
Enforce in NestJS guards and sensitive service methods; scope-filter
database queries.

## 9. R1 data domains

Identity/access: `users`, `user_profiles`, `roles`, `permissions`,
`role_permissions`, `user_roles`, `user_permission_overrides`,
`access_scopes`, `sessions`, `audit_logs`, `user_consents`.

Events: `cities`, `event_categories`, `event_tags`, `venues`, `events`,
`event_schedules`, `event_media`, `event_status_history`.

Commerce: `ticket_types`, `ticket_inventory`, `inventory_holds`,
`orders`, `order_items`, `attendees`, `tickets`, `check_ins`,
`payments`, `payment_events`, `refunds`, `coupons`,
`coupon_redemptions`.

CRM/services: `service_categories`, `enquiries`, `leads`,
`lead_sources`, `lead_assignments`, `lead_activities`, `tasks`,
`customers`, `companies`, `proposals`, `proposal_items`, `contracts`,
`documents`.

Operations: `event_projects`, `event_tasks`, `run_of_show_items`,
`event_budgets`, `event_expenses`, `event_vendors`, `event_incidents`,
`event_feedback`.

Platform: `cms_pages`, `banners`, `faqs`, `notification_templates`,
`notification_jobs`, `notification_deliveries`, `support_tickets`,
`reviews`, `feature_flags`, `system_settings`.

This is a domain map, not an instruction to create every table
immediately. Implement R1 entities and justified extension points only.
Use foreign keys, unique constraints, indexes and deliberate
retention/soft-delete policies.

## 10. Critical workflows

### Booking and inventory

Use atomic inventory reservation/conditional updates or row locks.
Create expiring hold + pending order in a short transaction. Do not hold
DB transaction open while user pays. Create gateway order server-side.
Verified webhook confirms payment/order and triggers ticket/notification
jobs after commit. Expiry/failure releases inventory. Reconciliation
handles stale states.

### Payment webhook

Verify provider signature using required raw body; persist unique
provider event ID; process idempotently; update payment/order
transactionally; enqueue jobs after commit; retry transient errors and
alert on dead-letter. Browser redirect never proves payment.

### QR check-in

Opaque random QR token; no personal data in QR. Validate
ticket/event/status and atomically transition unused→checked-in. Reject
duplicate scan. Record staff, event, timestamp and device. Enforce event
scope. Manual fallback is audited. Define offline conflict handling
before claiming offline support.

### Refund

Check published policy and eligibility; authorize approval threshold;
create idempotent refund record; call gateway outside long DB
transaction; reconcile provider response/webhook; update ticket/order
entitlement; notify and audit.

## 11. Mobile requirements

React Native/Expo TypeScript; shared navigation/tokens/contracts; push
token lifecycle; deep links; secure credential storage; payment
app/browser return via deep link while webhook remains authoritative;
customer QR display; camera permission only for authorized check-in
workflow if included; slow-network/error/retry states; crash reporting;
accessibility; physical-device testing; store signing/privacy
disclosures.

## 12. Web and admin requirements

Customer web: SSR event pages, metadata, canonical URLs, sitemap,
structured data, optimized images, caching and responsive checkout.
Admin web: separate deployment boundary, MFA for privileged users,
permission-aware navigation, server-side API enforcement, masked
sensitive fields, confirmation/reason for high-risk actions, export
audit and session timeout. Never index admin routes.

## 13. Background jobs

BullMQ queues: `email.transactional`, `sms.otp`, `push.notifications`,
`booking.ticket-issuance`, `booking.hold-expiry`,
`payments.reconciliation`, `refunds.reconciliation`, `events.reminders`,
`crm.followups`, `reports.exports`, `media.processing`.

Jobs must be idempotent, bounded-retry with backoff, observable and
dead-lettered. Check communication consent/preferences before marketing
messages. Do not include personal/payment data in job names/logs.

## 14. Security

OWASP-aligned web/API and mobile security; MFA for privileged admins;
rate limiting; secure CORS/CSP/headers; parameterized DB access; file
validation and private signed URLs; encryption in transit/at rest;
least-privilege infrastructure; secret rotation; separate environments;
protected audit logs; dependency/container/secret scanning; security
review before launch; privacy retention/deletion with legal review.

## 15. Testing strategy

-   Backend unit tests for domain rules and permission evaluator.
-   Integration tests for DB transactions, payment webhooks and queue
    handlers.
-   RBAC positive/negative matrix tests for every role, action and
    scope.
-   Concurrency tests for inventory, duplicate webhooks and QR check-in.
-   Web/admin E2E for discovery, checkout, CRM, refunds and RBAC.
-   Mobile physical-device tests for OTP, deep links, push, payment
    return and secure storage.
-   Load tests for event listing, checkout and scanning.
-   Backup restore, provider outage and rollback rehearsal. Do not
    accept hidden frontend buttons as proof of authorization.

## 16. Environments and deployment

Local, development, staging/UAT and production. CI gates: format/lint,
typecheck, tests, build, dependency/secret scans. Review migrations;
back up before production changes; prefer backward-compatible
migrations. Deploy API/worker/web/admin independently from mobile store
releases. Feature flags for staged rollout. Nginx TLS/security
headers/rate limits. Off-server PostgreSQL backups with tested restore.
Secure mobile signing credentials. Document rollback and compatibility.

## 17. Observability

Monitor API rate/errors/latency; DB slow queries/locks; Redis queue
depth/failures; payment success/webhook lag/reconciliation variance;
inventory holds; ticket issuance/duplicate scans; mobile crash-free
sessions; notification delivery; RBAC denials and privileged changes.
Maintain incident runbooks for payment outage, cancellation, DB restore,
credential compromise, notification outage and rollback.

## 18. R1 technical exit criteria

All R1 APIs/migrations documented; all clients use authoritative
backend; admin separated and privileged MFA enabled; RBAC/scopes
enforced and tested; webhook/idempotency/reconciliation pass; inventory
and duplicate scan concurrency pass; customer and managed-event journeys
pass; monitoring/backups/restore/rollback tested; no unresolved
critical/high security issues; mobile store artifacts and privacy
disclosures ready.

## 19. Architecture decision records for Phase 0

ADR-001 monorepo/package manager; ADR-002 customer/admin web boundaries;
ADR-003 Expo/native constraints; ADR-004 NestJS module boundaries;
ADR-005 PostgreSQL ORM/migrations; ADR-006 auth/session design; ADR-007
RBAC precedence/scopes; ADR-008 payment state machine/webhooks; ADR-009
inventory concurrency; ADR-010 hosting/secrets/backups/deployment.

------------------------------------------------------------------------

**End of TRD v1.0**
