import { NextResponse } from "next/server";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;

export type RateLimitConfig = { limit: number; windowMs: number };

export type RateLimitResult = {
  ok: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
};

export const RATE_LIMITS = {
  upload: { limit: 10, windowMs: 10 * 60_000 },
  comment: { limit: 20, windowMs: 60_000 },
  reaction: { limit: 60, windowMs: 60_000 },
  history: { limit: 120, windowMs: 60_000 },
  saved: { limit: 60, windowMs: 60_000 },
  subscription: { limit: 60, windowMs: 60_000 },
  playlist: { limit: 20, windowMs: 60 * 60_000 },
} satisfies Record<string, RateLimitConfig>;

function pruneExpired(now: number) {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function rateLimit(
  key: string,
  config: RateLimitConfig,
  now = Date.now(),
): RateLimitResult {
  pruneExpired(now);

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + config.windowMs;
    buckets.set(key, { count: 1, resetAt });
    return {
      ok: true,
      limit: config.limit,
      remaining: config.limit - 1,
      resetAt,
      retryAfterSeconds: 0,
    };
  }

  existing.count += 1;
  const remaining = Math.max(0, config.limit - existing.count);
  return {
    ok: existing.count <= config.limit,
    limit: config.limit,
    remaining,
    resetAt: existing.resetAt,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function rateLimitResponse(result: RateLimitResult, message: string) {
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: {
        "retry-after": String(result.retryAfterSeconds),
        "x-ratelimit-limit": String(result.limit),
        "x-ratelimit-remaining": String(result.remaining),
      },
    },
  );
}

export function resetRateLimits() {
  buckets.clear();
}
