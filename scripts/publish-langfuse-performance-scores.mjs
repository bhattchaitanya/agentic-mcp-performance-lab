#!/usr/bin/env node

import { createHash } from "node:crypto";

const baseUrl = process.env.LANGFUSE_BASE_URL ?? "http://127.0.0.1:3100";
const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
const secretKey = process.env.LANGFUSE_SECRET_KEY;
const from = process.env.LANGFUSE_SCORE_FROM ?? "2026-07-23T16:06:00Z";
const to = process.env.LANGFUSE_SCORE_TO ?? "2026-07-23T16:08:00Z";

if (!publicKey || !secretKey) {
  throw new Error("LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are required");
}

const auth = `Basic ${Buffer.from(`${publicKey}:${secretKey}`).toString("base64")}`;
const headers = { Authorization: auth, "Content-Type": "application/json" };

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { ...headers, ...options.headers },
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${await response.text()}`);
  }
  return response.json();
}

async function loadTraces() {
  const traces = [];
  for (let page = 1; ; page += 1) {
    const result = await request(`/api/public/traces?limit=100&page=${page}`);
    traces.push(...result.data);
    if (page >= result.meta.totalPages) break;
  }
  return traces.filter((trace) => {
    const timestamp = Date.parse(trace.timestamp);
    return (
      trace.name === "vendor-payment-agent" &&
      timestamp >= Date.parse(from) &&
      timestamp < Date.parse(to) &&
      trace.output?.modelId === "moonshotai.kimi-k2.5" &&
      trace.output?.modelEndpoint === "bedrock-mantle"
    );
  });
}

function stableScoreId(traceId, name) {
  return createHash("sha256")
    .update(`kimi-perf:${traceId}:${name}`)
    .digest("hex")
    .slice(0, 32);
}

async function upsertScore(traceId, name, value, comment) {
  return request("/api/public/scores", {
    method: "POST",
    body: JSON.stringify({
      id: stableScoreId(traceId, name),
      traceId,
      name,
      value,
      dataType: "NUMERIC",
      source: "API",
      environment: "lab",
      comment,
      metadata: { source: "synthetic-performance-analysis" },
    }),
  });
}

const traces = await loadTraces();
let written = 0;

for (const trace of traces) {
  const result = trace.output;
  const duration = Math.max(Number(result.durationMs) || 0, 1);
  const scores = [
    [
      "workflow_correctness",
      result.correct ? 1 : 0,
      "Synthetic business outcome and required MCP path matched the oracle.",
    ],
    [
      "llm_latency_share",
      Math.min(1, (Number(result.bedrockLatencyMs) || 0) / duration),
      "Fraction of end-to-end workflow time attributed to model calls.",
    ],
    [
      "mcp_latency_share",
      Math.min(1, (Number(result.mcpLatencyMs) || 0) / duration),
      "Fraction of end-to-end workflow time attributed to MCP calls.",
    ],
  ];
  for (const [name, value, comment] of scores) {
    await upsertScore(trace.id, name, value, comment);
    written += 1;
  }
}

console.log(
  JSON.stringify(
    {
      tracesMatched: traces.length,
      scoresWritten: written,
      from,
      to,
    },
    null,
    2,
  ),
);
