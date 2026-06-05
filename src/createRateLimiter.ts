import type { RateLimitOptions, RateLimiter } from './types.js'
import { parseWindow } from './parse.js'
import {
  setup as dbSetup,
  cleanup as dbCleanup,
  incrementFixed,
  countSliding,
} from './store.js'
import { checkRateLimit } from './check.js'
import { createExpressMiddleware } from './adapters/express.js'
import { createFastifyHook } from './adapters/fastify.js'
import { createNextjsWrapper } from './adapters/next.js'
import { createHonoMiddleware } from './adapters/hono.js'

export function createRateLimiter(options: RateLimitOptions): RateLimiter {
  const {
    pool,
    limit,
    window,
    strategy = 'sliding',
    prefix = 'rl',
    tableName = 'rate_limit',
  } = options

  const windowMs = parseWindow(window)

  // Wire the check function to the real database store
  const deps = {
    incrementFixed: (key: string, ws: Date, we: Date) =>
      incrementFixed(pool, tableName, key, ws, we),
    countSliding: (key: string, ms: number) =>
      countSliding(pool, tableName, key, ms),
  }

  async function check(key: string) {
    const prefixed = `${prefix}:${key}`
    return checkRateLimit(prefixed, { limit, windowMs, strategy }, deps)
  }

  return {
    setup: () => dbSetup(pool, tableName),
    cleanup: () => dbCleanup(pool, tableName),
    check,
    express: (opts) => createExpressMiddleware(check, opts),
    fastify: (opts) => createFastifyHook(check, opts),
    nextjs: (opts) => createNextjsWrapper(check, opts),
    hono: (opts) => createHonoMiddleware(check, opts),
  }
}
