#!/usr/bin/env bash
# On-server watchdog, a backstop for the external uptime monitor (D30): checks every service's readiness
# and the TLS certificate expiry, and alerts through ALERT_WEBHOOK_URL (Slack/Teams/any JSON webhook)
# or mail(1) to ALERT_EMAIL. Cron (root or lpe-<env>):  */2 * * * *  .../healthcheck.sh <env>
# Alert state is remembered so one outage sends one alert and one recovery notice.
source "$(dirname "$0")/lib.sh"

ENV="${1:-}"; require_env "$ENV"
[[ -f "/etc/lpe/$ENV/alerts.env" ]] && load_env_file "/etc/lpe/$ENV/alerts.env"
STATE="/var/tmp/lpe-health-$ENV"; problems=()

check() { curl -fsS --max-time 5 -o /dev/null "$2" || problems+=("$1 not ready ($2)"); }
check api       "http://127.0.0.1:$(api_port "$ENV")/api/v1/health/ready"
check worker    "http://127.0.0.1:$(worker_port "$ENV")/health/ready"
check admin-web "http://127.0.0.1:$(admin_port "$ENV")/login"

for host in ${PUBLIC_HOSTS:-}; do
  end="$(echo | openssl s_client -servername "$host" -connect "$host:443" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)"
  if [[ -z "$end" ]]; then problems+=("TLS check failed for $host")
  elif (( $(date -d "$end" +%s) - $(date +%s) < 14 * 86400 )); then problems+=("TLS certificate for $host expires $end"); fi
done

backup="$(base_dir "$ENV")/backups/last-verified"
if [[ "${CHECK_BACKUP:-true}" == true ]] && { [[ ! -f "$backup" ]] || (( $(date +%s) - $(stat -c %Y "$backup") > 26 * 3600 )); }; then
  problems+=("no verified database backup in the last 26 hours")
fi

alert() {
  local text="[lpe-$ENV] $1"
  if [[ -n "${ALERT_WEBHOOK_URL:-}" ]]; then
    curl -fsS --max-time 10 -H 'content-type: application/json' \
      -d "$(printf '{"text":%s}' "$(printf '%s' "$text" | python3 -c 'import json,sys;print(json.dumps(sys.stdin.read()))')")" \
      "$ALERT_WEBHOOK_URL" > /dev/null || true
  fi
  [[ -n "${ALERT_EMAIL:-}" ]] && printf '%s\n' "$text" | mail -s "lpe-$ENV alert" "$ALERT_EMAIL" || true
}

if (( ${#problems[@]} > 0 )); then
  summary="$(IFS='; '; echo "${problems[*]}")"
  [[ "$(cat "$STATE" 2>/dev/null)" == "$summary" ]] || alert "PROBLEM: $summary"
  echo "$summary" > "$STATE"; exit 1
elif [[ -s "$STATE" ]]; then
  alert "RECOVERED: all checks pass"; : > "$STATE"
fi
