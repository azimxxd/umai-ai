#!/bin/sh
# Daily consistent copy of the Umai SQLite database; keeps the last 14 days.
set -eu
DIR=/var/lib/umai/backups
mkdir -p "$DIR"
STAMP=$(date -u +%F)
DEST="$DIR/umai-$STAMP.db"
[ -e "$DEST" ] || /opt/umai/venv/bin/python /opt/umai/app/backup_db.py /var/lib/umai/umai.db "$DEST"
find "$DIR" -name 'umai-*.db' -mtime +14 -delete
