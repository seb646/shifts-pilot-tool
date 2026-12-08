import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { getCurrentUser, homeFor } from '@/lib/session'

/**
 * The front door is the survey's first page: one full-screen introduction with a single main
 * action. Creating an account is the survey's first step (/signup); signing in is for people
 * coming back. Below the fold there is only the footer.
 */
export default async function HomePage() {
  const user = await getCurrentUser()
  if (user) redirect(homeFor(user))

  return (
    <section className="welcome-hero" aria-labelledby="welcome-heading">
      <div className="welcome-hero__inner">
        <h1 id="welcome-heading" className="welcome-hero__title">
          Reflect on your inclusive research practices
        </h1>
        <p className="welcome-hero__lead">
          A short self-assessment survey on equity, diversity, inclusion and accessibility in
          research. When you finish, you’ll get feedback for each area of your research, with
          literature and resources to explore.
        </p>
        <div className="welcome-hero__start">
          <Link className="button button--accent button--large" href="/signup">
            Begin the survey
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </Link>
          <p>
            You’ll need the signup code shown
            <br />
            by the research team.
          </p>
        </div>
        <p className="welcome-hero__meta">
          No name or email needed · Already started?{' '}
          <Link href="/login">Sign in to continue</Link>
        </p>
      </div>
    </section>
  )
}
