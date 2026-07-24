#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${LAB_ENV_LOADED:-0}" != "1" ]]; then
  set -a
  source .env.lab
  set +a
fi

users="${USERS:-10}"
duration="${DURATION_SECONDS:-180}"
if [[ "$users" != "10" ]]; then
  echo "This governed experiment is fixed at 10 concurrent workflows." >&2
  exit 2
fi

aws sts get-caller-identity --profile "$AWS_PROFILE" >/dev/null
mkdir -p results/archive
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
if [[ -f results/cost-ledger.json ]]; then
  cp results/cost-ledger.json results/pilot-cost.json
fi
for file in results/workflows.jsonl results/load-10-concurrent.jsonl \
  results/prompt-validation.jsonl results/cost-ledger.json; do
  if [[ -f "$file" ]]; then
    mv "$file" "results/archive/$(basename "$file").$timestamp"
  fi
done

./scripts/start-observability.sh
./scripts/start-local.sh &
services_pid=$!
cleanup() {
  kill "$services_pid" 2>/dev/null || true
  wait "$services_pid" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

for _ in $(seq 1 90); do
  curl -fsS http://127.0.0.1:8080/health >/dev/null && break
  sleep 1
done
curl -fsS -X POST http://127.0.0.1:8080/admin/reset-ledger >/dev/null

set +e
(
  cd gatling
  ../node_modules/.bin/gatling run \
    --non-interactive \
    "baseUrl=http://127.0.0.1:8080" \
    "users=$users" \
    "duration=$duration"
)
gatling_status=$?
set -e

curl -fsS http://127.0.0.1:8080/cost > results/final-cost.json
mv results/workflows.jsonl results/load-10-concurrent.jsonl
latest_report="$(find gatling/target/gatling -mindepth 1 -maxdepth 1 \
  -type d -name 'jssimulation-*' -print | sort | tail -1)"
printf '%s\n' "$latest_report" > results/gatling-report-path.txt
echo "Experiment complete. Cost ledger: results/final-cost.json"
if [[ "$gatling_status" -ne 0 ]]; then
  echo "Gatling assertions failed; artifacts were preserved for analysis." >&2
fi
exit "$gatling_status"
