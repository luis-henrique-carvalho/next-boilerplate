import "server-only";

export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
export const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 20;
const MAX_TRACKED_KEYS = 10_000;

export interface RateLimitOptions {
  now?: number;
  windowMs?: number;
  maxRequests?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const requestBuckets = new Map<string, number[]>();

function pruneExpiredBuckets(cutoff: number): void {
  for (const [key, timestamps] of requestBuckets.entries()) {
    const active = timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      requestBuckets.delete(key);
    } else {
      requestBuckets.set(key, active);
    }
  }
}

/**
 * Extracts a best-effort client IP address from standard proxy headers.
 */
export function extractClientIp(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",", 1)[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) {
    return cfIp;
  }

  return "unknown";
}

/**
 * Checks and updates a sliding-window per-IP rate limit for client error ingestion.
 */
export function checkClientErrorRateLimit(
  clientIp: string,
  options: RateLimitOptions = {},
): RateLimitResult {
  const now = options.now ?? Date.now();
  const windowMs = options.windowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS;
  const maxRequests = options.maxRequests ?? DEFAULT_RATE_LIMIT_MAX_REQUESTS;
  const cutoff = now - windowMs;

  if (requestBuckets.size >= MAX_TRACKED_KEYS) {
    pruneExpiredBuckets(cutoff);
  }
  if (requestBuckets.size >= MAX_TRACKED_KEYS) {
    const oldestKey = requestBuckets.keys().next().value;
    if (oldestKey !== undefined) {
      requestBuckets.delete(oldestKey);
    }
  }

  const key = clientIp.trim() || "unknown";
  const existing = requestBuckets.get(key) ?? [];
  const recent = existing.filter((ts) => ts > cutoff);

  if (recent.length >= maxRequests) {
    requestBuckets.set(key, recent);
    const oldestInWindow = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldestInWindow + windowMs - now) / 1000),
    );
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  recent.push(now);
  requestBuckets.set(key, recent);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - recent.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Clears all in-memory rate limit buckets (for deterministic test isolation).
 */
export function resetClientErrorRateLimit(): void {
  requestBuckets.clear();
}
