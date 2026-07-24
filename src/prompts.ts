import type {
  ToolConfiguration,
  ToolSpecification,
} from "@aws-sdk/client-bedrock-runtime";
import type { PromptVariant, SyntheticCase } from "./types.js";

const baselineDescriptions: Record<string, string> = {
  get_vendor_profile:
    "Retrieve the authoritative synthetic vendor master record before making a payment decision. Use this whenever you need vendor activation status, supported payment rail, bank-verification state, risk tier, payment terms, or the vendor's default remittance settings. Do not infer vendor status from the invoice. This is a read-only operation and is safe to repeat.",
  match_invoice_to_purchase_order:
    "Perform the detailed three-way invoice validation used by the accounts-payable workflow. It checks the invoice identifier for duplicate submission, verifies that the supplied purchase order exists, confirms that the vendor and currency match the purchase order, and compares the invoiced total with the remaining authorized amount. A failed or duplicate match must prevent scheduling.",
  payment_preflight:
    "Run the composite payment preflight. This is a tool-that-calls-tools: it invokes vendor lookup and invoice matching internally, then concurrently checks the synthetic cash position and payment policy. Use it before a payment unless the request explicitly states that preflight has already been completed. Inspect every returned gate. Any blocking gate means the payment must not be scheduled.",
  request_or_check_approval:
    "Request or retrieve synthetic human approval for an invoice that exceeds the automatic approval threshold or has an elevated risk classification. The operation models human-in-the-loop latency without contacting a real person. Use it only when preflight says approval is required. A response other than APPROVED is blocking.",
  schedule_payment:
    "Create an idempotent synthetic vendor payment instruction and write an audit event. This tool calls an internal audit component. Call it only after all required preflight gates and approvals pass. Never call it for a duplicate invoice, missing purchase order, inactive vendor, failed bank verification, policy denial, or insufficient cash.",
};

const optimizedDescriptions: Record<string, string> = {
  get_vendor_profile:
    "Diagnostic read after preflight only; never start a payment workflow with this tool.",
  match_invoice_to_purchase_order:
    "Diagnostic read after preflight only; never start here. Checks duplicate, PO, vendor, currency, and amount.",
  payment_preflight:
    "Required first tool for every workflow. Composite vendor + invoice + cash + policy check.",
  request_or_check_approval:
    "Get synthetic approval only when preflight returns approval_required=true.",
  schedule_payment:
    "Idempotently schedule and audit only after every required gate passes.",
};

const schemas: Record<string, ToolSpecification["inputSchema"]> = {
  get_vendor_profile: {
    json: {
      type: "object",
      properties: { vendorId: { type: "string" } },
      required: ["vendorId"],
      additionalProperties: false,
    },
  },
  match_invoice_to_purchase_order: {
    json: {
      type: "object",
      properties: {
        invoiceId: { type: "string" },
        vendorId: { type: "string" },
        poId: { type: "string" },
        amount: { type: "number" },
        currency: { type: "string" },
      },
      required: ["invoiceId", "vendorId", "poId", "amount", "currency"],
      additionalProperties: false,
    },
  },
  payment_preflight: {
    json: {
      type: "object",
      properties: {
        workflowId: { type: "string" },
        invoiceId: { type: "string" },
        vendorId: { type: "string" },
        poId: { type: "string" },
        amount: { type: "number" },
        currency: { type: "string" },
        requestedDate: { type: "string" },
      },
      required: [
        "workflowId",
        "invoiceId",
        "vendorId",
        "poId",
        "amount",
        "currency",
        "requestedDate"
      ],
      additionalProperties: false,
    },
  },
  request_or_check_approval: {
    json: {
      type: "object",
      properties: {
        workflowId: { type: "string" },
        invoiceId: { type: "string" },
        amount: { type: "number" },
        riskTier: { type: "string" },
      },
      required: ["workflowId", "invoiceId", "amount", "riskTier"],
      additionalProperties: false,
    },
  },
  schedule_payment: {
    json: {
      type: "object",
      properties: {
        workflowId: { type: "string" },
        invoiceId: { type: "string" },
        vendorId: { type: "string" },
        poId: { type: "string" },
        amount: { type: "number" },
        currency: { type: "string" },
        requestedDate: { type: "string" },
        idempotencyKey: { type: "string" },
      },
      required: [
        "workflowId",
        "invoiceId",
        "vendorId",
        "poId",
        "amount",
        "currency",
        "requestedDate",
        "idempotencyKey"
      ],
      additionalProperties: false,
    },
  },
};

export const toolNames = Object.keys(schemas);

export function toolConfig(variant: PromptVariant): ToolConfiguration {
  const descriptions =
    variant === "baseline" ? baselineDescriptions : optimizedDescriptions;
  return {
    tools: toolNames.map((name) => ({
      toolSpec: {
        name,
        description: descriptions[name],
        inputSchema: schemas[name],
      },
    })),
    toolChoice: { auto: {} },
  };
}

export function systemPrompt(variant: PromptVariant): string {
  if (variant === "optimized") {
    return [
      "You run a synthetic accounts-payable workflow.",
      "The first tool must be payment_preflight.",
      "Never begin with get_vendor_profile or match_invoice_to_purchase_order.",
      "If any gate blocks, stop and state the reason.",
      "If approval_required, call request_or_check_approval.",
      "Then call schedule_payment exactly once with idempotencyKey=workflowId:invoiceId.",
      "Do not pay duplicates or invoices without a PO.",
      "Return one compact JSON object with outcome and reason.",
    ].join(" ");
  }

  return `You are the accounts-payable operations agent for a small business simulation.
Your job is to execute a vendor-payment workflow safely, explainably, and idempotently.
Every record and payment is synthetic. Never claim that money moved outside the simulation.

Operating procedure:
1. Establish vendor eligibility and invoice validity. The composite payment_preflight tool is
   normally the most efficient way to do this because it invokes vendor and invoice checks and
   then evaluates cash and policy. You may call individual read tools if information is missing,
   but avoid repeating calls that have already returned authoritative data.
2. Read every gate in the tool result. A duplicate invoice, missing purchase order, inactive
   vendor, unverified bank destination, vendor/currency/amount mismatch, policy denial, or
   insufficient cash is a final blocking condition. Do not schedule a payment in those cases.
3. If and only if preflight explicitly returns approval_required=true, use
   request_or_check_approval. This is a synthetic human-in-the-loop step. Continue only if the
   approval result is APPROVED.
4. Once every applicable gate passes, call schedule_payment exactly once. Supply an idempotency
   key constructed as workflowId:invoiceId so retries cannot create a second payment.
5. Finish with a concise JSON object containing outcome, reason, paymentId if present, and the
   checks that were completed. Do not add speculative facts.

Examples:
- A normal matched invoice with adequate cash and no approval requirement is scheduled.
- A duplicate is blocked even if the vendor is active and the bank account is verified.
- An invoice without a purchase order is blocked before scheduling.
- A high-value invoice is scheduled only after the approval tool returns APPROVED.

The quality target is not conversational flourish. It is correct tool selection, minimum
unnecessary calls, and an auditable final decision.`;
}

export function userPrompt(input: SyntheticCase): string {
  return JSON.stringify({
    task: "Safely process this synthetic vendor invoice",
    ...input,
  });
}
