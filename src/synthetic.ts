import { createHash } from "node:crypto";
import type { Journey, SyntheticCase } from "./types.js";

const prefixes: Record<Journey, string> = {
  straight_through: "OK",
  duplicate_invoice: "DUP",
  missing_po: "NOPO",
  approval_required: "HIGH",
  scheduled_date: "FUTURE",
};

function deterministicNumber(seed: number, salt: string): number {
  const digest = createHash("sha256").update(`${seed}:${salt}`).digest();
  return digest.readUInt32BE(0);
}

export function syntheticCase(journey: Journey, seed: number): SyntheticCase {
  const suffix = deterministicNumber(seed, journey).toString(16).slice(0, 8);
  const amount =
    journey === "approval_required"
      ? 30_000 + (deterministicNumber(seed, "amount") % 20_000)
      : 750 + (deterministicNumber(seed, "amount") % 9_000);
  const future = new Date(Date.now() + 14 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  return {
    workflowId: `wf-${prefixes[journey].toLowerCase()}-${seed}-${suffix}`,
    vendorId: `V-${100 + (seed % 17)}`,
    invoiceId: `${prefixes[journey]}-${seed}-${suffix}`,
    // Keep the field present in every prompt so tool-schema compliance, rather
    // than accidental argument omission, determines the missing-PO journey.
    poId: journey === "missing_po" ? "" : `PO-${5000 + seed}`,
    amount,
    currency: "USD",
    requestedDate:
      journey === "scheduled_date"
        ? future
        : new Date().toISOString().slice(0, 10),
    urgency: seed % 5 === 0 ? "urgent" : "standard",
  };
}

export async function syntheticDelay(
  key: string,
  minimumMs: number,
  spreadMs: number,
): Promise<void> {
  const value = deterministicNumber(key.length, key) % Math.max(spreadMs, 1);
  await new Promise((resolve) => setTimeout(resolve, minimumMs + value));
}
