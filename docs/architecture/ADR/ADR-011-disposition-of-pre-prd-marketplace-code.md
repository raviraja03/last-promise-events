# ADR-011 — Disposition of the pre-PRD vendor-marketplace code

**Status:** **Accepted** (founder, 2026-12-18, D2 — option A, amended: retain and isolate, never delete) · **Date:** 2026-12-18

## Context

**Implemented before PRD v2.** Between 2026-11-24 and 2026-12-16, branch `launching-soon` implemented a **two-sided vendor marketplace** ("Consumer & Partner platform", `docs/mobile/*`). It has these pieces:

| Piece | Implementation |
|---|---|
| Vendor businesses | `businesses`, members, verification + documents, vendor services, portfolio, availability calendar, dashboard |
| Consumer flow | Personal event plans (`events`), consumer→vendor `enquiries`, vendor `quotations` + items, consumer acceptance creating vendor `bookings` + history, reviews with vendor replies, saved vendors |
| Messaging | Consumer↔vendor `conversations` and `messages` |
| Notifications | An in-app notification inbox |
| Code footprint | ~45 `/api/v1/*` route handlers, mobile screens for all of the above, and admin pages for vendor verification and review moderation |

**How PRD v2 (17 Dec) classifies it:**

| Existing capability | PRD module | PRD release |
|---|---|---|
| Vendor registration, verification, categories, discovery, quote requests, vendor booking, vendor payments | VEN-01..10 | **R2** |
| Vendor/organizer self-service portal (the planned Partner app) | ORG-*, VEN-* | **R2** (PRD §6 "Excluded: … vendor marketplace/self-service") |
| Consumer↔vendor messaging | SOC-07 | **R3** (PRD §6 "Excluded: … direct … messaging") |
| In-app notification inbox | NOT-05 | **R2** |
| Saved vendors | ~CUS-09 Wishlist | **R2** |
| Vendor admin verification and suspension | ADM-17 | **R2** |
| Reviews of vendors | CUS-10 is "verified feedback" on **events** | R1 basic, with a different subject |

**Parts the PRD's R1 does need, already built and reusable:**

- customer identity: register, verify, login, sessions, reset, `me`, account deletion
- audit log and media upload
- the error envelope, rate limiting, idempotency and push-device table
- the mobile shell and shared packages
- the quotation arithmetic and state-transition patterns (reusable for OPS-04 proposals)

## Decision (accepted, founder D2, 2026-12-18)

The founder's wording: "Retain the marketplace code. Exclude marketplace functionality from R1. Do not delete existing tables, migrations, APIs or data. Isolate marketplace functionality so it does not interfere with the new event-management platform." Applied as follows:

1. **Delete nothing.** Marketplace code, the 21 marketplace tables, migration `20261216104823_marketplace_foundation`, the ~45 `/api/v1/*` handlers, the mobile screens, the admin pages and all data are **retained**. Nothing is renamed (ADR-005 §4) and nothing is archived to a side branch.
2. **Isolate it with feature flags. It stays in place:**

   | Surface | Isolation mechanism | R1 production | Dev / staging |
   |---|---|---|---|
   | Legacy Next.js `/api/v1/*` marketplace handlers (customer-web) | Server flag `FEATURE_MARKETPLACE` checked in a shared wrapper. When off, the route returns `404 NOT_FOUND`. | **off** | on (marketplace regression environment) |
   | Mobile marketplace screens | Build flag `EXPO_PUBLIC_FEATURE_MARKETPLACE`. Routes are not registered when off (ADR-003 §2). | **off** | on in dev/internal builds |
   | Admin vendor-verification / review-moderation pages | Hidden behind the same server flag. Not ported to admin-web in R1. | **off** | on |
   | Database tables | Untouched. R1 uses non-colliding names (ADR-005 §4). | present, unused | present |

3. **Separate the API surfaces.** The NestJS API serves the R1 `/api/v1` on its own host (proposed `api.`, D13). The legacy marketplace `/api/v1` stays on the customer-web host. nginx routes by hostname, so the two namespaces never share a path. Marketplace routes are **not ported** to `apps/api` in R1.
4. **Preserve existing functionality (founder instruction 3).** The existing marketplace tests stay in CI and must keep passing. Each Phase 1 restructuring PR (workspace, customer-web move) runs them with `FEATURE_MARKETPLACE=on`. A flag-on smoke test runs in staging before each release.
5. **Extract the reusable foundations** listed above into the R1 modules (Phase 2 identity, audit and media; Phase 7 proposal arithmetic). Extraction **copies or wraps** the shared code; it never changes marketplace behaviour.
6. **Mark the earlier plans historical.** `docs/mobile/*`, `docs/LAUNCH_PLAN.md`, `docs/MOBILE_ARCHITECTURE.md` and `docs/launch/*` are marked "historical, superseded by PRD v2 / TRD v1" in Phase 1. They are kept, not deleted.

## Alternatives considered

| Option | Consequence |
|---|---|
| **A. Dormant and excluded (recommended)** | R1 stays within the PRD. R2 work starts from existing code. |
| B. Bring the marketplace into R1 as a change request | Contradicts PRD §6 exclusions. It adds vendor RBAC, vendor payments and moderation load, and delays R1. The founder must raise a formal R1 change request (Milestones §7). |
| C. Delete the code and drop the tables | Irreversible, risks data loss, and discards R2 work. Not recommended. |

## Consequences

- **Communication.** If the marketplace was demonstrated to anyone as "launching", the founder needs to manage that message. Engineering should not ship it silently.
- **Scope.** The mobile app's R1 scope is close to a rebuild of the feature screens on the existing shell.

- **Ongoing cost.** Keeping the marketplace isolated has a cost:
  - its tests stay in CI
  - shared identity tables must stay backward-compatible with the marketplace routes (additive changes only)
  - the flag wrapper is one more code path to keep correct

  This is tracked as RISK-D08 and RISK-T11.

## Open questions / founder input

- D2 is decided (option A, amended). Two facts are still unknown: were any real vendors onboarded or promised a listing, and did any store submission use the marketplace build?
