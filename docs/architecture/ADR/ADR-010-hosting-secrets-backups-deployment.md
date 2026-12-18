# ADR-010 — Hosting, secrets, backups and deployment

**Status:** **Accepted** (founder, 2026-12-18, D5). D14 is limited to read-only diagnosis. Still open: the Postgres hosting model and the R2 vs S3 choice (evaluated in Phase 1). · **Date:** 2026-12-18

> **D7 / D13 / D15 (2026-12-18):**
> - Storage default: **AWS S3 Mumbai** for private and PII data; **Cloudflare R2 for public media only after legal review**. This is a technical default, **not a compliance confirmation** (see `../DATA_FLOWS_AND_STORAGE.md`).
> - Hostnames `admin.` and `api.` are approved; DNS and TLS are verified, never assumed.
> - Sentry is approved, with mandatory sensitive-data scrubbing (`../DATA_FLOWS_AND_STORAGE.md` §4).

## Context

Evidence (repository docs and the 2026-12-16 incident record; not re-verified from the server, because there is no access):

| Area | Finding |
|---|---|
| Production host | `lastpromiseevents.com` (apex and `www`) resolves to one **Ubuntu VPS** behind **nginx 1.24**, with a Let's Encrypt certificate valid until 2027-03-03. |
| Outage | **The site returned 502 for every path on 2026-12-16 (incident still open).** The most likely cause is that no Node process is listening, because it was started by hand with no systemd or PM2 unit. The owner also reported that `.env` was missing on the server. |
| Deploy tooling | None in the repo: no Dockerfile, systemd unit, CI or deploy script. The `deploy/` folder is empty. |
| Database | PostgreSQL location, backups and point-in-time recovery for production are **unknown**. Local development uses `127.0.0.1`. |
| Redis | No Redis anywhere. |
| Object storage | None. Uploads go to the local disk (`STORAGE_DRIVER=local`), which is lost if the VPS is rebuilt. |
| Email and SMS | No email or SMS provider. The email driver is `log` and is refused in production. |
| Monitoring | No error monitoring, uptime check or health endpoint. |
| Secrets | Environment files only. The current `development` branch has **no `.gitignore`** while a real `.env` sits untracked in the working tree. |

The TRD (§2, §16, §17) asks for:

- local, development, staging/UAT and production environments
- independent deploys of api, worker, web and admin
- Nginx with TLS, headers and rate limits
- off-server PostgreSQL backups with tested restore
- Sentry, uptime monitoring and alerts
- GitHub Actions CI gates
- secure signing credentials

## Founder decision D5 (2026-12-18)

The founder decided these points:

- Retain the Ubuntu VPS initially.
- Retain PostgreSQL + Prisma.
- Add Redis + BullMQ.
- Use S3-compatible object storage, **evaluating Cloudflare R2 and AWS S3**.
- Use GitHub Actions for CI/CD and nginx as the reverse proxy.
- Keep staging and production separate.
- "Do not assume production database migration status. Verify it before planning or executing migrations."
- "Never perform destructive production database changes without explicit approval and a verified backup."

**D14 is limited** to read-only diagnosis of the 502 outage. See `../INCIDENT_502_DIAGNOSIS.md`.

The points below apply D5. Items still marked *to confirm* need founder input or Phase 1 evidence.

## Decision

1. **Hosting for R1.** Keep the **existing Ubuntu VPS + nginx** as the production compute host, subject to a sizing check in Phase 1. It runs four Node services, each under **systemd** with `Restart=always`, a dedicated unprivileged user and an `EnvironmentFile` with mode `0600`:
   - `customer-web` (Next.js)
   - `admin-web` (Next.js)
   - `api` (NestJS)
   - `worker` (BullMQ)

   nginx routes hostnames to local ports: apex/`www` to customer-web, `admin.` to admin-web, `api.` to the API (D13). nginx also applies TLS, HSTS and rate limits on auth, OTP, checkout and scan paths. Docker Compose is an acceptable alternative, but systemd is fewer moving parts on a single VPS.
2. **PostgreSQL (retained, D5).** The *hosting model* is still to confirm, after Phase 1 establishes where production Postgres runs today.
   - **Recommended:** a managed PostgreSQL in an Indian region. Automated backups, point-in-time recovery, TLS and an off-server location satisfy the TRD with the least operational work.
   - **Alternative:** self-hosted Postgres (the current VPS or a separate VM) with `pgBackRest` or WAL-G to object storage. It is cheaper, but we own the restore drill.
   - **Either way, before any migration:**
     1. Run a read-only `prisma migrate status` against each shared database.
     2. Take a verified backup with a successful restore into a scratch database.
     3. Get explicit founder approval for any destructive step.
