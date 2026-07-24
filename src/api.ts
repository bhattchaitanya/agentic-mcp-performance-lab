import "./instrumentation.js";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import express from "express";
import { z } from "zod";
import { config } from "./config.js";
import { costSnapshot, resetCostLedger, runWorkflow } from "./bedrock-agent.js";

const workflowSchema = z.object({
  journey: z.enum([
    "straight_through",
    "duplicate_invoice",
    "missing_po",
    "approval_required",
    "scheduled_date",
  ]),
  promptVariant: z.enum(["baseline", "optimized"]),
  seed: z.number().int().nonnegative(),
  virtualUser: z.number().int().positive().optional(),
});

await mkdir(config.resultsDir, { recursive: true });
const app = express();
app.use(express.json({ limit: "32kb" }));

app.get("/health", (_req, res) =>
  res.json({
    status: "ok",
    synthetic: true,
    provider: config.provider,
    modelId: config.modelId,
    modelEndpoint: config.modelEndpoint,
    modelRpmLimit: config.modelRpmLimit,
    cost: costSnapshot(),
  }),
);

app.get("/cost", (_req, res) =>
  res.json({
    ceilingUsd: 100,
    automaticStopUsd: config.costStopUsd,
    safetyMarginUsd: 100 - config.costStopUsd,
    ledger: costSnapshot(),
  }),
);

app.post("/admin/reset-ledger", async (_req, res) => {
  await resetCostLedger();
  res.json(costSnapshot());
});

app.post("/workflow", async (req, res) => {
  const parsed = workflowSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  if (costSnapshot().stopped) {
    res.status(429).json({
      error: "Experiment cost guard is active",
      cost: costSnapshot(),
    });
    return;
  }
  const result = await runWorkflow(parsed.data);
  await appendFile(
    path.join(config.resultsDir, "workflows.jsonl"),
    `${JSON.stringify(result)}\n`,
  );
  res.status(result.error ? 502 : 200).json(result);
});

app.listen(config.agentPort, "127.0.0.1", () => {
  console.log(`Agent API: http://127.0.0.1:${config.agentPort}`);
});
