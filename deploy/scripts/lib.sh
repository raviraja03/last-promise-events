#!/usr/bin/env bash
# Shared helpers for the Last Promise Events deploy scripts (Ubuntu VPS, ADR-010, D30).
set -Eeuo pipefail

die() { echo "ERROR: $*" >&2; exit 1; }
log() { echo "[$(date -u +%H:%M:%S)] $*"; }

# Usage: require_env staging|production
require_env() {
  case "${1:-}" in
    staging|production) ;;
    *) die "first argument must be staging or production" ;;
  esac
}

# Ports per environment (must match deploy/env/<env>/*.env and the nginx upstreams).
api_port()    { [[ "$1" == staging ]] && echo 4100 || echo 4000; }
worker_port() { [[ "$1" == staging ]] && echo 4101 || echo 4001; }
admin_port()  { [[ "$1" == staging ]] && echo 3101 || echo 3001; }

base_dir() { echo "/srv/lpe/$1"; }

# load_env_file <file>: exports KEY=VALUE lines the way systemd's EnvironmentFile reads them (values may
# contain spaces and <>), without evaluating anything. Optional surrounding quotes are removed.
load_env_file() {
  local line key value
  [[ -r "$1" ]] || die "cannot read $1"
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "${line//[[:space:]]/}" || "$line" =~ ^[[:space:]]*# ]] && continue
    [[ "$line" =~ ^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]] || die "$1: malformed line (not KEY=VALUE)"
    key="${BASH_REMATCH[1]}"; value="${BASH_REMATCH[2]}"
    if [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]]; then value="${BASH_REMATCH[1]}"; fi
    export "$key=$value"
  done < "$1"
}

# Production actions need an explicit, typed confirmation in addition to founder approval (D30).
confirm_production() {
  [[ "$1" == production ]] || return 0
  [[ "${LPE_PRODUCTION_APPROVED:-}" == "yes" ]] \
    || die "production needs founder approval: re-run with LPE_PRODUCTION_APPROVED=yes once it is recorded"
  read -r -p "Type the word PRODUCTION to continue: " answer
  [[ "$answer" == PRODUCTION ]] || die "not confirmed"
}

# wait_healthy <url> <seconds>: polls until HTTP 200 or the deadline.
wait_healthy() {
  local url="$1" deadline=$(( $(date +%s) + $2 ))
  while (( $(date +%s) < deadline )); do
    if curl -fsS --max-time 3 -o /dev/null "$url"; then return 0; fi
    sleep 2
  done
  return 1
}

# Runs the API's environment validation with a service's env files loaded (names only, never values).
check_env_files() {
  local env="$1" role="$2" release="$3"
  local files=("/etc/lpe/$env/api.env")
  [[ "$role" == worker && -f "/etc/lpe/$env/worker.env" ]] && files+=("/etc/lpe/$env/worker.env")
  ( for f in "${files[@]}"; do load_env_file "$f"; done
    APP_ROLE="$role" node "$release/apps/api/dist/cli/check-env.js" )
}
