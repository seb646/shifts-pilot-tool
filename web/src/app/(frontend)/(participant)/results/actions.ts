'use server'

import { redirect } from 'next/navigation'
import { after } from 'next/server'

import { getReportFor, PARTICIPANT_RETRIES, queueReport, reportState, runQueuedReports } from '@/lib/feedback/store'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { getResponseForUser } from '@/lib/survey/responses'

/** "Try again" on a failed feedback report, a few times at most. */
export async function retryFeedbackAction() {
  const user = await getCurrentUser()
  if (!user || user.role !== 'participant') redirect('/login')
  const payload = await getPayloadClient()
  const response = await getResponseForUser(payload, user.id)
  if (!response || response.status !== 'submitted') redirect('/survey')
  const report = await getReportFor(payload, response.id)
  if (reportState(report) === 'failed' && (report?.attempts ?? 0) <= PARTICIPANT_RETRIES) {
    await queueReport(payload, response.id, { force: true })
    after(() => runQueuedReports(payload).catch((err) => payload.logger.error({ msg: 'Report run failed', err })))
  }
  redirect('/results')
}
