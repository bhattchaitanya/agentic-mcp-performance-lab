import type { ContentBlock, Message } from "@aws-sdk/client-bedrock-runtime";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import {
  propagateAttributes,
  startActiveObservation,
} from "@langfuse/tracing";
import { config } from "./config.js";
import { CostLedger } from "./cost-ledger.js";
import { evaluate } from "./evaluator.js";
import { callMcpTool } from "./mcp-client.js";
import { invokeModel } from "./model-provider.js";
import { userPrompt } from "./prompts.js";
import { StartRateLimiter } from "./rate-limiter.js";
import { syntheticCase } from "./synthetic.js";
import type {
  AgentState,
  PromptVariant,
  WorkflowRequest,
  WorkflowResult,
} from "./types.js";

const ledger = new CostLedger();
await ledger.load();
const limiter = new StartRateLimiter(config.modelRpmLimit);

const State = Annotation.Root({
  messages: Annotation<Message[]>({
    reducer: (left, right) => left.concat(right),
    default: () => [],
  }),
  steps: Annotation<number>({
    reducer: (left, right) => left + right,
    default: () => 0,
  }),
  toolCalls: Annotation<AgentState["toolCalls"]>({
    reducer: (left, right) => left.concat(right),
    default: () => [],
  }),
  toolResults: Annotation<AgentState["toolResults"]>({
    reducer: (left, right) => left.concat(right),
    default: () => [],
  }),
  inputTokens: Annotation<number>({
    reducer: (left, right) => left + right,
    default: () => 0,
  }),
  outputTokens: Annotation<number>({
    reducer: (left, right) => left + right,
    default: () => 0,
  }),
  bedrockLatencyMs: Annotation<number>({
    reducer: (left, right) => left + right,
    default: () => 0,
  }),
  modelQueueMs: Annotation<number>({
    reducer: (left, right) => left + right,
    default: () => 0,
  }),
  estimatedCostUsd: Annotation<number>({
    reducer: (left, right) => left + right,
    default: () => 0,
  }),
  finalContent: Annotation<ContentBlock[]>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  promptVariant: Annotation<PromptVariant>,
});

type GraphState = typeof State.State;

function toolUses(message: Message | undefined) {
  return (message?.content ?? [])
    .map((block) => block.toolUse)
    .filter((value): value is NonNullable<typeof value> => Boolean(value));
}

async function modelNode(state: GraphState): Promise<Partial<GraphState>> {
  if (!ledger.canStartCall()) {
    throw new Error(
      `Cost guard stopped new calls at $${ledger.snapshot().estimatedTotalUsd.toFixed(4)}`,
    );
  }
  return startActiveObservation(
    "bedrock.converse",
    async (generation) => {
      generation.update({
        model: config.modelId,
        input: state.messages,
        modelParameters:
          config.provider === "openai"
            ? {
                maxTokens: config.maxOutputTokens,
                reasoningEffort: config.openAiReasoningEffort,
              }
            : { maxTokens: config.maxOutputTokens, temperature: 0 },
        metadata: {
          promptVariant: state.promptVariant,
          provider: config.provider,
          endpoint: config.modelEndpoint,
        },
      });
      const queueMs = await limiter.wait();
      const started = performance.now();
      const response = await invokeModel(
        state.messages,
        state.promptVariant,
      );
      const latencyMs = performance.now() - started;
      const message = response.message;
      const inputTokens = response.inputTokens;
      const outputTokens = response.outputTokens;
      const cost = await ledger.record(inputTokens, outputTokens);
      generation.update({
        output: message,
        usageDetails: {
          input: inputTokens,
          output: outputTokens,
          total: inputTokens + outputTokens,
        },
        costDetails: { total: cost },
        metadata: {
          latencyMs,
          queueMs,
          stopReason: response.stopReason,
          requestId: response.requestId,
          promptVariant: state.promptVariant,
          provider: config.provider,
          endpoint: config.modelEndpoint,
          modelTurn: state.steps + 1,
          messageCount: state.messages.length,
          maxOutputTokensReserved: config.maxOutputTokens,
          outputTokensPerSecond:
            latencyMs > 0 ? outputTokens / (latencyMs / 1000) : 0,
          inputToOutputTokenRatio:
            outputTokens > 0 ? inputTokens / outputTokens : inputTokens,
        },
      });
      return {
        messages: [message],
        steps: 1,
        inputTokens,
        outputTokens,
        bedrockLatencyMs: latencyMs,
        modelQueueMs: queueMs,
        estimatedCostUsd: cost,
        finalContent: toolUses(message).length ? [] : message.content ?? [],
      };
    },
    { asType: "generation" },
  );
}

