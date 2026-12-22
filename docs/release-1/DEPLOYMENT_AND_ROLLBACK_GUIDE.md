# Release 1: deployment and rollback guide

**Audience:** whoever operates the staging and production servers: the founder, the host or a DevOps contractor.
**Status:** Prepared in Phase 12 (D30), **2026-12-22**.
- The files were validated in a local rehearsal (see `STAGING_DEPLOYMENT_REPORT.md`).
- They have **not been run on a real server**, because no server access was given.
- **Production deployment needs explicit founder approval.**

The files this guide uses are all under `deploy/`:

| Folder | What it holds |
|---|---|
| `deploy/systemd/` | `lpe-api@.service`, `lpe-worker@.service` and `lpe-admin-web@.service`. Each is a template, with the instance named after the environment, for example `lpe-api@staging`. |
| `deploy/env/staging/` | Environment templates: `api.env.example`, `worker.env.example` and `admin-web.env.example`. They contain no secrets. |
| `deploy/nginx/` | Snippets for TLS, proxy headers, rate limits, request IDs and JSON logs, plus the server blocks: staging (allow-listed) and production (not approved). |
| `deploy/scripts/` | `release.sh`, `rollback.sh`, `migrate.sh`, `backup-db.sh`, `restore-drill.sh`, `healthcheck.sh` and `check-env.sh`, plus the shared helpers in `lib.sh`. |
| `deploy/ci/` | A GitHub Actions workflow template. It is **inactive**; activating it changes repository-wide settings and needs approval. |

## 1. Topology (ADR-010, D5, D30)

```
Internet ─TLS─> nginx :443 ── staging-admin.lastpromiseevents.com ─> admin-web  127.0.0.1:3101
                          └── staging-api.lastpromiseevents.com   ─> API        127.0.0.1:4100
admin-web ──loopback HTTP + X-Forwarded-For──> API 127.0.0.1:4100
API, worker ──> PostgreSQL (lpe_staging; runtime role) · Redis db 1 (BullMQ) · S3 bucket (prefix "staging")
worker health ─> 127.0.0.1:4101 (loopback only)
```

| Environment | API | Worker health | admin-web | Hostnames |
|---|---|---|---|---|
| staging | 4100 | 4101 | 3101 | `staging-api.` / `staging-admin.lastpromiseevents.com` (**DNS not confirmed**) |
| production | 4000 | 4001 | 3001 | `api.` / `admin.lastpromiseevents.com` (D13 approved, **DNS and TLS not verified**, **deployment not approved**) |

**The customer website is out of scope here.** It belongs to the other developer and is not touched.
- It keeps its own process and its own nginx server block for the apex and `www`.
- It shares the production database. Migrations on that database therefore need the extra care described in §6.

## 2. One-time server setup (per environment)

1. Install the system packages:
   - Node.js 24 LTS. The API requires 24.7 or later.
   - `nginx`, `certbot`, `postgresql-client-17`, `awscli`, `curl` and `openssl`.
   - `redis-server` 7.2 or later, unless managed Redis is used.
2. Create the service user and the folders:
   ```
   sudo useradd --system --create-home --home-dir /srv/lpe/staging --shell /usr/sbin/nologin lpe-staging
   sudo mkdir -p /srv/lpe/staging/{releases,backups} /etc/lpe/staging
   sudo chown -R lpe-staging:lpe-staging /srv/lpe/staging
   sudo chown root:lpe-staging /etc/lpe/staging && sudo chmod 750 /etc/lpe/staging
   ```
3. Create a deploy-only mirror of the repository:
   ```
   sudo -u lpe-staging git clone --mirror <origin> /srv/lpe/staging/repo.git
   ```
   Use a read-only deploy key.
