# Kimi × Claude × OpenAI × MCP Agent Performance Lab

This is an executable, cost-governed lab for measuring a Bedrock-powered
LangGraph agent that uses five MCP tools to process entirely synthetic
small-business vendor payments.

![AWS-native architecture](assets/figures/15-aws-native-architecture.png)

## Active model plan

Amazon Nova remains removed from the active configuration. The live fallback
for this experiment is:

- `moonshotai.kimi-k2.5` through Bedrock Mantle and Chat Completions;
- `global.anthropic.claude-sonnet-4-6` through Bedrock Runtime and Converse;
- `openai.gpt-5.6-terra` through Bedrock Mantle and the Responses API.

Kimi K2.5 passed live text and tool-use preflight in `us-west-2`. Its Bedrock
Runtime quotas are 1,000 requests/minute and 100,000,000 tokens/minute. The
active lab uses the AWS-recommended Mantle endpoint, where Kimi currently has
no published per-account RPM or TPM quota; transient internal capacity limits
remain possible and are measured by the load test. Claude Sonnet 5 and GPT-5.6
Terra remain behind account-access gates. The public repository deliberately
excludes account-specific model-access responses and request IDs.

The 10-concurrent, 30-second Mantle test completed 33/33 workflows correctly
with no throttles or HTTP failures. Gatling measured 6.72-second p50,
29.22-second p95, and 0.57 workflows/second. The optimized prompt reduced
average input tokens 42.3%, mean workflow time 25.1%, and average model cost
36.4% with unchanged correctness and tool paths. The model cost was $0.087493,
or $2.087493 including the ledger's fixed safety buffer.

The model layer is provider-neutral: the adapters normalize text, function
calls, function outputs, usage, latency, request IDs, and errors into the same
LangGraph state and Langfuse generation schema. Kimi uses Bedrock Mantle Chat
Completions, Claude uses Bedrock Runtime Converse, and OpenAI uses Bedrock
Mantle Responses.

## What is real and what is synthetic

- Real: Amazon Bedrock model inference through AWS SDK for JavaScript v3,
  MCP Streamable HTTP, LangGraph orchestration, OpenTelemetry propagation,
  Jaeger, Langfuse, and Gatling Community.
- Synthetic: every vendor, invoice, approval, PO, cash balance, audit event,
  and payment instruction. `schedule_payment` writes only to process memory.
- Local: agent API, MCP server, Gatling, Jaeger, Langfuse, Postgres,
  ClickHouse, Redis, and MinIO.
- AWS: only on-demand Bedrock inference. The lab provisions no EC2, ECS,
  AgentCore, database, or managed Bedrock Agent resource.

The direct Bedrock + LangGraph design is intentional: it exposes every model
call and MCP boundary to the same trace and lets the experiment swap prompt
variants without redeploying a managed agent.

## Archived measured result

The earlier Nova-based baseline is retained only as historical evidence; Nova
is no longer an active or selectable default. That 180-second closed-model run
attempted 572 workflows with exactly 10 active
virtual users. Amazon Bedrock throttled 537 (93.88%); 31 completed correctly and
four made a safe decision through the wrong tool path. Gatling therefore failed
its success-rate assertion. Correct-workflow p50/p95 latency was 5.31/7.24
seconds; mixed latency is misleading because throttles fail quickly.

After tightening the concise prompt and allowing quota cooldown, a balanced
20-case validation completed 20/20 correctly. Both variants used exactly the
same MCP tool paths. Compared with baseline, the optimized prompt used 27.2%
fewer input tokens, cut p50 latency 22.8%, cut p95 latency 23.5%, and reduced
average model cost 25.8%.

Total measured model cost across safety pilots, saturation, and validation was
**$0.503426**. The conservative ledger plus fixed $2 buffer was **$2.503426**.

See [the illustrated blog](BLOG.md) and
[the redacted measured results](docs/MEASURED_RESULTS.md).

## Five MCP tools

![Five tools](assets/figures/02-five-tools.png)

1. `get_vendor_profile`
2. `match_invoice_to_purchase_order`
3. `payment_preflight` — calls vendor, invoice, cash, and policy components
   concurrently
4. `request_or_check_approval`
5. `schedule_payment` — calls an internal audit component

The MCP server independently enforces passed preflight and approval state.
Prompt mistakes are observable, but cannot bypass the synthetic payment gates.

## Cost contract

The user ceiling is **$100**. The durable ledger rejects a new Bedrock request
at **$80 estimated total**, leaving a $20 safety margin for pricing changes,
rounding, or billing delay. The ledger starts with a conservative $2 fixed
buffer even though the observability stack is local.

The active Kimi K2.5 default uses current US on-demand pricing of $0.60/M input
tokens and $3/M output tokens. The optional Claude configuration uses $2/M input
tokens and $10/M output tokens; the Bedrock-hosted OpenAI comparison uses
$2.75/M input tokens and $16.50/M output tokens. A run with 10 concurrent
workflows is normally model-token cost, not infrastructure cost. The actual
total depends on workflow duration, model calls per workflow, and prompt size:

