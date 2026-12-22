#!/usr/bin/env bash
# Builds and activates a release: deploy/scripts/release.sh <staging|production> <git-ref>
# Layout: /srv/lpe/<env>/releases/<sha> (one per release), /srv/lpe/<env>/current -> the active one.
# Steps: fetch -> build in a new folder -> validate env -> (migrations are NOT run here) -> switch the
# symlink -> restart api, worker, admin-web -> health gate -> automatic rollback if unhealthy.
# Run as the deploy user (sudo for systemctl). Never on production without founder approval.
source "$(dirname "$0")/lib.sh"

ENV="${1:-}"; REF="${2:-}"
require_env "$ENV"; [[ -n "$REF" ]] || die "usage: release.sh <staging|production> <git-ref>"
confirm_production "$ENV"

BASE="$(base_dir "$ENV")"; REPO="$BASE/repo.git"
[[ -d "$REPO" ]] || die "$REPO missing: git clone --mirror <origin> $REPO (one-time setup, guide §3)"

log "fetching $REF"
git --git-dir="$REPO" fetch --prune origin '+refs/heads/*:refs/heads/*' '+refs/tags/*:refs/tags/*'
SHA="$(git --git-dir="$REPO" rev-parse --verify "$REF^{commit}")"
RELEASE="$BASE/releases/$SHA"
PREVIOUS="$(readlink -f "$BASE/current" 2>/dev/null || true)"
[[ "$PREVIOUS" == "$RELEASE" ]] && die "$SHA is already the active release"

if [[ ! -f "$RELEASE/.build-complete" ]]; then
  log "building $SHA in $RELEASE"
  rm -rf "$RELEASE"; mkdir -p "$RELEASE"
  git --git-dir="$REPO" archive "$SHA" | tar -x -C "$RELEASE"
  ( cd "$RELEASE"
    npm ci --no-audit --no-fund
    npm run build --workspace apps/api
    # admin-web needs its env at build time only for NODE_ENV; secrets stay in /etc/lpe.
    NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 npm run build --workspace apps/admin-web
    mkdir -p apps/admin-web/.next/cache )
  echo "$SHA" > "$RELEASE/.build-complete"
fi

log "validating environment files"
check_env_files "$ENV" api "$RELEASE"
check_env_files "$ENV" worker "$RELEASE"

log "pending database migrations (read-only check; migrations are a separate approved step)"
"$(dirname "$0")/migrate.sh" "$ENV" status "$RELEASE" || die "migration status failed or migrations are pending: run migrate.sh first (approval + backup)"

switch_to() {
  ln -sfn "$1" "$BASE/current.next" && mv -Tf "$BASE/current.next" "$BASE/current"
  sudo systemctl restart "lpe-api@$ENV" "lpe-worker@$ENV" "lpe-admin-web@$ENV"
}

log "activating $SHA"
switch_to "$RELEASE"

healthy=true
wait_healthy "http://127.0.0.1:$(api_port "$ENV")/api/v1/health/ready" 60 || healthy=false
$healthy && { wait_healthy "http://127.0.0.1:$(worker_port "$ENV")/health/ready" 60 || healthy=false; }
$healthy && { wait_healthy "http://127.0.0.1:$(admin_port "$ENV")/login" 90 || healthy=false; }

if ! $healthy; then
  log "UNHEALTHY after release; rolling back"
  if [[ -n "$PREVIOUS" && -d "$PREVIOUS" ]]; then
    switch_to "$PREVIOUS"
    wait_healthy "http://127.0.0.1:$(api_port "$ENV")/api/v1/health/ready" 60 \
      && log "rolled back to $(basename "$PREVIOUS")" || log "ROLLBACK ALSO UNHEALTHY: page the on-call owner"
  fi
  exit 1
fi

echo "$(date -u +%FT%TZ) $SHA ${SUDO_USER:-$USER}" >> "$BASE/releases.log"
log "release $SHA is live on $ENV"

# Keep the five newest releases (and never the active or previous one).
ls -1dt "$BASE"/releases/*/ | tail -n +6 | while read -r old; do
  old="${old%/}"; [[ "$old" == "$RELEASE" || "$old" == "$PREVIOUS" ]] && continue
  rm -rf "$old"
done