async function toolsNode(state: GraphState): Promise<Partial<GraphState>> {
  const message = state.messages.at(-1);
  const calls = toolUses(message);
  const executed = await Promise.all(
    calls.map(async (call) => {
      if (!call.name || !call.toolUseId) {
        throw new Error("Bedrock returned an incomplete tool-use block");
      }
      const input = (call.input ?? {}) as Record<string, unknown>;
      const result = await callMcpTool(call.name, input);
      return {
        name: call.name,
        toolUseId: call.toolUseId,
        input,
        ...result,
      };
    }),
  );
  const toolContent: ContentBlock[] = executed.map(
    ({ toolUseId, output }) =>
      ({
        toolResult: {
          toolUseId,
          content: [{ json: output }],
          status: "success",
        },
      }) as ContentBlock,
  );
  return {
    messages: [{ role: "user", content: toolContent }],
    toolCalls: executed.map(({ name, input, latencyMs }) => ({
      name,
      input,
      latencyMs,
    })),
    toolResults: executed.map(({ name, output }) => ({
      name,
      output,
    })),
  };
}

const graph = new StateGraph(State)
  .addNode("model", modelNode)
  .addNode("tools", toolsNode)
  .addEdge(START, "model")
  .addConditionalEdges(
    "model",
    (state) => (toolUses(state.messages.at(-1)).length ? "tools" : END),
    ["tools", END],
  )
  .addEdge("tools", "model")
  .compile();

function finalText(content: ContentBlock[]): string {
  return content
    .map((block) => block.text ?? "")
    .filter(Boolean)
    .join("\n");
}

export async function runWorkflow(
  request: WorkflowRequest,
): Promise<WorkflowResult> {
  const input = syntheticCase(request.journey, request.seed);
  const startedAt = new Date().toISOString();
  const started = performance.now();
  return startActiveObservation(
    "vendor-payment-agent",
    async (agent) => {
      return propagateAttributes(
        {
          userId: `synthetic-vu-${request.virtualUser ?? "single"}`,
          sessionId: input.workflowId,
          traceName: "vendor-payment-agent",
          version: "kimi-mcp-lab-v2",
          tags: [
            `model:${config.modelId}`,
            `endpoint:${config.modelEndpoint}`,
            `prompt:${request.promptVariant}`,
            `journey:${request.journey}`,
          ],
          metadata: {
            journey: request.journey,
            promptVariant: request.promptVariant,
            modelId: config.modelId,
            endpoint: config.modelEndpoint,
            synthetic: "true",
          },
          asBaggage: true,
        },
        async () => {
          agent.update({
            input,
            metadata: {
              journey: request.journey,
              promptVariant: request.promptVariant,
              virtualUser: request.virtualUser,
              synthetic: true,
            },
          });
          try {
            const state = (await graph.invoke(
              {
                messages: [
                  { role: "user", content: [{ text: userPrompt(input) }] },
                ],
                promptVariant: request.promptVariant,
              },
              { recursionLimit: 16 },
            )) as AgentState;
            const answer = finalText(state.finalContent);
            const result = evaluate(
              {
                workflowId: input.workflowId,
                journey: request.journey,
                promptVariant: request.promptVariant,
                virtualUser: request.virtualUser,
                seed: request.seed,
                startedAt,
                durationMs: performance.now() - started,
                agentSteps: state.steps,
                inputTokens: state.inputTokens,
                outputTokens: state.outputTokens,
                estimatedCostUsd: state.estimatedCostUsd,
                bedrockLatencyMs: state.bedrockLatencyMs,
                modelQueueMs: state.modelQueueMs,
                mcpLatencyMs: state.toolCalls.reduce(
                  (sum, call) => sum + call.latencyMs,
                  0,
                ),
                provider: config.provider,
                modelId: config.modelId,
                modelEndpoint: config.modelEndpoint,
                answer,
              },
              state,
            );
            agent.update({
              output: result,
              metadata: {
                correct: result.correct,
                journey: request.journey,
                promptVariant: request.promptVariant,
                modelId: config.modelId,
                endpoint: config.modelEndpoint,
                llmLatencyShare:
                  result.durationMs > 0
                    ? result.bedrockLatencyMs / result.durationMs
                    : 0,
                mcpLatencyShare:
                  result.durationMs > 0
                    ? result.mcpLatencyMs / result.durationMs
                    : 0,
              },
            });
            return result;
          } catch (error) {
            const result: WorkflowResult = {
              workflowId: input.workflowId,
              journey: request.journey,
              promptVariant: request.promptVariant,
              virtualUser: request.virtualUser,
              seed: request.seed,
              startedAt,
              durationMs: performance.now() - started,
              status: "failed",
              correct: false,
              expectedTools: [],
              selectedTools: [],
              toolCalls: 0,
              agentSteps: 0,
              inputTokens: 0,
              outputTokens: 0,
              estimatedCostUsd: 0,
              bedrockLatencyMs: 0,
              modelQueueMs: 0,
              mcpLatencyMs: 0,
              provider: config.provider,
              modelId: config.modelId,
              modelEndpoint: config.modelEndpoint,
              answer: "",
              error: error instanceof Error ? error.message : String(error),
            };
            agent.update({
              output: result,
              level: "ERROR",
              statusMessage: result.error,
              metadata: {
                correct: false,
                journey: request.journey,
                promptVariant: request.promptVariant,
                modelId: config.modelId,
                endpoint: config.modelEndpoint,
              },
            });
            return result;
          }
        },
      );
    },
    { asType: "agent" },
  );
}

export function costSnapshot() {
  return ledger.snapshot();
}

export async function resetCostLedger() {
  await ledger.reset();
}
