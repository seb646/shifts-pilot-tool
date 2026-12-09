import { redirect } from 'next/navigation'
import React from 'react'

import { ResultsReport } from '@/components/results/ResultsReport'
import { loadFeedback } from '@/lib/feedback/view'
import { loadAreaPercents } from '@/lib/results/percents'
import { loadResultsView } from '@/lib/results/view'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { getResponseForUser } from '@/lib/survey/responses'

export const metadata = { title: 'Your results · SHIFTS Tool' }

/** The participant's own results. */
export default async function ResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ submitted?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const payload = await getPayloadClient()
  const response = await getResponseForUser(payload, user.id)
  if (!response || response.status !== 'submitted') redirect('/survey')

  const [view, feedback] = await Promise.all([
    loadResultsView(payload, user, response),
    loadFeedback(payload, response.id),
  ])
  const percents = await loadAreaPercents(payload, response.id)
  const { submitted } = await searchParams
  return (
    <ResultsReport
      view={view}
      feedback={feedback}
      percents={percents}
      justSubmitted={Boolean(submitted)}
    />
  )
}
