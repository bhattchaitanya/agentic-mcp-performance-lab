import { context, propagation } from "@opentelemetry/api";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { config } from "./config.js";

export async function callMcpTool(
  name: string,
  input: Record<string, unknown>,
): Promise<{ output: Record<string, unknown>; latencyMs: number }> {
  const headers: Record<string, string> = {};
  propagation.inject(context.active(), headers);
  const client = new Client({ name: "bedrock-payment-agent", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(config.mcpUrl), {
    requestInit: { headers },
  });
  const started = performance.now();
  try {
    await client.connect(transport);
    const result = await client.callTool({ name, arguments: input });
    const text = Array.isArray(result.content)
      ? result.content.find((part) => part.type === "text")?.text
      : undefined;
    if (!text) throw new Error(`MCP tool ${name} returned no JSON text`);
    return {
      output: JSON.parse(text) as Record<string, unknown>,
      latencyMs: performance.now() - started,
    };
  } finally {
    await transport.close();
  }
}
