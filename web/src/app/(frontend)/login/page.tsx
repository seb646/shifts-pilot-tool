import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { getCurrentUser, homeFor } from '@/lib/session'
import { LoginForm } from './LoginForm'

export const metadata = { title: 'Sign in · SHIFTS Tool' }

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ signedOut?: string }>
}) {
  const user = await getCurrentUser()
  if (user) redirect(homeFor(user))
  const { signedOut } = await searchParams
  return (
    <div className="split">
      <div className="split__intro">
        <p className="kicker">Toronto TIDE · University of Toronto</p>
        <p className="display">Reflect on your inclusive research practices</p>
        <p className="lead">
          SHIFTS is a self-assessment tool for researchers to reflect on their current practices
          related to equity, diversity, inclusion and accessibility (EDIA) in research, and to plan
          next steps.
        </p>
      </div>
      <section className="card split__card" aria-labelledby="signin-heading">
        <h1 id="signin-heading">Sign in</h1>
        {signedOut && (
          <p className="notice" role="status">
            You’ve signed out.
          </p>
        )}
        <LoginForm />
        <p className="card__footer">
          Have a signup code from the research team? <Link href="/signup">Create an account</Link>
        </p>
        <p className="hint">Forgot your password? Ask the SHIFTS research team to reset it.</p>
      </section>
    </div>
  )
}