3. **Redis.** Managed Redis, or Redis on the VPS with AOF persistence. It is used for BullMQ and caches only and is never a source of truth (ADR-009).
4. **Object storage (S3-compatible, D5).** Evaluate **Cloudflare R2 vs AWS S3** in Phase 1 against these criteria:

   | Criterion | Cloudflare R2 | AWS S3 (ap-south-1 Mumbai) |
   |---|---|---|
   | Egress cost | No egress fees (a strong fit for public media) | Egress charged; CloudFront needed for the CDN |
   | Data residency in India | No region pinning to India; jurisdiction options are limited (verify) | Bucket in the Mumbai region |
   | Signed URLs / S3 API | S3-compatible presigned URLs (verify the specific SDK features used) | Native |
   | Lifecycle / versioning / object lock | Lifecycle supported; verify versioning and lock support for private buckets | Full |
   | Operational fit | Bundles a CDN with Cloudflare DNS, if used | Mature IAM; more setup work |

   **Interim recommendation:** use R2 for public media if the D15 legal review accepts non-India storage for non-personal content. Use S3 Mumbai for private and PII-bearing documents, or for everything if one provider is preferred. Verify all prices and features at evaluation time; no prices were looked up in Phase 0. The storage driver is written against the S3 API so the provider stays swappable. The bucket set-up is:
   - Public media sits behind the CDN.
   - Private documents (verification, contracts, expense receipts) are served only through short-lived signed URLs issued after an authorisation check.
   - The existing `src/server/storage.ts` interface gains an `s3` driver.
5. **Environments.**
   - **local:** Docker Compose for Postgres and Redis.
   - **staging/UAT:** a separate small VPS or the same host under separate users, ports, databases and secrets. It uses gateway test keys and is never seeded from production PII.
   - **production.**
   - A separate shared "development" server is optional. CI plus staging cover it.
6. **CI/CD (GitHub Actions).** On every PR:
   - format, lint, typecheck and unit tests
   - integration tests against service-container Postgres and Redis
   - build all apps
   - `npm audit` (high or critical fails, with a documented allow-list for accepted advisories)
   - secret scan (gitleaks)

   On merge to `main`: build artifacts, then a **manual approval** deploys to staging, then a **manual approval** deploys to production. Deploy releases are kept in `releases/<sha>` directories with an atomic symlink switch for one-command rollback. Migrations are a separate, approved step (ADR-005).
7. **Secrets.**
   - Never in Git. A root `.gitignore` with `.env*` and `!.env.example` must exist on **every** branch.
   - Each app validates its environment at boot with a zod schema and **fails fast** with the names of missing keys, never their values.
   - Every secret is generated per environment.
   - Rotation runbook in Phase 12.
   - Mobile signing is held in EAS or the store accounts.
8. **Backups and restore.**
   - Daily full backup plus point-in-time recovery, retained at least 14 days (to be set at D15).
   - A **restore drill into a scratch database before launch** (TRD §16, Milestones launch gate) and quarterly after that.
   - Object-storage versioning on private buckets.
9. **Observability.**
   - Sentry for the web apps, API, worker and mobile.
   - pino JSON logs shipped off-box.
   - `/health/live` and `/health/ready` endpoints (DB, Redis) behind an external uptime monitor.
   - Alerts on 5xx rate, webhook lag, dead-letter queue depth, reconciliation variance and backup failure.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Vercel (web) + managed container platform (api, worker) | Less ops work, but it moves away from the existing VPS. The TRD says to validate against the current repository and load. It stays a valid option if VPS operations prove unreliable (the 502 incident is a warning sign). |
| Kubernetes | Disproportionate for R1. |

## Consequences

- **The open 502 incident is a precondition, not Phase 0 work.** It needs server access and owner authorisation (D14). It is listed as an immediate R1 defect in the execution plan.
- **Single point of failure.** A single VPS is a SPOF for every web surface. This is accepted for the R1 pilot with tested restore and rollback, and revisited at R2.

## Open questions / founder input

- **D5 (decided; details to confirm in Phase 1):**
  - where Postgres runs today, and whether it moves to managed
  - managed vs VPS Redis
  - the outcome of the R2 vs S3 evaluation
  - the staging host
- **D14 (read-only authorised):** the fix in `../INCIDENT_502_DIAGNOSIS.md` §5 needs founder approval before execution. It also needs SSH access for the server-side diagnosis, and the founder to name the server owner and the on-call person.
