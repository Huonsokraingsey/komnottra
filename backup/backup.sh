#!/bin/sh
# One backup: dump the database, encrypt it, upload it to R2, delete backups older than
# BACKUP_KEEP_DAYS. While receipt photos are kept on disk (PHOTO_STORAGE=local), they're
# included too; once they're in R2 they're not (R2 keeps them, and the folder is empty).
#
# Everything is encrypted before it leaves this server (AES-256, BACKUP_PASSPHRASE), so
# R2 only ever holds data it can't read. Without the passphrase the backups can't be opened.
set -eu

: "${R2_ENDPOINT:?R2_ENDPOINT is required}"
: "${R2_BACKUP_BUCKET:?R2_BACKUP_BUCKET is required}"
: "${R2_BACKUP_ACCESS_KEY_ID:?R2_BACKUP_ACCESS_KEY_ID is required}"
: "${R2_BACKUP_SECRET_ACCESS_KEY:?R2_BACKUP_SECRET_ACCESS_KEY is required}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
PHOTOS_DIR="${BACKUP_PHOTOS_DIR:-/uploads}"

# rclone reads the R2 connection from these (no config file).
export RCLONE_CONFIG_R2_TYPE=s3
export RCLONE_CONFIG_R2_PROVIDER="${R2_PROVIDER:-Cloudflare}"
export RCLONE_CONFIG_R2_ENDPOINT="$R2_ENDPOINT"
export RCLONE_CONFIG_R2_ACCESS_KEY_ID="$R2_BACKUP_ACCESS_KEY_ID"
export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$R2_BACKUP_SECRET_ACCESS_KEY"
export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true  # the key may only reach this one bucket
export PGPASSWORD="$POSTGRES_PASSWORD"

STAMP="$(date +%Y-%m-%d_%H%M)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

encrypt() {  # encrypt FILE -> FILE.gpg, then remove FILE
  printf '%s' "$BACKUP_PASSPHRASE" | gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 0 \
    --symmetric --cipher-algo AES256 --output "$1.gpg" "$1"
  rm -f "$1"
}

echo "[backup] $STAMP: dumping database ${POSTGRES_DB:-komnottra}"
pg_dump --host="${PGHOST:-db}" --username="${POSTGRES_USER:-postgres}" --format=custom --no-owner \
  --file="$WORK/db.dump" "${POSTGRES_DB:-komnottra}"
encrypt "$WORK/db.dump"

if [ -d "$PHOTOS_DIR" ] && [ -n "$(find "$PHOTOS_DIR" -type f ! -name .gitkeep | head -n 1)" ]; then
  echo "[backup] including receipt photos from $PHOTOS_DIR"
  tar -czf "$WORK/photos.tar.gz" -C "$PHOTOS_DIR" --exclude=.gitkeep .
  encrypt "$WORK/photos.tar.gz"
fi

( cd "$WORK" && sha256sum *.gpg > SHA256SUMS )
echo "[backup] uploading $(du -ch "$WORK"/*.gpg | tail -n 1 | cut -f1) to r2:$R2_BACKUP_BUCKET/$STAMP/"
rclone copy -q "$WORK" "r2:$R2_BACKUP_BUCKET/$STAMP" --s3-no-check-bucket --retries 3 --low-level-retries 5

echo "[backup] removing backups older than $KEEP_DAYS days"
rclone delete -q "r2:$R2_BACKUP_BUCKET" --min-age "${KEEP_DAYS}d" --s3-no-check-bucket
rclone rmdirs -q "r2:$R2_BACKUP_BUCKET" --leave-root --s3-no-check-bucket 2>/dev/null || true

echo "[backup] $STAMP: done"
