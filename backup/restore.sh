#!/bin/sh
# Gets a backup back from R2.
#
#   restore.sh list                                   which backups exist
#   restore.sh 2026-11-20_0300                        into a TEST database (komnottra_restore), safe
#   restore.sh 2026-11-20_0300 --into komnottra --replace-live
#                                                     over the real database (stop the app first)
#   restore.sh 2026-11-20_0300 --photos-to /restore/photos
#                                                     also unpack the receipt photos, if the backup has them
#
# Run it in the backup container:  docker compose exec backup restore.sh list
set -eu

: "${R2_ENDPOINT:?R2_ENDPOINT is required}"
: "${R2_BACKUP_BUCKET:?R2_BACKUP_BUCKET is required}"
: "${R2_BACKUP_ACCESS_KEY_ID:?R2_BACKUP_ACCESS_KEY_ID is required}"
: "${R2_BACKUP_SECRET_ACCESS_KEY:?R2_BACKUP_SECRET_ACCESS_KEY is required}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"

export RCLONE_CONFIG_R2_TYPE=s3
export RCLONE_CONFIG_R2_PROVIDER="${R2_PROVIDER:-Cloudflare}"
export RCLONE_CONFIG_R2_ENDPOINT="$R2_ENDPOINT"
export RCLONE_CONFIG_R2_ACCESS_KEY_ID="$R2_BACKUP_ACCESS_KEY_ID"
export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$R2_BACKUP_SECRET_ACCESS_KEY"
export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
export PGPASSWORD="$POSTGRES_PASSWORD"
PG="--host=${PGHOST:-db} --username=${POSTGRES_USER:-postgres}"
LIVE_DB="${POSTGRES_DB:-komnottra}"

if [ "${1:-}" = "list" ] || [ -z "${1:-}" ]; then
  rclone lsf -q "r2:$R2_BACKUP_BUCKET" --dirs-only --s3-no-check-bucket | sed 's#/$##' | sort
  exit 0
fi

STAMP="$1"; shift
TARGET="komnottra_restore"
PHOTOS_TO=""
REPLACE_LIVE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --into) TARGET="$2"; shift 2 ;;
    --photos-to) PHOTOS_TO="$2"; shift 2 ;;
    --replace-live) REPLACE_LIVE=1; shift ;;
    *) echo "Unknown option $1" >&2; exit 2 ;;
  esac
done
if [ "$TARGET" = "$LIVE_DB" ] && [ -z "$REPLACE_LIVE" ]; then
  echo "Refusing to overwrite the live database $LIVE_DB. Add --replace-live if you really mean it." >&2
  exit 2
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
echo "[restore] downloading $STAMP"
rclone copy -q "r2:$R2_BACKUP_BUCKET/$STAMP" "$WORK" --s3-no-check-bucket
[ -f "$WORK/db.dump.gpg" ] || { echo "No backup called $STAMP. Run: restore.sh list" >&2; exit 1; }
( cd "$WORK" && sha256sum -c SHA256SUMS >/dev/null ) && echo "[restore] checksums OK"

decrypt() {  # decrypt FILE.gpg -> FILE
  printf '%s' "$BACKUP_PASSPHRASE" | gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 0 \
    --decrypt --output "${1%.gpg}" "$1"
}
decrypt "$WORK/db.dump.gpg"

echo "[restore] into database $TARGET"
# shellcheck disable=SC2086
dropdb $PG --if-exists --force "$TARGET"
# shellcheck disable=SC2086
createdb $PG "$TARGET"
# shellcheck disable=SC2086
pg_restore $PG --no-owner --exit-on-error --dbname="$TARGET" "$WORK/db.dump"

if [ -n "$PHOTOS_TO" ]; then
  if [ -f "$WORK/photos.tar.gz.gpg" ]; then
    decrypt "$WORK/photos.tar.gz.gpg"
    mkdir -p "$PHOTOS_TO"
    tar -xzf "$WORK/photos.tar.gz" -C "$PHOTOS_TO"
    echo "[restore] photos unpacked into $PHOTOS_TO"
  else
    echo "[restore] this backup has no photos (they're kept in the R2 photos bucket)"
  fi
fi
echo "[restore] done: $STAMP is in database $TARGET"
