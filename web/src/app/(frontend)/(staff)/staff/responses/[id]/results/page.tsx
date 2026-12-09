import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { ResultsReport } from '@/components/results/ResultsReport'
import { loadFeedback } from '@/lib/feedback/view'
import { participantIdFor } from '@/lib/participants'
import { loadAreaPercents } from '@/lib/results/percents'
import { loadResultsView } from '@/lib/results/view'
import { getPayloadClient } from '@/lib/session'
import type { Response as ResponseDoc, User } from '@/payload-types'

export const metadata = {
  title: 'Participant results · SHIFTS Tool',
  robots: { index: false, follow: false },
}

const idOf = (v: unknown) =>
  v && typeof v === 'object' ? (v as { id: number }).id : (v as number | null | undefined)

/**
 * The research team's view of a participant's results page (staff only, via the layout).
 * Identified by participant ID, never username.
 */
export default async function StaffResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^\d+$/.test(id)) notFound()
  const payload = await getPayloadClient()
  const response = (await payload
    .findByID({ collection: 'responses', id: Number(id), depth: 0, overrideAccess: true })
    .catch(() => null)) as ResponseDoc | null
  if (!response) notFound()

  const userId = idOf(response.user)
  const participantId =
    response.participantId ?? (userId != null ? participantIdFor(userId) : `#${response.id}`)
  const adminHref = `/admin/collections/responses/${response.id}`
  const answersHref = `/staff/responses/${response.id}/answers`

  if (response.status !== 'submitted') {
    return (
      <div className="page-narrow">
        <p className="kicker">Research team view</p>
        <h1>No results yet for {participantId}</h1>
        <p>
          This response is still in progress. Results appear once the participant submits their
          answers.
        </p>
        <p>
          <Link href={answersHref}>See the answers saved so far</Link> ·{' '}
          <Link href={adminHref}>Back to {participantId} in the admin panel</Link>
        </p>
      </div>
    )
  }

  // The participant's institution picks the local resources, as on their own page.
  const user = (userId != null
    ? await payload
        .findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true })
        .catch(() => null)
    : null) as User | null
  const [view, feedback] = await Promise.all([
    loadResultsView(payload, { institution: user?.institution ?? response.institution ?? null }, response),
    loadFeedback(payload, response.id),
  ])
  const percents = await loadAreaPercents(payload, response.id)

  return (
    <div className="results-page">
      <ResultsReport
        view={view}
        feedback={feedback}
        percents={percents}
        staff={{
          participantId,
          answersHref,
          adminHref,
          reportHref: `/staff/responses/${response.id}/results/report.pdf`,
        }}
      />
    </div>
  )
}
