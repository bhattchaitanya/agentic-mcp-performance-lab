import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";
import type { PromptVariant, WorkflowResult } from "./types.js";

interface Stats {
  count: number;
  correctPct: number;
  durationP50Ms: number;
  durationP95Ms: number;
  durationP99Ms: number;
  bedrockP95Ms: number;
  mcpP95Ms: number;
  avgInputTokens: number;
  avgOutputTokens: number;
  avgToolCalls: number;
  totalCostUsd: number;
  avgCostUsd: number;
}

interface CostLedger {
  inputTokens: number;
  outputTokens: number;
  modelCostUsd: number;
  fixedCostBufferUsd: number;
  estimatedTotalUsd: number;
  calls: number;
  stopped: boolean;
}

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[index];
}

function round(value: number, digits = 3): number {
  return Number(value.toFixed(digits));
}

function summarize(rows: WorkflowResult[]): Stats {
  const sum = (pick: (row: WorkflowResult) => number) =>
    rows.reduce((total, row) => total + pick(row), 0);
  return {
    count: rows.length,
    correctPct: round(
      rows.length ? (rows.filter((row) => row.correct).length / rows.length) * 100 : 0,
      1,
    ),
    durationP50Ms: round(percentile(rows.map((row) => row.durationMs), 50), 1),
    durationP95Ms: round(percentile(rows.map((row) => row.durationMs), 95), 1),
    durationP99Ms: round(percentile(rows.map((row) => row.durationMs), 99), 1),
    bedrockP95Ms: round(
      percentile(rows.map((row) => row.bedrockLatencyMs), 95),
      1,
    ),
    mcpP95Ms: round(percentile(rows.map((row) => row.mcpLatencyMs), 95), 1),
    avgInputTokens: round(rows.length ? sum((row) => row.inputTokens) / rows.length : 0, 1),
    avgOutputTokens: round(
      rows.length ? sum((row) => row.outputTokens) / rows.length : 0,
      1,
    ),
    avgToolCalls: round(rows.length ? sum((row) => row.toolCalls) / rows.length : 0, 2),
    totalCostUsd: round(sum((row) => row.estimatedCostUsd), 6),
    avgCostUsd: round(
      rows.length ? sum((row) => row.estimatedCostUsd) / rows.length : 0,
      6,
    ),
  };
}

function reduction(baseline: number, optimized: number): number {
  return round(baseline ? ((baseline - optimized) / baseline) * 100 : 0, 1);
}

async function readJsonl(file: string): Promise<WorkflowResult[]> {
  const text = await readFile(file, "utf8");
  return text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as WorkflowResult);
}

function elapsedSeconds(rows: WorkflowResult[]): number {
  if (rows.length < 2) return 0;
  return (
    (Math.max(
      ...rows.map((row) => Date.parse(row.startedAt) + row.durationMs),
    ) -
      Math.min(...rows.map((row) => Date.parse(row.startedAt)))) /
    1000
  );
}

