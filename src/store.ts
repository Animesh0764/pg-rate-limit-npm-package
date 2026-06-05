import type { PoolLike } from './types.js'

// Prevents SQL injection if someone passes a weird tableName
function assertSafeName(name: string, field: string): void {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error(`${field} "${name}" is not a valid SQL identifier. Use only letters, digits, and underscores.`)
  }
}

/**
 * Creates the two rate limiting tables if they don't already exist.
 * Safe to call on every app startup — uses IF NOT EXISTS.
 */
export async function setup(pool: PoolLike, tableName: string): Promise<void> {
  assertSafeName(tableName, 'tableName')

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${tableName}_fixed (
      identifier  TEXT        NOT NULL,
      window_start TIMESTAMPTZ NOT NULL,
      window_end   TIMESTAMPTZ NOT NULL,
      count        INTEGER     NOT NULL DEFAULT 1,
      CONSTRAINT ${tableName}_fixed_pkey PRIMARY KEY (identifier, window_start)
    )
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS ${tableName}_fixed_end_idx
    ON ${tableName}_fixed (window_end)
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${tableName}_sliding (
      id           BIGSERIAL   PRIMARY KEY,
      identifier   TEXT        NOT NULL,
      requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS ${tableName}_sliding_lookup_idx
    ON ${tableName}_sliding (identifier, requested_at)
  `)
}

/**
 * Deletes expired records to prevent unbounded table growth.
 * Call periodically — once per hour is usually fine.
 */
export async function cleanup(pool: PoolLike, tableName: string): Promise<void> {
  assertSafeName(tableName, 'tableName')
  await pool.query(`DELETE FROM ${tableName}_fixed WHERE window_end < NOW()`)
  // Keep 1 day of sliding records as a generous buffer
  await pool.query(
    `DELETE FROM ${tableName}_sliding WHERE requested_at < NOW() - interval '1 day'`,
  )
}

/**
 * Fixed window: atomically increments the counter for this (identifier, window).
 * The INSERT ... ON CONFLICT ... DO UPDATE is a single atomic operation in PostgreSQL —
 * no transaction needed, safe under high concurrency.
 *
 * Returns the new count after this request.
 */
export async function incrementFixed(
  pool: PoolLike,
  tableName: string,
  identifier: string,
  windowStart: Date,
  windowEnd: Date,
): Promise<number> {
  assertSafeName(tableName, 'tableName')
  const result = await pool.query<{ count: string }>(
    `
    INSERT INTO ${tableName}_fixed (identifier, window_start, window_end, count)
    VALUES ($1, $2, $3, 1)
    ON CONFLICT (identifier, window_start)
    DO UPDATE SET count = ${tableName}_fixed.count + 1
    RETURNING count
    `,
    [identifier, windowStart.toISOString(), windowEnd.toISOString()],
  )
  return parseInt(result.rows[0]?.count ?? '1')
}

/**
 * Sliding window: delete expired entries, insert a new one, return total count.
 * Uses an explicit transaction so the count is exact even under concurrency —
 * no two requests can read the same "before" state.
 *
 * Requires pool.connect() (pg.Pool), not a bare pg.Client.
 */
export async function countSliding(
  pool: PoolLike,
  tableName: string,
  identifier: string,
  windowMs: number,
): Promise<number> {
  assertSafeName(tableName, 'tableName')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // Prune entries outside the rolling window
    await client.query(
      `DELETE FROM ${tableName}_sliding
       WHERE identifier = $1
         AND requested_at < NOW() - ($2::bigint * interval '1 millisecond')`,
      [identifier, windowMs],
    )

    // Record this request
    await client.query(
      `INSERT INTO ${tableName}_sliding (identifier, requested_at) VALUES ($1, NOW())`,
      [identifier],
    )

    // Count requests inside the window (including the one we just inserted)
    const result = await client.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM ${tableName}_sliding
       WHERE identifier = $1
         AND requested_at >= NOW() - ($2::bigint * interval '1 millisecond')`,
      [identifier, windowMs],
    )

    await client.query('COMMIT')
    return parseInt(result.rows[0]?.count ?? '1')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}
