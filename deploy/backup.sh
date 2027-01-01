#!/bin/sh
# Backups of QalamAI. Root cron on the server (UTC):
#   15 0,3,9,12,15,18,21 * * *  /opt/qalamai/deploy/backup.sh         the database
#   15 6 * * *                  /opt/qalamai/deploy/backup.sh full    + the api's files + backup-extra.sh
# Local database dumps go to /root/backups/qalamai: every one for 3 days, then the 03:15 one up to 14 days.
# Encrypted copies leave the server (both need BACKUP_PASSPHRASE in deploy/.env):
#   · Telegram: every group / channel the owner added the backup bot to (BACKUP_BOT_TOKEN in
#     server.env, server/src/modules/backupbot); files over 45 MB arrive as .partNN-of-NN;
#   · Cloudflare R2, private bucket (R2_PRIVATE_BUCKET in server.env), when it is set: backups/db/…
#     and backups/files/…; old copies are removed by the bucket's lifecycle rule (Cloudflare dashboard).
# Anything that fails is reported to the bot's owner.
# backup-extra.sh (server only, not in git): given an empty folder, makes subfolders in it; each one is sent as
# its own archive. `backup.sh extra` sends only these.
# Join parts: cat qalamai-….enc.part* > qalamai-….enc
# Decrypt:    openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in qalamai-….sql.gz.enc -out qalamai.sql.gz
# Restore:    zcat qalamai.sql.gz | docker compose exec -T db psql -U qalam -d qalam
set -eu
umask 077 # dumps hold users' emails and phone numbers

cd "$(dirname "$0")"
MODE=${1:-db}
DIR=/root/backups/qalamai
WORK=/root/backups/qalamai/.work # emptied before and after each run; the lock keeps runs apart
STAMP=$(date +%Y%m%d-%H%M)

log() { echo "$(date '+%F %T') $*"; }
PROBLEMS=""
problem() {
  log "FAILED: $1"
  PROBLEMS="$PROBLEMS
· $1"
}

LOCKED=""
finish() {
  RC=$?
  trap - EXIT
  [ -z "$LOCKED" ] || rm -rf /root/backups/qalamai/.work
  [ "$RC" -eq 0 ] || [ -n "$PROBLEMS" ] || PROBLEMS="
· skript yarim yölda töxtadi (kod $RC)"
  [ -n "$PROBLEMS" ] || exit 0
  docker compose exec -T api node src/scripts/backup-send.js --alert "⚠️ QalamAI zaxirasida xato ($(date '+%F %H:%M') UTC):$PROBLEMS

Serverda: /var/log/qalamai-backup.log" </dev/null >/dev/null 2>&1 || log "alert not delivered"
  exit 1
}
trap finish EXIT

# A deploy replaces the containers used below: wait for it, and let the next one wait for us.
exec 9>/var/lock/qalamai-update.lock
if ! flock -w 1800 9; then
  problem "deploy 30 daqiqadan beri tugamadi, nusxa olinmadi"
  exit 1
fi
LOCKED=1
rm -rf /root/backups/qalamai/.work
mkdir -p "$WORK"

# ── What this server's own backup-extra.sh collects: one archive per subfolder ──
extras() {
  [ -f backup-extra.sh ] || return 0
  mkdir "$WORK/extra"
  OUT=$(bash backup-extra.sh "$WORK/extra" 2>&1) || problem "backup-extra.sh: $OUT"
  for SUB in "$WORK"/extra/*/; do
    [ -d "$SUB" ] || continue
    NAME=$(basename "$SUB")
    tar czf "$WORK/$NAME-$STAMP.tar.gz" -C "$SUB" .
    ship "$WORK/$NAME-$STAMP.tar.gz" "$NAME-$STAMP.tar.gz" extra "📦 $NAME"
  done
}

# ── The database ──
database() {
  FILE="$DIR/qalamai-$STAMP.sql.gz"
  docker compose exec -T db pg_dump -U qalam -d qalam --clean --if-exists </dev/null | gzip >"$WORK/db.sql.gz"
  # A dump cut short (postgres down, disk full) must never replace a good one.
  if ! gzip -t "$WORK/db.sql.gz" || ! zcat "$WORK/db.sql.gz" | tail -n 5 | grep -q "PostgreSQL database dump complete"; then
    problem "baza nusxasi çala çiqdi"
    exit 1
  fi
  mv "$WORK/db.sql.gz" "$FILE"
  log "ok $FILE $(du -h "$FILE" | cut -f1)"
  find /root/backups/qalamai -maxdepth 1 -name 'qalamai-*.sql.gz' -mtime +14 -delete
  # dated dumps only (qalamai-2…): hand-made copies with other names stay the full 14 days
  find /root/backups/qalamai -maxdepth 1 -name 'qalamai-2*.sql.gz' ! -name 'qalamai-*-03??.sql.gz' -mtime +3 -delete
}

[ "$MODE" = extra ] || database

PASSPHRASE=$({ grep -E '^BACKUP_PASSPHRASE=' .env || true; } | tail -n 1 | cut -d= -f2- | sed -e "s/^['\"]//" -e "s/['\"]\$//")
if [ -z "$PASSPHRASE" ]; then
  log "no BACKUP_PASSPHRASE: nothing leaves the server"
  exit 0
fi

# ship <file> <name> <R2 folder> <caption>: encrypt, then R2 and Telegram
ship() {
  ENC="$WORK/$2.enc"
  if ! BACKUP_PASSPHRASE="$PASSPHRASE" openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -in "$1" -out "$ENC" -pass env:BACKUP_PASSPHRASE; then
    problem "$2: şifrlaşda xato"
    return 0
  fi
  RC=0
  docker compose exec -T api node src/scripts/r2-put.js "backups/$3/$2.enc" <"$ENC" || RC=$?
  case "$RC" in
    0) log "r2 ok $2" ;;
    3) ;; # no private bucket
    *) problem "$2: R2 ga yuklanmadi" ;;
  esac
  RC=0
  OUT=$(docker compose exec -T api node src/scripts/backup-send.js "$2.enc" "$4 · $(date '+%F %H:%M') UTC · $(du -h "$1" | cut -f1) · şifrlangan" <"$ENC" 2>&1) || RC=$?
  case "$RC" in
    0) log "telegram ok $2 · $OUT" ;;
    3) log "telegram skipped: no backup bot or no chats yet" ;;
    *) problem "$2: Telegram'ga yuborilmadi: $OUT" ;;
  esac
}

if [ "$MODE" = extra ]; then
  extras
  exit 0
fi
ship "$FILE" "qalamai-$STAMP.sql.gz" db "🗄 QalamAI bazasi"
[ "$MODE" = full ] || exit 0

# ── Once a day: the api's files (receipts, avatars, uploads) ──
FILES="qalamai-files-$STAMP.tar.gz"
# tar says 1 when a file changed while it was read; the archive itself is checked below
docker compose exec -T api tar czf - --exclude=.tmp -C /data/storage . </dev/null >"$WORK/$FILES" || log "tar: some files changed while reading"
if tar tzf "$WORK/$FILES" >/dev/null; then
  ship "$WORK/$FILES" "$FILES" files "📁 QalamAI fayllari"
else
  problem "fayllar nusxasi çala çiqdi"
fi

extras
