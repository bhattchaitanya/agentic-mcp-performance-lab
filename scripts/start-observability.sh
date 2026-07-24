#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

docker compose --env-file .env.lab -f docker-compose.observability.yml up -d

for _ in $(seq 1 90); do
  if curl -fsS http://127.0.0.1:16686/ >/dev/null &&
     curl -fsS http://127.0.0.1:3100/api/public/health >/dev/null; then
    echo "Jaeger and Langfuse are ready."
    exit 0
  fi
  sleep 2
done

docker compose --env-file .env.lab -f docker-compose.observability.yml ps
echo "Observability stack did not become ready." >&2
exit 1
