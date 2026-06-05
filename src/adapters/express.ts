import type {
  ExpressLikeRequest,
  ExpressLikeResponse,
  ExpressNext,
  ExpressOptions,
  RateLimitResult,
} from '../types.js'
import { rateLimitHeaders, retryAfterSeconds, HTTP_429 } from '../headers.js'

type Checker = (key: string) => Promise<RateLimitResult>

export function createExpressMiddleware(check: Checker, options: ExpressOptions = {}) {
  return async (req: ExpressLikeRequest, res: ExpressLikeResponse, next: ExpressNext) => {
    try {
      if (options.skip) {
        const shouldSkip = await options.skip(req)
        if (shouldSkip) { next(); return }
      }

      const key = options.identify ? options.identify(req) : extractIp(req)
      const result = await check(key)

      // Always set rate limit headers so clients can track their usage
      for (const [name, value] of Object.entries(rateLimitHeaders(result))) {
        res.set(name, value)
      }

      if (!result.allowed) {
        res.set('Retry-After', retryAfterSeconds(result))
        if (options.onLimitReached) {
          options.onLimitReached(req, res, result)
        } else {
          res.status(HTTP_429).json({
            error: 'Too Many Requests',
            retryAfter: result.resetAt.toISOString(),
          })
        }
        return
      }

      next()
    } catch (err) {
      next(err)
    }
  }
}

function extractIp(req: ExpressLikeRequest): string {
  // Trust X-Forwarded-For for apps behind a proxy/load balancer
  const forwarded = req.headers['x-forwarded-for']
  if (forwarded) {
    const first = Array.isArray(forwarded) ? forwarded[0] : forwarded.split(',')[0]
    if (first) return first.trim()
  }
  return req.ip ?? req.socket?.remoteAddress ?? 'unknown'
}