4. Create the secrets from the templates in `deploy/env/staging/`:
   - The files are `/etc/lpe/staging/{api,worker,admin-web}.env`, plus these, which have no template: `migrate.env` (`DIRECT_URL`), `backup.env` (`BACKUP_DATABASE_URL`, `BACKUP_S3_URI`, `DRILL_ADMIN_URL`) and `alerts.env` (`ALERT_WEBHOOK_URL` or `ALERT_EMAIL`, and `PUBLIC_HOSTS`).
   - Set ownership `root:lpe-staging` and mode `0640` on every file.
   - Generate each secret fresh for this environment with `openssl rand -base64 48`. Never reuse a development or production value.
   - **Never put `APP_ROLE` in any env file.** The systemd units set it, and an env file would override it.
5. Create the PostgreSQL roles. Use one database per environment, **never** a copy of production personal data.
   - `lpe_<env>_owner` owns the schema and runs the migrations (`DIRECT_URL`).
   - `lpe_<env>_app` is the runtime role (`DATABASE_URL`). It has `SELECT, INSERT, UPDATE, DELETE` through default privileges and no DDL.
   - `lpe_<env>_backup` is read-only and used by `pg_dump`.
   - The statements used in the rehearsal are in `STAGING_DEPLOYMENT_REPORT.md` §3.
6. Set up Redis:
   - `requirepass`, `bind 127.0.0.1`, `appendonly yes`, `maxmemory-policy noeviction`. BullMQ needs `noeviction`.
   - Staging uses database 1 and production database 0 if they share one server. A separate instance per environment is better.
7. Set up the S3 buckets (D7: AWS S3 Mumbai, `ap-south-1`):
   - Use one private bucket per environment.
   - Turn on **Block Public Access**, versioning and default SSE-S3 encryption, and set the lifecycle rule on old versions.
   - Give the API an IAM user or role limited to `s3:GetObject`, `s3:PutObject` and `s3:ListBucket` on its own bucket and prefix.
   - Use a second bucket, or a `backups/` prefix with its own credentials, for database dumps. The 14-day lifecycle is **pending the D15 decision**.
8. Install the systemd units:
   ```
   sudo cp deploy/systemd/lpe-*.service /etc/systemd/system/
   sudo systemctl daemon-reload
   ```
9. Install nginx and TLS:
   - Copy `deploy/nginx/snippets/lpe-{tls,proxy}.conf` and `deploy/nginx/staging/lpe-staging-allow.conf` to `/etc/nginx/snippets/`, and `lpe-monitor-allow.conf` as well.
   - Copy `lpe-rate-limits.conf` and `lpe-request-id.conf` to `/etc/nginx/conf.d/`.
   - Copy the server blocks to `/etc/nginx/sites-available/` and link them from `sites-enabled/`.
   - **Before you enable them:**
     - DNS for both hostnames points at the server.
     - The allow-list contains the office, VPN and tester addresses.
     - `sudo certbot certonly --webroot -w /var/www/letsencrypt -d staging-api.lastpromiseevents.com -d staging-admin.lastpromiseevents.com` succeeded.
   - Then run `sudo nginx -t && sudo systemctl reload nginx`.
10. Set up logs:
    - systemd sends service output to journald.
    - Cap journald at `SystemMaxUse=2G` and `MaxRetentionSec=30day` in `/etc/systemd/journald.conf`.
    - nginx writes JSON access logs to `/var/log/nginx/lpe-<env>-*.log`, rotated by the stock `logrotate`. Keep 14 days.
    - Shipping logs off the server (ADR-010) is open; see the risk register.
11. Schedule the jobs as `lpe-<env>`:
    ```
    15 2 * * *   /srv/lpe/<env>/current/deploy/scripts/backup-db.sh <env>
    */2 * * * *  /srv/lpe/<env>/current/deploy/scripts/healthcheck.sh <env>
    ```
12. Set up the first database and the first Super Admin. The pieces of each step that a release does not repeat are:
    - **Migrations:** `deploy/scripts/migrate.sh staging deploy`. It needs the backup marker; for a brand-new staging database, run `backup-db.sh` first anyway.
    - **RBAC registry:** `node apps/api/dist/cli/seed-rbac.js`.
    - **Super Admin:** `node apps/api/dist/cli/seed-super-admin.js`. It is interactive, in a real terminal. MFA is set up at the first sign-in.
    - **Approved draft role matrix:** apply it only with D9 approval: `seed-rbac-draft-matrix.js --apply --approved-by … --decision …`.

