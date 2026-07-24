#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${LAB_ENV_LOADED:-0}" != "1" ]]; then
  set -a
  source .env.lab
  set +a
fi
mkdir -p results

OTEL_SERVICE_NAME=vendor-payment-mcp npm run dev:mcp >results/mcp.log 2>&1 &
mcp_pid=$!
OTEL_SERVICE_NAME=vendor-payment-agent npm run dev:api >results/agent.log 2>&1 &
agent_pid=$!

cleanup() {
  kill "$mcp_pid" "$agent_pid" 2>/dev/null || true
  wait "$mcp_pid" "$agent_pid" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:${MCP_PORT}/health" >/dev/null &&
     curl -fsS "http://127.0.0.1:${AGENT_PORT}/health" >/dev/null; then
    echo "MCP and agent API are ready."
    wait
    exit 0
  fi
  sleep 1
done

echo "Local services failed to start." >&2
tail -50 results/mcp.log results/agent.log >&2
exit 1
