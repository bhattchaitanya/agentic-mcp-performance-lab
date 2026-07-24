import "./instrumentation.js";
import { context, propagation, ROOT_CONTEXT } from "@opentelemetry/api";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { z } from "zod";
import { config } from "./config.js";
import { executeTool } from "./mcp-tools.js";

const commonInvoice = {
  invoiceId: z.string(),
  vendorId: z.string(),
  poId: z.string().optional(),
  amount: z.number(),
  currency: z.string(),
};

function createServer(): McpServer {
  const server = new McpServer({
    name: "synthetic-vendor-payment-tools",
    version: "1.0.0",
  });

  server.registerTool(
    "get_vendor_profile",
    {
      description: "Read a synthetic vendor profile.",
      inputSchema: { vendorId: z.string() },
    },
    async (input) => toolResult(await executeTool("get_vendor_profile", input)),
  );
  server.registerTool(
    "match_invoice_to_purchase_order",
    {
      description: "Validate a synthetic invoice and PO.",
      inputSchema: commonInvoice,
    },
    async (input) =>
      toolResult(await executeTool("match_invoice_to_purchase_order", input)),
  );
  server.registerTool(
    "payment_preflight",
    {
      description:
        "Composite preflight that calls vendor, invoice, cash, and policy components.",
      inputSchema: {
        workflowId: z.string(),
        ...commonInvoice,
        requestedDate: z.string(),
      },
    },
    async (input) => toolResult(await executeTool("payment_preflight", input)),
  );
  server.registerTool(
    "request_or_check_approval",
    {
      description: "Simulate a human approval check.",
      inputSchema: {
        workflowId: z.string(),
        invoiceId: z.string(),
        amount: z.number(),
        riskTier: z.string(),
      },
    },
    async (input) =>
      toolResult(await executeTool("request_or_check_approval", input)),
  );
  server.registerTool(
    "schedule_payment",
    {
      description: "Idempotently schedule and audit a synthetic payment.",
      inputSchema: {
        workflowId: z.string(),
        ...commonInvoice,
        requestedDate: z.string(),
        idempotencyKey: z.string(),
      },
    },
    async (input) => toolResult(await executeTool("schedule_payment", input)),
  );
  return server;
}

function toolResult(value: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent: value,
  };
}

const app = createMcpExpressApp();
app.get("/health", (_req, res) =>
  res.json({ status: "ok", tools: 5, synthetic: true }),
);
app.post("/mcp", async (req, res) => {
  const parent = propagation.extract(ROOT_CONTEXT, req.headers);
  await context.with(parent, async () => {
    const server = createServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: String(error) },
          id: null,
        });
      }
    } finally {
      await transport.close();
      await server.close();
    }
  });
});
for (const method of ["get", "delete"] as const) {
  app[method]("/mcp", (_req, res) => res.status(405).end());
}

app.listen(config.mcpPort, "127.0.0.1", () => {
  console.log(`MCP server: http://127.0.0.1:${config.mcpPort}/mcp`);
});
