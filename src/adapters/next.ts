import type { NextjsOptions, RateLimitResult } from '../types.js'
import { rateLimitHeaders, retryAfterSeconds, HTTP_429 } from '../headers.js'

type Checker = (key: string) => Promise<RateLimitResult>

type Handler = (req: Request, ...args: unknown[]) => Response | Promise<Response>

/**
 * Next.js App Router adapter.
 * Wraps a route handler or page handler.
 *
 * Usage (app/api/route.ts):
 *   export const GET = limiter.nextjs()(async (req) => {
 *     return Response.json({ data: 'hello' })
 *   })
 */
export function createNextjsWrapper(check: Checker, options: NextjsOptions = {}) {
  return (handler: Handler): ((req: Request, ...args: unknown[]) => Promise<Response>) => {
    return async (req: Request, ...args: unknown[]): Promise<Response> => {
      if (options.skip) {
        const shouldSkip = await options.skip(req)
        if (shouldSkip) return handler(req, ...args) as Promise<Response>
      }

      const key = options.identify ? options.identify(req) : extractIpFromRequest(req)
      const result = await check(key)

      const rlHeaders = rateLimitHeaders(result)

      if (!result.allowed) {
        return new Response(
          JSON.stringify({ error: 'Too Many Requests', retryAfter: result.resetAt.toISOString() }),
          {
            status: HTTP_429,
            headers: {
              'Content-Type': 'application/json',
              ...rlHeaders,
              'Retry-After': retryAfterSeconds(result),
            },
          },
        )
      }

      const response = await handler(req, ...args)

      // Clone the response to attach rate limit headers
      // (Response headers are immutable without cloning)
      const headers = new Headers(response.headers)
      for (const [name, value] of Object.entries(rlHeaders)) {
        headers.set(name, value)
      }
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      })
    }
  }
}

function extractIpFromRequest(req: Request): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'unknown'
  )
}
