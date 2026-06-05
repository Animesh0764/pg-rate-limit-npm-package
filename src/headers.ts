import type { RateLimitResult } from './types.js'

/**
 * Standard rate limit headers.
 * X-RateLimit-Reset is an epoch second (like GitHub's API).
 */
export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(result.total),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt.getTime() / 1000)),
  }
}

/**
 * Retry-After in seconds, used on 429 responses.
 * Tells the client how long to wait before retrying.
 */
export function retryAfterSeconds(result: RateLimitResult): string {
  return String(Math.max(0, Math.ceil((result.resetAt.getTime() - Date.now()) / 1000)))
}

export const HTTP_429 = 429
