#!/usr/bin/env bash
# Backs up the database and the uploaded saver photos. Runs every night
# from the luaw user's crontab (see README.md), and before each deploy.
#
# Keeps KEEP_DAYS days of backups in BACKUP_DIR and, when BACKUP_COPY_TO is
# set, copies them off the server with rclone: a backup that lives only on
# the server is lost with the server.
#
# Settings come from /srv/luaw/backup.env:
#   BACKUP_DIR=/srv/luaw/backups
#   KEEP_DAYS=30
#   BACKUP_COPY_TO=offsite:luaw-backups   # an rclone remote:path; empty = none
# MySQL credentials come from /srv/luaw/.backup.my.cnf (a read-only user).
set -euo pipefail
umask 077

ROOT=/srv/luaw
[ -f "$ROOT/backup.env" ] && . "$ROOT/backup.env"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
KEEP_DAYS="${KEEP_DAYS:-30}"
BACKUP_COPY_TO="${BACKUP_COPY_TO:-}"
DB_NAME="${DB_NAME:-luaw}"

mkdir -p "$BACKUP_DIR"
stamp="$(date +%Y-%m-%d_%H%M%S)"
db="$BACKUP_DIR/db_$stamp.sql.gz"
uploads="$BACKUP_DIR/uploads_$stamp.tar.gz"

# --single-transaction: a consistent copy without stopping the API.
mysqldump --defaults-extra-file="$ROOT/.backup.my.cnf" \
  --single-transaction --quick --no-tablespaces --routines --triggers \
  "$DB_NAME" | gzip >"$db.part"
mv "$db.part" "$db"

tar -czf "$uploads.part" -C "$ROOT" uploads
mv "$uploads.part" "$uploads"

find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db_*' -o -name 'uploads_*' \) \
  -mtime +"$KEEP_DAYS" -delete

if [ -n "$BACKUP_COPY_TO" ]; then
  rclone copy "$BACKUP_DIR" "$BACKUP_COPY_TO" --max-age 2d
  # The copy keeps the same number of days.
  rclone delete "$BACKUP_COPY_TO" --min-age "${KEEP_DAYS}d"
fi

echo "$(date -Is) backup ok: $(basename "$db") $(du -h "$db" | cut -f1), $(basename "$uploads") $(du -h "$uploads" | cut -f1)"
