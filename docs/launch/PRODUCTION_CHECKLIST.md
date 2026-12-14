# LAST PROMISE — Production Checklist

**Prepared:** 2026-12-14. Tick an item only with evidence (a command output, screenshot, URL or ticket). Items already verified in the audit are pre-ticked with their evidence. Everything else is open.

Columns: **R1** = required for the public launch. **R2** = required for the customer portal and events release.

## 1. Decisions and credentials (owner: business)

| ✓ | Item | R1 | R2 | Evidence |
|---|---|---|---|---|
| ☐ | Hosting platform chosen (B1) | ● | ● | |
| ☐ | Production PostgreSQL provisioned with TLS, automated backups and point-in-time recovery; region recorded (B2) | ● | ● | |
| ☐ | Separate runtime (`DATABASE_URL`, pooled) and migration (`DIRECT_URL`) credentials; least-privilege runtime role | ● | ● | |
| ☐ | Domain and DNS configured; canonical host chosen (apex or `www`); the other redirects 301 at the host (B3) | ● | ● | |
| ☐ | Transactional email provider account, API key and verified sending domain with SPF, DKIM and DMARC (B4) | ● | ● | |
| ☐ | Admin alert recipient address confirmed | ● | ● | |
| ☐ | `hello@lastpromiseevents.com` confirmed live and monitored | ● | ● | |
| ☐ | Privacy Policy and Terms text approved by business or legal (B5) | ● | ● | |
| ☐ | Admin email(s) and password hash generated privately with `npm run admin:hash-password` (B6) | ● | ● | |
| ☐ | Launch scope signed: full site replaces holding page; R2 in or deferred (B7) | ● | ● | |
| ☐ | Rights confirmed for every image in `public/images/` (B8) | ● | | |
| ☐ | Object storage credentials (only if portfolio uploads are in scope, B9) | | | phase 2 |

## 2. Environment and deployment

| ✓ | Item | R1 | R2 |
|---|---|---|---|
| ☐ | All `.env.example` variables set in the host's secret manager (never in Git): `DATABASE_URL`, `DIRECT_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `IDEMPOTENCY_SECRET`, `RATE_LIMIT_HASH_SECRET`, `NEXT_PUBLIC_SITE_URL`, plus new email, `TRUSTED_IP_HEADER` and `CRON_SECRET` variables | ● | ● |
| ☐ | Secrets are independent random values of at least 32 characters, different from development | ● | ● |
| ☐ | `NEXT_PUBLIC_SITE_URL` exactly equals the canonical `https://` origin (otherwise every form POST returns 403) | ● | ● |
| ☐ | Node ≥ 22.6 on the host | ● | ● |
| ☐ | Local `launching-soon` reconciled with `origin/launching-soon` (`ba2cb57`, `scripts/run-next.mjs`); confirm the host's start command | ● | |
| ☐ | Migration SQL reviewed against the target; `npm run db:migrate` run as an explicit release step after confirming the connection target | ● | ● |
| ☐ | `prisma migrate status` reports up to date on production | ● | ● |
| ☐ | Backup restore tested once into a scratch database | ● | ● |
| ☐ | Cleanup job scheduled for expired `admin_sessions`/`user_sessions`, `rate_limit_buckets` and used or expired auth tokens | ● | ● |
| ☐ | Rollback plan: previous deployment can be promoted in one action; migrations are additive | ● | ● |
| ☐ | Staging environment mirrors production configuration | ● | ● |
| ☐ | Deployment steps documented in `docs/PHASE_04_SETUP.md` | ● | ● |

## 3. Build quality gates

| ✓ | Item | Evidence |
|---|---|---|
| ☑ | `npx tsc --noEmit` passes | audit 2026-12-10, exit 0 |
| ☑ | `npm run lint` passes | exit 0 after T1/T2 (2026-12-14); `apps/mobile/**` ignored by root config |
| ☑ | `npm test` passes | 8/8 at audit |
| ☑ | `npm run build` passes | audit 2026-12-10 |
| ☐ | `npm audit` reviewed: no runtime advisories; tooling advisories (`cross-spawn`, `effect`, `minimatch`) accepted or resolved without breaking downgrades | 5 tooling advisories at audit |
| ☐ | CI runs typecheck, lint, test and build on every push to the release branch | none exists |

