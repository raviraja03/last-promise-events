# Data Flows, Storage Regions, Backups and Third-Party Processing

**Created:** 2026-12-18 (Phase 1, Milestone 1.1) · **Basis:** founder decisions D5, D7 and D15 (`DECISION_LOG.md` §3)
**Status:** a technical inventory **for legal review**. **It does not confirm legal compliance** (DPDP Act or otherwise); D15's legal part is deferred to the Phase 5 entry gate. Items marked **TBC** are unknown, and nothing here assumes them.

## 1. Approved storage default (D15, technical)

| Data class | Store | Region | Condition |
|---|---|---|---|
| Private files and anything with personal data: verification documents, contracts, expense receipts, exports, any user-uploaded file not explicitly public | **AWS S3**, private bucket, served only by short-lived signed URLs after an authorisation check | **Mumbai (`ap-south-1`)** | Default for everything unless classified public |
| Public media: event images, CMS banners, brand assets | Cloudflare R2 + CDN, **only after legal review approves it**; until then, AWS S3 Mumbai behind a CDN | R2: no India region pinning (verify at evaluation) | Must contain no personal data, e.g. no attendee photos without consent |
| Relational data (users, orders, leads, audit) | PostgreSQL | **TBC**: the production DB location is unknown until verified (D5) | Recommended in India |
| Queues and caches | Redis | Same host or region as the API | Transient; never the source of truth |

## 2. Data flows (R1 target)

```mermaid
flowchart LR
  C[Customer browser / mobile app] -->|HTTPS| N[nginx on VPS]
  S[Staff browser: admin-web] -->|HTTPS| N
  N --> W[customer-web] & A[admin-web] & API[NestJS api]
  W -->|server-side calls| API
  A -->|server-side calls| API
  API --> PG[(PostgreSQL)]
  API --> R[(Redis / BullMQ)]
  R --> WK[worker]
  API -->|signed URLs| S3[(AWS S3 Mumbai: private)]
  API -->|public media| PUB[(Public media store: S3 or R2 after legal review)]
  WK --> EM[Email provider: TBC before Phase 2]
  WK --> SMS[SMS provider + DLT: TBC]
  WK --> PUSH[Expo Push → FCM / APNs]
  API & W & A & WK -.->|scrubbed errors| SEN[Sentry]
  API <-->|Phase 5 only| PAY[Razorpay: deferred, D6]
  PG -->|backups| BK[(Backup store: TBC, off-server)]
```

| Flow | Personal data involved | Phase |
|---|---|---|
| Enquiry form → API → PostgreSQL | Name, email, phone, event details, IP **hash** | Existing; ported in Phase 7 |
| Customer sign-up / OTP → API → email or SMS provider | Email, phone, the OTP (never logged) | 2 |
| Staff login + MFA → API | Staff email, TOTP secret (encrypted at rest) | 2 |
| Upload → API → S3 Mumbai (private) | Document contents | 1 (driver), later phases |
| Booking and payment → API ↔ Razorpay | Name, contact, amount; **card data stays on Razorpay's hosted checkout** | 5 |
| Push registration → API → Expo / FCM / APNs | Device token, user ID | 9 |
| Error events → Sentry | **None intended:** scrubbed (§4) | 1 |

## 3. Backups

| What | Method | Location | Retention | Status |
|---|---|---|---|---|
| PostgreSQL | Managed automated backups + point-in-time recovery, or `pgBackRest`/WAL-G to object storage | Off-server; **an India region recommended**; TBC | ≥ 14 days (final value set by D15 retention) | Not set up. **No production backup is verified today.** |
| Private object storage | Bucket versioning + lifecycle rules | S3 Mumbai | Per D15 retention | Not set up |
| Redis | AOF persistence; rebuildable from the DB outbox | Same host | Not backed up (transient) | Not set up |
| Restore drill | Restore into a scratch DB | Staging | Before launch, then quarterly | Not done |

## 4. Third-party processors

| Processor | Purpose | Data sent | Region | Status |
|---|---|---|---|---|
| VPS hosting provider | Compute for all apps | Everything in transit and in memory | **TBC**: the provider and region of `168.231.125.243` are not documented | Existing |
| AWS (S3) | Private files | File contents | Mumbai | Approved default (D15) |
| Cloudflare (R2/CDN) | Public media | Public files only | Global | Only after legal review |
| Sentry | Error monitoring | Stack traces and scrubbed context | **TBC**: Sentry offers specific data regions (e.g. US/EU); confirm at account set-up. **No Indian region is assumed.** | Foundation approved (D7) |
| Email provider | OTP, notifications | Email address, message content | TBC | Select before Phase 2 |
| SMS provider (DLT) | OTP, critical SMS | Phone number, templated content | India (DLT) | Registration starting (D7) |
| Expo Push / Google FCM / Apple APNs | Push notifications | Device token, notification text | Global | Phase 9 |
| Razorpay | Payments | Order and contact details | India | Onboarding only; integration deferred (D6) |

**Sentry data-handling configuration (D7, mandatory before any DSN is used):**
- SDK: `sendDefaultPii: false`.
- No request bodies, cookies or `Authorization` headers.
- A `beforeSend` / `beforeBreadcrumb` scrubber that redacts keys matching `password|otp|token|secret|authorization|cookie|email|phone|card` and strips query strings.
- User context limited to an internal user ID.
- Server-side data scrubbing and IP-address storage disabled in the Sentry project settings.
- Session replay is **off**.
- The DSN comes from the environment and is never committed.
- Self-check: a unit test asserts that the scrubber redacts these fields. It is added in the milestone that adds Sentry.

## 5. Open items for legal review (D15, by the Phase 5 entry gate)

1. Is storing public media on R2 (no India pinning) acceptable?
2. Is Sentry's data region acceptable, given scrubbing?
3. Retention periods for: enquiries, user accounts after deletion, audit logs, payment records (tax law), backups.
4. Whether any data class requires India-only storage beyond the S3 default.
5. Processor agreements (DPAs) with each provider in §4.
