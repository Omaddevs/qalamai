#!/usr/bin/env bash
# Pull the latest main from GitHub and rebuild QalamAI on the server: `bash /opt/qalamai/deploy/update.sh`
set -euo pipefail
cd "$(dirname "$0")/.."
# One deploy at a time: two runs at once (two sessions shipping together) raced on the same
# containers and left api «Created» and web «Dead» — the site down until someone noticed.
exec 9>/var/lock/qalamai-update.lock
if ! flock -n 9; then
  echo "another deploy is running — waiting for it to finish"
  flock -w 1800 9 || { echo "gave up waiting for the other deploy"; exit 1; }
fi
git pull --ff-only origin main
cd deploy
# keep the hashed files of the live build (and older ones from the last 14 days) in the new image,
# so pages opened before this deploy can still load their chunks
rm -rf prev-assets && mkdir -p prev-assets
if docker compose cp web:/usr/share/nginx/html/assets/. prev-assets/ >/dev/null 2>&1; then
  find prev-assets -type f -mtime +14 -delete
fi
docker compose up -d --build
# nginx looks the api's address up again by itself (resolver in nginx.conf); an older web image
# without that still needs the restart, so only then
if ! docker compose exec -T web grep -q 'resolver 127.0.0.11' /etc/nginx/conf.d/default.conf 2>/dev/null; then
  docker compose restart web >/dev/null
fi
docker image prune -f >/dev/null
# build cache older than a day: it grew to 66 GB twice (disk 78–79%); recent layers stay for fast builds
docker builder prune -f --filter until=24h >/dev/null 2>&1 || true
sleep 10
docker compose ps --format '{{.Name}} {{.Status}}'
# wherever this server publishes the web container (a compose override may move it)
web=$(docker compose port web 80)
curl -fsS -o /dev/null -w 'web: %{http_code}\n' "http://$web/"
curl -fsS -o /dev/null -w 'api: %{http_code}\n' "http://$web/api/v1/plans"
echo "deployed $(git rev-parse --short HEAD)"
