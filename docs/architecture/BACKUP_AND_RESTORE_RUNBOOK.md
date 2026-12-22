# Backup and Restore Runbook (PostgreSQL)

**Status:** Phase 11 (D29). The procedure below was rehearsed end to end on a disposable local
PostgreSQL 17.7 server with a seeded, production-shaped database (§5). **No production backup exists or
has been verified yet.** The production steps in §2 and §3 are to be run and signed off with the host
before launch (gate G-Launch, RISK-T04). Nothing in this runbook was run against production.

Related: ADR-010 (hosting, secrets, backups), `DATA_FLOWS_AND_STORAGE.md` §3, `RISK_REGISTER.md`
RISK-T04.

## 1. What must be backed up

| Data | Where | How |
|---|---|---|
| PostgreSQL (shared by the website, the API and the admin panel) | Production DB host | Nightly logical dump (§2) **and**, once the host supports it, continuous WAL archiving / managed point-in-time recovery |
| Private files (CRM attachments, media originals) | Object storage (S3-compatible, D5) | Bucket versioning + lifecycle rules (not set up) |
| Secrets (`.env` of each app) | Password manager, never the backup bucket | Manual, on every change |

Redis holds no source of truth (the notification queue lives in PostgreSQL, D27) and is not backed up.

## 2. Nightly logical backup (until managed PITR is in place)

Run as a dedicated backup role with read access, never the application role:

```sh
# Custom format, compressed; one file per night, named by UTC date.
pg_dump --format=custom --compress=6 --no-owner \
  --file="/var/backups/lpe/lpe-$(date -u +%Y%m%dT%H%MZ).dump" "$BACKUP_DATABASE_URL"

# Check the archive is readable before shipping it.
pg_restore --list "/var/backups/lpe/<file>.dump" > /dev/null

# Ship off the server (an India region, D15), then keep at least 14 days (final value from D15).
```

- A logical dump is consistent (one snapshot) and does not block writers.
- Recovery point: up to 24 hours of data loss with nightly dumps alone. Bookings and payments need
  better than that: managed PITR or WAL archiving (pgBackRest / WAL-G) is the target (ADR-010).
- Alert when a night's dump is missing or smaller than the previous one by more than 20%.

## 3. Restore (drill or real incident)

1. **Never restore over the live database.** Create a new, empty database.
   `createdb lpe_restore_<date>`
2. Restore:
   `pg_restore --no-owner --exit-on-error --jobs=2 --dbname=lpe_restore_<date> <file>.dump`
   It must finish with exit code 0.
3. Verify (all must match the source, or the backup's own listing for a real incident):
   - row counts of every table;
   - content checksums of the money and identity tables: `ticket_orders`, `tickets`, `payments`,
     `admin_audit_logs`, `staff_accounts`, `staff_mfa_factors` (the query in §5);
   - schema objects: constraints, triggers, views, indexes and the `_prisma_migrations` rows;
   - the audit log is still append-only: `UPDATE admin_audit_logs SET reason = 'x' WHERE id = 1` must
     fail with "admin_audit_logs is append-only".
4. Real incident only: stop the API and the website, point them at the restored database (a `.env`
   change, a G0 production change with its own rollback), start them, check `/api/v1/health/ready`, then
   reconcile payments for the lost window against the gateway dashboard (`payments.reconcile`).

## 4. Database roles (recommended before launch)

The audit trail's append-only trigger stops UPDATE and DELETE, but the owner of the table can drop the
trigger or TRUNCATE the table. In production:

- the API and the website connect as an application role that owns nothing (no DDL);
- migrations run as a separate owner role, used only by the reviewed migration step;
- backups run as a read-only backup role.

## 5. Drill record (2026-12-22, local, disposable)

| | |
|---|---|
| Server | PostgreSQL 17.7 (portable binaries), Windows 11, 127.0.0.1, `shared_buffers` 256 MB |
| Database | `lpe_qa`: every migration applied, plus `apps/api/scripts/perf/seed-volume.sql` |
| Volume | 97 tables; 100,000 orders, 200,000 tickets, 120,000 check-ins, 92,000 payments, 30,000 CRM customers, 50,000 leads, 500,003 audit rows; 630 MB on disk |
| `pg_dump -Fc -Z 6` | **34.1 s**, archive **60.6 MB**, 97 table-data entries |
| `pg_restore -j 2` into a new database | **57.5 s**, exit code 0 |
| Row counts, all 97 tables | identical (one checksum over every table's count) |
| Content checksums (orders, tickets, payments, leads, audit, staff, MFA factors) | identical |
| Schema objects | identical: 457 constraints, 2 triggers, 14 views, 293 indexes, 9 migration rows, audit sequence at 500,003 |
| Append-only audit trigger after restore | active: the UPDATE was refused |

The machine was shared with other workloads and had about 1 GB of free memory, so the timings are an
upper bound for this data size, not a production estimate.

Checksum query used (run on both databases and compare):

```sql
SELECT md5(string_agg(h, '' ORDER BY t)) FROM (
  SELECT 'ticket_orders' t, md5(string_agg(x::text, '' ORDER BY id)) h FROM ticket_orders x
  UNION ALL SELECT 'tickets', md5(string_agg(x::text, '' ORDER BY id)) FROM tickets x
  UNION ALL SELECT 'payments', md5(string_agg(x::text, '' ORDER BY id)) FROM payments x
  UNION ALL SELECT 'crm_leads', md5(string_agg(x::text, '' ORDER BY id)) FROM crm_leads x
  UNION ALL SELECT 'admin_audit_logs', md5(string_agg(x::text, '' ORDER BY id)) FROM admin_audit_logs x
  UNION ALL SELECT 'staff_accounts', md5(string_agg(x::text, '' ORDER BY id)) FROM staff_accounts x
  UNION ALL SELECT 'mfa', md5(string_agg(x::text, '' ORDER BY x::text)) FROM staff_mfa_factors x
) s;
```

## 6. Still to do with the host (before launch)

1. Choose managed PITR or pgBackRest/WAL-G, the bucket and its region (D5, D15).
2. Create the backup role and the application role (§4).
3. Schedule the nightly dump and the missing-backup alert.
4. Run §3 on staging from a real production backup and record it here.
5. Repeat the drill every quarter.
