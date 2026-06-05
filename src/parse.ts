const MULTIPLIERS: Record<string, number> = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
}

/**
 * Parses a window string like '1m', '30s', '1h', '7d', '500ms'
 * into the equivalent number of milliseconds.
 * Also accepts a raw number (treated as ms already).
 */
export function parseWindow(window: string | number): number {
  if (typeof window === 'number') {
    if (window <= 0) throw new Error(`Window must be positive, got ${window}`)
    return window
  }

  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)$/.exec(window)
  if (!match) {
    throw new Error(
      `Invalid window "${window}". Use a number + unit, e.g. '30s', '1m', '1h', '7d', '500ms'.`,
    )
  }

  const value = parseFloat(match[1]!)
  const unit = match[2]!
  return Math.round(value * MULTIPLIERS[unit]!)
}
