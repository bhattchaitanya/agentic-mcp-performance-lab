# How to performance-test and tune an autonomous agent before production

## Start with the workload, then follow the critical path

![Ten colored agent journeys moving through a bright Bedrock, MCP, tracing, and observability performance lab](assets/hero/bedrock-mcp-agent-lab-hero-light-v2.webp)

An agent performance program should not begin with an isolated model
benchmark. It should begin with the production workflow the agent will replace.
How many instances of that workflow overlap today? Which branches are common?
Where do humans wait? When do arrivals peak? Those observations become the
baseline for the automated system.

Automation changes that workload. Agents remove human pacing, complete more
work per hour, retry failed calls, invoke the model several times per workflow,
and sometimes fan out to tools or subagents. Peak concurrency can therefore be
higher than the manual process even when the underlying business volume is
unchanged. Apply explicit adoption, burst, retry, and growth headroom instead
of copying today's average.

![Three-stage workload-sizing method from manual overlap through automation buffer to ten concurrent autonomous workflows](assets/figures/12-workload-sizing.png)

For a real migration, derive the first term from ticket, ERP, audit, or workflow
logs. Retain the mix of straight-through, exception, approval, and early-exit
paths. Remove human dwell only when calculating machine demand; keep it as a
separate user-experience measure.

> **peak agent workflows = observed peak overlap × automation uplift × burst headroom**

Then convert workflow concurrency into demand on each dependency:

> **LLM requests/second = workflow completions/second × model turns/workflow**

> **tool requests/second = workflow completions/second × tool calls/workflow**

> **tokens/second = LLM requests/second × tokens/model turn**

This article uses **10 concurrent workflow executions** as its explicit
case-study design peak. It is an assumption for the lab—not a claim about a
specific company's production traffic. The important part is that the load
generator holds ten complete, independently progressing journeys active rather
than sending ten synchronized model calls.

---

## Case study: ten concurrent vendor-payment agents

**One synthetic small-business workflow. Ten concurrent agents. Five MCP
tools. Three observability planes.**

The active experiment used Moonshot AI Kimi K2.5 on Amazon Bedrock Mantle—not
Amazon Nova. Local Gatling held ten independently paced workflows active for
30 seconds. Every vendor, invoice, approval, and payment was synthetic.

| Result | Value |
|---|---:|
| Correct workflows | **33 / 33** |
| Model calls | **91** |
| HTTP failures / throttles | **0 / 0** |
| Workflow p50 / p95 | **6.72 s / 29.22 s** |
| Main-run model cost | **$0.087493** |
| Auto-stop threshold | **$80** |

![AWS-native architecture with official service icons and thin directional arrows from local Gatling through LangGraph, MCP, Bedrock, IAM, CloudWatch, Langfuse, Jaeger, and OpenTelemetry](assets/figures/15-aws-native-architecture.png)