## 3. Deploying a release

```
cd /srv/lpe/staging/current   # or any checkout of deploy/scripts
deploy/scripts/release.sh staging <git ref: branch, tag or sha>
```

`release.sh` does these steps in order. Any failure stops the release before traffic moves.

1. Fetches the ref and resolves the commit.
2. Builds into `/srv/lpe/<env>/releases/<sha>`: `npm ci`, the API build, then the admin-web build. A release that is already built is reused.
3. Validates the env files with the release's own `check-env.js`, in both the api and the worker role. It prints names and rules only, never values.
4. **Checks migrations (read-only).** If migrations are pending, it stops and asks for `migrate.sh` (§6). Code and schema never move in the same step.
5. Switches the `current` symlink atomically, then restarts `lpe-api@<env>`, `lpe-worker@<env>` and `lpe-admin-web@<env>`.
6. **Health gate:** API `/api/v1/health/ready` (database, Redis, storage), worker `/health/ready`, and admin-web `/login`, each within 60 to 90 s.
7. **If any of them is unhealthy, it rolls back automatically** to the previous release and exits 1.
8. Logs the release to `releases.log` and keeps the five newest releases.

On production, every script also needs `LPE_PRODUCTION_APPROVED=yes` **and** the word `PRODUCTION` typed at the prompt. Set the variable only after the founder's approval is recorded.

**Between restarts:**
- systemd stops each service with SIGTERM. The API drains in-flight requests within `SHUTDOWN_TIMEOUT_MS` (10 s).
- Expect a few seconds of 502 from nginx while the API restarts, because there is one process per environment.
- Zero-downtime deploys (two API instances behind the upstream) need the Redis-backed rate limiter first. See RISK-T29.

## 4. Rolling back

```
deploy/scripts/rollback.sh staging          # to the previous release in releases.log
deploy/scripts/rollback.sh staging <sha>    # to a specific built release
```

- **Code only.** The symlink switch, restart and health gate are the same as in a release.
- Migrations are **additive** (ADR-005), so an older release runs on a newer schema. That is how every Release 1 migration was written, and it holds as long as a migration never drops or renames a column that older code reads.
- **When the database itself is wrong** (a bad data change, or a failed migration that left a partial state):
  1. Stop `lpe-worker@<env>` and `lpe-api@<env>`.
  2. Take a fresh dump of the bad state, for analysis.
  3. Follow `docs/architecture/BACKUP_AND_RESTORE_RUNBOOK.md` §4, and restore into a **new** database first.
  4. Switch `DATABASE_URL` only after you have verified the restore.
  5. Founder approval is required, because a restore loses every write since the backup.
- After a rollback, record the reason in `releases.log`. The script records the sha.

## 5. Health checks and monitoring

| Probe | Where | Who reads it |
|---|---|---|
| `GET /api/v1/health/live` | public through nginx | external uptime monitor (process up) |
| `GET /api/v1/health/ready` | loopback and the monitor's IPs only (nginx) | `release.sh`, `healthcheck.sh`, monitor (database, Redis, storage) |
| `GET http://127.0.0.1:<worker>/health/ready` | loopback only | `release.sh`, `healthcheck.sh` |
| `GET /login` on admin-web | loopback, public | `release.sh`, `healthcheck.sh`, monitor |

**Alerts:**

- `healthcheck.sh`, every 2 minutes, sends one alert per outage and one recovery notice. It covers:
  - any service not ready;
  - a TLS certificate expiring within 14 days;
  - no verified backup in 26 hours.
  It alerts through `ALERT_WEBHOOK_URL` (Slack, Teams or any JSON webhook) or `ALERT_EMAIL`.
