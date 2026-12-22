#!/usr/bin/env bash
# Database migrations, kept apart from code releases (ADR-005, D5):
#   deploy/scripts/migrate.sh <env> status [release]   read-only; exit 1 when migrations are pending
#   deploy/scripts/migrate.sh <env> deploy [release]   applies pending migrations (prisma migrate deploy)
# "deploy" requires: a verified backup taken in the last hour (backup-db.sh writes the marker), and on
# production LPE_PRODUCTION_APPROVED=yes plus the typed confirmation. Migrations are additive only;
# nothing here ever runs "migrate reset", "db push" or a down-migration.
# Credentials: /etc/lpe/<env>/migrate.env with DIRECT_URL (the migration role, not the runtime role).
source "$(dirname "$0")/lib.sh"

ENV="${1:-}"; ACTION="${2:-}"; RELEASE="${3:-}"
require_env "$ENV"
BASE="$(base_dir "$ENV")"
RELEASE="${RELEASE:-$(readlink -f "$BASE/current")}"
[[ -f "/etc/lpe/$ENV/migrate.env" ]] || die "/etc/lpe/$ENV/migrate.env missing (DIRECT_URL for the migration role)"

run_prisma() {
  ( load_env_file "/etc/lpe/$ENV/migrate.env"
    cd "$RELEASE" && npx --no-install prisma "$@" --config prisma7.config.ts )
}

case "$ACTION" in
  status)
    run_prisma migrate status ;;
  deploy)
    confirm_production "$ENV"
    marker="$BASE/backups/last-verified"
    [[ -f "$marker" && $(( $(date +%s) - $(stat -c %Y "$marker") )) -lt 3600 ]] \
      || die "no verified backup in the last hour: run backup-db.sh $ENV first"
    log "pending migrations:"; run_prisma migrate status || true
    read -r -p "Apply these migrations to $ENV? (yes/no) " answer
    [[ "$answer" == yes ]] || die "not applied"
    run_prisma migrate deploy
    log "migrations applied on $ENV" ;;
  *) die "usage: migrate.sh <staging|production> <status|deploy> [release-dir]" ;;
esac
