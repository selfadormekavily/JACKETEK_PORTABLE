#!/usr/bin/env bash
# Daily OFF-SERVER backup (systemd timer jacketek-backup.timer). Encrypted, deduplicated restic repository
# (RESTIC_REPOSITORY + credentials in /etc/jacketek/restic.env — off-server object storage / storage box).
#  - database: consistent online copy (SQLite .backup, safe while the site runs; WAL included)
#  - DATA_DIR without the live database files: receipts, generated PDFs / tech packs, generated keys
#  - /etc/jacketek (settings and secrets) — the repository is encrypted
# Retention: 14 daily + 8 weekly. Writes /var/lib/jacketek/last-backup-ok on success (monitor.sh checks it).
set -euo pipefail
set -a; . /etc/jacketek/restic.env; set +a
DATA=/var/lib/jacketek/data; STAGE=/var/lib/jacketek/backup-stage
mkdir -p "$STAGE"; rm -f "$STAGE/jacketek.db"
sqlite3 "$DATA/jacketek.db" ".backup '$STAGE/jacketek.db'"
[ "$(sqlite3 "$STAGE/jacketek.db" 'PRAGMA integrity_check;')" = "ok" ] || { echo "backup copy failed integrity check"; exit 1; }
# No off-server target configured yet: keep 7 local database copies (same disk, so NOT a real backup;
# last-backup-ok is not written, so monitor.sh keeps reporting the missing off-server backup).
if [ -z "${RESTIC_REPOSITORY:-}" ]; then
  LOCAL=/var/lib/jacketek/local-db-copies; install -d -m 0700 "$LOCAL"
  gzip -c "$STAGE/jacketek.db" > "$LOCAL/jacketek-$(date +%F).db.gz"; rm -f "$STAGE/jacketek.db"
  ls -1t "$LOCAL"/jacketek-*.db.gz | tail -n +8 | xargs -r rm -f
  echo "RESTIC_REPOSITORY not set: local database copy only (configure the off-server backup)"; exit 0
fi
restic backup --tag jacketek --host jacketek "$STAGE/jacketek.db" "$DATA" /etc/jacketek \
  --exclude "$DATA/jacketek.db" --exclude "$DATA/jacketek.db-wal" --exclude "$DATA/jacketek.db-shm"
restic forget --tag jacketek --keep-daily 14 --keep-weekly 8 --prune
restic check --read-data-subset=2%
rm -f "$STAGE/jacketek.db"
date -u +%FT%TZ > /var/lib/jacketek/last-backup-ok
echo "backup ok"
