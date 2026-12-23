# ADR-006 — Authentication and sessions

**Status:** Proposed · **Date:** 2026-12-18 · **Decisions needed:** D8, D9

> **Amended by D31 (2026-12-23):** staff MFA (§5, and the MFA parts of §6 and §8) was removed by founder decision. Staff sign in with a password only. See `DECISION_LOG.md` D31 and RISK-S22.

## Context

**Existing customer identity** (`launching-soon`, `/api/v1/auth/*`, `src/server/auth/*`):

| Area | Current behaviour |
|---|---|
| Registration | Email + password registration, with a 6-digit email verification code (HMAC-hashed, 15 min TTL, 5 attempts) and password reset by code |
| Account enumeration | Anti-enumeration responses, and DUMMY_HASH timing equalisation on login |
| Rate limits | Per IP and per email |
| Password hashing | **scrypt** (Node built-in). The same format is used for the single env admin |
| Sessions | **One opaque bearer token** per session, HMAC-hashed in `user_sessions`. Idle expiry **30 days**, absolute **180 days**. **No access/refresh split and no rotation** |
| Revocation | All sessions are revoked on password reset and account deletion |
| Clients | Mobile only. **customer-web has no customer login** |
| Phone | No SMS or phone OTP. The phone number is stored but unverified |
| Social login | None |
| `platform_role` | `USER`, `SUPPORT` or `ADMIN` exists on `users` but **nothing uses it** |

**Staff identity.** There is **one env-configured admin** with a 12 h cookie session. There are no staff accounts and no MFA.

**What the documents require:**

- **PRD:** email/phone OTP login, password recovery, optional social login, verified contacts and consent.
- **TRD §7:**
  - separate customer and staff policies
  - short-lived access plus a rotating refresh lifecycle
  - HttpOnly, Secure, SameSite cookies with CSRF protection on web
  - Keychain/Keystore storage on mobile
  - Argon2id "or equivalent"
  - hashed OTPs with expiry, rate limits and anti-enumeration
  - **MFA for privileged admin roles**
  - device/session records with revocation on reset, suspension, compromise or critical permission change
  - never logging credentials, OTPs or tokens

## Decision (proposed)

1. **One `users` identity table, two populations.**
   - `user_type` is `CUSTOMER` or `STAFF`. A person who is both gets two accounts, keeping customer and staff policies cleanly separate.
   - Staff accounts are created only by invitation from admin-web. There is no self-signup.
   - The unused `platform_role` column is retired in favour of RBAC (ADR-007).
2. **Customer login methods (D8).** The recommendation:
   - **Phone OTP and email OTP** as primary login, with an optional password.
   - **Guest checkout with verified contact** (an OTP during checkout creates or links an account), as the PRD recommends.
   - Social login deferred unless D8 requires it.
   - Existing password accounts remain valid.
3. **Tokens and sessions:**
   - **Access token.** An opaque random token, 15 min TTL, stored hashed in the DB or Redis. Opaque rather than JWT, so revocation is immediate; RBAC needs that (ADR-007).
   - **Refresh token.** Opaque, rotating on every use, with **reuse detection**: a reused refresh token revokes the whole session family.
   - **Customer lifetime.** Idle 30 days, absolute 90 days (shortened from 180).
   - **Staff lifetime.** Idle 30 min, absolute 12 h, re-authentication for high-risk actions, and no "remember me".
4. **Transport:**
   - **customer-web and admin-web.** HttpOnly, Secure, SameSite cookies (`Lax` for customer, `Strict` for admin), set by each web app's BFF, plus a CSRF token (double-submit or synchronizer) on every state-changing request. The current `Origin` check stays as defence in depth.
   - **mobile.** Bearer tokens in `expo-secure-store`, which is already implemented. Refresh is added to `@lp/api-client`.
5. **MFA.**
   - **TOTP (RFC 6238) is mandatory for every staff account** holding any permission beyond read-only Viewer, and for all Super Admins.
   - Recovery codes are hashed. MFA reset requires another Super Admin and is audited.
   - SMS is not accepted as a staff second factor.
6. **Hashing.**
   - Adopt **Argon2id** for new passwords (parameters set in Phase 2 against the production host's CPU).
   - Keep verifying existing `scrypt$…` hashes and **re-hash on successful login**.
   - OTP codes and tokens stay HMAC-SHA256 keyed hashes, as today.
7. **Revocation triggers.** All sessions of a user are revoked, and the permission cache invalidated, on any of these:
   - password change or reset
   - suspension or deactivation
   - MFA reset
   - role or override change
   - suspected compromise

   Staff can view and revoke their own sessions. Admins with `users.sessions.revoke` can force logout (ADM-11).
8. **The env admin is retired.** A one-time CLI command `seed:super-admin` creates the first Super Admin from an interactive prompt, never from committed values, and forces MFA enrolment on first login.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Stateless JWT access tokens | Revocation lags by the token TTL, and immediate revocation is mandatory for RBAC changes. |
| Keep the single 30 d/180 d bearer token | It does not meet the TRD's short-lived and rotation requirement. |
| Third-party auth (Auth0, Clerk, Supabase) | The prior repo decision rejects a second backend. Data residency and cost are unknown. India phone OTP still needs a DLT-registered SMS provider. |

## Consequences

- **Data model.** Phase 2 adds `refresh_tokens` or session-family columns, `mfa_factors`, `staff_invitations`, `user_consents` and an OTP purpose for `LOGIN` and `PHONE_VERIFY`.
- **External prerequisite.** SMS OTP depends on an SMS provider **and Indian DLT template registration**, which has external lead time (D7). Until then, email OTP and password are the available customer login factors.

## Open questions / founder input

- **D8:** the customer login methods, whether guest checkout is in, and social login.
- **D9:** which roles count as "privileged" beyond the recommendation above.
