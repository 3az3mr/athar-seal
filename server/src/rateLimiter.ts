interface WindowEntry {
  count: number;
  resetAtMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Sliding-window per-client rate limiter with bounded map eviction.
 */
export class RateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private readonly buckets = new Map<string, WindowEntry>();

  constructor(limitPerMinute: number, windowMs = 60_000, maxKeys = 5_000) {
    this.limit = Math.max(1, limitPerMinute);
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
  }

  check(key: string, nowMs = Date.now()): RateLimitDecision {
    this.evictExpired(nowMs);
    const current = this.buckets.get(key);
    if (!current || nowMs >= current.resetAtMs) {
      this.buckets.set(key, { count: 1, resetAtMs: nowMs + this.windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, this.limit - 1),
        retryAfterSeconds: 0,
      };
    }

    if (current.count >= this.limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAtMs - nowMs) / 1000));
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
      };
    }

    current.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, this.limit - current.count),
      retryAfterSeconds: 0,
    };
  }

  private evictExpired(nowMs: number): void {
    if (this.buckets.size < this.maxKeys) return;
    for (const [k, v] of this.buckets) {
      if (nowMs >= v.resetAtMs) {
        this.buckets.delete(k);
      }
    }
    if (this.buckets.size >= this.maxKeys) {
      // Evict oldest insertion to keep memory strictly bounded.
      const firstKey = this.buckets.keys().next().value;
      if (firstKey) this.buckets.delete(firstKey);
    }
  }
}
