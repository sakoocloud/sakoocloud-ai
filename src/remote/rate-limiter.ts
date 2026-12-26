const WINDOW_MS = 60_000;
const MAX_TRACKED = 50_000;

/** Counts requests per id in one-minute windows, for a bounded number of ids. */
export class RateLimiter {
  /** In order of window start, so the first entry is always the next to expire. */
  private readonly windows = new Map<string, { count: number; endsAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly maxTracked = MAX_TRACKED,
  ) {}

  /** Counts one request. Returns 0 when it may go on, otherwise the seconds to wait. */
  take(id: string, now = Date.now()): number {
    const current = this.windows.get(id);
    if (current && current.endsAt > now) {
      current.count++;
      return current.count > this.limit ? Math.ceil((current.endsAt - now) / 1000) : 0;
    }
    this.windows.delete(id);
    if (this.windows.size >= this.maxTracked) {
      const [oldest] = this.windows.keys();
      if (oldest !== undefined) this.windows.delete(oldest);
    }
    this.windows.set(id, { count: 1, endsAt: now + WINDOW_MS });
    return 0;
  }
}
