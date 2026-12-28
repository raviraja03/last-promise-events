# Vendor App Requirements — "Last Promise Partner"

**App:** `apps/partner`, bundle ID `com.lastpromise.partner` (to confirm, MB5).
**Status:** First version built 2026-12-28: auth, business registration and profile, dashboard, leads, quotations, bookings, inbox, notifications, services. Not built: document and image uploads, portfolio, calendar, reviews, team, change password, delete account, push. See `apps/partner/README.md`.
**Backend:** the same `/api/v1` and the same user accounts as the Consumer app.

## 1. Account model in the Partner app

- **Same account.** A vendor signs in with the same Last Promise account used in the Consumer app.
- **What a session is.** The Partner session row records `app = PARTNER`. It is a separate session from the Consumer app, so logging out of one does not log out the other.
- **No vendor role in the client.** After login, the app calls `GET /me`, which returns the user's `memberships[]` (business, role, business status and verification status), all derived on the server. The app routes on that:
  - No active membership → **Business registration**.
  - Membership in a business that is not yet verified → **Verification** status screen, with limited access (profile, services and portfolio drafts).
  - A verified business → **Dashboard**.
- **Several businesses.** A business switcher appears in Settings. The selected `businessId` is kept in Zustand and SecureStore as a *preference only*; every API call puts it in the path and the server re-authorises it.
- **Member roles.** OWNER and MANAGER can do everything below except ownership transfer and member removal, which are OWNER only. STAFF can view leads and bookings and use the inbox, but cannot send quotations or edit the business. The UI hides actions according to the `permissions[]` returned by the server, and the server enforces the same rules.

## 2. Navigation map

```text
apps/partner/src/app/
  _layout.tsx                   session restore + guards (same pattern as consumer)
  index.tsx, session-loading.tsx
  (public)/ welcome, login, forgot-password, reset-password, verify-email, register
  (onboarding)/                 guard: authenticated AND no ACTIVE verified business
    business/new.tsx            Business registration (multi-step)
    verification/index.tsx      Verification status
    verification/submit.tsx     Upload documents
  (business)/                   guard: authenticated AND ≥1 membership
    (tabs)/
      dashboard.tsx
      leads.tsx
      bookings.tsx
      inbox.tsx
      more.tsx                  → Business profile, Services, Portfolio, Quotations, Calendar, Settings
    leads/[id].tsx              Lead detail → respond / decline / create quotation
    quotations/index.tsx, quotations/new.tsx?enquiryId=, quotations/[id].tsx
    bookings/[id].tsx
    calendar.tsx
    inbox/[conversationId].tsx
    profile/index.tsx, profile/edit.tsx
    services/index.tsx, services/new.tsx, services/[id].tsx
    portfolio/index.tsx, portfolio/new.tsx, portfolio/[id].tsx
    settings/index.tsx, settings/team.tsx, settings/notifications.tsx, settings/account.tsx
```

**Splash.** Same final logo, with the Partner app's name and icon variant. The icon variant needs design approval, and the logo itself is never altered.

## 3. Screen requirements

