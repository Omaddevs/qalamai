#!/bin/sh
# Daily dump of the QalamAI database into /root/backups/qalamai, keeping the last KEEP_DAYS days,
# plus encrypted off-site copies:
#   · Cloudflare R2, private bucket (R2_PRIVATE_BUCKET in server.env): the database AND the api's
#     files (receipts not yet moved, voice cache, avatars) — backups/db/… and backups/files/…;
#     old copies are removed by the bucket's lifecycle rule (Cloudflare dashboard);
#   · the private Telegram backup group (same send-only bot and passphrase as TaxiLine), database only.
# Root cron: 15 3 * * * /opt/qalamai/deploy/backup.sh
# Both need BACKUP_PASSPHRASE in deploy/.env; Telegram also BACKUP_BOT_TOKEN and BACKUP_CHAT_ID.
# Decrypt:  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in qalamai-….sql.gz.enc -out qalamai.sql.gz
# Restore:  zcat qalamai.sql.gz | docker compose exec -T db psql -U qalam -d qalam
set -eu
umask 077 # dumps hold users' emails and phone numbers

cd "$(dirname "$0")"
DIR=${BACKUP_DIR:-/root/backups/qalamai}
KEEP_DAYS=${KEEP_DAYS:-14}
mkdir -p "$DIR"

FILE="$DIR/qalamai-$(date +%Y%m%d-%H%M).sql.gz"
TMP="$FILE.part"
docker compose exec -T db pg_dump -U qalam -d qalam --clean --if-exists </dev/null | gzip >"$TMP"
# A dump cut short (postgres down, disk full) must never replace a good one.
gzip -t "$TMP"
zcat "$TMP" | tail -n 5 | grep -q "PostgreSQL database dump complete"
mv "$TMP" "$FILE"

find "$DIR" -name 'qalamai-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
echo "$(date '+%F %T') ok $FILE $(du -h "$FILE" | cut -f1)"

env_value() {
  { grep -E "^$1=" .env || true; } | tail -n 1 | cut -d= -f2- | sed -e "s/^['\"]//" -e "s/['\"]\$//"
}
BOT_TOKEN=$(env_value BACKUP_BOT_TOKEN)
CHAT_ID=$(env_value BACKUP_CHAT_ID)
PASSPHRASE=$(env_value BACKUP_PASSPHRASE)
[ -n "$PASSPHRASE" ] || exit 0

encrypt() { # $1 in, $2 out
  BACKUP_PASSPHRASE="$PASSPHRASE" openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -in "$1" -out "$2" -pass env:BACKUP_PASSPHRASE
}

ENC="$FILE.enc"
FILES="$DIR/qalamai-files-$(date +%Y%m%d-%H%M).tar.gz"
trap 'rm -f "$ENC" "$FILES" "$FILES.enc"' EXIT
if ! encrypt "$FILE" "$ENC"; then
  echo "$(date '+%F %T') offsite FAILED: encryption"
  exit 1
fi

# ── Cloudflare R2 (private bucket): the database and the api's files ──
STATUS=0
r2_put() { # $1 key, $2 file → 0 ok · 3 no private bucket · other: failed
  docker compose exec -T api node src/scripts/r2-put.js "$1" <"$2"
}
set +e
r2_put "backups/db/$(basename "$ENC")" "$ENC"
RC=$?
set -e
if [ "$RC" -eq 0 ]; then
  echo "$(date '+%F %T') r2 db ok"
  if docker compose exec -T api tar czf - --exclude=.tmp -C /data/storage . </dev/null >"$FILES" && encrypt "$FILES" "$FILES.enc" &&
    r2_put "backups/files/$(basename "$FILES").enc" "$FILES.enc"; then
    echo "$(date '+%F %T') r2 files ok $(du -h "$FILES.enc" | cut -f1)"
  else
    echo "$(date '+%F %T') r2 files FAILED"
    STATUS=1
  fi
elif [ "$RC" -ne 3 ]; then
  echo "$(date '+%F %T') r2 db FAILED"
  STATUS=1
fi

# ── Telegram: the database ──
[ -n "$BOT_TOKEN" ] && [ -n "$CHAT_ID" ] || exit "$STATUS"
CAPTION="QalamAI backup $(date '+%F %H:%M') · $(du -h "$FILE" | cut -f1) · shifrlangan"
# The token goes in through stdin (curl -K -), not argv, so it never shows up in `ps`.
if printf 'url = "https://api.telegram.org/bot%s/sendDocument"\n' "$BOT_TOKEN" |
  curl -sf -m 120 -K - -F chat_id="$CHAT_ID" -F caption="$CAPTION" -F document=@"$ENC" >/dev/null; then
  echo "$(date '+%F %T') offsite ok"
  exit "$STATUS"
else
  echo "$(date '+%F %T') offsite FAILED: telegram"
  exit 1
fi
