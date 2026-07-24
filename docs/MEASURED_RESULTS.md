# Redacted measured results

These aggregates come from a real 10-concurrent workflow run against
`moonshotai.kimi-k2.5` on Amazon Bedrock Mantle in `us-west-2`. Every vendor,
invoice, approval, payment, and audit event was synthetic.

## End-to-end Gatling run

| Signal | Value |
|---|---:|
| Load model | 10 closed concurrent workflows |
| Injection duration | 30 seconds |
| Natural drain / report duration | 57 seconds |
| Completed workflows | 33 |
| Correct workflows | 33 |
| Failed workflows | 0 |
| Workflow throughput | 0.57/s |
| Workflow p50 | 6.723 s |
| Workflow p75 | 9.960 s |
| Workflow p95 | 29.220 s |
| Workflow p99 | 31.311 s |
| Workflow mean | 9.880 s |

Both Gatling assertions passed: successful workflows above 95%, and p95 below
45 seconds.

## Langfuse generation aggregates

| Generation latency | Value |
|---|---:|
| p50 | 2.079 s |
| p90 | 5.455 s |
| p95 | 13.400 s |
| p99 | 25.877 s |

The selected p95-near approval session took 26.42 seconds end-to-end. Model
calls accounted for 25.72 seconds (97.3%), while all MCP spans accounted for
0.611 seconds (2.3%). The final model turn took 20.37 seconds to emit 109
output tokens.

## Prompt comparison

Both prompt cohorts retained 100% business correctness and the same expected
and selected tool paths.

| Signal | Baseline | Optimized | Change |
|---|---:|---:|---:|
| Generation p50 | 2.322 s | 1.841 s | -20.7% |
| Generation p95 | 14.882 s | 7.609 s | -48.9% |
| Average workflow input tokens | 3,542.7 | 2,042.5 | -42.3% |
| Average workflow duration | 11.24 s | 8.42 s | -25.1% |
| Average workflow model cost | $0.003219 | $0.002048 | -36.4% |

## Cost

The final 10-concurrent run used $0.087493 of measured model inference. The
experiment ledger would stop new model calls at $80, leaving a $20 margin below
the $100 ceiling.

Raw JSONL, provider request IDs, account identity, local observability
credentials, session IDs, trace IDs, and unredacted screenshots are excluded
from this public repository.