| Screen | Purpose | Endpoints | Rules / acceptance criteria |
|---|---|---|---|
| Welcome | Entry | — | "Log in" and "Create account". Copy aimed at vendors. Includes a link to the Consumer app. |
| Login | Sign in | `POST /auth/sessions` (`app: PARTNER`) | Same form and rules as the Consumer app, from the shared `@lp/mobile-core` and `@lp/contracts`. |
| Business registration | Create a business | `POST /businesses` | Steps: (1) business name, category and city; (2) service areas, description and contact; (3) logo and cover upload (optional now). The server creates the business as `DRAFT` and the caller as `OWNER`. Requires a verified email. |
| Verification | Become discoverable | `GET /businesses/{id}/verification`, `POST /businesses/{id}/verification` (documents via `POST /uploads` with private visibility) | Shows the status (UNVERIFIED, PENDING, VERIFIED, REJECTED, RESUBMISSION_REQUIRED) and the reviewer's reason. Document types per MB7. The business stays invisible to consumers until **VERIFIED by an admin**; the app cannot change that status. |
| Dashboard | Overview | `GET /businesses/{id}/dashboard` | Counts computed on the server: new leads, quotes awaiting a reply, upcoming bookings (7 and 30 days), unread messages, rating. There are no revenue figures, because there are no payments. Includes a checklist for incomplete profile, services, portfolio or verification. |
| Business profile | Public profile | `GET/PATCH /businesses/{id}` | Edit display name, description, categories, service areas, contact details, logo and cover. Includes a "Preview as customer" view. `slug` and `verification_status` are read-only. |
| Service management | Offerings | `GET/POST /businesses/{id}/services`, `PATCH/DELETE …/services/{serviceId}` | Title, category, description, pricing type (fixed, starting from, range, on request) with amounts in ₹, unit, and draft/published state. Delete is a soft archive. |
| Portfolio | Past work | `…/portfolio` CRUD + `POST /uploads` | Albums with ordered images and a caption. Upload limits: images only, max 10 MB, max 30 per album. The vendor confirms they hold the rights (MB8). |
| Leads | Incoming enquiries | `GET /businesses/{id}/enquiries?status&cursor`, `GET …/enquiries/{enquiryId}`, `POST …/decline` | Opening a NEW lead marks it VIEWED. Detail shows the event (type, date, city, guests, budget range), the consumer's first name and their message, plus contact details once shared. Actions: Reply (opens Inbox), Create quotation, Decline (with a reason). |
| Quotations | Quote management | `GET …/quotations`, `POST …/quotations` (draft), `PATCH …/quotations/{qid}` (draft only), `POST …/{qid}/send`, `POST …/{qid}/withdraw` | Line items picked from services or entered freely, with quantity, unit price, discount, tax note, validity and terms. Totals are recalculated on the server. A sent quotation is immutable; "Revise" creates the next version. |
| Bookings | Confirmed jobs | `GET …/bookings`, `GET …/bookings/{bid}`, `POST …/{bid}/confirm`, `POST …/{bid}/decline`, `POST …/{bid}/complete`, `POST …/{bid}/cancel` | Transitions follow the state machine in DATABASE_DESIGN.md §3.5; any other transition is rejected with `409 INVALID_TRANSITION`. Shows the history timeline. |
| Calendar | Availability | `GET …/calendar?from&to`, `POST …/availability-blocks`, `DELETE …/availability-blocks/{id}` | Month and agenda views. Bookings appear automatically; manual entries are blocked or tentative dates. Overlaps produce a warning only. |
| Inbox | Customer messages | `GET …/conversations`, messages endpoints | Same thread component as the Consumer app, from `@lp/ui-native`. Message body up to 4,000 characters. |
| Settings | Account and team | `GET/PATCH /me`, `GET/POST …/members`, `PATCH/DELETE …/members/{mid}`, `GET/PUT /me/notification-preferences`, `DELETE /auth/sessions/current`, `DELETE /me` | Team invitations by email, sent as an `auth_tokens` BUSINESS_INVITE, with role changes. A business must always keep at least one OWNER. Also notification toggles, business switcher, log out, delete account, legal links and version. |

## 4. Operational requirements

- **Push events.**
  - Lead received.
  - Message received.
  - Quotation viewed, accepted or declined.
  - Booking cancelled by the consumer.
  - Verification decided.
- **Response times.** Response-time and lead-acceptance metrics are computed on the server later. Phase 1 only stores the timestamps they need: `enquiries.updated_at` and `messages.created_at`.
- **Admin dependency.** Verification needs an admin review queue on the website (`/admin/verifications`). That is part of this programme (milestone M5), not of either app.

## 5. Non-functional requirements

Same as the Consumer app (CONSUMER_REQUIREMENTS.md §5), plus:
- **Tablet layouts.** Leads and Calendar get a split view on iPad and Android tablets (`supportsTablet: true`).
- **Private uploads.** Document uploads go to the private bucket and are never cached in the image cache. Local temporary files are deleted after upload.
