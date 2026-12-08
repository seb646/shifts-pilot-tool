/**
 * Report records and the job queue. One report per response: created (Queued) on submit,
 * Generating while the job runs, then Ready or Failed.
 */
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { execSql } from '@/lib/db'
import type { Report } from '@/payload-types'

/** Reports run on their own queue, so a library import never delays a participant's feedback. */
export const REPORT_QUEUE = 'reports'

/** A report "generating" for longer than this is treated as failed (e.g. the server restarted). */
export const staleAfterMs = () => Number(process.env.REPORT_STALE_MS) || 10 * 60_000

/** How many times a participant may press "Try again" on a failed report. */
export const PARTICIPANT_RETRIES = 3

export type ReportState = 'none' | 'pending' | 'ready' | 'failed'

export function reportState(report: Pick<Report, 'status' | 'startedAt'> | null, now = Date.now()): ReportState {
  if (!report) return 'none'
  if (report.status === 'ready') return 'ready'
  if (report.status === 'failed') return 'failed'
  if (report.status === 'generating' && report.startedAt && now - Date.parse(report.startedAt) > staleAfterMs())
    return 'failed'
  return 'pending'
}

export async function getReportFor(payload: Payload, responseId: number): Promise<Report | null> {
  const found = await payload.find({
    collection: 'reports',
    where: { response: { equals: responseId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return found.docs[0] ?? null
}

/**
 * Makes sure a report exists for the response and queues its generation. Without `force`,
 * a report that is already queued, generating or ready is left alone; with it (Regenerate,
 * Try again) the report goes back to Queued. Returns whether a job was queued.
 */
export async function queueReport(
  payload: Payload,
  responseId: number,
  { force = false, transactionID }: { force?: boolean; transactionID?: number | string } = {},
): Promise<boolean> {
  // An upsert, so two tabs or a double-click can't create two reports.
  const inserted = await execSql(
    payload,
    sql`INSERT INTO reports (response_id, status, attempts, queued_at, updated_at, created_at)
        VALUES (${responseId}, 'queued', 0, now(), now(), now())
        ON CONFLICT (response_id) DO NOTHING RETURNING id`,
    transactionID,
  )
  if (!inserted.rows.length) {
    const requeued = await execSql(
      payload,
      force
        ? sql`UPDATE reports SET status = 'queued', error = NULL, queued_at = now(), updated_at = now()
              WHERE response_id = ${responseId} AND status <> 'queued' RETURNING id`
        : sql`UPDATE reports SET status = 'queued', error = NULL, queued_at = now(), updated_at = now()
              WHERE response_id = ${responseId}
                AND (status = 'failed' OR (status = 'generating'
                     AND started_at < now() - make_interval(secs => ${staleAfterMs() / 1000})))
              RETURNING id`,
      transactionID,
    )
    if (!requeued.rows.length) return false
  }
  await payload.jobs.queue({
    task: 'generateReport',
    input: { responseId },
    queue: REPORT_QUEUE,
    ...(transactionID != null ? { req: { transactionID } as never } : {}),
  })
  return true
}

/** Runs queued report jobs now instead of waiting for the next autorun tick. */
export async function runQueuedReports(payload: Payload, limit = 2) {
  await payload.jobs.run({ queue: REPORT_QUEUE, limit })
}
