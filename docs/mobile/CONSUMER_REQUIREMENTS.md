# Consumer App Requirements — "Last Promise"

**App:** `apps/consumer` (existing), bundle ID `com.lastpromise.app` (to confirm).
**Status:** The shell exists. Only the **Welcome** screen is implemented; everything else listed here is to be built.
**Backend:** `/api/v1` on the existing Next.js server. Endpoint names refer to API_CONTRACTS.md.

## 1. Navigation map

The tree below builds on the existing routes. ✅ means it exists today (some only as a placeholder); ➕ means it is new.

```text
src/app/
  _layout.tsx                     ✅ root stack, session restore, Stack.Protected guards
  index.tsx                       ✅ redirect by session status
  session-loading.tsx             ✅ splash-equivalent while restoring
  (public)/
    welcome.tsx                   ✅ branded welcome (implemented)
    login.tsx                     ✅ placeholder → implement
    register.tsx                  ✅ placeholder → implement
    forgot-password.tsx           ✅ placeholder → implement
    verify-email.tsx              ✅ placeholder → implement (deep link lastpromise://verify-email?token=)
    reset-password.tsx            ➕ deep link target
  (app)/
    (tabs)/
      home.tsx                    ✅ placeholder → Home
      explore.tsx                 ✅ placeholder → Explore + vendor discovery
      events.tsx                  ✅ placeholder → My Events
      inbox.tsx                   ➕ replaces "saved" as a tab (see §3)
      profile.tsx                 ✅ placeholder → Profile
    vendors/[slug].tsx            ➕ Vendor details
    vendors/[slug]/enquire.tsx    ➕ Send enquiry (modal)
    events/new.tsx                ➕ Create event
    events/[id].tsx               ➕ Event details (its enquiries, quotations, bookings)
    enquiries/index.tsx           ➕ All enquiries
    enquiries/[id].tsx            ➕ Enquiry thread (links to conversation)
    quotations/[id].tsx           ➕ Quotation detail (accept / decline)
    bookings/index.tsx            ➕ All bookings
    bookings/[id].tsx             ➕ Booking detail (+ review after completion)
    inbox/[conversationId].tsx    ➕ Conversation
    saved.tsx                     ✅ moved out of tabs → reachable from Profile
    notifications.tsx             ➕
    profile/edit.tsx, profile/security.tsx, profile/delete-account.tsx   ➕
```

**Splash.** The native splash comes from `expo-splash-screen`, already configured with the final logo on `#252322`. It is held until the session is restored, then `session-loading.tsx` shows while restoration is pending.

## 2. Screen requirements

Requirements that apply to every screen:
- **States.** Loading, empty, error (with retry) and offline, all using the shared `@lp/ui-native` state components.
- **Accessibility.** All touch targets are at least 44 pt, text has labels, and dynamic type is supported.
- **Visual brand.** Dark brand theme with champagne accents. The final logo is unchanged.

