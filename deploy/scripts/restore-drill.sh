#!/usr/bin/env bash
# Restore drill (TRD §16, launch gate): deploy/scripts/restore-drill.sh <env> <dump-file>
# Restores a backup into a NEW scratch database (lpe_restore_drill_<stamp>) on the staging server,
# prints the row counts of key tables (compare them with the source's counts at dump time), the timings, and
# drops the scratch database. It never touches the live database.
source "$(dirname "$0")/lib.sh"

ENV="${1:-}"; DUMP="${2:-}"; require_env "$ENV"
[[ -f "$DUMP" ]] || die "usage: restore-drill.sh <env> <dump-file>"
load_env_file "/etc/lpe/$ENV/backup.env"
: "${DRILL_ADMIN_URL:?DRILL_ADMIN_URL (a role that may CREATE DATABASE on the drill server) missing}"

DB="lpe_restore_drill_$(date -u +%Y%m%d%H%M%S)"
[[ -f "$DUMP.sha256" ]] && sha256sum -c "$DUMP.sha256"
log "creating $DB"; psql "$DRILL_ADMIN_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE $DB"
TARGET="${DRILL_ADMIN_URL%/*}/$DB"
start=$(date +%s)
pg_restore --no-owner --no-privileges --exit-on-error --jobs=2 --dbname="$TARGET" "$DUMP"
log "restored in $(( $(date +%s) - start )) s"
psql "$TARGET" -At -c "SELECT 'staff_users', count(*) FROM staff_users UNION ALL SELECT 'events', count(*) FROM events UNION ALL SELECT 'bookings', count(*) FROM bookings UNION ALL SELECT 'payments', count(*) FROM payments UNION ALL SELECT 'tickets', count(*) FROM tickets UNION ALL SELECT '_prisma_migrations', count(*) FROM _prisma_migrations"
psql "$DRILL_ADMIN_URL" -v ON_ERROR_STOP=1 -c "DROP DATABASE $DB"
log "drill complete; record the timings and counts in the runbook's drill log"
