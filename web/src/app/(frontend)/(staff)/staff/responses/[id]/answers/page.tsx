import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { AnswerSheet } from '@/components/answers/AnswerSheet'
import { DownloadReportLink } from '@/components/results/DownloadReportLink'
import { participantIdFor } from '@/lib/participants'
import { getPayloadClient } from '@/lib/session'
import { loadAnswers } from '@/lib/survey/responses'
import { loadSurveyTree } from '@/lib/survey/versions'
import type { Response as ResponseDoc } from '@/payload-types'

export const metadata = {
  title: 'Participant answers · SHIFTS Tool',
  robots: { index: false, follow: false },
}

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'long',
  timeZone: 'America/Toronto',
})

const idOf = (v: unknown) =>
  v && typeof v === 'object' ? (v as { id: number }).id : (v as number | null | undefined)

/**
 * The research team's view of a participant's "Your answers" page (staff only, via the layout).
 * Identified by participant ID, never username, as everywhere else staff see responses.
 */
export default async function StaffAnswersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^\d+$/.test(id)) notFound()
  const payload = await getPayloadClient()
  const response = (await payload
    .findByID({ collection: 'responses', id: Number(id), depth: 0, overrideAccess: true })
    .catch(() => null)) as ResponseDoc | null
  if (!response) notFound()

  const userId = idOf(response.user)
  const [tree, answers] = await Promise.all([
    loadSurveyTree(payload, idOf(response.surveyVersion)!),
    loadAnswers(payload, response.id),
  ])
  const participantId =
    response.participantId ?? (userId != null ? participantIdFor(userId) : `#${response.id}`)
  const submitted = response.status === 'submitted'
  const adminHref = `/admin/collections/responses/${response.id}`

  return (
    <div className="answers-page page-narrow">
      <p className="answers-page__back">
        <Link href={adminHref}>Back to {participantId} in the admin panel</Link>
      </p>
      <p className="kicker">Research team view</p>
      <h1>Answers from {participantId}</h1>
      <p className="answers-page__meta">
        {submitted && response.submittedAt
          ? `Submitted ${dateFormat.format(new Date(response.submittedAt))}`
          : 'In progress: not submitted yet'}
        {` · ${tree.versionLabel}`}
      </p>
      <p className="status-banner answers-page__staff-note" role="note">
        {submitted
          ? 'This is the participant’s “Your answers” page, as they see it.'
          : 'The participant hasn’t submitted yet, so these are the answers saved so far. They can still change them.'}
      </p>
      <p className="answers-page__actions">
        {submitted && (
          <Link className="button" href={`/staff/responses/${response.id}/results`}>
            View their results
          </Link>
        )}
        <DownloadReportLink
          href={`/staff/responses/${response.id}/answers/report.pdf`}
          className="button button--secondary"
        >
          Download PDF
        </DownloadReportLink>
      </p>

      <AnswerSheet tree={tree} answers={answers} />

      <p className="answers-page__back answers-page__back--end">
        <Link href={adminHref}>Back to {participantId} in the admin panel</Link>
      </p>
    </div>
  )
}