## 4. Security

| ✓ | Item | R1 | R2 |
|---|---|---|---|
| ☑ | Admin pages redirect unauthenticated users to login (verified: `/admin` and `/admin/enquiries` → 307) | ● | |
| ☑ | Admin APIs return 401 without a session (verified GET list and PATCH detail) | ● | |
| ☑ | Public enquiry API rejects a foreign Origin (403), wrong content type (415) and invalid payload (422) | ● | |
| ☑ | Security headers present: HSTS, CSP, `frame-ancestors 'none'`, `nosniff`, Referrer-Policy, Permissions-Policy; `X-Powered-By` removed (T5, `curl -I` on `/`, `/contact`, `/services/weddings`, `/admin/login`, `/api/admin/enquiries`, 2026-12-14) | ● | ● |
| ☐ | Browser console shows no CSP violations on `/`, `/contact` (full submit), `/services/*`, `/admin/*` (not yet checked in a real browser; static scan found no external resources) | ● | ● |
| ☐ | After HTTPS is confirmed on every subdomain, consider raising HSTS to `includeSubDomains` (currently `max-age=31536000` only) | | |
| ☐ | Rate-limit IP comes from the host's trusted header only; spoofed `X-Forwarded-For` cannot bypass the limits | ● | ● |
| ☐ | Admin login is throttled in production (9th attempt within 15 min returns 429) | ● | |
| ☐ | Cookies are `Secure`, `HttpOnly` and `SameSite=Lax` in production (inspect in browser) | ● | ● |
| ☐ | No secrets in the repo or client bundle (`grep` the `.next/static` output for secret names) | ● | ● |
| ☐ | Database is not publicly reachable, or is restricted to the host's egress addresses | ● | ● |
| ☐ | Role checks: a customer session gets 403 on all `/api/admin/*` | | ● |
| ☐ | IDOR tests: customer A cannot read B's enquiries or events by UUID | | ● |
| ☐ | Customer responses never include `internal_notes`, `priority` or `idempotency_key_hash` | | ● |
| ☐ | Registration, login and reset are rate-limited per IP and per email; responses do not reveal whether an account exists | | ● |
| ☐ | Verification and reset tokens are single-use, hashed at rest and expire (verify 24 h, reset 1 h) | | ● |
| ☐ | Password reset revokes all existing sessions | | ● |
| ☐ | File uploads (if any): type and size allow-list, re-encoding, private bucket, signed URLs | | phase 2 |

## 5. Personal data protection

| ✓ | Item | R1 | R2 |
|---|---|---|---|
| ☐ | Privacy Policy published and linked from the footer and the enquiry consent checkbox | ● | ● |
| ☑ | Consent to contact is required and stored (`consent_to_contact` CHECK constraint) | ● | |
| ☑ | Client IPs are stored only as HMAC hashes; enquiry logs exclude PII | ● | |
| ☐ | Retention period defined for enquiries, sessions and logs | ● | ● |
| ☐ | Process for data access and deletion requests documented, with a contact address | ● | ● |
| ☐ | Email templates contain no internal notes and only the minimum necessary PII | ● | ● |
| ☐ | Host and database log retention and access are restricted | ● | ● |

## 6. Functionality (verify on staging in a real browser)

### R1
| ✓ | Item |
|---|---|
| ☐ | `/` shows the full homepage (Hero, About, Services, Portfolio concept gallery, Contact CTA) with the existing logo and design |
| ☐ | Every Navbar and Footer link lands on a real page or section (desktop and mobile menu) |
| ☑ | "Explore All Services" appears once on the homepage (rendered HTML checked after T1, 2026-12-14) |
| ☑ | `/services` and all 5 `/services/[slug]` return 200; an unknown slug returns 404 (verified) |
| ☐ | Service CTA opens `/contact?service=<slug>` with the category preselected |
| ☐ | Enquiry: complete all 4 steps, submit, and see the reference on screen |
| ☐ | Double-click or resubmit does not create a duplicate (same reference returned) |
| ☐ | Customer acknowledgement email received, with reference and no internal data |
| ☐ | Admin alert email received |
| ☐ | Admin: login, dashboard counts, search, filter, sort, paging, detail, change status, priority and notes, activity entry, logout |
| ☐ | `/privacy` and `/terms` live with approved text |
| ☑ | Branded 404 for unknown URLs (T4: `/nope` and `/services/nope` return 404 with branded page, single title, `noindex`) |
| ☐ | Branded error page shown when a page throws (T4 `error.tsx`/`global-error.tsx` added; not yet triggered in a browser) |
| ☐ | Concept-gallery disclaimer still visible; no invented clients, testimonials or awards anywhere |