The agent is a TypeScript
[LangGraph StateGraph](https://docs.langchain.com/oss/javascript/langgraph/overview).
The Kimi adapter signs Bedrock Mantle Chat Completions requests with AWS
Signature V4. Gatling runs locally, while Langfuse and Jaeger receive the same
OpenTelemetry trace context.

![Five labeled MCP tools with composite preflight fan-out and nested audit arrows](assets/figures/02-five-tools.png)

The MCP server exposes exactly five public tools. `payment_preflight` calls
vendor, invoice, cash, and policy components concurrently. `schedule_payment`
calls a nested audit component. Business gates remain deterministic even when
the model chooses the next tool.

![Ten independent randomized virtual-user timelines with early exits and approval dwell](assets/figures/03-independent-users.png)

Ten concurrent users do not start and stop together. Randomized pauses and five
different journeys distribute them across model turns, early exits, approval
dwell, and scheduling. This avoids the artificial synchronized march that can
hide an autonomous fleet's steady-state load.

### Gatling executes and verifies the complete workflow

![Annotated Gatling report showing 33 of 33 workflows, zero failures, workflow throughput, p50, p95, and passing assertions](assets/screenshots/gatling-01-final-report.png)

This is a closed workload: Gatling keeps ten workflows resident during the
30-second injection window, starts a replacement when one completes, and then
allows the final workflows to drain. The report ended at 57 seconds because a
slow workflow was still active after injection stopped. That drain is expected;
it is not a loss of steady-state concurrency during the load window.

![Annotated Gatling concurrency and workflow-start charts showing ten active users, randomized arrivals, and the natural drain](assets/screenshots/gatling-02-concurrency-throughput.png)

The workflow request is intentionally coarse-grained. One HTTP request can
contain two to four model turns, one to three public MCP calls, nested tool
fan-out, and approval dwell. The distribution of workflow paths—not merely the
HTTP arrival rate—determines demand on Bedrock and MCP.

![Legible Gatling JavaScript snippet with arrows to unique state, randomized pacing, closed concurrency, and business correctness assertions](assets/screenshots/gatling-03-script.png)

The complete runnable simulation is
[vendorPayment.gatling.js](https://github.com/bhattchaitanya/agentic-mcp-performance-lab/blob/main/gatling/src/vendorPayment.gatling.js).
It assigns every replacement virtual user a new seed, balances five journey
types and two prompt variants, adds a randomized 1–3 second pause, holds
`constantConcurrentUsers(10)`, and fails the run if either transport or
business correctness regresses.

---

## Decompose latency before you optimize

![Large labeled comparison showing that LLM spans account for 97.5 percent and MCP spans for 2.3 percent of workflow time](assets/figures/08-latency-attribution.png)

An end-to-end agent graph crosses the model endpoint, the agent runtime, an API
gateway or service mesh, the MCP transport, public tools, and downstream
components. A single workflow duration cannot reveal which layer deserves
attention. The first task is attribution.

The exact Langfuse Metrics API query for the main run returned these generation
quantiles:

| Generation latency | Value |
|---|---:|
| p50 | **2.079 s** |
| p90 | **5.455 s** |
| p95 | **13.400 s** |
| p99 | **25.877 s** |

The slowest public MCP operation was the intentionally delayed approval step:
**519 ms p95**. Preflight was **79 ms p95** and scheduling was **117 ms p95**.
The first investigation should therefore target model turns, prompt size, and
provider-side tail behavior—not MCP implementation.

### Quantiles tell us where to investigate—not why the request was slow

The workflow p50 describes the typical journey. The p95 represents the
slow-user cohort that defines a tail-latency SLO. Component p95 values must not
be added together: those samples may come from different workflows, and nested
or parallel spans may overlap.

Instead, identify workflow traces near the end-to-end p95, retain their model,
prompt, journey, and tool-path tags, and open the same trace in the
observation-level and distributed views.

![Four-stage drill-down from workflow p50 and p95 through Langfuse observations and Jaeger spans to a controlled optimization](assets/figures/13-quantile-drilldown.png)

This is the repeatable performance loop:

**aggregate workflow quantile → select the slow cohort → compare Langfuse
generation and tool observations → follow the Jaeger critical path → identify
the responsible model turn, network hop, or tool → rerun the same workload**

---

## CloudWatch, Langfuse, and tracing have different jobs

![CloudWatch, Langfuse, and Jaeger shown as a three-stage performance investigation with labeled responsibilities](assets/figures/09-three-plane-debugging.png)

### 1. CloudWatch: did AWS receive and reject the load?

![Light annotated CloudWatch dashboard with arrows identifying completed inferences, zero HTTP 429 errors, billable tokens, and token-tail quantiles](assets/screenshots/cloudwatch-kimi-annotated.png)

For the test window, `AWS/BedrockMantle` reported:

- **90 completed inferences**
- **0 client errors, including HTTP 429**
- **91.6K input tokens and 10.4K output tokens**
- input tokens/request: **1.07K p50, 1.51K p90, 1.62K p99**
- output tokens/request: **110 p50, 177 p90, 254 p99**

CloudWatch is the provider-side truth for throughput, tokens, and errors.
Bedrock Mantle does not currently publish latency or time-to-first-token, so it
cannot by itself separate LLM wait from the rest of the workflow.

CloudWatch counted 90 completed inferences while Langfuse recorded 91
generation spans. That **1.1% reconciliation gap** is itself a production
signal: alert on telemetry disagreement and correlate request IDs rather than
assuming every plane is perfectly lossless.

### 2. Langfuse: which model, prompt, journey, or turn owns the tail?

![Light annotated Langfuse overview with enlarged panels for trace volume, model cost and tokens, and quality plus latency-share scores](assets/screenshots/langfuse-overview-annotated.png)

The lab published 99 trace-level performance scores:

- `workflow_correctness`: **1.00 average; 33/33**
- `llm_latency_share`: **97.50% average**
- `mcp_latency_share`: **2.28% average**

Every trace is tagged with model, endpoint, prompt variant, journey, workflow
ID, user ID, session ID, and version. Each generation records model turn,
message count, reserved output tokens, input/output ratio, stop reason, and an
end-to-end output-tokens-per-second approximation.

The practical Langfuse drill-down has four parts.

#### Pick the session near the workflow tail

![Zoomed Langfuse session picker with an opaque redaction and arrows to cohort filters, 27-second duration, tokens, cost, and trace count](assets/screenshots/langfuse-01-select-session.png)

Filter first by environment, model, prompt, and journey. Then select a session
near the workflow p95. This preserves the workflow context that is lost when
one simply opens the slowest generation across a mixed cohort.

#### Compare model time, MCP time, tokens, cost, and correctness

![Zoomed Langfuse session output with arrows separating 25.72 seconds of Bedrock time from 0.611 seconds of MCP time and confirming the exact tool path](assets/screenshots/langfuse-02-debug-session.png)

The selected session took **26.42 seconds**. Bedrock accounted for **25.72
seconds (97.3%)**; all MCP spans accounted for **0.611 seconds (2.3%)**. The
expected and selected paths both read `payment_preflight →
request_or_check_approval → schedule_payment`, and correctness remained true.
That is enough evidence to move the investigation toward model-tail behavior
without guessing.

#### Open the trace tree and find the responsible turn

![Zoomed Langfuse observation tree with arrows to short generations, composite MCP preflight, approval and scheduling, and the 20.37-second final model turn](assets/screenshots/langfuse-03-trace-tree.png)

The tree shows three short generations, a 70 ms composite preflight, a 240 ms
approval, an 80 ms schedule, and a **20.37-second final generation**. That final
turn emitted only 109 tokens, so output length does not explain the wait.

#### Expand the graph to understand MCP parent and child calls

![Publication-scale Langfuse expanded graph showing model turns, public MCP calls, four-way preflight fan-out, nested audit, and the final critical-path generation](assets/screenshots/langfuse-04-mcp-graph.png)

The expanded graph makes two performance rules visible. First, the four
preflight children execute concurrently, so parent wall time follows the
slowest child rather than the sum. Second, nested calls must keep their parent
trace context; otherwise MCP latency appears to vanish from the workflow.

The browser dashboard is useful for exploration. The Metrics API is used for
the exact, reproducible time-window values in this article. This self-hosted
deployment is Langfuse 3.224.0, so the lab uses Metrics API v1. A future
Langfuse v4 upgrade should move the saved analysis to the observation-centric
Metrics API v2 and use the wide observation table rather than trace-level
latency.

### 3. Jaeger: which dependency is on the critical path?

![Light annotated Jaeger waterfall with arrows separating fast model turns, all MCP spans, and the 20.37-second root-cause generation](assets/screenshots/jaeger-critical-path-annotated.png)

Langfuse already provides traceability for the agent, generations, and tools.
Distributed tracing complements it when calls cross runtime boundaries:
model-to-agent, agent-to-MCP, API gateway or service mesh, MCP-to-tool, and
tool-to-downstream service. Propagating one W3C `traceparent` through every hop
separates network, routing, queue, policy, and component execution time.

The selected approval journey crosses two services and contains 18 spans.
Jaeger makes the order and parent/child relationships obvious: three short
model turns, preflight, approval, scheduling, and one very long final model
turn.

![Annotated timeline showing the final Kimi turn consuming 20.37 seconds of a 26.42-second workflow](assets/figures/10-slow-turn-anatomy.png)

This trace is the most useful anomaly in the run. An earlier turn emitted 122
tokens in 2.01 seconds. The final turn emitted only 109 tokens but took 20.37
seconds. Output length and MCP time do not explain the delay. The evidence
points to a model-side tail or capacity event.

The calculated tokens/second value is end-to-end generation throughput, not
true decoder speed. Measuring true time-to-first-token and decode OTPS requires
streaming timestamps; Mantle's CloudWatch metrics do not expose them today.

![Light annotated Langfuse trace with arrows linking the workflow observation tree, toolchain, and final-generation bottleneck to LLM metadata](assets/screenshots/langfuse-trace-annotated.png)

---

## Prompt tuning is a performance control

![Large bar comparison showing baseline generation p95 of 14.88 seconds and optimized p95 of 7.61 seconds](assets/figures/06-latency-comparison.png)

Prompt tuning comes after attribution. If MCP or gateway latency dominates,
shortening a prompt will not fix the critical path. Here the LLM accounted for
97.5% of measured workflow time, so reducing token demand was a relevant,
testable intervention.

Both prompts preserved **100% business correctness** and the same MCP schemas.
The optimized prompt used explicit, compact tool-selection rules and removed
repeated prose.

| Langfuse generation aggregate | Baseline | Optimized | Change |
|---|---:|---:|---:|
| Count | 47 | 44 | — |
| Average latency | 3.991 s | 2.980 s | **−25.3%** |
| p50 | 2.322 s | 1.841 s | **−20.7%** |
| p90 | 8.143 s | 4.377 s | **−46.2%** |
| p95 | 14.882 s | 7.609 s | **−48.9%** |

![Large bar comparison showing baseline and optimized per-workflow input-token use](assets/figures/07-token-comparison.png)

At the workflow level, the optimized prompt reduced average input tokens from
3,542.7 to 2,042.5, average duration from 11.24 to 8.42 seconds, and average
model cost from $0.003219 to $0.002048. Tool paths and correctness were
unchanged.

The safe optimization loop is:

**freeze the workflow and model → verify correctness and exact tool path →
compare tokens and latency by prompt tag → promote only a non-regressing
prompt version**

---

## Carry the workload model into production

Ten workflows are ten independent state machines, not ten requests. A short
duplicate-invoice journey may finish after two model turns while an approval
journey remains resident through several model/tool exchanges. When one
workflow ends, a closed load model starts another, preserving the designed
concurrency without synchronizing their paths.

Capacity planning must therefore retain the full distribution of turns, tool
calls, tokens, retries, and dwell times. Add headroom for retry amplification,
scheduled bursts, subagent fan-out, and p95/p99 behavior. If any shared
dependency has a lower safe concurrency, admission control and a visible queue
should protect it.

After launch, replace assumptions with observed production values. Feed real
arrival rates, peak overlap, branch mix, turns/workflow, retry rate, and token
distributions back into the same Gatling simulation. The performance lab then
becomes an outer-loop development tool: every prompt, tool schema, model, and
gateway change is tested against a workload that increasingly resembles
production.

![Large four-column field guide to workflow, generation, MCP, and capacity telemetry](assets/figures/11-performance-signals.png)

---

## Cost control and cleanup

![Labeled cost guardrail showing the eighty-dollar automatic stop and twenty-dollar margin](assets/figures/05-cost-guardrail.png)

The durable ledger checks spend before and after each model call and refuses
new workflows at **$80**, leaving a $20 margin below the user's $100 ceiling.
The main 10-concurrent Kimi run cost **$0.087493**. The Langfuse Kimi view for
the captured hour, including pilots and the annotated trace, shows
**$0.137708**.

Gatling, the agent API, MCP server, Langfuse, Jaeger, and their data stores ran
locally. The temporary CloudWatch dashboard was exported as evidence and then
deleted. Local services were stopped after the evidence was captured.

---

## What each plane is for

![Side-by-side labeled comparison of Jaeger distributed tracing and Langfuse LLM observability](assets/figures/04-tracing-vs-langfuse.png)

| Plane | Use it to answer |
|---|---|
| CloudWatch | Did the provider receive, reject, or bill the load? |
| Langfuse | Which prompt, model turn, token shape, or quality score owns the regression? |
| Jaeger | Which service, network hop, or nested tool is on the critical path? |
| Gatling | Does the whole randomized workflow meet correctness, throughput, and latency assertions under concurrency? |

The worry-free production gate is not one green p95. It is the intersection of
business correctness, exact tool behavior, model quantiles, MCP quantiles,
provider health, telemetry reconciliation, and cost per correct outcome.

### Source notes

- [Langfuse Metrics API](https://langfuse.com/docs/metrics/features/metrics-api)
- [Langfuse custom dashboards](https://langfuse.com/docs/metrics/features/custom-dashboards)
- [Langfuse Scores API](https://langfuse.com/docs/api-and-data-platform/features/scores-api)
- [Amazon Bedrock Mantle metrics](https://docs.aws.amazon.com/bedrock/latest/userguide/monitoring-mantle-metrics.html)
- [Amazon Bedrock Runtime metrics](https://docs.aws.amazon.com/bedrock/latest/userguide/monitoring-runtime-metrics.html)
- [Bedrock model invocation logging](https://docs.aws.amazon.com/bedrock/latest/userguide/model-invocation-logging.html)
- [Kimi K2.5 model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-moonshot-ai-kimi-k2-5.html)
- [Mantle Chat Completions](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-chat-completions-mantle.html)
- [Official AWS Architecture Icons](https://aws.amazon.com/architecture/icons/)
- [Complete public lab](https://github.com/bhattchaitanya/agentic-mcp-performance-lab)
- [Gatling workflow simulation](https://github.com/bhattchaitanya/agentic-mcp-performance-lab/blob/main/gatling/src/vendorPayment.gatling.js)
- [Five MCP tools and nested spans](https://github.com/bhattchaitanya/agentic-mcp-performance-lab/blob/main/src/mcp-tools.ts)
- [Langfuse and OpenTelemetry instrumentation](https://github.com/bhattchaitanya/agentic-mcp-performance-lab/blob/main/src/instrumentation.ts)
- [Bedrock model adapters](https://github.com/bhattchaitanya/agentic-mcp-performance-lab/blob/main/src/model-provider.ts)
- [Redacted measured results](https://github.com/bhattchaitanya/agentic-mcp-performance-lab/blob/main/docs/MEASURED_RESULTS.md)
