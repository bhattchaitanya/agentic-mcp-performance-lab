import "dotenv/config";
import type { ModelProvider } from "./types.js";

function numberEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name] ?? fallback);
  if (!Number.isFinite(parsed)) throw new Error(`${name} must be numeric`);
  return parsed;
}

const providerValue = process.env.MODEL_PROVIDER || "moonshot";
if (!["claude", "moonshot", "openai"].includes(providerValue)) {
  throw new Error(
    "MODEL_PROVIDER must be one of: claude, moonshot, openai",
  );
}
const provider = providerValue as ModelProvider;
const modelEndpoint: "bedrock-runtime" | "bedrock-mantle" =
  provider === "claude" ? "bedrock-runtime" : "bedrock-mantle";

const defaults = {
  claude: {
    modelId: "global.anthropic.claude-sonnet-4-6",
    inputUsdPerMillion: 2,
    outputUsdPerMillion: 10,
    rpmLimit: 48,
  },
  moonshot: {
    modelId: "moonshotai.kimi-k2.5",
    inputUsdPerMillion: 0.6,
    outputUsdPerMillion: 3,
    rpmLimit: 0,
  },
  openai: {
    modelId: "openai.gpt-5.6-terra",
    inputUsdPerMillion: 2.75,
    outputUsdPerMillion: 16.5,
    rpmLimit: 0,
  },
}[provider];

export const config = {
  awsProfile: process.env.AWS_PROFILE || "default",
  awsRegion: process.env.AWS_REGION || "us-west-2",
  provider,
  modelEndpoint,
  modelId: process.env.BEDROCK_MODEL_ID || defaults.modelId,
  inputUsdPerMillion: numberEnv(
    "BEDROCK_INPUT_USD_PER_MILLION",
    defaults.inputUsdPerMillion,
  ),
  outputUsdPerMillion: numberEnv(
    "BEDROCK_OUTPUT_USD_PER_MILLION",
    defaults.outputUsdPerMillion,
  ),
  modelRpmLimit: numberEnv(
    "MODEL_RPM_LIMIT",
    defaults.rpmLimit,
  ),
  maxOutputTokens: numberEnv(
    "MODEL_MAX_OUTPUT_TOKENS",
    provider === "moonshot" ? 256 : 700,
  ),
  openAiReasoningEffort:
    process.env.OPENAI_REASONING_EFFORT || "low",
  costStopUsd: numberEnv("EXPERIMENT_COST_STOP_USD", 80),
  fixedBufferUsd: numberEnv("EXPERIMENT_COST_FIXED_BUFFER_USD", 2),
  agentPort: numberEnv("AGENT_PORT", 8080),
  mcpPort: numberEnv("MCP_PORT", 4310),
  mcpUrl: process.env.MCP_URL || "http://127.0.0.1:4310/mcp",
  resultsDir: process.env.RESULTS_DIR || "./results",
  langfuseEnabled: Boolean(
    process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY,
  ),
};
