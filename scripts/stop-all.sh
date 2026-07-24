#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

pkill -f "tsx src/(api|mcp-server)\\.ts" 2>/dev/null || true
docker compose --env-file .env.lab -f docker-compose.observability.yml down
echo "Agent, MCP, Jaeger, Langfuse, Postgres, ClickHouse, Redis, and MinIO are stopped."
echo "No persistent AWS resources were created; Bedrock inference is pay-per-token."
