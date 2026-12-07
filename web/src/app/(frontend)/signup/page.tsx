import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { getCurrentUser, homeFor } from '@/lib/session'
import { SignupForm } from './SignupForm'

export const metadata = { title: 'Create an account · SHIFTS Tool' }

export default async function SignupPage() {
  const user = await getCurrentUser()
  if (user) redirect(homeFor(user))
  return (
    <div className="page-form">
      <section className="card" aria-labelledby="signup-heading">
        <p className="kicker">Create your account</p>
        <h1 id="signup-heading">Join the SHIFTS study</h1>
        <p>
          You don’t need an email address, and we don’t ask for your name. Keep your username and
          password somewhere safe so you can come back to your results.
        </p>
        <SignupForm />
        <p className="card__footer">
          Already have an account? <Link href="/login">Sign in</Link>
        </p>
      </section>
    </div>
  )
}
