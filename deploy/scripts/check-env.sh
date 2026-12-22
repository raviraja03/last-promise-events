#!/usr/bin/env bash
# Validates the environment files of the active release: deploy/scripts/check-env.sh <env>
# Prints variable names and rules only, never values.
source "$(dirname "$0")/lib.sh"
ENV="${1:-}"; require_env "$ENV"
RELEASE="$(readlink -f "$(base_dir "$ENV")/current")"
check_env_files "$ENV" api "$RELEASE"
check_env_files "$ENV" worker "$RELEASE"
( load_env_file "/etc/lpe/$ENV/admin-web.env"
  [[ "${ADMIN_AUTH_MODE:-api}" == api ]] || die "admin-web: ADMIN_AUTH_MODE must be api"
  [[ -n "${ADMIN_API_BASE_URL:-}" ]] || die "admin-web: ADMIN_API_BASE_URL is required" )
log "environment files for $ENV are valid"
