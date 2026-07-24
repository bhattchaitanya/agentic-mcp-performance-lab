import type { ContentBlock, Message } from "@aws-sdk/client-bedrock-runtime";

export type PromptVariant = "baseline" | "optimized";
export type ModelProvider = "claude" | "moonshot" | "openai";
export type Journey =
  | "straight_through"
  | "duplicate_invoice"
  | "missing_po"
  | "approval_required"
  | "scheduled_date";

export interface WorkflowRequest {
  journey: Journey;
  promptVariant: PromptVariant;
  seed: number;
  virtualUser?: number;
}

export interface SyntheticCase {
  workflowId: string;
  vendorId: string;
  invoiceId: string;
  poId?: string;
  amount: number;
  currency: "USD";
  requestedDate: string;
  urgency: "standard" | "urgent";
}

export interface AgentState {
  messages: Message[];
  steps: number;
  toolCalls: Array<{ name: string; input: unknown; latencyMs: number }>;
  toolResults: Array<{ name: string; output: unknown }>;
  inputTokens: number;
  outputTokens: number;
  bedrockLatencyMs: number;
  modelQueueMs: number;
  estimatedCostUsd: number;
  finalContent: ContentBlock[];
}

export interface WorkflowResult {
  workflowId: string;
  journey: Journey;
  promptVariant: PromptVariant;
  virtualUser?: number;
  seed: number;
  startedAt: string;
  durationMs: number;
  status: "scheduled" | "blocked" | "failed";
  correct: boolean;
  expectedTools: string[];
  selectedTools: string[];
  toolCalls: number;
  agentSteps: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  bedrockLatencyMs: number;
  modelQueueMs: number;
  mcpLatencyMs: number;
  provider: ModelProvider;
  modelId: string;
  modelEndpoint: "bedrock-runtime" | "bedrock-mantle";
  answer: string;
  error?: string;
}