| Screen | Purpose | Data / endpoints | Key rules and acceptance criteria |
|---|---|---|---|
| Splash | Brand and session restore | SecureStore, then `GET /me` | Valid token → Home. 401 → clear the token, then Welcome. Network failure → offer retry; never log the user out on a network error. |
| Welcome ✅ | Entry | — | Log in and Create account. Already done. |
| Login | Email and password | `POST /auth/sessions` | RHF + zod (`loginSchema`). Generic "email or password incorrect". On 429, show the wait time. On success, store the token, call `GET /me`, then Home. |
| Registration | Create an account | `POST /auth/register` | Full name, email, password (12+ characters, strength meter), phone (optional, E.164), accept terms (link to the website terms; MB8). On success, a "check your email" screen with a resend option. **No auto-login before verification.** |
| Verify email | Confirm the account | `POST /auth/email/verify` | Opened by deep link. Shows success or an "expired" message with resend. |
| Forgot / reset password | Recover access | `POST /auth/password/forgot`, `POST /auth/password/reset` | Always answers "if an account exists…". A reset revokes all sessions. |
| Home | Personalised start | `GET /me`, `GET /events?status=PLANNING&limit=3`, `GET /bookings?upcoming=true&limit=3`, `GET /categories` | Greeting, upcoming bookings, active events, category shortcuts, "Plan an event" call to action. No invented content: empty states until real data exists. |
| Explore | Browse categories and search | `GET /categories`, `GET /businesses?q&category&city&cursor` | Category chips, a city filter and a search query (debounced). Infinite list of verified, published vendors only (enforced on the server). |
| Vendor discovery | Filtered results | `GET /businesses` | Sorting: relevance, rating, newest. Cards show logo, name, category, city, rating and "from" price when available. |
| Vendor details | Vendor profile | `GET /businesses/{slug}`, `…/services`, `…/portfolio`, `…/reviews` | Cover, about, services with pricing type, portfolio gallery, reviews, a save toggle (`PUT/DELETE /me/saved-businesses/{id}`), and a "Send enquiry" call to action. Contact details are hidden until an enquiry exists. |
| Send enquiry | Contact a vendor | `POST /enquiries` with `Idempotency-Key` | Pick an existing event or create one inline, add a message, optionally pick a service. Requires a verified email. One enquiry per event per vendor; on a 409, open the existing one. |
| My Events | The consumer's events | `GET /events`, `POST /events`, `PATCH /events/{id}` | Create and edit: title, type, date or flexible, city, guests, budget range (the existing website enums). The detail screen aggregates that event's enquiries, quotations and bookings. |
| Enquiries | Sent enquiries | `GET /enquiries`, `GET /enquiries/{id}`, `POST /enquiries/{id}/withdraw` | Status badges NEW → … → BOOKED / DECLINED / WITHDRAWN. Links to the conversation and quotations. |
| Quotations | Review vendor quotes | `GET /quotations?enquiryId`, `GET /quotations/{id}`, `POST /quotations/{id}/accept`, `POST /quotations/{id}/decline` | Line items and totals as calculated by the server, with validity. Accepting needs confirmation and creates a booking in PENDING_VENDOR_CONFIRMATION. Expired or superseded quotes are read-only. |
| Bookings | Confirmed work | `GET /bookings`, `GET /bookings/{id}`, `POST /bookings/{id}/cancel` | Status timeline from the history. Cancellation needs a reason. Shows "Leave a review" once COMPLETED (`POST /bookings/{id}/review`). |
| Inbox | Messages with vendors | `GET /conversations`, `GET /conversations/{id}/messages?cursor`, `POST …/messages`, `POST …/read` | One thread per enquiry. Unread badge on the tab. Polls while open (15 s) and refreshes on push; real-time sockets are not in phase 1. |
| Notifications | Activity feed | `GET /notifications`, `POST /notifications/read` | Tapping one deep-links to its target entity. |
| Profile | Account | `GET/PATCH /me`, `GET /me/saved-businesses`, `DELETE /auth/sessions/current`, `DELETE /me` | Edit name, city, phone and contact preference. Saved vendors. Change password. Log out. **Delete account** (store requirement), with confirmation and password re-entry. Links to the privacy policy and terms. Shows the app version. If the user is also a vendor, shows an "Open Last Promise Partner" link (store URL or deep link). |

## 3. Decisions recorded

- **Tab bar.** Home · Explore · My Events · Inbox · Profile.
  - "Saved" moves under Profile, because the brief adds Inbox as a primary destination and five tabs is the maximum.
  - Bookings, Enquiries and Quotations are reached from My Events, Home and Profile, not tabs.
  - ⚠ Changes this tab set only with design approval.
- **Ignored placeholder folders.** `features/{guests,invitations,rsvp}` are not in the consumer scope. They stay as empty folders, neither deleted nor used.
- **Guest browsing: permitted** (decided 2026-12-16). Explore, vendor discovery and Vendor details must be reachable without an account. Sending an enquiry, saving a vendor, My Events, bookings, Inbox and Profile require login: the action prompts sign-in, then returns to where the user was. The current Day 1 guard puts every `(app)` route behind login, so the route groups must be split when discovery is built (M6).

## 4. Feature folders

```text
features/
  auth/         (exists) login, register, verify, reset forms; session store (exists)
  home/
  discovery/    (exists, empty) categories, vendor list, vendor details, saved
  events/       (exists, empty)
  enquiries/    (exists, empty)
  quotations/   bookings/   inbox/   notifications/
  profile/      (exists, empty)
```

## 5. Non-functional requirements

| Area | Requirement |
|---|---|
| Platforms | iOS 17+ and Android 8+ (API 26+); confirm with the Expo SDK 58 minimums. |
| Performance | Cold start to an interactive Home in under 2.5 s on a mid-range Android. Lists virtualised (`FlatList` / FlashList). Images sized by the server and cached. |
| Security | Token only in SecureStore. No personal data in logs. HTTPS only. No secrets in `EXPO_PUBLIC_*`. |
| Privacy | Push permission requested after the first meaningful action, not at launch. Analytics only after a consent decision (MB8). |
| Offline | Read-only cached lists via the TanStack Query cache. Writes need a connection; no offline queue in phase 1. |
| Localisation | English only for phase 1. Currency INR, Indian number grouping (₹1,25,000). |
