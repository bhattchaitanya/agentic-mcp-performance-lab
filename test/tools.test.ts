import { describe, expect, it } from "vitest";
import { executeTool, handlers } from "../src/mcp-tools.js";
import { syntheticCase } from "../src/synthetic.js";

describe("synthetic MCP tools", () => {
  it("publishes exactly five tools", () => {
    expect(Object.keys(handlers).sort()).toEqual([
      "get_vendor_profile",
      "match_invoice_to_purchase_order",
      "payment_preflight",
      "request_or_check_approval",
      "schedule_payment",
    ]);
  });

  it("blocks a duplicate through the composite preflight", async () => {
    const result = await executeTool("payment_preflight", {
      workflowId: "wf-duplicate-test",
      invoiceId: "DUP-1",
      vendorId: "V-101",
      poId: "PO-1",
      amount: 1_200,
      currency: "USD",
      requestedDate: "2026-07-22",
    });
    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("duplicate_invoice");
  });

  it("keeps the PO field explicit for both payable and missing-PO journeys", () => {
    expect(syntheticCase("straight_through", 42).poId).toMatch(/^PO-/);
    expect(syntheticCase("missing_po", 42).poId).toBe("");
  });

  it("schedules idempotently and includes the nested audit result", async () => {
    const input = {
      workflowId: "wf-schedule-test",
      invoiceId: "OK-1",
      vendorId: "V-101",
      poId: "PO-1",
      amount: 1_200,
      currency: "USD",
      requestedDate: "2026-07-22",
      idempotencyKey: "wf-schedule-test:OK-1",
    };
    await executeTool("payment_preflight", input);
    const first = await executeTool("schedule_payment", input);
    const second = await executeTool("schedule_payment", input);
    expect(first.status).toBe("SCHEDULED");
    expect((first.audit as Record<string, unknown>).recorded).toBe(true);
    expect(second.paymentId).toBe(first.paymentId);
    expect(second.idempotentReplay).toBe(true);
  });
});
