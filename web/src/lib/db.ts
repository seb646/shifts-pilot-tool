import type { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

type Executor = {
  execute: (query: ReturnType<typeof sql>) => Promise<{ rows: Record<string, unknown>[] }>
}

/**
 * Runs a raw SQL query, inside the given Payload transaction when there is one.
 * Used where Payload's API can't express the operation atomically (upserts, conditional updates).
 */
export async function execSql(
  payload: Payload,
  query: ReturnType<typeof sql>,
  transactionID?: number | string | null,
) {
  const db = payload.db as unknown as {
    drizzle: Executor
    sessions: Record<string, { db: Executor }>
  }
  const executor = transactionID != null ? db.sessions[String(transactionID)]!.db : db.drizzle
  return executor.execute(query)
}

/** Runs `fn` in a Payload transaction, committing on success and rolling back on error. */
export async function inTransaction<T>(
  payload: Payload,
  fn: (transactionID: number | string) => Promise<T>,
): Promise<T> {
  const transactionID = await payload.db.beginTransaction()
  if (transactionID == null) throw new Error('Database transactions are unavailable.')
  try {
    const result = await fn(transactionID)
    await payload.db.commitTransaction(transactionID)
    return result
  } catch (err) {
    await payload.db.rollbackTransaction(transactionID)
    throw err
  }
}
