#!/usr/bin/env bash
# Pull the latest main from GitHub and rebuild QalamAI on the server: `bash /opt/qalamai/deploy/update.sh`
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only origin main
cd deploy
# keep the hashed files of the live build (and older ones from the last 14 days) in the new image,
# so pages opened before this deploy can still load their chunks
rm -rf prev-assets && mkdir -p prev-assets
if docker compose cp web:/usr/share/nginx/html/assets/. prev-assets/ >/dev/null 2>&1; then
  find prev-assets -type f -mtime +14 -delete
fi
docker compose up -d --build
# nginx resolves the api container's address once at start; a recreated api gets a new one
docker compose restart web >/dev/null
docker image prune -f >/dev/null
sleep 10
docker compose ps --format '{{.Name}} {{.Status}}'
# wherever this server publishes the web container (a compose override may move it)
web=$(docker compose port web 80)
curl -fsS -o /dev/null -w 'web: %{http_code}\n' "http://$web/"
curl -fsS -o /dev/null -w 'api: %{http_code}\n' "http://$web/api/v1/plans"
echo "deployed $(git rev-parse --short HEAD)"
