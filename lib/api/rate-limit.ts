import { NextRequest } from "next/server";

interface RateLimitTracker {
  count: number;
  resetTime: number;
}

const ipMap = new Map<string, RateLimitTracker>();

/**
 * Sliding window rate limiter for API routes.
 * Default: 20 requests per minute per IP address.
 */
export function checkRateLimit(
  req: NextRequest,
  limit: number = 20,
  windowMs: number = 60 * 1000
): { success: boolean; limit: number; remaining: number; reset: number } {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "127.0.0.1";

  const now = Date.now();
  const tracker = ipMap.get(ip);

  if (!tracker || now > tracker.resetTime) {
    ipMap.set(ip, {
      count: 1,
      resetTime: now + windowMs,
    });
    return {
      success: true,
      limit,
      remaining: limit - 1,
      reset: Math.ceil((now + windowMs) / 1000),
    };
  }

  if (tracker.count >= limit) {
    return {
      success: false,
      limit,
      remaining: 0,
      reset: Math.ceil(tracker.resetTime / 1000),
    };
  }

  tracker.count += 1;
  return {
    success: true,
    limit,
    remaining: limit - tracker.count,
    reset: Math.ceil(tracker.resetTime / 1000),
  };
}
