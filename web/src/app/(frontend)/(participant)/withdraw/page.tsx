import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { getCurrentUser } from '@/lib/session'
import { WithdrawForm } from './WithdrawForm'

export const metadata = { title: 'Withdraw from the study · SHIFTS Tool' }

export default async function WithdrawPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const { done } = await searchParams

  if (done || user.status !== 'active') {
    return (
      <div className="page-narrow">
        <p className="kicker">Your participation</p>
        <h1>Withdrawal requested</h1>
        <div className="card card--accent">
          <p role="status">
            Your request has been sent to the research team. They will remove your survey responses,
            results and account. The survey is no longer available on this account.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="page-narrow">
      <p className="kicker">Your participation</p>
      <h1>Withdraw from the study</h1>
      <p className="lead">
        You can withdraw at any time, for any reason. You don’t need to explain why.
      </p>
      <section className="card" aria-labelledby="withdraw-what">
        <h2 id="withdraw-what">What happens when you withdraw</h2>
        <ul>
          <li>The research team receives a request to remove your data.</li>
          <li>They remove your survey responses, results and account.</li>
          <li>The survey and your results are no longer available on this account.</li>
        </ul>
        <WithdrawForm />
        <p>
          <Link href="/survey">Go back without withdrawing</Link>
        </p>
      </section>
    </div>
  )
}
