import type { RateLimitResult, Strategy } from './types.js'

export interface CheckDeps {
  incrementFixed(key: string, windowStart: Date, windowEnd: Date): Promise<number>
  countSliding(key: string, windowMs: number): Promise<number>
}

/**
 * Core rate limit check. Returns the result without touching HTTP concerns.
 * Accepts deps so it can be tested with mock store implementations.
 */
export async function checkRateLimit(
  key: string,
  config: { limit: number; windowMs: number; strategy: Strategy },
  deps: CheckDeps,
): Promise<RateLimitResult> {
  const { limit, windowMs, strategy } = config
  const now = Date.now()

  if (strategy === 'fixed') {
    // Snap the current time to the start of the current window.
    // e.g. with windowMs=60000 (1 min) and now=13:47:23, windowStart=13:47:00
    const windowStart = new Date(Math.floor(now / windowMs) * windowMs)
    const windowEnd = new Date(windowStart.getTime() + windowMs)
    const count = await deps.incrementFixed(key, windowStart, windowEnd)
    return {
      allowed: count <= limit,
      total: limit,
      remaining: Math.max(0, limit - count),
      resetAt: windowEnd,
    }
  }

  // Sliding window: the "reset" is a moving target (now + windowMs),
  // so resetAt is approximate — it tells the client when the oldest
  // tracked request will expire.
  const count = await deps.countSliding(key, windowMs)
  return {
    allowed: count <= limit,
    total: limit,
    remaining: Math.max(0, limit - count),
    resetAt: new Date(now + windowMs),
  }
}
