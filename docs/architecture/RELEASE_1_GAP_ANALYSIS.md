# Release 1 — Gap Analysis (PRD module → existing code)

**Prepared:** 2026-12-18 · Release 1, Phase 0 · **Status:** accepted by the founder (PASS WITH ACCEPTED RISKS, 2026-12-18). Scope updated per D2: marketplace retained and isolated, WhatsApp out of R1.

**Baseline audited:** `origin/launching-soon` @ `38a298f` (newest code; a superset of `main` @ `eb422d5`). See `REPOSITORY_AUDIT.md` §2 for why this branch is the baseline.

**Product baseline:**
- `docs/PRD.md` (PRD v2.0; originally `Last_Promise_Events_PRD_v2.md`)
- `docs/TRD.md` (TRD v1.0; originally `Last_Promise_Events_TRD_v1.md`)
- `docs/RELEASE_1_MILESTONES.md` (originally `Last_Promise_Events_Release_1_Milestones_Claude_Prompt.md`)

They were renamed to these paths with `git mv` under founder decision D17 (2026-12-18). Their content is unchanged.

## 1. Legend

| Mark | Meaning |
|---|---|
| ✅ **Reusable** | Exists, fits the R1 requirement and can be extended as is |
| 🟡 **Partial** | Some real implementation that is incomplete for R1 |
| ⚠️ **Conflicting** | Code exists but implements a different concept, usually R2 vendor-marketplace scope (ADR-011). Patterns may be reusable; the feature itself is not R1. |
| 🔴 **Missing** | Nothing exists |

**Phase** is the Milestones phase that delivers the module (see `RELEASE_1_EXECUTION_PLAN.md`).

## 1A. Release 1 coverage matrix (34 functional modules, Phase 0 brief §5)

