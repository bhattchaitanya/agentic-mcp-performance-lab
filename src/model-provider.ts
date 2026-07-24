import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
  type Message,
  type ToolConfiguration,
} from "@aws-sdk/client-bedrock-runtime";
import { fromIni } from "@aws-sdk/credential-providers";
import { Sha256 } from "@smithy/core/checksum";
import { SignatureV4 } from "@smithy/signature-v4";
import { config } from "./config.js";
import { systemPrompt, toolConfig } from "./prompts.js";
import type { PromptVariant } from "./types.js";

export interface ModelTurn {
  message: Message;
  inputTokens: number;
  outputTokens: number;
  stopReason?: string;
  requestId?: string;
}

const credentials = fromIni({ profile: config.awsProfile });
const runtime = new BedrockRuntimeClient({
  region: config.awsRegion,
  credentials,
});

const signer = new SignatureV4({
  credentials,
  region: config.awsRegion,
  service: "bedrock",
  sha256: Sha256,
});

function openAiTools(configuration: ToolConfiguration) {
  return (configuration.tools ?? []).flatMap((tool) => {
    if (!("toolSpec" in tool) || !tool.toolSpec) return [];
    return [
      {
        type: "function",
        name: tool.toolSpec.name,
        description: tool.toolSpec.description,
        parameters: tool.toolSpec.inputSchema?.json ?? {
          type: "object",
          properties: {},
        },
        strict: true,
      },
    ];
  });
}

function chatCompletionTools(configuration: ToolConfiguration) {
  return openAiTools(configuration).map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
      strict: tool.strict,
    },
  }));
}

function responseInput(messages: Message[]): unknown[] {
  const items: unknown[] = [];
  for (const message of messages) {
    const text = (message.content ?? [])
      .map((block) => block.text ?? "")
      .filter(Boolean)
      .join("\n");
    if (text) {
      items.push({ role: message.role, content: text });
    }
    for (const block of message.content ?? []) {
      if (block.toolUse?.toolUseId && block.toolUse.name) {
        items.push({
          type: "function_call",
          call_id: block.toolUse.toolUseId,
          name: block.toolUse.name,
          arguments: JSON.stringify(block.toolUse.input ?? {}),
        });
      }
      if (block.toolResult?.toolUseId) {
        const output = (block.toolResult.content ?? [])
          .map((content) =>
            content.json === undefined
              ? content.text ?? ""
              : JSON.stringify(content.json),
          )
          .filter(Boolean)
          .join("\n");
        items.push({
          type: "function_call_output",
          call_id: block.toolResult.toolUseId,
          output,
        });
      }
    }
  }
  return items;
}

function chatCompletionMessages(messages: Message[]) {
  const items: unknown[] = [];
  for (const message of messages) {
    const content = (message.content ?? [])
      .map((block) => block.text ?? "")
      .filter(Boolean)
      .join("\n");
    const toolCalls = (message.content ?? []).flatMap((block) =>
      block.toolUse?.toolUseId && block.toolUse.name
        ? [{
            id: block.toolUse.toolUseId,
            type: "function",
            function: {
              name: block.toolUse.name,
              arguments: JSON.stringify(block.toolUse.input ?? {}),
            },
          }]
        : [],
    );
    if (message.role === "assistant") {
      items.push({
        role: "assistant",
        content: content || null,
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      });
      continue;
    }
    const toolResults = (message.content ?? []).flatMap((block) => {
      if (!block.toolResult?.toolUseId) return [];
      const output = (block.toolResult.content ?? [])
        .map((item) =>
          item.json === undefined ? item.text ?? "" : JSON.stringify(item.json),
        )
        .filter(Boolean)
        .join("\n");
      return [{
        role: "tool",
        tool_call_id: block.toolResult.toolUseId,
        content: output,
      }];
    });
    items.push(...toolResults);
    if (content) items.push({ role: "user", content });
  }
  return items;
}

interface OpenAiUsage {
  input_tokens?: number;
  output_tokens?: number;
}

interface ChatCompletionResponse {
  id?: string;
  choices?: Array<{
    finish_reason?: string;
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        id?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
  error?: { message?: string };
}

interface OpenAiOutputItem {
  type?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
  content?: Array<{ type?: string; text?: string; refusal?: string }>;
}

interface OpenAiResponse {
  id?: string;
  status?: string;
  output?: OpenAiOutputItem[];
  output_text?: string;
  usage?: OpenAiUsage;
  error?: { message?: string };
}

function parseArguments(value: string | undefined): Record<string, unknown> {
  if (!value) return {};
  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch {
    throw new Error(`OpenAI returned invalid tool arguments: ${value}`);
  }
}

async function invokeOpenAi(
  messages: Message[],
  variant: PromptVariant,
): Promise<ModelTurn> {
  const hostname = `bedrock-mantle.${config.awsRegion}.api.aws`;
  const path = "/openai/v1/responses";
  const body = JSON.stringify({
    model: config.modelId,
    instructions: systemPrompt(variant),
    input: responseInput(messages),
    tools: openAiTools(toolConfig(variant)),
    tool_choice: "auto",
    max_output_tokens: config.maxOutputTokens,
    reasoning: { effort: config.openAiReasoningEffort },
    store: false,
  });
  const signed = await signer.sign({
    method: "POST",
    protocol: "https:",
    hostname,
    path,
    headers: {
      host: hostname,
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(body)),
    },
    body,
  });
  const response = await fetch(`https://${hostname}${path}`, {
    method: "POST",
    headers: signed.headers,
    body,
  });
  const payload = (await response.json()) as OpenAiResponse;
  if (!response.ok) {
    const detail = payload.error?.message || JSON.stringify(payload);
    throw new Error(`Bedrock Mantle ${response.status}: ${detail}`);
  }

