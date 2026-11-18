#!/bin/sh
# Runs backup.sh every night at BACKUP_HOUR (default 3, Phnom Penh time). If a backup
# fails and email is set up, BACKUP_ALERT_EMAIL is told. "run.sh --once" runs one now.
#
# Until R2 is set up in .env it only says so, once an hour, instead of failing.

HOUR="${BACKUP_HOUR:-3}"

configured() {
  [ -n "${R2_ENDPOINT:-}" ] && [ -n "${R2_BACKUP_BUCKET:-}" ] && [ -n "${R2_BACKUP_ACCESS_KEY_ID:-}" ] \
    && [ -n "${R2_BACKUP_SECRET_ACCESS_KEY:-}" ] && [ -n "${BACKUP_PASSPHRASE:-}" ]
}

alert() {  # alert "message"
  echo "[backup] FAILED: $1" >&2
  [ -n "${RESEND_API_KEY:-}" ] && [ -n "${EMAIL_FROM:-}" ] && [ -n "${BACKUP_ALERT_EMAIL:-}" ] || return 0
  body=$(printf '{"from":"%s","to":["%s"],"subject":"Komnottra backup failed","text":"%s"}' \
    "$EMAIL_FROM" "$BACKUP_ALERT_EMAIL" \
    "Last night's database backup failed ($1). Check: docker compose logs backup")
  curl -s -o /dev/null -w "[backup] alert email: HTTP %{http_code}\n" -X POST https://api.resend.com/emails \
    -H "Authorization: Bearer $RESEND_API_KEY" -H "Content-Type: application/json" -d "$body" || true
}

run_backup() {
  if backup.sh; then return 0; fi
  alert "backup.sh exited with an error at $(date '+%Y-%m-%d %H:%M')"
  return 1
}

if [ "${1:-}" = "--once" ]; then
  configured || { echo "[backup] R2 isn't set up in .env (R2_ENDPOINT, R2_BACKUP_*, BACKUP_PASSPHRASE)." >&2; exit 1; }
  run_backup
  exit $?
fi

seconds_until_next_run() {
  h=$(date +%H); m=$(date +%M); s=$(date +%S)
  now=$(( ${h#0} * 3600 + ${m#0} * 60 + ${s#0} ))
  wait=$(( HOUR * 3600 - now ))
  [ "$wait" -le 0 ] && wait=$(( wait + 86400 ))
  echo "$wait"
}

while true; do
  if ! configured; then
    echo "[backup] R2 isn't set up in .env yet; no backups are being made. Checking again in an hour."
    sleep 3600
    continue
  fi
  wait=$(seconds_until_next_run)
  echo "[backup] next backup in $(( wait / 3600 ))h $(( wait % 3600 / 60 ))m (at $(printf '%02d' "$HOUR"):00 $(date +%Z))"
  sleep "$wait"
  run_backup || true
done
