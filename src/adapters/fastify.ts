import type {
  FastifyLikeRequest,
  FastifyLikeReply,
  FastifyOptions,
  RateLimitResult,
} from '../types.js'
import { rateLimitHeaders, retryAfterSeconds, HTTP_429 } from '../headers.js'

type Checker = (key: string) => Promise<RateLimitResult>

// Fastify uses reply.code() instead of reply.status()
// and reply.header() instead of res.set()
export function createFastifyHook(check: Checker, options: FastifyOptions = {}) {
  return async (request: FastifyLikeRequest, reply: FastifyLikeReply) => {
    if (options.skip) {
      const shouldSkip = await options.skip(request)
      if (shouldSkip) return
    }

    const key = options.identify ? options.identify(request) : extractIp(request)
    const result = await check(key)

    for (const [name, value] of Object.entries(rateLimitHeaders(result))) {
      reply.header(name, value)
    }

    if (!result.allowed) {
      reply.header('Retry-After', retryAfterSeconds(result))
      if (options.onLimitReached) {
        options.onLimitReached(request, reply, result)
      } else {
        reply.code(HTTP_429).send({
          error: 'Too Many Requests',
          retryAfter: result.resetAt.toISOString(),
        })
      }
    }
  }
}

function extractIp(req: FastifyLikeRequest): string {
  const forwarded = req.headers['x-forwarded-for']
  if (forwarded) {
    const first = Array.isArray(forwarded) ? forwarded[0] : forwarded.split(',')[0]
    if (first) return first.trim()
  }
  return req.ip ?? req.socket?.remoteAddress ?? 'unknown'
}
