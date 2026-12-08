import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { getCurrentUser, homeFor } from '@/lib/session'
import { LoginForm } from './LoginForm'

export const metadata = { title: 'Sign in · SHIFTS Tool' }

/** For people coming back: new participants start from the welcome page instead. */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ signedOut?: string }>
}) {
  const user = await getCurrentUser()
  if (user) redirect(homeFor(user))
  const { signedOut } = await searchParams
  return (
    <div className="page-form">
      <section className="card" aria-labelledby="signin-heading">
        {signedOut && (
          <p className="status-banner" role="status">
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12l4 4 10-10" />
            </svg>
            You’ve signed out. Your answers are saved.
          </p>
        )}
        <p className="kicker">Welcome back</p>
        <h1 id="signin-heading">Continue your survey</h1>
        <p>
          Sign in with the username and password you chose. You’ll pick up where you left off, or
          see your results if you’ve finished.
        </p>
        <LoginForm />
        <p className="hint">Forgot your password? Ask the SHIFTS research team to reset it.</p>
        <p className="card__footer">
          New to the study? <Link href="/">Begin the survey</Link>
        </p>
      </section>
    </div>
  )
}
