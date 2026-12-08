/**
 * Processes queued library documents until the queue is empty (the first full load, or
 * when the app server isn't running to process them itself).
 *
 *   pnpm library:work [--concurrency 2] [--retry-failed]
 *
 * --retry-failed re-queues every failed document that has a file or URL first.
 */
import { sql } from '@payloadcms/db-postgres'
import config from '@payload-config'
import { getPayload } from 'payload'

import { execSql } from '@/lib/db'
import { LIBRARY_QUEUE, queueIngest } from '@/lib/library/queue'

import { flag, value } from './args'

const concurrency = Math.max(1, Number(value('concurrency') ?? 2))
const payload = await getPayload({ config })

if (flag('retry-failed')) {
  const failed = await execSql(
    payload,
    sql`UPDATE documents SET status = 'pending', error = NULL
        WHERE status = 'failed' AND (filename IS NOT NULL OR (type = 'web' AND source_url IS NOT NULL))
        RETURNING id`,
  )
  for (const row of failed.rows) await queueIngest(payload, Number(row.id))
  payload.logger.info(`Re-queued ${failed.rows.length} failed documents.`)
}

const counts = async () => {
  const res = await execSql(payload, sql`SELECT status, count(*)::int AS n FROM documents GROUP BY status`)
  return Object.fromEntries(res.rows.map((r) => [String(r.status), Number(r.n)])) as Record<string, number>
}

const started = Date.now()
for (;;) {
  const result = await payload.jobs.run({ queue: LIBRARY_QUEUE, limit: concurrency, overrideAccess: true, silent: true })
  const c = await counts()
  const mins = ((Date.now() - started) / 60000).toFixed(1)
  payload.logger.info(
    `${mins} min · embedded ${c.embedded ?? 0} · failed ${c.failed ?? 0} · pending ${c.pending ?? 0} · parsed ${c.parsed ?? 0}`,
  )
  if (result.noJobsRemaining || !Object.keys(result.jobStatus ?? {}).length) break
}

const failures = await execSql(payload, sql`SELECT id, title, error FROM documents WHERE status = 'failed' ORDER BY title`)
for (const f of failures.rows) payload.logger.warn(`Failed: ${f.title} (document ${f.id}): ${f.error}`)
payload.logger.info('Queue empty. `pnpm library:report` writes the full status report.')
process.exit(0)