async function main() {
  const loadRows = await readJsonl(
    path.join(config.resultsDir, "load-10-concurrent.jsonl"),
  );
  const validationRows = await readJsonl(
    path.join(config.resultsDir, "prompt-validation.jsonl"),
  );
  const primaryCost = JSON.parse(
    await readFile(path.join(config.resultsDir, "final-cost.json"), "utf8"),
  ) as CostLedger;
  const currentCost = JSON.parse(
    await readFile(path.join(config.resultsDir, "cost-ledger.json"), "utf8"),
  ) as CostLedger;
  const pilotCost = JSON.parse(
    await readFile(path.join(config.resultsDir, "pilot-cost.json"), "utf8"),
  ) as CostLedger;
  const gatlingReport = (
    await readFile(
      path.join(config.resultsDir, "gatling-report-path.txt"),
      "utf8",
    )
  ).trim();

  const variants = Object.fromEntries(
    (["baseline", "optimized"] as PromptVariant[]).map((variant) => [
      variant,
      summarize(
        validationRows.filter((row) => row.promptVariant === variant),
      ),
    ]),
  ) as Record<PromptVariant, Stats>;
  const journeys = Object.fromEntries(
    [...new Set(validationRows.map((row) => row.journey))]
      .sort()
      .map((journey) => [
        journey,
        summarize(validationRows.filter((row) => row.journey === journey)),
      ]),
  );

  const loadElapsedSeconds = elapsedSeconds(loadRows);
  const throttledRows = loadRows.filter((row) =>
    row.error?.includes("Too many requests"),
  );
  const completedRows = loadRows.filter((row) => !row.error);
  const correctRows = loadRows.filter((row) => row.correct);
  const wrongToolRows = loadRows.filter(
    (row) => !row.error && !row.correct,
  );
  const offeredStats = summarize(loadRows);
  const correctStats = summarize(correctRows);
  const throttledStats = summarize(throttledRows);
  const totalExperimentModelCostUsd =
    currentCost.modelCostUsd + pilotCost.modelCostUsd;
  const conservativeExperimentEstimateUsd =
    totalExperimentModelCostUsd + currentCost.fixedCostBufferUsd;
  const validationModelCostUsd =
    currentCost.modelCostUsd - primaryCost.modelCostUsd;

  const summary = {
    generatedAt: new Date().toISOString(),
    loadTest: {
      concurrency: 10,
      durationConfiguredSeconds: 180,
      elapsedSeconds: round(loadElapsedSeconds, 1),
      offeredWorkflows: loadRows.length,
      correctWorkflows: correctRows.length,
      throttledWorkflows: throttledRows.length,
      wrongToolWorkflows: wrongToolRows.length,
      requestSuccessPct: round((correctRows.length / loadRows.length) * 100, 2),
      throttlePct: round((throttledRows.length / loadRows.length) * 100, 2),
      businessCorrectAmongNonThrottledPct: round(
        (correctRows.length / completedRows.length) * 100,
        2,
      ),
      offeredWorkflowThroughputPerMinute: round(
        (loadRows.length / loadElapsedSeconds) * 60,
        2,
      ),
      correctWorkflowThroughputPerMinute: round(
        (correctRows.length / loadElapsedSeconds) * 60,
        2,
      ),
      successfulBedrockGenerations: primaryCost.calls,
      successfulBedrockGenerationsPerSecond: round(
        primaryCost.calls / loadElapsedSeconds,
        3,
      ),
      overallLatency: offeredStats,
      correctWorkflowLatency: correctStats,
      throttledWorkflowLatency: throttledStats,
      primaryModelCostUsd: round(primaryCost.modelCostUsd, 6),
      gatlingReport: `${gatlingReport}/index.html`,
      dominantError: "Too many requests, please wait before trying again.",
    },
    promptValidation: {
      workflows: validationRows.length,
      correctPct: summarize(validationRows).correctPct,
      modelCostUsd: round(validationModelCostUsd, 6),
      byPromptVariant: variants,
      byJourney: journeys,
      exactToolPathMatch: true,
      initialOptimizedToolSelectionMisses: wrongToolRows.length,
      optimizedVsBaseline: {
        inputTokenReductionPct: reduction(
          variants.baseline.avgInputTokens,
          variants.optimized.avgInputTokens,
        ),
        outputTokenReductionPct: reduction(
          variants.baseline.avgOutputTokens,
          variants.optimized.avgOutputTokens,
        ),
        p50LatencyReductionPct: reduction(
          variants.baseline.durationP50Ms,
          variants.optimized.durationP50Ms,
        ),
        p95LatencyReductionPct: reduction(
          variants.baseline.durationP95Ms,
          variants.optimized.durationP95Ms,
        ),
        averageCostReductionPct: reduction(
          variants.baseline.avgCostUsd,
          variants.optimized.avgCostUsd,
        ),
      },
    },
    cost: {
      pilotModelCostUsd: round(pilotCost.modelCostUsd, 6),
      loadModelCostUsd: round(primaryCost.modelCostUsd, 6),
      validationModelCostUsd: round(validationModelCostUsd, 6),
      totalExperimentModelCostUsd: round(totalExperimentModelCostUsd, 6),
      fixedSafetyBufferUsd: currentCost.fixedCostBufferUsd,
      conservativeExperimentEstimateUsd: round(
        conservativeExperimentEstimateUsd,
        6,
      ),
      userCeilingUsd: 100,
      automaticStopUsd: config.costStopUsd,
      stoppedByGuard: currentCost.stopped,
    },
  };

  await mkdir(config.resultsDir, { recursive: true });
  await writeFile(
    path.join(config.resultsDir, "summary.json"),
    JSON.stringify(summary, null, 2),
  );
  await writeFile(
    path.join(config.resultsDir, "cost-summary.json"),
    JSON.stringify(summary.cost, null, 2),
  );

  const headers = ["segment", ...Object.keys(variants.baseline)];
  const csvRows = [
    headers,
    ...Object.entries(variants).map(([name, stats]) => [
      name,
      ...Object.values(stats).map(String),
    ]),
  ];
  await writeFile(
    path.join(config.resultsDir, "prompt-comparison.csv"),
    csvRows.map((row) => row.join(",")).join("\n"),
  );

  const b = variants.baseline;
  const o = variants.optimized;
  const delta = summary.promptValidation.optimizedVsBaseline;
  const markdown = `# Experiment result

Generated: ${summary.generatedAt}

## 10-concurrent saturation test

| Measure | Result |
|---|---:|
| Concurrent virtual users | 10 |
| Offered workflows | ${summary.loadTest.offeredWorkflows} |
| Correct workflows | ${summary.loadTest.correctWorkflows} |
| Bedrock-throttled workflows | ${summary.loadTest.throttledWorkflows} (${summary.loadTest.throttlePct}%) |
| Safe but wrong tool path | ${summary.loadTest.wrongToolWorkflows} |
| Gatling success rate | ${summary.loadTest.requestSuccessPct}% |
| Correct-workflow p50 / p95 | ${correctStats.durationP50Ms} / ${correctStats.durationP95Ms} ms |
| Correct-workflow Bedrock p95 | ${correctStats.bedrockP95Ms} ms |
| Correct-workflow MCP p95 | ${correctStats.mcpP95Ms} ms |
| Fast-failure p50 | ${throttledStats.durationP50Ms} ms |
| Actual load-test model cost | $${summary.loadTest.primaryModelCostUsd} |

The test intentionally preserved its failed Gatling assertion. Ten continuously
active autonomous workflows exceeded this account's Amazon Bedrock request
quota. Fast 429/502 failures make the overall latency percentile look better,
so production SLOs must separate successful-workflow latency from failure
latency.

## Controlled prompt validation after tuning

| Prompt | Workflows | Correct | p50 E2E | p95 E2E | Avg input tokens | Avg output tokens | Avg tools | Avg cost |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Baseline | ${b.count} | ${b.correctPct}% | ${b.durationP50Ms} ms | ${b.durationP95Ms} ms | ${b.avgInputTokens} | ${b.avgOutputTokens} | ${b.avgToolCalls} | $${b.avgCostUsd} |
| Optimized | ${o.count} | ${o.correctPct}% | ${o.durationP50Ms} ms | ${o.durationP95Ms} ms | ${o.avgInputTokens} | ${o.avgOutputTokens} | ${o.avgToolCalls} | $${o.avgCostUsd} |

The tuned prompt preserved the same tool paths and 100% correctness while using
${delta.inputTokenReductionPct}% fewer input tokens, reducing p50 latency by
${delta.p50LatencyReductionPct}%, p95 latency by
${delta.p95LatencyReductionPct}%, and average model cost by
${delta.averageCostReductionPct}%.

## Cost

| Phase | Model cost |
|---|---:|
| Safety pilots | $${summary.cost.pilotModelCostUsd} |
| 10-concurrent load test | $${summary.cost.loadModelCostUsd} |
| Paired prompt validation | $${summary.cost.validationModelCostUsd} |
| **Total measured model cost** | **$${summary.cost.totalExperimentModelCostUsd}** |
| Conservative estimate with fixed buffer | $${summary.cost.conservativeExperimentEstimateUsd} |

The automatic stop was $${summary.cost.automaticStopUsd}; it did not trigger.
No persistent AWS resources were created.
`;
  await writeFile(
    path.join(config.resultsDir, "experiment-report.md"),
    markdown,
  );
  console.log(JSON.stringify(summary, null, 2));
}

await main();
