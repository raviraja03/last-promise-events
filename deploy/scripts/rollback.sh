#!/usr/bin/env bash
# Rolls back to an earlier release: deploy/scripts/rollback.sh <staging|production> [sha]
# Without a sha: the release before the current one in releases.log. Code only: it never reverses
# database migrations (they are additive, ADR-005); a migration problem is a restore decision (runbook).
source "$(dirname "$0")/lib.sh"

ENV="${1:-}"; TARGET="${2:-}"
require_env "$ENV"; confirm_production "$ENV"
BASE="$(base_dir "$ENV")"
CURRENT="$(basename "$(readlink -f "$BASE/current")")"

if [[ -z "$TARGET" ]]; then
  TARGET="$(awk '{print $2}' "$BASE/releases.log" | grep -v "^$CURRENT$" | tail -n 1)"
fi
[[ -n "$TARGET" && -f "$BASE/releases/$TARGET/.build-complete" ]] || die "no built release '$TARGET' to roll back to"

log "rolling back $ENV: $CURRENT -> $TARGET"
ln -sfn "$BASE/releases/$TARGET" "$BASE/current.next" && mv -Tf "$BASE/current.next" "$BASE/current"
sudo systemctl restart "lpe-api@$ENV" "lpe-worker@$ENV" "lpe-admin-web@$ENV"

wait_healthy "http://127.0.0.1:$(api_port "$ENV")/api/v1/health/ready" 60 || die "API not ready after rollback"
wait_healthy "http://127.0.0.1:$(worker_port "$ENV")/health/ready" 60 || die "worker not ready after rollback"
wait_healthy "http://127.0.0.1:$(admin_port "$ENV")/login" 90 || die "admin-web not answering after rollback"
echo "$(date -u +%FT%TZ) $TARGET ${SUDO_USER:-$USER} rollback-from-$CURRENT" >> "$BASE/releases.log"
log "rolled back to $TARGET"
