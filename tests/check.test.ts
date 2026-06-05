import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkRateLimit } from '../src/check'
import type { CheckDeps } from '../src/check'

// ─── helpers ─────────────────────────────────────────────────────────────────

function makeDeps(fixedCount = 1, slidingCount = 1): CheckDeps {
  return {
    incrementFixed: vi.fn().mockResolvedValue(fixedCount),
    countSliding: vi.fn().mockResolvedValue(slidingCount),
  }
}

// ─── fixed window ─────────────────────────────────────────────────────────────

describe('fixed window', () => {
  it('allows when count is below limit', async () => {
    const deps = makeDeps(5)
    const result = await checkRateLimit(
      'user:123',
      { limit: 10, windowMs: 60_000, strategy: 'fixed' },
      deps,
    )
    expect(result.allowed).toBe(true)
    expect(result.remaining).toBe(5)
    expect(result.total).toBe(10)
  })

  it('allows when count equals limit (exactly at limit)', async () => {
    const deps = makeDeps(10)
    const result = await checkRateLimit(
      'user:123',
      { limit: 10, windowMs: 60_000, strategy: 'fixed' },
      deps,
    )
    expect(result.allowed).toBe(true)
    expect(result.remaining).toBe(0)
  })

  it('blocks when count exceeds limit', async () => {
    const deps = makeDeps(11)
    const result = await checkRateLimit(
      'user:123',
      { limit: 10, windowMs: 60_000, strategy: 'fixed' },
      deps,
    )
    expect(result.allowed).toBe(false)
    expect(result.remaining).toBe(0)
  })

  it('remaining never goes negative', async () => {
    const deps = makeDeps(999)
    const result = await checkRateLimit(
      'key',
      { limit: 10, windowMs: 60_000, strategy: 'fixed' },
      deps,
    )
    expect(result.remaining).toBe(0)
  })

  it('calls incrementFixed with the right key', async () => {
    const deps = makeDeps(1)
    await checkRateLimit(
      'my-key',
      { limit: 10, windowMs: 60_000, strategy: 'fixed' },
      deps,
    )
    expect(deps.incrementFixed).toHaveBeenCalledWith(
      'my-key',
      expect.any(Date),
      expect.any(Date),
    )
  })

  it('resetAt is within the window boundary', async () => {
    const before = Date.now()
    const deps = makeDeps(1)
    const result = await checkRateLimit(
      'key',
      { limit: 10, windowMs: 60_000, strategy: 'fixed' },
      deps,
    )
    const after = Date.now()
    // resetAt must be in the next window boundary
    expect(result.resetAt.getTime()).toBeGreaterThan(before)
    expect(result.resetAt.getTime()).toBeLessThanOrEqual(after + 60_000)
  })

  it('does not call countSliding', async () => {
    const deps = makeDeps(1)
    await checkRateLimit('key', { limit: 10, windowMs: 60_000, strategy: 'fixed' }, deps)
    expect(deps.countSliding).not.toHaveBeenCalled()
  })
})

// ─── sliding window ───────────────────────────────────────────────────────────

describe('sliding window', () => {
  it('allows when count is below limit', async () => {
    const deps = makeDeps(1, 5)
    const result = await checkRateLimit(
      'user:123',
      { limit: 10, windowMs: 60_000, strategy: 'sliding' },
      deps,
    )
    expect(result.allowed).toBe(true)
    expect(result.remaining).toBe(5)
  })

  it('blocks when count exceeds limit', async () => {
    const deps = makeDeps(1, 11)
    const result = await checkRateLimit(
      'user:123',
      { limit: 10, windowMs: 60_000, strategy: 'sliding' },
      deps,
    )
    expect(result.allowed).toBe(false)
    expect(result.remaining).toBe(0)
  })

  it('calls countSliding with the right key and windowMs', async () => {
    const deps = makeDeps(1, 1)
    await checkRateLimit('my-key', { limit: 10, windowMs: 30_000, strategy: 'sliding' }, deps)
    expect(deps.countSliding).toHaveBeenCalledWith('my-key', 30_000)
  })

  it('does not call incrementFixed', async () => {
    const deps = makeDeps(1, 1)
    await checkRateLimit('key', { limit: 10, windowMs: 60_000, strategy: 'sliding' }, deps)
    expect(deps.incrementFixed).not.toHaveBeenCalled()
  })

  it('resetAt is approximately now + windowMs', async () => {
    const before = Date.now()
    const deps = makeDeps(1, 1)
    const result = await checkRateLimit(
      'key',
      { limit: 10, windowMs: 60_000, strategy: 'sliding' },
      deps,
    )
    const after = Date.now()
    expect(result.resetAt.getTime()).toBeGreaterThanOrEqual(before + 60_000)
    expect(result.resetAt.getTime()).toBeLessThanOrEqual(after + 60_000)
  })
})

// ─── shared behavior ──────────────────────────────────────────────────────────

describe('shared behavior', () => {
  it('total always matches the configured limit', async () => {
    for (const strategy of ['fixed', 'sliding'] as const) {
      const deps = makeDeps(1, 1)
      const result = await checkRateLimit('key', { limit: 42, windowMs: 60_000, strategy }, deps)
      expect(result.total).toBe(42)
    }
  })

  it('propagates errors from the store', async () => {
    const deps: CheckDeps = {
      incrementFixed: vi.fn().mockRejectedValue(new Error('DB connection lost')),
      countSliding: vi.fn().mockRejectedValue(new Error('DB connection lost')),
    }
    await expect(
      checkRateLimit('key', { limit: 10, windowMs: 60_000, strategy: 'fixed' }, deps),
    ).rejects.toThrow('DB connection lost')
  })
})
