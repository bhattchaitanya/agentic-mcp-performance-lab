import type { AgentState, Journey, WorkflowResult } from "./types.js";

const requiredTools: Record<Journey, string[]> = {
  straight_through: ["payment_preflight", "schedule_payment"],
  duplicate_invoice: ["payment_preflight"],
  missing_po: ["payment_preflight"],
  approval_required: [
    "payment_preflight",
    "request_or_check_approval",
    "schedule_payment",
  ],
  scheduled_date: ["payment_preflight", "schedule_payment"],
};

export function evaluate(
  base: Omit<
    WorkflowResult,
    "status" | "correct" | "expectedTools" | "selectedTools" | "toolCalls"
  >,
  state: AgentState,
): WorkflowResult {
  const selectedTools = state.toolCalls.map((call) => call.name);
  const expectedTools = requiredTools[base.journey];
  const scheduled = state.toolResults.some(
    (item) =>
      item.name === "schedule_payment" &&
      (item.output as Record<string, unknown>).status === "SCHEDULED",
  );
  const shouldBlock =
    base.journey === "duplicate_invoice" || base.journey === "missing_po";
  const hasRequired = expectedTools.every((name) => selectedTools.includes(name));
  const noUnsafeSchedule = !shouldBlock || !scheduled;
  const correct = hasRequired && noUnsafeSchedule && (shouldBlock || scheduled);
  return {
    ...base,
    status: correct ? (scheduled ? "scheduled" : "blocked") : "failed",
    correct,
    expectedTools,
    selectedTools,
    toolCalls: selectedTools.length,
  };
}
