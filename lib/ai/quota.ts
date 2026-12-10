/**
 * Lightweight per-instance rate limiting & concurrency guard.
 * Note: On multi-instance serverless hosts (like Vercel), in-memory limits protect
 * individual warm instances and provide graceful backpressure, while provider-side
 * project quotas remain the authoritative global limit.
 */

interface Bucket {
  timestamps: number[];
}

const SESSION_WINDOW_MS = 60_000;
const MAX_STARTS_PER_MINUTE = 6;
const MAX_GLOBAL_CONCURRENCY = 4;

const sessionBuckets = new Map<string, Bucket>();
let activeOperations = 0;

export interface QuotaReservation {
  allowed: boolean;
  retryAfterSeconds?: number;
  reason?: string;
  release: () => void;
}

export function reserveOperationSlot(clientKey: string): QuotaReservation {
  const now = Date.now();

  if (activeOperations >= MAX_GLOBAL_CONCURRENCY) {
    return {
      allowed: false,
      retryAfterSeconds: 5,
      reason: "Server is currently handling several analyses. Please retry in a few seconds or switch to manual review.",
      release: () => {},
    };
  }

  const bucket = sessionBuckets.get(clientKey) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < SESSION_WINDOW_MS);

  if (bucket.timestamps.length >= MAX_STARTS_PER_MINUTE) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((SESSION_WINDOW_MS - (now - oldest)) / 1000));
    sessionBuckets.set(clientKey, bucket);
    return {
      allowed: false,
      retryAfterSeconds,
      reason: `Rate limit reached (${MAX_STARTS_PER_MINUTE} analyses per minute). Retry shortly or continue in manual review.`,
      release: () => {},
    };
  }

  bucket.timestamps.push(now);
  sessionBuckets.set(clientKey, bucket);
  activeOperations += 1;

  // Prune stale sessions occasionally
  if (sessionBuckets.size > 500) {
    for (const [k, b] of sessionBuckets.entries()) {
      if (b.timestamps.every((t) => now - t >= SESSION_WINDOW_MS)) {
        sessionBuckets.delete(k);
      }
    }
  }

  let released = false;
  return {
    allowed: true,
    release: () => {
      if (!released) {
        released = true;
        activeOperations = Math.max(0, activeOperations - 1);
      }
    },
  };
}

export function resetQuotaStateForTests(): void {
  sessionBuckets.clear();
  activeOperations = 0;
}