### R2
| ✓ | Item |
|---|---|
| ☐ | Register → verification email → verify → login |
| ☐ | Forgot password → email → reset → old sessions revoked |
| ☐ | Logged-in enquiry is linked to the account; an earlier guest enquiry with the same verified email is claimed |
| ☐ | My Enquiries shows customer-safe status and timeline |
| ☐ | Admin converts a `CONFIRMED` enquiry into an event (idempotent) |
| ☐ | Event visible in admin Events and in the customer's My Events |
| ☐ | Admin Customers list and detail |
| ☐ | Profile update and password change |

## 7. Performance

| ✓ | Item |
|---|---|
| ☐ | Lighthouse mobile performance ≥ 80 on `/`, `/services/weddings` and `/contact` |
| ☐ | LCP < 2.5 s and CLS < 0.1 on `/` (field or lab) |
| ☐ | Logo no longer served as a 473 KB unoptimised PNG on every page (optimise or drop `unoptimized`) (post-R1 acceptable) |
| ☐ | Static pages are served from CDN cache; admin and API responses are `no-store` |
| ☐ | Database connection pooling configured for the serverless or concurrent workload |

## 8. Accessibility (WCAG 2.2 AA)

| ✓ | Item |
|---|---|
| ☐ | axe: zero serious or critical issues on `/`, `/services/weddings`, `/contact`, `/admin/login`, `/admin/enquiries` and portal pages |
| ☐ | Lighthouse accessibility ≥ 95 on the same pages |
| ☐ | Text contrast ≥ 4.5:1. Check the low-opacity greys (`/45`–`/55`) on ivory |
| ☐ | Full keyboard pass: skip link, mobile menu, enquiry form (radio groups, Review/Edit), lightbox focus trap, admin tables |
| ☐ | Screen reader pass (VoiceOver) on the enquiry form errors and success message |
| ☐ | `prefers-reduced-motion` respected (animations disabled) |
| ☐ | Usable at 320 px width and 200% zoom |

## 9. SEO and content

| ✓ | Item |
|---|---|
| ☑ | Unique titles and descriptions on public pages; canonical URLs; `robots.txt` disallows `/admin` and `/api/admin` |
| ☐ | `metadataBase`, sitemap and robots use the production origin from env |
| ☐ | Default OpenGraph and Twitter image for the homepage and contact page |
| ☐ | Organization / LocalBusiness JSON-LD with real business details only |
| ☐ | Sitemap includes `/privacy` and `/terms` and excludes account and admin pages |
| ☐ | Portal pages (`/account/*`, login and register) are `noindex` |
| ☐ | Google Search Console verified and sitemap submitted |
| ☐ | Footer year and contact details correct |

## 10. Operations

| ✓ | Item |
|---|---|
| ☐ | Uptime monitor on `/` and a lightweight health route |
| ☐ | Error tracking or log alerts for `enquiry_insert_failed`, `enquiry_notification_failed`, `admin_sign_in_failed` and 5xx rates |
| ☐ | Email delivery dashboard and bounce handling checked |
| ☐ | Named on-call owner for launch day and the following 72 h |
| ☐ | Support path for customers who cannot log in or did not receive an email |
| ☐ | Launch-day go/no-go recorded with owner and time |

## 11. Mobile readiness (apps paused; backend only)

| ✓ | Item |
|---|---|
| ☐ | New customer APIs are versioned under `/api/v1` and return JSON only |
| ☐ | Customer auth accepts a Bearer token as well as the cookie |
| ☐ | No admin credentials or secrets designed into any client |
| ☑ | `apps/mobile` untouched by web launch work |
