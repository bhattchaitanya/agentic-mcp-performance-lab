export class StartRateLimiter {
  private chain: Promise<void> = Promise.resolve();
  private nextStartMs = 0;
  private readonly intervalMs: number;

  constructor(requestsPerMinute: number) {
    this.intervalMs =
      requestsPerMinute > 0 ? Math.ceil(60_000 / requestsPerMinute) : 0;
  }

  async wait(): Promise<number> {
    if (this.intervalMs === 0) return 0;
    const queuedAt = performance.now();
    const slot = this.chain.then(async () => {
      const now = performance.now();
      const waitMs = Math.max(0, this.nextStartMs - now);
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
      this.nextStartMs = Math.max(performance.now(), this.nextStartMs) +
        this.intervalMs;
    });
    this.chain = slot.catch(() => undefined);
    await slot;
    return performance.now() - queuedAt;
  }
}
