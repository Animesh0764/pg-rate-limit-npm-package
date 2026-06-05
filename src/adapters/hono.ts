import type { HonoLikeContext, HonoOptions, RateLimitResult } from '../types.js'
import { rateLimitHeaders, retryAfterSeconds, HTTP_429 } from '../headers.js'

type Checker = (key: string) => Promise<RateLimitResult>

// Hono uses Web Standard Request/Response, making it compatible with
// Edge runtimes (Cloudflare Workers, Vercel Edge, Deno Deploy, Bun).
export function createHonoMiddleware(check: Checker, options: HonoOptions = {}) {
  return async (c: HonoLikeContext, next: () => Promise<void>): Promise<Response | void> => {
    if (options.skip) {
      const shouldSkip = await options.skip(c)
      if (shouldSkip) { await next(); return }
    }

    const key = options.identify
      ? options.identify(c)
      : extractIpFromContext(c)

    const result = await check(key)

    for (const [name, value] of Object.entries(rateLimitHeaders(result))) {
      c.header(name, value)
    }

    if (!result.allowed) {
      c.header('Retry-After', retryAfterSeconds(result))
      if (options.onLimitReached) {
        return options.onLimitReached(c, result)
      }
      return new Response(
        JSON.stringify({ error: 'Too Many Requests', retryAfter: result.resetAt.toISOString() }),
        {
          status: HTTP_429,
          headers: { 'Content-Type': 'application/json' },
        },
      )
    }

    await next()
  }
}

function extractIpFromContext(c: HonoLikeContext): string {
  return (
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    c.req.header('x-real-ip') ??
    'unknown'
  )
}
