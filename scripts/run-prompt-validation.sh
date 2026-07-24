#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${LAB_ENV_LOADED:-0}" != "1" ]]; then
  set -a
  source .env.lab
  set +a
fi

cooldown="${PROMPT_VALIDATION_COOLDOWN_SECONDS:-60}"
if [[ ! -f results/load-10-concurrent.jsonl ]]; then
  echo "Run the 10-concurrent experiment before prompt validation." >&2
  exit 2
fi
if [[ -f results/workflows.jsonl ]]; then
  timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir -p results/archive
  mv results/workflows.jsonl "results/archive/workflows.jsonl.$timestamp"
fi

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

echo "Cooling down Bedrock quota for ${cooldown}s before paired validation."
sleep "$cooldown"

journeys=(
  straight_through
  duplicate_invoice
  missing_po
  approval_required
  scheduled_date
)
for i in $(seq 0 19); do
  seed=$((20000 + i))
  journey="${journeys[$((i % 5))]}"
  if ((i % 2 == 0)); then
    variant=baseline
  else
    variant=optimized
  fi
  response="$(
    curl -fsS --max-time 120 \
      -X POST http://127.0.0.1:8080/workflow \
      -H 'content-type: application/json' \
      -d "{\"journey\":\"$journey\",\"promptVariant\":\"$variant\",\"seed\":$seed}"
  )"
  printf '%02d %-18s %-9s %s\n' \
    "$((i + 1))" "$journey" "$variant" \
    "$(jq -r '"status=\(.status) correct=\(.correct) durationMs=\(.durationMs|floor) input=\(.inputTokens) output=\(.outputTokens)"' <<<"$response")"
done

mv results/workflows.jsonl results/prompt-validation.jsonl
curl -fsS http://127.0.0.1:8080/cost > results/post-validation-cost.json
echo "Prompt validation complete: results/prompt-validation.jsonl"
