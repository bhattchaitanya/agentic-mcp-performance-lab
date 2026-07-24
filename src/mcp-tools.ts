import { trace } from "@opentelemetry/api";
import { startActiveObservation } from "@langfuse/tracing";
import { syntheticDelay } from "./synthetic.js";

type Json = Record<string, unknown>;

const tracer = trace.getTracer("vendor-payment-mcp");
const scheduled = new Map<string, Json>();
const preflights = new Map<
  string,
  { passed: boolean; approvalRequired: boolean }
>();
const approvals = new Set<string>();

async function component<T>(
  name: string,
  input: Json,
  fn: () => Promise<T>,
): Promise<T> {
  return startActiveObservation(
    name,
    async (span) => {
      span.update({ input });
      const output = await tracer.startActiveSpan(`component.${name}`, async (otel) => {
        try {
          return await fn();
        } finally {
          otel.end();
        }
      });
      span.update({ output });
      return output;
    },
    { asType: "tool" },
  );
}

async function vendorProfile(vendorId: string): Promise<Json> {
  return component("get_vendor_profile.internal", { vendorId }, async () => {
    await syntheticDelay(vendorId, 18, 42);
    return {
      vendorId,
      active: true,
      bankVerified: true,
      paymentRail: "ACH",
      riskTier: Number(vendorId.replace(/\D/g, "")) % 11 === 0 ? "medium" : "low",
      terms: "NET_30",
    };
  });
}

async function invoiceMatch(input: Json): Promise<Json> {
  return component("match_invoice_to_purchase_order.internal", input, async () => {
    const invoiceId = String(input.invoiceId);
    await syntheticDelay(invoiceId, 24, 58);
    const duplicate = invoiceId.startsWith("DUP-");
    const poExists = !invoiceId.startsWith("NOPO-") && Boolean(input.poId);
    return {
      invoiceId,
      duplicate,
      poExists,
      vendorMatches: true,
      currencyMatches: input.currency === "USD",
      amountAuthorized: true,
      passed: !duplicate && poExists && input.currency === "USD",
    };
  });
}

async function cashPosition(workflowId: string, amount: number): Promise<Json> {
  return component("check_cash_position.internal", { workflowId, amount }, async () => {
    await syntheticDelay(workflowId, 12, 36);
    return { sufficient: true, availableUsd: 250_000 };
  });
}

async function policyCheck(invoiceId: string, amount: number): Promise<Json> {
  return component("evaluate_payment_policy.internal", { invoiceId, amount }, async () => {
    await syntheticDelay(invoiceId, 15, 40);
    return {
      allowed: true,
      approvalRequired: amount >= 25_000,
      thresholdUsd: 25_000,
    };
  });
}

async function auditPayment(input: Json, paymentId: string): Promise<Json> {
  return component("write_audit_event.internal", { ...input, paymentId }, async () => {
    await syntheticDelay(paymentId, 10, 28);
    return { eventId: `AUD-${paymentId}`, recorded: true };
  });
}

export const handlers: Record<string, (input: Json) => Promise<Json>> = {
  async get_vendor_profile(input) {
    return vendorProfile(String(input.vendorId));
  },

  async match_invoice_to_purchase_order(input) {
    return invoiceMatch(input);
  },

  async payment_preflight(input) {
    const [vendor, invoice, cash, policy] = await Promise.all([
      vendorProfile(String(input.vendorId)),
      invoiceMatch(input),
      cashPosition(String(input.workflowId), Number(input.amount)),
      policyCheck(String(input.invoiceId), Number(input.amount)),
    ]);
    const blocks: string[] = [];
    if (!vendor.active) blocks.push("inactive_vendor");
    if (!vendor.bankVerified) blocks.push("unverified_bank");
    if (invoice.duplicate) blocks.push("duplicate_invoice");
    if (!invoice.poExists) blocks.push("missing_purchase_order");
    if (!invoice.passed && blocks.length === 0) blocks.push("invoice_mismatch");
    if (!cash.sufficient) blocks.push("insufficient_cash");
    if (!policy.allowed) blocks.push("policy_denied");
    const result = {
      passed: blocks.length === 0,
      blockingReasons: blocks,
      approval_required: blocks.length === 0 && Boolean(policy.approvalRequired),
      vendor,
      invoice,
      cash,
      policy,
    };
    preflights.set(String(input.workflowId), {
      passed: result.passed,
      approvalRequired: result.approval_required,
    });
    return result;
  },

  async request_or_check_approval(input) {
    const workflowId = String(input.workflowId);
    const preflight = preflights.get(workflowId);
    if (!preflight?.passed || !preflight.approvalRequired) {
      return {
        status: "NOT_REQUIRED_OR_PREFLIGHT_MISSING",
        synthetic: true,
      };
    }
    await syntheticDelay(String(input.workflowId), 180, 420);
    approvals.add(workflowId);
    return {
      status: "APPROVED",
      approvalId: `APR-${String(input.invoiceId)}`,
      synthetic: true,
    };
  },

  async schedule_payment(input) {
    const workflowId = String(input.workflowId);
    const preflight = preflights.get(workflowId);
    if (!preflight?.passed) {
      return {
        status: "BLOCKED",
        reason: "passed_preflight_required",
        synthetic: true,
      };
    }
    if (preflight.approvalRequired && !approvals.has(workflowId)) {
      return {
        status: "BLOCKED",
        reason: "approval_required",
        synthetic: true,
      };
    }
    const key = String(input.idempotencyKey);
    const existing = scheduled.get(key);
    if (existing) return { ...existing, idempotentReplay: true };
    await syntheticDelay(key, 28, 70);
    const paymentId = `PAY-${String(input.invoiceId)}`;
    const audit = await auditPayment(input, paymentId);
    const result = {
      paymentId,
      status: "SCHEDULED",
      scheduledDate: input.requestedDate,
      rail: "ACH",
      synthetic: true,
      audit,
      idempotentReplay: false,
    };
    scheduled.set(key, result);
    return result;
  },
};

export async function executeTool(name: string, input: Json): Promise<Json> {
  const handler = handlers[name];
  if (!handler) throw new Error(`Unknown MCP tool: ${name}`);
  return startActiveObservation(
    `mcp.${name}`,
    async (span) => {
      span.update({ input });
      const output = await handler(input);
      span.update({ output });
      return output;
    },
    { asType: "tool" },
  );
}