- **External monitoring is still to be chosen** (an uptime service such as Better Stack or UptimeRobot) **and so is Sentry (D13).** Neither is wired up. Both are launch items in `LAUNCH_READINESS_CHECKLIST.md`, with the recommended checks:
  - `/health/live` every minute;
  - `/health/ready` from allow-listed IPs every minute;
  - the admin `/login` page;
  - certificate expiry;
  - alerts after 2 consecutive failures.
- **In-app monitoring that already exists:**
  - Notification monitoring: backlog, failures and errors (`/admin/notifications/monitoring`).
  - Reconciliation issues (`/admin/payments/reconciliation/issues`), with the ops e-mail alert (`NOTIFICATION_OPS_EMAIL`).
  - Pool exhaustion answers 503 with `Retry-After`. A spike of 503s is the signal to raise `DATABASE_POOL_MAX`.

## 6. Database migrations (separate, approved step)

```
deploy/scripts/migrate.sh staging status      # read-only; exit 1 = pending
deploy/scripts/backup-db.sh staging           # writes the verified-backup marker
deploy/scripts/migrate.sh staging deploy      # prisma migrate deploy, with confirmation
```

- `deploy` refuses to run without a verified backup taken in the last hour. On production it also needs the approval variable and the typed confirmation.
- Nothing here runs `migrate reset`, `db push` or a down-migration.
- **Production is special.** The production database also serves the customer website, and its migration status is **unknown** (D5: "Do not assume production database migration status").
  1. Run a read-only `migrate.sh production status` first.
  2. Agree the plan with the other developer and the founder.
  3. Take a verified backup and complete a restore drill.
  4. Get explicit approval.
  5. Only then apply the migrations.

## 7. Backups and restore

- **Nightly:** `backup-db.sh` runs `pg_dump -Fc` and writes a SHA-256 checksum. It runs `pg_restore --list` to prove the archive reads, copies the dump to the backup bucket with SSE, and keeps 7 local days.
- **Drill:** `restore-drill.sh <env> <dump>` restores into a new scratch database, prints the timings and key table counts, and drops it.
  - The Phase 11 measurement was a 60.6 MB dump in 34 s and a restore in 58 s (`RELEASE_1_HARDENING_REPORT.md`).
  - **Required before launch on the real production database, then quarterly.**
- **Point-in-time recovery is not set up.** Managed PostgreSQL would provide it (ADR-010 recommendation). Daily dumps mean up to 24 hours of data loss. See RISK-T04: the founder decides whether that is acceptable for a pilot.

## 8. Environment validation

- `deploy/scripts/check-env.sh <env>` validates the env files of the active release.
- The API refuses to start on any invalid setting (zod, `ExecStartPre`), and so does admin-web (its `instrumentation.ts`).
- Under `NODE_ENV=production` the API refuses:
  - missing staff, MFA and QR secrets;
  - the dev outbox;
  - local disk storage;
  - an http admin URL or http CORS origins;
  - a missing `DATABASE_URL`;
  - the fake payment gateway, unless `APP_ENV=staging`, which also requires a persistent webhook secret.
- It warns about `TRUST_PROXY=false` and about staging's test-mode gateway.

## 9. Secret rotation (ADR-010 §7)

Restart both the API and the worker after changing `api.env`.

| Secret | Effect of rotating it | How |
|---|---|---|
| `STAFF_AUTH_SECRET` | Every staff session, invitation and reset link stops working; staff sign in again. | Change, restart. |
| `STAFF_MFA_ENCRYPTION_KEY` | **Every enrolled authenticator becomes unreadable**; each staff member must have MFA reset and enrol again. | Only after a suspected leak, with a staff MFA reset plan. |
| `TICKET_QR_SECRET` | **Every issued QR code stops scanning.** | Only after a suspected leak, with buyers' tickets reissued. Never near an event. |
| `PAYMENT_FAKE_WEBHOOK_SECRET` (staging) | Pending fake payments must be simulated again. | Change, restart. |
| Database, Redis, SMTP, S3 credentials | No user-visible effect if changed in step with the provider. | Create the new credential, update the env, restart, then revoke the old one. |
