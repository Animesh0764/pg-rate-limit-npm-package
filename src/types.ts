export type Strategy = 'fixed' | 'sliding'

// ─── Database interface ───────────────────────────────────────────────────────
// Compatible with pg.Pool. We define our own minimal interface so users don't
// need to import from 'pg' just to typecheck their call to createRateLimiter().

export interface PoolLike {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: T[] }>
  // Required for sliding window transactions (pg.Pool.connect)
  connect(): Promise<ClientLike>
}

export interface ClientLike {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: T[] }>
  release(err?: Error | boolean): void
}

// ─── Configuration ────────────────────────────────────────────────────────────

export interface RateLimitOptions {
  /** pg.Pool instance */
  pool: PoolLike
  /** Maximum requests per window */
  limit: number
  /** Time window: '1m', '30s', '1h', '7d', or milliseconds as a number */
  window: string | number
  /** Algorithm. Default: 'sliding' (more accurate). 'fixed' is faster. */
  strategy?: Strategy
  /** Prefix for database keys. Useful when sharing a table across projects. */
  prefix?: string
  /** Database table name prefix. Default: 'rate_limit'. Tables: rate_limit_fixed, rate_limit_sliding */
  tableName?: string
}

// ─── Result ───────────────────────────────────────────────────────────────────

export interface RateLimitResult {
  /** false → request should be blocked (429) */
  allowed: boolean
  /** The configured limit */
  total: number
  /** Requests remaining before the limit is hit */
  remaining: number
  /** When the current window resets */
  resetAt: Date
}

// ─── Framework-specific options ───────────────────────────────────────────────

export interface ExpressLikeRequest {
  ip?: string
  socket?: { remoteAddress?: string }
  headers: Record<string, string | string[] | undefined>
}

export interface ExpressLikeResponse {
  status(code: number): ExpressLikeResponse
  set(field: string, value: string): ExpressLikeResponse
  json(body: unknown): ExpressLikeResponse
}

export type ExpressNext = (err?: unknown) => void

export interface ExpressOptions {
  identify?: (req: ExpressLikeRequest) => string
  skip?: (req: ExpressLikeRequest) => boolean | Promise<boolean>
  onLimitReached?: (
    req: ExpressLikeRequest,
    res: ExpressLikeResponse,
    result: RateLimitResult,
  ) => void
}

export interface FastifyLikeRequest {
  ip?: string
  socket?: { remoteAddress?: string }
  headers: Record<string, string | string[] | undefined>
}

export interface FastifyLikeReply {
  code(status: number): FastifyLikeReply
  header(name: string, value: string): FastifyLikeReply
  send(data: unknown): FastifyLikeReply
}

export interface FastifyOptions {
  identify?: (req: FastifyLikeRequest) => string
  skip?: (req: FastifyLikeRequest) => boolean | Promise<boolean>
  onLimitReached?: (req: FastifyLikeRequest, reply: FastifyLikeReply, result: RateLimitResult) => void
}

// Next.js App Router uses the Web standard Request/Response
export interface NextjsOptions {
  identify?: (req: Request) => string
  skip?: (req: Request) => boolean | Promise<boolean>
}

export interface HonoLikeContext {
  req: {
    raw: Request
    header(name: string): string | undefined
  }
  header(name: string, value: string): void
}

export interface HonoOptions {
  identify?: (c: HonoLikeContext) => string
  skip?: (c: HonoLikeContext) => boolean | Promise<boolean>
  onLimitReached?: (c: HonoLikeContext, result: RateLimitResult) => Response
}

// ─── RateLimiter (public handle returned by createRateLimiter) ────────────────

export interface RateLimiter {
  /** Creates the required tables. Call once on app startup. */
  setup(): Promise<void>
  /** Deletes expired records. Safe to call periodically (e.g. every hour). */
  cleanup(): Promise<void>
  /** Low-level: check + record a rate limit for a given key string. */
  check(key: string): Promise<RateLimitResult>
  /** Express/Connect middleware */
  express(options?: ExpressOptions): ExpressMiddleware
  /** Fastify preHandler hook */
  fastify(options?: FastifyOptions): FastifyHook
  /** Next.js App Router route wrapper */
  nextjs(options?: NextjsOptions): NextjsWrapper
  /** Hono middleware */
  hono(options?: HonoOptions): HonoMiddleware
}

export type ExpressMiddleware = (
  req: ExpressLikeRequest,
  res: ExpressLikeResponse,
  next: ExpressNext,
) => Promise<void>

export type FastifyHook = (
  request: FastifyLikeRequest,
  reply: FastifyLikeReply,
) => Promise<void>

// Wraps a Next.js handler, returns a new handler with rate limiting applied
export type NextjsWrapper = (
  handler: (req: Request, ...args: unknown[]) => Response | Promise<Response>
) => (req: Request, ...args: unknown[]) => Promise<Response>

export type HonoMiddleware = (
  c: HonoLikeContext,
  next: () => Promise<void>,
) => Promise<Response | void>