**Statuses** (the founder's vocabulary). Every status is based on code reading plus the checks in `REPOSITORY_AUDIT.md` §7. A folder or a placeholder never counts as COMPLETED.

| Status | Meaning |
|---|---|
| **COMPLETED** | Meets the R1 requirement and is verified working |
| **PARTIALLY COMPLETED** | Real, working code that covers part of the requirement |
| **NOT IMPLEMENTED** | No code. Marketplace look-alikes do not count. |
| **NEEDS REFACTORING** | Working code that must be substantially reworked or repurposed to meet R1 |
| **BLOCKED** | Cannot be completed until an external or founder dependency is resolved |

**Priority:**

| Priority | Meaning |
|---|---|
| **P0** | Foundation or correctness-critical; blocks others |
| **P1** | Required for R1 launch |
| **P2** | R1 "basic" or can follow early in the pilot with founder approval |

| # | Module | Status | Existing / partial (verified) | Missing | Files and directories | DB dependencies | API dependencies | Frontend dependencies | Security requirements | Priority | Phase |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Customer Web | PARTIALLY COMPLETED | Home, `/services`, 5 SSG service pages and `/contact` build and pass lint and typecheck after generate. Security headers. robots and sitemap. | Customer area, events, checkout, tickets, support and legal pages. JSON-LD. Config-driven domain. | `src/app/{page,services,contact}`, `src/components/**`, `src/data/**`, `next.config.ts` | events, orders, tickets, cms | public catalogue, `me/*`, orders | Design system (Ph 3), BFF auth | CSP nonce on auth and checkout, CSRF, cookie sessions | P1 | 3–5, 9 |
| 2 | Android App | NEEDS REFACTORING | Expo 58 shell: auth screens, SecureStore session, API client, UI kit, account deletion. Typecheck and lint pass. **Not run on a device in Phase 0.** | R1 screens (events, checkout, wallet, refunds, support), push, universal links, EAS config, store setup | `apps/mobile/**`, `packages/{mobile-core,ui-native,brand,api-client,contracts}` | via API | all customer APIs | shared contracts and tokens | SecureStore, no secrets in the bundle, cert-pinned HTTPS (optional), no camera permission | P1 | 2–5, 9 |
| 3 | iOS App | NEEDS REFACTORING | Same codebase as Android. `bundleIdentifier com.lastpromise.app` (unverified ownership). | Same as Android, plus APNs and the AASA file | same | via API | same | same | Keychain via SecureStore | P1 | 2–5, 9 |
| 4 | Authentication | PARTIALLY COMPLETED | Customer: email + password, email code verification, reset, anti-enumeration, rate limits (`/api/v1/auth/*`). Admin: one env credential. | OTP login (email or phone), refresh rotation, web customer login, staff accounts, **MFA**, Argon2id | `src/server/auth/*`, `src/app/api/v1/auth/*`, `src/lib/admin-auth.ts` | users, user_sessions, auth_tokens, mfa_factors | auth, admin/auth | Login UIs on web, admin and mobile | ADR-006 (short-lived tokens, MFA, revocation, no token logging) | **P0** | 2 |
| 5 | Customer Profiles | PARTIALLY COMPLETED | `GET/PATCH/DELETE /api/v1/me`. Mobile edit, password and delete screens. | Verified phone, interests, versioned consents, web profile | `src/app/api/v1/me`, `apps/mobile/src/app/(account)/account/*` | users, user_profiles, user_consents | me, consents | web account area | PII minimisation, DPDP consent | P1 | 2, 9 |
| 6 | Event Discovery | NOT IMPLEMENTED | — (only vendor search exists) | Browse, search, filters, sort, SSR SEO pages | — | events, categories, cities, venues, ticket_inventory | public/events | Web listing and SSR, mobile Explore | Published-only queries, rate limits | P1 | 4 |
| 7 | Event Management | NOT IMPLEMENTED | — (the `events` table is consumer plans, a name collision) | CRUD, schedules, media, publication workflow, status history | — | events, event_schedules, event_media, event_status_history | admin/events | admin-web | `events.*` with event and city scope, publish audited | **P0** | 4 |
| 8 | Event Categories | NOT IMPLEMENTED | Vendor `service_categories` only (different concept) | Event categories, tags, formats, eligibility labels | — | event_categories, event_tags | admin/categories, public/categories | admin-web, web, mobile filters | `catalogue.*` | P1 | 4 |
| 9 | Venue Management | NOT IMPLEMENTED | — | Address, coordinates and map, capacity, facilities, accessibility | — | venues, cities | admin/venues | admin-web, map component | `catalogue.venues.*`, city scope | P1 | 4 |
| 10 | Ticket Management | NOT IMPLEMENTED | — | Ticket types, inventory, limits, sale windows | — | ticket_types, ticket_inventory | admin/ticket-types | admin-web | Price change is high-risk and audited | **P0** | 5 |
| 11 | Booking Management | NOT IMPLEMENTED | — (vendor bookings are R2) | Orders, holds, attendees, history, admin view | — | orders, order_items, attendees, inventory_holds | orders, admin/orders | web and mobile checkout, admin-web | Atomic holds, idempotency, owner-only reads, PII masking | **P0** | 5 |
| 12 | Payment Management | NOT IMPLEMENTED | — | Gateway, webhook, ledger, reconciliation, admin. **Live mode BLOCKED on merchant onboarding (D6).** | — | payments, payment_events, transaction_ledger, reconciliation_issues | webhooks/razorpay, admin/payments | checkout hand-off, admin-web | Signature verification, raw body, UNIQUE event IDs, server-side amounts | **P0** | 5 |
| 13 | Refund Management | NOT IMPLEMENTED | — | Request, policy, approval thresholds, gateway refund, reconciliation | — | refunds, ledger | refund-requests, admin/refunds | web and mobile, admin-web | `payments.refund`, thresholds, reason and audit, idempotency | **P0** | 5 |
| 14 | QR Ticketing | NOT IMPLEMENTED | — | Opaque token issuance, wallet, QR rendering | — | tickets | me/tickets | web and mobile wallet | ≥128-bit token, hash at rest, no PII in the QR | **P0** | 5 |
| 15 | Check-in Management | NOT IMPLEMENTED | — | Scanner, manual lookup, duplicate prevention, undo, guest and RSVP basics | — | check_ins, tickets, guests | admin/check-in | admin-web scanner | Event-scoped `checkin.*`, atomic transition, audit | **P0** | 6 |
| 16 | Service Catalogue | NEEDS REFACTORING | 5 static services (`src/data/services.ts`) on SSG pages | CMS-managed, PRD service list (corporate, private, social, entertainment, brand activation, production: D12), packages | `src/app/services/**`, `src/components/services/**`, `src/data/services.ts` | service_categories (R1 meaning), packages | public/services, admin/cms | web and mobile | `cms.*` | P1 | 4, 7 |
| 17 | Event Enquiries | PARTIALLY COMPLETED | 4-step form → `POST /api/enquiries` with zod, idempotency, honeypot, timing and origin checks and a DB rate limit. Unit tests pass. **An end-to-end DB write was not verified in Phase 0.** | Source and UTM attribution, staff notification, mobile entry, IP-trust fix (RISK-S04), port to the API | `src/app/contact`, `src/components/enquiries/EnquiryForm.tsx`, `src/app/api/enquiries`, `src/features/enquiries/*` | event_enquiries, enquiry_activity, rate_limit_buckets | public/enquiries | web form, mobile form | Rate limit with a trusted IP, consent stored, no PII in logs | P1 | 7 |
| 18 | CRM | PARTIALLY COMPLETED | Admin enquiry list (search, filter, sort, paging), detail, status, priority, notes, status activity trail | Customers and companies, dedupe, pipeline board, reminders, multi-user ownership | `src/app/admin/enquiries`, `src/components/admin/*`, `src/app/api/admin/enquiries/*` | customers, companies, leads, lead_activities, crm_tasks | admin/leads, admin/customers | admin-web | Assigned-lead scope, PII masking | P1 | 7 |
| 19 | Lead Management | PARTIALLY COMPLETED | Pipeline statuses NEW → CONFIRMED, LOST and ARCHIVED, with priority | Assignment (manual and round-robin), ON_HOLD, sources, follow-ups and SLA | same as 18 | leads, lead_assignments, lead_sources | admin/leads/:id/assign | admin-web | `leads.assign`, assigned-lead scope | P1 | 7 |
| 20 | Proposal Management | NOT IMPLEMENTED | Reusable pattern only: vendor quotation arithmetic and versioning (`src/server/domain/quotes.ts`) | Staff proposals, revisions, client accept with evidence, contracts | — | proposals, proposal_items, contracts, documents | admin/proposals, public/proposals/:token | admin-web, client proposal page | Signed expiring links, discount approval threshold | P1 | 7 |
| 21 | Event Operations | NOT IMPLEMENTED | — | Project workspace, tasks, run of show, internal vendors, incidents, closure | — | event_projects, event_tasks, run_of_show_items, event_vendors, event_incidents | admin/projects/* | admin-web | Event scope, incident evidence in private storage | P1 | 8 |
| 22 | Budget Management | NOT IMPLEMENTED | — | Estimated, committed, actual, paid and outstanding; variance | — | event_budgets, event_expenses | admin/projects/:id/budget | admin-web | `finance.budget.*` | P1 | 8 |
| 23 | Finance | NOT IMPLEMENTED | — | Ledger, invoices and receipts (GST), expenses, profitability, tax configuration | — | transaction_ledger, invoices, tax_rates | admin/invoices, settings/tax | admin-web | Finance-only permissions, no RBAC rights, immutable ledger | P1 | 5, 8 |
| 24 | CMS | NOT IMPLEMENTED | Content is hard-coded in TS and components | Pages, banners, FAQs, testimonials, policies, blog, publish workflow | — | cms_* | admin/cms, public/pages | admin-web editor, web rendering | `cms.*`, sanitised rich text (no raw HTML) | P1 | 4 |
| 25 | Notification Management | BLOCKED | `sendEmail` abstraction (log driver only; **production returns 503**). In-app `notifications` table (an R2 inbox). `push_devices` table without registration. | Provider integration, templates, retries, delivery logs, push, SMS, preferences, broadcasts. **Blocked on provider choice and DLT (D7).** | `src/server/{email,notify}.ts`, `src/lib/enquiries/notifications.ts` | notification_templates, jobs, deliveries, push_devices, preferences | admin/notification-templates, me/push-devices | admin-web, mobile push | Consent checks, no PII in job names, suppression | P1 | 2, 9 |
| 26 | Customer Support | NOT IMPLEMENTED | — | FAQs, cases, SLA, escalation, customer status | — | support_tickets, support_messages | me/support-tickets, admin/support-tickets | web, mobile, admin-web | Masked PII, `support.*` | P1 | 9 |
| 27 | Reports and Analytics | NOT IMPLEMENTED | — | Business, booking-funnel, event, CRM and finance reports; exports | — | read views, export_jobs | admin/reports, admin/exports | admin-web | Scope-filtered, export permission + purpose + audit | P1 | 10 |
| 28 | Admin Dashboard | NEEDS REFACTORING | Enquiry KPI dashboard inside the customer app (`src/app/admin/page.tsx`) | KPIs across modules, alerts, approvals, a permission-aware separate admin-web | `src/app/admin/page.tsx` | reports views | admin/reports/dashboard | admin-web | Permission-aware widgets | P1 | 3, 10 |
| 29 | User Management | NOT IMPLEMENTED | — (single env admin; no staff users) | Invite, activate, deactivate, suspend; customer lookup | — | users (STAFF), staff_invitations | admin/users | admin-web | `users.*`, last-Super-Admin guard | **P0** | 2 |
| 30 | Complete RBAC Management | NOT IMPLEMENTED | — (only R2 vendor membership ranks) | Everything in ADR-007 and §5 of `API_AND_DATABASE_PLAN.md` | — | permissions, roles, role_permissions, user_roles, overrides, access_scopes | admin/roles, admin/rbac/preview, … | admin-web RBAC screens | Deny by default, delegation ceiling, no self-escalation, audit, session revocation | **P0** | 2 |
| 31 | Audit Logs | PARTIALLY COMPLETED | `audit_log` written for user, business, booking, verification and review actions | Admin enquiry edits are not audited. No before/after, reason or request ID. Mutable. No search UI. | `src/server/notify.ts#audit` | audit_logs (append-only) | admin/audit-logs | admin-web | Append-only DB role, redaction | **P0** | 2, 10 |
| 32 | Session Management | PARTIALLY COMPLETED | Hashed session tokens. Revocation on logout, password reset and account deletion. Admin sessions are revocable. | Refresh rotation, staff session list and force logout, revocation on permission change, timeouts | `src/server/auth/session.ts`, `src/lib/admin-auth.ts` | user_sessions, refresh_tokens | me/sessions, admin/users/:id/sessions | admin-web, mobile | ADR-006 §3 and §7 | **P0** | 2 |
| 33 | System Settings | NOT IMPLEMENTED | — (env only) | Locations, fees, tax, policies, integrations | — | system_settings, tax_rates | admin/settings | admin-web | `settings.manage`, audited | P1 | 4, 5, 10 |
| 34 | Feature Flags | NOT IMPLEMENTED | — | Environment, role and city rollout flags | — | feature_flags | public/config, admin/feature-flags | all clients | `settings.flags.manage` | P2 | 1, 10 |

**Status totals (34 modules):**

| Status | Count |
|---|---:|
| COMPLETED | 0 |
| PARTIALLY COMPLETED | 8 (rows 1, 4, 5, 17, 18, 19, 31, 32) |
| NEEDS REFACTORING | 4 (rows 2, 3, 16, 28) |
| BLOCKED | 1 (row 25) |
| NOT IMPLEMENTED | 21 |
| **Total** | **34** |

**PRD coverage based on verified requirements:**

| Measure | Result |
|---|---|
| Strict (COMPLETED only) | **0%** of the 34 modules |
| Weighted (COMPLETED = 1, PARTIALLY COMPLETED or NEEDS REFACTORING = 0.5, NOT IMPLEMENTED or BLOCKED = 0) | (8 + 4) × 0.5 / 34 = **17.6%** |
| Same weighting over the 97 PRD module IDs in §3 (✅ = 1, 🟡 = 0.5, ⚠️ and 🔴 = 0) | (1 + 19 × 0.5) / 97 = **10.8%** |

**Overall: roughly 11–18% of R1 is in place, and none of it is fully complete.**

## 2. Headline

| PRD area | R1 modules | ✅ | 🟡 | ⚠️ | 🔴 |
|---|---:|---:|---:|---:|---:|
| 5.1 Customer web & mobile | 14 | 0 | 6 | 4 | 4 |
| 5.2 Event catalogue & lifecycle | 13 | 0 | 3 | 0 | 10 |
| 5.3 Booking, ticketing & payments | 8 | 0 | 0 | 0 | 8 |
| 5.4 Managed services & operations | 12 | 1 | 1 | 3 | 7 |
| 5.5 Social (R1 parts) | 2 | 0 | 1 | 0 | 1 |
| 5.8 CRM | 8 | 0 | 2 | 1 | 5 |
| 5.9 Finance | 7 | 0 | 0 | 0 | 7 |
| 5.10 Admin & platform control | 22 | 0 | 3 | 0 | 19 |
| 5.11 Notifications | 6 | 0 | 3 | 0 | 3 |
| 5.12 Analytics | 5 | 0 | 0 | 0 | 5 |
| **Total** | **97** | **1** | **19** | **8** | **69** |

Where a module has different web and mobile statuses, the headline counts the more advanced of the two.

**Reading this:**
- About **71% of R1 modules (69 of 97) are missing**, and only one (the managed-event enquiry form, OPS-02) is directly reusable.
- The repository's strengths are **foundations**: customer identity, the error envelope, rate limiting, idempotency, audit, media, the mobile shell and the website. Its weaknesses are the whole commerce core (catalogue, inventory, payments, tickets, check-in), staff RBAC, operations, finance and reporting.

**Apps and services that must exist for R1 (TRD §3–4):**

| Deployable | Exists? | Notes |
|---|---|---|
| Customer web (Next.js) | 🟡 | The repository root is the marketing site + `/contact` + `/services`. No customer area, events or checkout. |
| Admin web (separate Next.js) | 🔴 | Today it is `/admin` inside the customer site, using a single env admin (ADR-002). |
| Android/iOS (Expo) | 🟡 / ⚠️ | `apps/mobile`: a solid shell, but its features are the vendor marketplace (ADR-003, ADR-011). |
| API (NestJS) | 🔴 | The backend is ~63 Next.js route handlers (ADR-004). |
| Worker (BullMQ) | 🔴 | No Redis, queues or jobs. |
| Shared packages | 🟡 | `@lp/contracts`, `@lp/api-client`, `@lp/brand`, `@lp/utils`, `@lp/mobile-core`, `@lp/ui-native`, with no workspace tooling (ADR-001). |

## 3. Module matrix

### 3.1 Customer web and mobile (PRD §5.1)

| ID | Module | Web | Mobile | Evidence (path on `launching-soon`) | Gap to R1 | Phase |
|---|---|---|---|---|---|---|
| CUS-01 | Home | 🟡 | ⚠️ | Web: `src/app/page.tsx` (Hero, Experience, Services, PortfolioGallery "concept gallery", ContactCTA). Mobile: `apps/mobile/src/app/(tabs)/home.tsx` features vendors. | Featured events, categories, curated collections and CMS-driven testimonials. **No testimonials or portfolio claims may be invented.** The positioning is premium weddings, while the PRD is Jaipur social experiences (D12). | 3, 4 |
| CUS-02 | Authentication | 🔴 | 🟡 | `src/app/api/v1/auth/*`, `src/server/auth/{session,password,codes}.ts`. Mobile `(auth)/*`. Email + password, email code verify, reset, anti-enumeration, rate limits. | No web customer login. No phone or email **OTP login** and no SMS. No access/refresh split or rotation (30 d/180 d single token). No social login (optional). | 2 |
| CUS-03 | Profile & Consent | 🔴 | 🟡 | `src/app/api/v1/me/route.ts` (GET/PATCH/DELETE). `user_profiles` (name, city, contact method, `marketing_opt_in`). Mobile `(account)/account/*`. | Verified contacts (phone verification), interests and **versioned consent records** (`user_consents`) are missing. There is no web profile. Account deletion exists ✅. | 2, 9 |
| CUS-04 | Event Discovery | 🔴 | ⚠️ | Only vendor search: `src/app/api/v1/vendors/route.ts`, mobile `(tabs)/explore.tsx`. | Event browse and search with category, date, price and location filters and sorting. Needs the catalogue (EVT-*). | 4 |
| CUS-05 | Event Details | 🔴 | 🔴 | Nothing (`vendor/[slug].tsx` is a vendor page). | Schedule, venue and map, host, gallery, inclusions, eligibility, accessibility, policies and live availability. Needs a maps provider (D7). | 4 |
| CUS-06 | Checkout | 🔴 | 🔴 | Nothing. The quotation "accept" is not a checkout. | Ticket and quantity selection, attendee data, fee and tax disclosure, payment initiation and result (ADR-008/009). | 5 |
| CUS-07 | Booking History | 🔴 | ⚠️ | Vendor bookings: `src/app/api/v1/bookings/*`, mobile `(account)/booking/[id].tsx`. | Ticket orders split into upcoming, completed, cancelled and refunded. | 5 |
| CUS-08 | Ticket Wallet | 🔴 | 🔴 | Nothing. | Per-attendee QR tickets with opaque tokens, download and share. | 5 |
| CUS-10 | Reviews (basic) | 🔴 | ⚠️ | Vendor reviews with a moderation queue: `src/server/admin.ts#moderateReview`, `/api/v1/bookings/[id]/review`, `src/app/admin/reviews`. | Verified feedback **on attended events**. The moderation pattern is reusable. | 9 |
| CUS-11 | Notifications | 🟡 | ⚠️ | `notifications` table + `/api/v1/notifications` = in-app inbox (NOT-05, which is **R2**). `src/server/email.ts` is a log driver only. | Transactional email and push delivery for booking, payment, ticket, reminder, change, cancellation and refund events. | 5, 9 |
| CUS-12 | Support | 🔴 | 🔴 | Only the managed-event enquiry form (`/contact`). | FAQs, a contact-support form, complaints and status tracking (needs ADM-19). | 9 |
| CUS-13 | Cancellation/Refund | 🔴 | ⚠️ | Vendor booking cancel (`/api/v1/bookings/[id]/cancel`). | Policy display, refund request and status (BKG-07). The policy text needs approval (D11, D15). | 5 |
| CUS-14 | Deep Links/Sharing | 🔴 | 🟡 | `apps/mobile/app.json` sets the `scheme: "lastpromise"`. | Universal and App Links (AASA and `assetlinks.json` served by customer-web), share sheets, and routing to event, booking and ticket screens. | 4, 5 |
| CUS-15 | Accessibility | 🟡 | 🟡 | Web: skip link, labelled fields, reduced motion, lightbox focus trap. Mobile: `accessibilityRole` usage, `packages/brand/src/accessibility.ts`. No automated audits. Contrast is unmeasured. | A WCAG 2.2 AA baseline, an automated axe check in CI, and dietary and accommodation notes on bookings. | 3, 11 |

### 3.2 Event catalogue and lifecycle (PRD §5.2)

| ID | Module | Status | Evidence | Gap | Phase |
|---|---|---|---|---|---|
| EVT-01 | Event Creation | 🔴 | ⚠️ The `events` table is a **customer's personal event plan** (marketplace). That is a name collision (ADR-005 §4). | Internal create, edit, draft, duplicate, preview and archive. | 4 |
| EVT-02 | Taxonomy | 🟡 | `service_categories` (vendor categories, `/api/v1/categories`). The website services are static (`src/data/services.ts`). | Event categories, tags, formats and eligibility labels; cities. | 4 |
| EVT-03 | Scheduling | 🔴 | Existing dates are `DATE` only, with no timezone handling anywhere (`grep Intl/timeZone` finds nothing). | Start and end as `timestamptz` plus an IANA timezone, sessions, and a recurrence foundation. | 4 |
| EVT-04 | Venue Management | 🔴 | — | Address, coordinates and map, capacity, facilities and accessibility. | 4 |
| EVT-05 | Event Packages | 🟡 | `src/data/services.ts` (highlights and offerings per service; static and deploy-only). | DB-backed packages and inclusions linked to services and events. | 4, 7 |
| EVT-06 | Ticket Types | 🔴 | — | General, VIP, early bird, group and complimentary, with sale windows and limits (ADR-009). | 5 |
| EVT-07 | Inventory | 🔴 | `availability_blocks` covers vendor calendar days only (not inventory). | Capacity, limits, availability, temporary holds and sold-out (ADR-009). | 5 |
| EVT-08 | Publication Workflow | 🔴 | Pattern only: vendor service `DRAFT/PUBLISHED/ARCHIVED` and the verification queue (`src/server/admin.ts`). | Draft → review → published → postponed/cancelled/completed, plus `event_status_history` and RBAC `events.publish`. | 4 |
| EVT-09 | Media | 🟡 | `src/app/api/v1/uploads/route.ts` (magic-byte sniffing, 10 MB cap, PUBLIC/PRIVATE), `src/server/storage.ts` (**local disk only**), `/api/v1/media/[id]` (strict headers). Uploads are scoped to a vendor business. | Event-scoped media, S3 + CDN, a moderation flag, video links and image re-encoding. | 1 (storage), 4 |
| EVT-10 | Guest/RSVP (basic) | 🔴 | — | Invite list, RSVP, guest import and attendance list. | 6 |
| EVT-11 | Execution Workspace (basic) | 🔴 | — | Tasks, owners, due dates, run sheet and status. | 8 |
| EVT-12 | Event Budget (basic) | 🔴 | — | Estimated, committed, actual, paid and pending costs. | 8 |
| EVT-13 | Post-event Closure (basic) | 🔴 | — | Attendance, feedback, issue log and closure. | 8 |

### 3.3 Booking, ticketing and payments (PRD §5.3)

| ID | Module | Status | Evidence / reusable pattern | Gap | Phase |
|---|---|---|---|---|---|
| BKG-01 | Orders | 🔴 | Pattern: vendor `bookings` + `booking_status_history` with conditional transitions (`src/server/bookings.ts`, `src/server/domain/bookings.ts`). | Orders, order items, attendees and lifecycle (ADR-008). | 5 |
| BKG-02 | Inventory Reservation | 🔴 | — | Atomic holds, expiry and release, oversell prevention, concurrency tests (ADR-009). | 5 |
| BKG-03 | Payment Gateway | 🔴 | — | Razorpay (proposed) with server-side order creation (D6). | 5 |
| BKG-04 | Webhooks | 🔴 | Pattern: idempotency hashing (`src/server/idempotency.ts`). | Raw-body signature verification, a unique event ledger, retries, dead-letter queue and reconciliation. | 5 |
| BKG-05 | Ticket Issuance | 🔴 | `src/server/references.ts` gives human-readable references (~30 bits of randomness), **not suitable as a QR token**. | Opaque ≥128-bit QR tokens with no PII, and an issuance job after commit. | 5 |
| BKG-06 | Ticket Validation | 🔴 | — | Single-use atomic check-in, manual lookup, duplicate rejection, audit, event scope. | 6 |
| BKG-07 | Refunds | 🔴 | — | Full and partial refunds, approval thresholds, gateway status and reconciliation. | 5 |
| BKG-08 | Coupons (basic) | 🔴 | — | Code, validity, eligibility, limits, discount and redemption (rate-limited). | 5 |

### 3.4 Managed event services and operations (PRD §5.4)

| ID | Module | Status | Evidence | Gap | Phase |
|---|---|---|---|---|---|
| OPS-01 | Service Catalogue | 🟡 | `src/app/services/*`, `src/data/services.ts`: **5 static services** (weddings, corporate-events, private-events, destination-events, digital-experiences). SSG pages with metadata. | The PRD list is corporate, private, social, entertainment, brand activation and production, **which does not match** (D12). It is not admin-editable; R1 needs CMS-managed services. | 4, 7 |
| OPS-02 | Enquiry Form | ✅ | `src/app/contact/page.tsx`, `src/components/enquiries/EnquiryForm.tsx` (4 steps), `src/app/api/enquiries/route.ts`, `src/features/enquiries/schema.ts`, table `event_enquiries`. Captures occasion/type, date, city, venue, guests, budget, requirements, contact and consent. It has idempotency, a honeypot, a form-age check, a DB rate limit and an origin check. | Add source and campaign attribution (CRM-02), staff notification, and a mobile entry point. The mobile app's "enquire" goes **to vendors** ⚠️. Fix the IP trust (RISK-S04). | 7 |
| OPS-03 | Client Workspace | 🔴 | — | Client brief, history and owner. | 7 |
| OPS-04 | Proposal/Quotation | ⚠️ | Vendor `quotations` + `quotation_items`: versioned, server-computed paise totals, discount, tax, validity and terms (`src/server/domain/quotes.ts`, `src/server/quotations.ts`). | A staff-authored proposal on a lead, with scope, deliverables, assumptions, exclusions, milestones and a GST tax config. **Reuse the arithmetic and versioning; not the vendor model.** | 7 |
| OPS-05 | Proposal Approval | ⚠️ | Consumer accept and decline of vendor quotes (`/api/v1/quotations/[id]/{accept,decline}`). | Client accept or reject with evidence (who, when, channel, document), and revisions. | 7 |
| OPS-06 | Contracts/Documents (basic) | 🔴 | Pattern: PRIVATE media + authorised serving. | Agreements, version and status, attachments. | 7 |
| OPS-07 | Event Project | 🔴 | — | Tasks, owners, dependencies and due dates. | 8 |
| OPS-08 | Run of Show | 🔴 | — | Event-day timeline, checkpoints and escalation. | 8 |
| OPS-09 | Budget/Expenses | 🔴 | — | Estimated, committed, actual, paid, outstanding and margin. | 8 |
| OPS-10 | Vendor Assignment (basic) | ⚠️ | Marketplace `businesses` are **self-service** vendors (R2). | **Internal** vendor records assigned to events (`event_vendors`). | 8 |
| OPS-11 | Incident Log | 🔴 | — | Severity, owner, resolution and evidence. | 8 |
| OPS-12 | Post-event Closure | 🔴 | — | Settlement checklist, feedback, report and archive. | 8 |

### 3.5 Social experiences (R1 parts only, PRD §5.5)

| ID | Module | Status | Evidence | Gap | Phase |
|---|---|---|---|---|---|
| SOC-01 | Curated Formats (as categories) | 🔴 | — | Seed the categories once the founder picks the first 3–5 owned formats (D12). | 4 |
| SOC-09 | Safety/Moderation (foundation) | 🟡 | Review moderation queue (`/admin/reviews`). | Report content or a person, a moderation queue, escalation and incident linkage. Block is only meaningful once social features exist (R3). | 9 |

### 3.6 CRM, sales and marketing (PRD §5.8)

| ID | Module | Status | Evidence | Gap | Phase |
|---|---|---|---|---|---|
| CRM-01 | Lead Capture | 🟡 | The website form creates `event_enquiries`. | Manual, phone, social and referral entry by staff; dedupe against customers. | 7 |
| CRM-02 | Lead Sources | 🔴 | No UTM, referrer or landing-page capture. | Source, campaign, landing page and attribution. Capturing UTM in the web form earlier (Phase 4) is recommended so pre-CRM leads are not lost. | 4, 7 |
| CRM-03 | Assignment | 🔴 | No assignee column. | Manual and round-robin assignment, ownership and history, plus the "assigned lead" RBAC scope (ADR-007). | 7 |
| CRM-04 | Sales Pipeline | 🟡 | Statuses `NEW, CONTACTED, QUALIFIED, PROPOSAL_SENT, NEGOTIATION, CONFIRMED, LOST, ARCHIVED` with priority, internal notes and a status activity trail (`enquiry_activity`, recorded with the admin email). Admin list has search, filters, sort and paging. | Add `ON_HOLD`, won/lost reasons, stage timestamps and a pipeline board. Per-user attribution needs staff accounts (Phase 2). | 7 |
| CRM-05 | Follow-ups | 🔴 | One free-text `internal_notes` field. | Calls, meetings, tasks, reminders and due dates (`crm.followups` queue). | 7 |
| CRM-06 | Customer Management | 🔴 | Customer data is copied onto each enquiry row and not linked to `users`. | Individual and company records, history, duplicate handling. | 7 |
| CRM-07 | Proposal Management | ⚠️ | See OPS-04. | Revisions, status, validity and conversion to an event project. | 7 |
| CRM-08 | Contract Management (basic) | 🔴 | — | Agreements and approvals. | 7 |

### 3.7 Finance and accounting (PRD §5.9)

| ID | Module | Status | Gap | Phase |
|---|---|---|---|---|
| FIN-01 | Transaction Ledger | 🔴 | Attempts, captures, refunds, gateway references and reconciliation (ADR-008). | 5 |
| FIN-02 | Invoices/Receipts | 🔴 | Customer receipt (Phase 5) and GST-compliant invoice numbering and format. **Needs finance/CA input** (D11). | 5, 8 |
| FIN-03 | Expenses | 🔴 | Category, attachment (private media) and approval. | 8 |
| FIN-04 | Event Profitability | 🔴 | Revenue, direct costs, margin and variance. | 8 |
| FIN-05 | Refund Accounting | 🔴 | Reason, amount, approval and gateway result. | 5 |
| FIN-06 | Discount Tracking | 🔴 | Funding source and impact of coupons. | 5 |
| FIN-07 | Tax Configuration | 🔴 | Tax settings and reports. Quotations today hold a free tax amount plus a note. **Finance review required** (D11). | 5, 10 |

### 3.8 Admin application and platform control (PRD §5.10)

All admin modules **require Phase 2 RBAC first** (Milestones §2).

| ID | Module | Status | Evidence | Gap | Phase |
|---|---|---|---|---|---|
| ADM-01 | Dashboard | 🟡 | `src/app/admin/page.tsx`: enquiry counts by status and category, plus recent items. | KPIs, approvals, sales, events, alerts and tasks, all permission-aware. | 10 (incremental from 4) |
| ADM-02 | User Management | 🔴 | **No staff accounts.** One env admin (`src/lib/admin-auth.ts`). No admin view of customers. | Invite, activate, deactivate and suspend staff; a customer lookup. | 2 |
| ADM-03 | RBAC Role Management | 🔴 | — | Create, edit, clone and activate roles; the 10 seeded templates (ADR-007). | 2 |
| ADM-04 | Permission Catalogue | 🔴 | `src/server/auth/me.ts` holds a hard-coded **vendor** permission list (not staff). | A central module, resource and action registry. | 2 |
| ADM-05 | Role-Permission Mapping | 🔴 | — | Explicit grants with scopes; no wildcards. | 2 |
| ADM-06 | User-Role Assignment | 🔴 | `users.platform_role` (`USER`, `SUPPORT`, `ADMIN`) exists **unused**. | Multiple roles, effective dates and history. | 2 |
| ADM-07 | User Overrides | 🔴 | — | Explicit allow or deny, reason, expiry and audit. | 2 |
| ADM-08 | Scope Access | 🔴 | — | City, event, assigned lead, owned record and department scopes. | 2 |
| ADM-09 | Permission Preview | 🔴 | — | Simulate effective permissions with the same evaluator. | 2 |
| ADM-10 | RBAC Audit | 🔴 | — | Actor, target, before/after, reason and request ID. | 2 |
| ADM-11 | Session Management | 🟡 | `admin_sessions` revoked on logout. `revokeSessions()` runs on password reset. Mobile logout deletes the session's push devices. | Staff session list, revoke and force logout, and revocation on access change (ADR-006). | 2 |
| ADM-12 | CMS | 🔴 | Content is hard-coded in TS and TSX (`src/data/*`, components). | Pages, banners, FAQs, testimonials, policies and blogs with a publish workflow. | 4 |
| ADM-13 | Event Administration | 🔴 | — | Create, review, publish, suspend and cancel. | 4 |
| ADM-14 | Booking Administration | 🔴 | — | Orders, tickets and support actions. | 5 |
| ADM-15 | Payment Administration | 🔴 | — | Transactions, refund approval and reconciliation. | 5 |
| ADM-18 | Notification Templates | 🔴 | — | Email, push and SMS templates and delivery logs. **WhatsApp is out of R1** (C3 resolved, founder 2026-12-18; NOT-04 is R2). | 9 |
| ADM-19 | Support Desk | 🔴 | — | Cases, assignment, SLA and escalation. | 9 |
| ADM-20 | Audit/Activity Logs | 🟡 | `audit_log` table (`src/server/notify.ts#audit`) written for user, business, booking, verification and review actions. Admin **enquiry** edits go to `enquiry_activity` plus a console log only. No before/after, request ID or search. | Uniform audit writes (Phase 2) and a searchable UI (Phase 10). | 2, 10 |
| ADM-21 | System Settings | 🔴 | — | Categories and locations (4), fees and tax (5), policies and integrations (10). | 4, 5, 10 |
| ADM-22 | Reports/Analytics | 🔴 | — | Business, event, sales, booking, CRM and finance reports. | 10 |
| ADM-23 | Data Export | 🔴 | — | Permission-gated, with purpose capture and audit (`reports.exports` queue). | 10 |
| ADM-24 | Feature Flags (foundation) | 🔴 | — | Environment, role and city rollout. Phase 1 gets env-level flags; Phase 10 the admin UI. | 1, 10 |

### 3.9 Notifications (PRD §5.11)

| ID | Module | Status | Evidence | Gap | Phase |
|---|---|---|---|---|---|
| NOT-01 | Email | 🟡 | `src/server/email.ts`: `EMAIL_DRIVER=log` (development only). **Production answers 503** for register, forgot and resend. `src/lib/enquiries/notifications.ts` always returns `"disabled"`. | A provider with domain authentication (SPF, DKIM, DMARC), templates, retries and a delivery log (D7). The provider is **needed in Phase 2** for OTP and verification. | 2, 9 |
| NOT-02 | Push | 🟡 | `push_devices` table, cleaned up on logout and deletion only. **No registration endpoint, no sender.** | Token registration, delivery via Expo or FCM/APNs, and invalid-token pruning. | 9 |
| NOT-03 | SMS/OTP | 🔴 | — | An India-compliant provider plus **DLT entity and template registration** (D7; external lead time). | 2, 9 |
| NOT-06 | Event Broadcasts | 🔴 | — | Event-specific updates and urgent notices to ticket holders. | 9 |
| NOT-07 | Preferences/Consent | 🟡 | `user_profiles.marketing_opt_in`, `event_enquiries.consent_to_contact`. | Per-channel preferences, opt-in and opt-out, a suppression list and consent history. | 2, 9 |
| NOT-08 | Delivery Monitoring | 🔴 | — | Provider status, retry, failure and deduplication. | 9 |

### 3.10 Analytics and reporting (PRD §5.12)

| ID | Module | Status | Gap | Phase |
|---|---|---|---|---|
| ANA-01 | Business Dashboard | 🔴 | Revenue, bookings, leads, events and actions. | 10 |
| ANA-02 | Booking Funnel | 🔴 | Event view → checkout → payment. Needs **instrumentation from Phase 4/5** and a privacy-conscious analytics provider (D7). | 4, 5, 10 |
| ANA-03 | Event Performance | 🔴 | Sales, capacity, attendance, refunds and feedback. | 10 |
| ANA-04 | CRM Funnel | 🔴 | Response time, stage conversion and win rate. Needs stage timestamps from Phase 7. | 7, 10 |
| ANA-05 | Finance Reports | 🔴 | Revenue, costs, margin, refunds and outstanding. | 10 |

## 4. Cross-cutting technical requirements (TRD) vs repository

| TRD requirement | Status | Evidence / gap | Phase |
|---|---|---|---|
| `/api/v1` REST + **OpenAPI** | 🟡 / 🔴 | `/api/v1` exists (Next route handlers); **no OpenAPI**. | 1–2 |
| Standard error envelope with request ID | 🟡 | `src/server/http.ts#route` gives `{error:{code,message,fields}, requestId}` plus `X-Request-Id`. The TRD wants `success:false` and `details`. Legacy `/api/*` and `/api/admin/*` use `{error:"string"}`. | 1–2 |
| Cursor pagination, allow-listed filters | 🟡 | `cursorArgs`/`page` in v1. The admin enquiry list uses offset paging with an allow-listed sort. | 4+ |
| Input validation at boundaries | ✅ | zod `strictObject` and bounded body readers everywhere. | — |
| Rate limits on auth, OTP, checkout, coupons, enquiry and scan | 🟡 | DB-backed limiter (`rate_limit_buckets`) on auth and enquiry. The legacy enquiry and **admin login trust a client-supplied `X-Forwarded-For`** (RISK-S04). | 1, 2, 5, 6 |
| Idempotency keys on financial and booking operations | 🟡 | `Idempotency-Key` helper (`src/server/idempotency.ts`). No financial operations yet. | 5 |
| Strict TS, avoid `any` | ✅ | `strict: true` on web and mobile, `noUncheckedIndexedAccess` on mobile. No `any` in hand-written code (only in the generated Prisma client). | — |
| Env validation | 🔴 | Ad hoc checks (`secret()` throws 503). No boot-time schema. | 1 |
| Structured logs | 🟡 | `console.*` with JSON strings (16 sites). No logger, no levels, not shipped off-box. | 1 |
| Health checks | 🔴 | None. | 1 |
| Redis/BullMQ workers (11 queues) | 🔴 | None. | 1, 5, 9 |
| Object storage + CDN | 🔴 | Local disk. | 1, 4 |
| CI/CD (GitHub Actions) | 🔴 | No `.github/`. | 1 |
| Tests (unit, integration, RBAC matrix, concurrency, E2E, device, load) | 🟡 / 🔴 | 12 unit tests (`tests/*.test.ts`, node:test). No integration, E2E, device or load tests. | 1–11 |
| Security headers | 🟡 | `next.config.ts`: CSP (with `'unsafe-inline'` scripts and styles), HSTS (no includeSubDomains), XFO DENY, nosniff, Referrer-Policy, Permissions-Policy, COOP, `poweredByHeader:false`. | 3, 11 |
| SEO (SSR event pages, canonical, sitemap, JSON-LD) | 🟡 | Canonical and per-page metadata, robots and sitemap for static pages. **Domain hard-coded** in `layout.tsx`, `robots.ts` and `sitemap.ts`. No JSON-LD. No event pages. | 4 |
| Sentry / uptime / alerts | 🔴 | None. | 1, 11 |
| Backups and restore drill | 🔴 | Unknown in production. | 1, 11, 12 |
| Timezone-aware events, INR formatting | 🔴 / 🟡 | No timezone handling. The mobile `shared/format.ts` formats INR. | 4 |
| Localization (English now, design for Hindi) | 🔴 | Strings are inline in components. Adopt a message-catalogue approach in Phase 3. | 3 |

## 5. What is reusable, concretely

| Asset | Path | Reuse in R1 |
|---|---|---|
| Customer identity (register, verify, login, reset, sessions, delete) | `src/server/auth/*`, `src/app/api/v1/{auth,me}/*`, tables `users`, `user_profiles`, `user_sessions`, `auth_tokens` | Port to `apps/api` `auth`/`users` in Phase 2. Add OTP, refresh rotation and Argon2id (ADR-006). |
| HTTP envelope, validation, pagination, request ID | `src/server/http.ts` | Becomes a Nest exception filter, zod pipe and pagination helpers. |
| DB rate limiter | `src/lib/enquiries/rate-limit.ts` | Keep as the fallback. Move hot paths to Redis in Phase 1–2. |
| Idempotency hashing, HMAC secrets | `src/server/idempotency.ts`, `src/server/secrets.ts` | Checkout, refund and webhook idempotency. |
| Audit writer | `src/server/notify.ts#audit`, table `audit_log` | Extend to the TRD `audit_logs` shape (before/after, request ID, reason). |
| Upload sniffing and media serving | `src/app/api/v1/uploads/route.ts`, `src/app/api/v1/media/[id]/route.ts` | Event media, CMS and expense receipts, with an S3 driver. |
| Quotation arithmetic and versioning | `src/server/domain/quotes.ts`, `quotations` schema | OPS-04 proposals. |
| Conditional state-machine pattern | `src/server/domain/bookings.ts`, `src/server/bookings.ts` | Orders, refunds, events, leads and proposals. |
| Managed-event enquiry intake and admin pipeline | `src/app/api/enquiries`, `src/features/enquiries/*`, `src/components/{enquiries,admin}/*` | The CRM seed (Phase 7). The admin UI moves to admin-web. |
| Marketing site, services pages, design tokens | `src/app/*`, `src/components/*`, `src/app/globals.css`, `packages/brand` | customer-web and the design system (Phase 3). |
| Mobile shell | `apps/mobile` (auth screens, providers, SecureStore session, API client, UI primitives, account deletion) | The R1 customer app (Phases 2–5, 9). |
| Shared contracts and API client | `packages/contracts`, `packages/api-client` | The single schema source for api, web and mobile. Strip the marketplace schemas into an `r2` sub-path or leave them dormant. |

## 5A. Gap summaries by layer

**Database gaps.** None of the R1 commerce, catalogue, RBAC, CRM-beyond-enquiries, operations, finance, CMS, support or settings tables exist. Of the existing 32 tables, these are reusable for R1:
- identity: `users`, `user_profiles`, `user_sessions`, `auth_tokens`, `push_devices`
- `audit_log`, `media_assets`
- `event_enquiries`, `enquiry_activity`, `rate_limit_buckets`

`admin_sessions` is retired later. The other 21 marketplace tables are dormant (ADR-011), three of them with colliding names. The full target is in `API_AND_DATABASE_PLAN.md` §4–5.

**API gaps.** There are 63 route files today. About 15 are reusable after porting:
- auth ×8
- `me`
- uploads and media
- the public enquiry route
- the admin session route
- the two admin enquiry routes

About 45 are marketplace routes, not carried into R1. There is no OpenAPI. The R1 inventory (~150 operations) is in `API_AND_DATABASE_PLAN.md` §3.

**Frontend and mobile gaps:**
- **Web:** no customer area, event pages, checkout, wallet, support or legal pages.
- **Mobile:** the R1 journeys are added alongside the retained, flagged-off marketplace screens (D2). Push, universal links and EAS release configuration are missing.

**Admin and RBAC gaps:**
- Admin is not a separate app.
- There are no staff accounts, roles, permissions, scopes, MFA, session admin or audit search.
- Every admin capability other than enquiry management is missing.

## 6. Broken or risky areas found (details in `RISK_REGISTER.md`)

1. **Production is down** (502 since at least 2026-12-16; open incident). No supervised process and no deploy automation.
2. **The current branch `development` has no `.gitignore`.** A real `.env` (9 keys including DB URLs and admin secrets) sat untracked in the working tree at audit start and was removed during the audit. Any `.env` placed there again would be committed by `git add -A`.
3. **Branch divergence:**
   - `main` (24 Nov) is the website + enquiries.
   - `launching-soon` (16 Dec) adds the marketplace and mobile app.
   - `development` (17 Nov) is a single README.

   There is no agreed baseline (D1).
4. **The scope conflict:** the marketplace is R2/R3 per PRD v2 (ADR-011, D2).
5. **The architecture conflict:** a Next.js route-handler backend vs the TRD's NestJS (ADR-004, D3).
6. **Single shared admin credential.** No staff identities, roles or MFA. All admin actions are attributable only to one email.
7. **The admin login and enquiry rate limits** derive the IP from a client-supplied `X-Forwarded-For` on a non-Vercel host. Spoofable unless nginx overwrites the header (unverified).
8. **Email delivery not configured.** Customer registration and reset return 503 in production by design.
9. **Uploads on local disk.** Lost if the VPS is rebuilt, and not backed up.
10. **`src/generated/prisma` and `tsconfig.tsbuildinfo` are tracked** despite `.gitignore`. `next-env.d.ts` was tracked on `main` (the cause of the `M next-env.d.ts` noise).
11. **Table-name collisions** (`events`, `bookings`, `enquiries`) between the marketplace schema and the TRD domain map.
12. **Two TypeScript majors** (web `^5`, mobile `~6.0.3`). `@types/node ^20` vs `engines.node >=22.6`.
