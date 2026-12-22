#!/usr/bin/env bash
# Nightly logical backup (BACKUP_AND_RESTORE_RUNBOOK.md, D29): deploy/scripts/backup-db.sh <env>
# pg_dump (custom format) -> checksum -> verify the archive lists -> copy off the server to the backup
# bucket -> prune local copies older than 7 days. Off-server retention is the bucket's lifecycle rule
# (14+ days, D15). Writes backups/last-verified only when every step succeeded (migrate.sh needs it).
# Cron (as the lpe-<env> user):  15 2 * * *  /srv/lpe/<env>/current/deploy/scripts/backup-db.sh <env>
# Needs /etc/lpe/<env>/backup.env with BACKUP_DATABASE_URL (a read-only role) and BACKUP_S3_URI
# (s3://bucket/prefix), plus the aws CLI with an instance role or its own credentials.
source "$(dirname "$0")/lib.sh"

ENV="${1:-}"; require_env "$ENV"
BASE="$(base_dir "$ENV")"; DIR="$BASE/backups"; mkdir -p "$DIR"; chmod 700 "$DIR"
load_env_file "/etc/lpe/$ENV/backup.env"
: "${BACKUP_DATABASE_URL:?missing}" "${BACKUP_S3_URI:?missing}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"; FILE="$DIR/lpe-$ENV-$STAMP.dump"
log "dumping $ENV database"
pg_dump --format=custom --compress=6 --no-owner --no-privileges --file="$FILE" "$BACKUP_DATABASE_URL"
sha256sum "$FILE" > "$FILE.sha256"
pg_restore --list "$FILE" > /dev/null || die "archive is unreadable"
log "copying off the server"
aws s3 cp --only-show-errors --sse AES256 "$FILE" "$BACKUP_S3_URI/$(basename "$FILE")"
aws s3 cp --only-show-errors --sse AES256 "$FILE.sha256" "$BACKUP_S3_URI/$(basename "$FILE").sha256"
touch "$DIR/last-verified"
find "$DIR" -name "lpe-$ENV-*.dump*" -mtime +7 -delete
log "backup $(basename "$FILE") ($(du -h "$FILE" | cut -f1)) stored and copied off-server"
