import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { AnswerSheet } from '@/components/answers/AnswerSheet'
import { DownloadReportLink } from '@/components/results/DownloadReportLink'
import { currentSurvey } from '@/lib/survey/request'

export const metadata = { title: 'Your answers · SHIFTS Tool' }

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'long',
  timeZone: 'America/Toronto',
})

/** The participant's own submitted answers, read-only. */
export default async function AnswersPage() {
  const { response, tree, answers } = await currentSurvey()
  if (!response || !tree) redirect('/survey')
  // Before submitting, answers are still editable: the review page is where to check them.
  if (response.status !== 'submitted') redirect('/survey/review')

  return (
    <div className="answers-page page-narrow">
      <p className="answers-page__back">
        <Link href="/results">Back to your results</Link>
      </p>
      {response.submittedAt && (
        <p className="kicker">Submitted {dateFormat.format(new Date(response.submittedAt))}</p>
      )}
      <h1>Your answers</h1>
      <p>
        These are the answers you submitted, question by question. Submitted answers are final and
        can’t be changed.
      </p>
      <p className="answers-page__actions">
        <DownloadReportLink href="/results/answers/report.pdf" className="button button--secondary">
          Download PDF
        </DownloadReportLink>
      </p>

      <AnswerSheet tree={tree} answers={answers} />

      <p className="answers-page__back answers-page__back--end">
        <Link href="/results">Back to your results</Link>
      </p>
    </div>
  )
}
