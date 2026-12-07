import React from 'react'

import { surveyLockedFor } from '@/lib/accounts'
import { getCurrentUser } from '@/lib/session'

/** Withdrawn accounts see a notice instead of their results. */
export default async function ResultsLayout({ children }: { children: React.ReactNode }) {
  // Nested layouts render alongside the participant layout's redirect, so the user may be null.
  const user = await getCurrentUser()
  if (!user) return null
  if (surveyLockedFor(user)) {
    return (
      <div className="page-narrow">
        <h1>You’ve withdrawn from the study</h1>
        <p>
          Your request to remove your data has been sent to the research team. Your results are no
          longer available on this account.
        </p>
      </div>
    )
  }
  return <div className="results-page">{children}</div>
}