  const content: ContentBlock[] = [];
  for (const item of payload.output ?? []) {
    if (item.type === "function_call" && item.call_id && item.name) {
      content.push({
        toolUse: {
          toolUseId: item.call_id,
          name: item.name,
          input: parseArguments(item.arguments) as never,
        },
      });
    }
    if (item.type === "message") {
      for (const part of item.content ?? []) {
        const text = part.text ?? part.refusal;
        if (text) content.push({ text });
      }
    }
  }
  if (!content.length && payload.output_text) {
    content.push({ text: payload.output_text });
  }
  if (!content.length) {
    throw new Error(`OpenAI returned no message content (${payload.status})`);
  }
  return {
    message: { role: "assistant", content },
    inputTokens: payload.usage?.input_tokens ?? 0,
    outputTokens: payload.usage?.output_tokens ?? 0,
    stopReason: content.some((block) => block.toolUse)
      ? "tool_use"
      : payload.status,
    requestId: payload.id,
  };
}

async function invokeMoonshot(
  messages: Message[],
  variant: PromptVariant,
): Promise<ModelTurn> {
  const hostname = `bedrock-mantle.${config.awsRegion}.api.aws`;
  const path = "/v1/chat/completions";
  const body = JSON.stringify({
    model: config.modelId,
    messages: [
      { role: "system", content: systemPrompt(variant) },
      ...chatCompletionMessages(messages),
    ],
    tools: chatCompletionTools(toolConfig(variant)),
    tool_choice: "auto",
    max_tokens: config.maxOutputTokens,
    temperature: 0,
  });
  const signed = await signer.sign({
    method: "POST",
    protocol: "https:",
    hostname,
    path,
    headers: {
      host: hostname,
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(body)),
    },
    body,
  });
  const response = await fetch(`https://${hostname}${path}`, {
    method: "POST",
    headers: signed.headers,
    body,
  });
  const payload = (await response.json()) as ChatCompletionResponse;
  if (!response.ok) {
    const detail = payload.error?.message || JSON.stringify(payload);
    throw new Error(`Bedrock Mantle ${response.status}: ${detail}`);
  }
  const choice = payload.choices?.[0];
  const content: ContentBlock[] = [];
  if (choice?.message?.content) {
    content.push({ text: choice.message.content });
  }
  for (const call of choice?.message?.tool_calls ?? []) {
    if (!call.id || !call.function?.name) continue;
    content.push({
      toolUse: {
        toolUseId: call.id,
        name: call.function.name,
        input: parseArguments(call.function.arguments) as never,
      },
    });
  }
  if (!content.length) {
    throw new Error("Bedrock Mantle returned no Kimi message content");
  }
  return {
    message: { role: "assistant", content },
    inputTokens: payload.usage?.prompt_tokens ?? 0,
    outputTokens: payload.usage?.completion_tokens ?? 0,
    stopReason: choice?.finish_reason,
    requestId: response.headers.get("x-request-id") ?? payload.id,
  };
}

async function invokeBedrockRuntime(
  messages: Message[],
  variant: PromptVariant,
): Promise<ModelTurn> {
  const response = await runtime.send(
    new ConverseCommand({
      modelId: config.modelId,
      system: [{ text: systemPrompt(variant) }],
      messages,
      toolConfig: toolConfig(variant),
      inferenceConfig: {
        maxTokens: config.maxOutputTokens,
        temperature: 0,
      },
    }),
  );
  const message = response.output?.message;
  if (!message) throw new Error("Bedrock Runtime returned no message");
  return {
    message,
    inputTokens: response.usage?.inputTokens ?? 0,
    outputTokens: response.usage?.outputTokens ?? 0,
    stopReason: response.stopReason,
    requestId: response.$metadata.requestId,
  };
}

export async function invokeModel(
  messages: Message[],
  variant: PromptVariant,
): Promise<ModelTurn> {
  if (config.provider === "openai") {
    return invokeOpenAi(messages, variant);
  }
  if (config.provider === "moonshot") {
    return invokeMoonshot(messages, variant);
  }
  return invokeBedrockRuntime(messages, variant);
}
