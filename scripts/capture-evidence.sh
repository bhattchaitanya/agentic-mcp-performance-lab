#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
set -a
source .env.lab
set +a
mkdir -p results/evidence

aws sts get-caller-identity --profile "$AWS_PROFILE" > results/evidence/aws-identity.json
aws bedrock list-foundation-models \
  --profile "$AWS_PROFILE" \
  --region "$AWS_REGION" \
  --by-provider amazon > results/evidence/amazon-foundation-models.json
curl -fsS http://127.0.0.1:8080/cost > results/evidence/cost.json
curl -fsS http://127.0.0.1:16686/api/services > results/evidence/jaeger-services.json
curl -fsS 'http://127.0.0.1:16686/api/traces?service=vendor-payment-agent&limit=20' \
  > results/evidence/jaeger-agent-traces.json
curl -fsS 'http://127.0.0.1:16686/api/traces?service=vendor-payment-mcp&limit=20' \
  > results/evidence/jaeger-mcp-traces.json
curl -fsS \
  -u "$LANGFUSE_PUBLIC_KEY:$LANGFUSE_SECRET_KEY" \
  'http://127.0.0.1:3100/api/public/traces?limit=100' \
  > results/evidence/langfuse-traces.json
docker compose --env-file .env.lab -f docker-compose.observability.yml ps --format json \
  > results/evidence/local-services.json
{
  node --version
  npm --version
  aws --version
  docker --version
  ./node_modules/.bin/gatling --version 2>/dev/null || true
} > results/evidence/software-versions.txt

echo "Evidence captured under results/evidence."
