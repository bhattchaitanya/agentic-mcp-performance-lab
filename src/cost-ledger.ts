import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";

interface LedgerData {
  startedAt: string;
  updatedAt: string;
  inputTokens: number;
  outputTokens: number;
  modelCostUsd: number;
  fixedCostBufferUsd: number;
  estimatedTotalUsd: number;
  calls: number;
  stopped: boolean;
}

export class CostLedger {
  private data: LedgerData;
  private queue: Promise<void> = Promise.resolve();
  private readonly file: string;

  constructor() {
    this.file = path.join(config.resultsDir, "cost-ledger.json");
    const now = new Date().toISOString();
    this.data = {
      startedAt: now,
      updatedAt: now,
      inputTokens: 0,
      outputTokens: 0,
      modelCostUsd: 0,
      fixedCostBufferUsd: config.fixedBufferUsd,
      estimatedTotalUsd: config.fixedBufferUsd,
      calls: 0,
      stopped: false,
    };
  }

  async load(): Promise<void> {
    try {
      this.data = JSON.parse(await readFile(this.file, "utf8")) as LedgerData;
    } catch {
      await this.persist();
    }
  }

  canStartCall(): boolean {
    return (
      !this.data.stopped &&
      this.data.estimatedTotalUsd < config.costStopUsd - 0.25
    );
  }

  async record(inputTokens: number, outputTokens: number): Promise<number> {
    const incremental =
      (inputTokens / 1_000_000) * config.inputUsdPerMillion +
      (outputTokens / 1_000_000) * config.outputUsdPerMillion;
    this.data.inputTokens += inputTokens;
    this.data.outputTokens += outputTokens;
    this.data.modelCostUsd += incremental;
    this.data.calls += 1;
    this.data.updatedAt = new Date().toISOString();
    this.data.estimatedTotalUsd =
      this.data.modelCostUsd + this.data.fixedCostBufferUsd;
    if (this.data.estimatedTotalUsd >= config.costStopUsd) {
      this.data.stopped = true;
    }
    await this.persist();
    return incremental;
  }

  snapshot(): LedgerData {
    return structuredClone(this.data);
  }

  async reset(): Promise<void> {
    const now = new Date().toISOString();
    this.data = {
      startedAt: now,
      updatedAt: now,
      inputTokens: 0,
      outputTokens: 0,
      modelCostUsd: 0,
      fixedCostBufferUsd: config.fixedBufferUsd,
      estimatedTotalUsd: config.fixedBufferUsd,
      calls: 0,
      stopped: false,
    };
    await this.persist();
  }

  private async persist(): Promise<void> {
    const snapshot = JSON.stringify(this.data, null, 2);
    this.queue = this.queue.then(async () => {
      await mkdir(path.dirname(this.file), { recursive: true });
      const temp = `${this.file}.tmp`;
      await writeFile(temp, snapshot);
      await rename(temp, this.file);
    });
    await this.queue;
  }
}