`cost/hour = completed workflows/hour × [(input tokens × input price + output tokens × output price) / 1,000,000]`

The experiment report calculates the observed completion rate and model-call
amplification instead of assuming that 10 agents means exactly 10 requests per
second.

![Cost guard](assets/figures/05-cost-guardrail.png)

## Run

Prerequisites: Node 24+, npm 11+, Docker Desktop, AWS CLI v2, and an AWS SSO
profile with `bedrock:InvokeModel`.

```bash
npm install
npm test
cp .env.example .env
aws sso login --profile your-aws-sso-profile
./scripts/run-experiment.sh
PROMPT_VALIDATION_COOLDOWN_SECONDS=60 ./scripts/run-prompt-validation.sh
npm run report
npm run render
npm run blog
./scripts/capture-evidence.sh
```

The governed runner fixes concurrency at 10. Override only duration:

```bash
DURATION_SECONDS=600 ./scripts/run-experiment.sh
```

Local UIs:

- Jaeger: <http://127.0.0.1:16686>
- Langfuse: <http://127.0.0.1:3100>

The Docker Compose initializer reads local credentials from `.env.lab`. Never
commit that file or paste its values into screenshots.

Shut everything down after evidence capture:

```bash
./scripts/stop-all.sh
```

## Load model

Gatling uses `constantConcurrentUsers(10)`, a closed workload. Each replacement
virtual user gets a unique seed. Consecutive seeds balance the two prompt
variants across all five journeys, while a randomized pause and different
branch lengths keep users out of lockstep.

![Independent users](assets/figures/03-independent-users.png)

The important capacity variables are:

- workflow concurrency;
- workflow completions per second;
- model calls per workflow;
- input and output tokens per model call;
- Bedrock latency distribution and throttling rate;
- MCP fan-out latency and approval dwell time.

Approximate model request rate:

`LLM RPS = workflow completions/second × average model calls/workflow`

Token throughput:

`input tokens/second = LLM RPS × average input tokens/model call`

## Distributed tracing versus Langfuse

![Tracing comparison](assets/figures/04-tracing-vs-langfuse.png)

Jaeger answers where wall time went across the agent, HTTP, MCP, and nested
components. Langfuse answers why an LLM run behaved that way by attaching the
prompt variant, model generation, token usage, estimated cost, selected tools,
and correctness evaluation. Both consume OpenTelemetry spans; only Langfuse
adds the LLM-specific data model used for prompt iteration.

## Prompt experiment

Both variants expose the same five tool names and schemas.

- Baseline: long operating procedure, examples, and verbose tool descriptions.
- Optimized: compact decision rule and concise descriptions.

The comparison is valid only if business correctness remains equivalent. The
report therefore measures token reduction, latency, cost, required-tool
coverage, unsafe scheduling, and end-state correctness together.

The primary load file is `results/load-10-concurrent.jsonl`. The quota-isolated
paired comparison is `results/prompt-validation.jsonl`; keeping them separate
prevents fast throttle failures from distorting prompt latency and token
statistics.

## Source map

- `src/bedrock-agent.ts` — provider-neutral LangGraph agent loop
- `src/model-provider.ts` — Converse, Chat Completions, and Responses adapters
- `src/rate-limiter.ts` — observable model-call admission control
- `src/mcp-server.ts` — MCP Streamable HTTP endpoint
- `src/mcp-tools.ts` — five tools and nested traced components
- `src/cost-ledger.ts` — durable $80 automatic stop
- `gatling/src/vendorPayment.gatling.js` — randomized 10-user load
- `docker-compose.observability.yml` — local Jaeger and Langfuse v3 stack
- `src/report.ts` — statistical comparison and load forecast
- `src/render-figures.ts` — labeled blog figures
- `scripts/run-prompt-validation.sh` — balanced 20-case paired validation
- `src/render-deep-dive.ts` — redacted Langfuse, Gatling, and AWS-native visuals
- `docs/PRIVACY.md` — public-artifact sanitization contract

The operating pattern is SDK/CLI-first execution, local Gatling, evidence
capture before teardown, explicit cost accounting, and a repeatable cleanup
script.

## Article and runnable source

- [Published Medium article](https://medium.com/@bhatt.chaitanya/how-to-performance-test-and-tune-an-autonomous-agent-before-production-a5323583cdc0)
- [Gatling workflow simulation](gatling/src/vendorPayment.gatling.js)
- [MCP tools and nested components](src/mcp-tools.ts)
- [OpenTelemetry and Langfuse processors](src/instrumentation.ts)
- [Bedrock provider adapters](src/model-provider.ts)

The AWS diagram uses the
[official AWS Architecture Icons](https://aws.amazon.com/architecture/icons/).
