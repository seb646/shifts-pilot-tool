import { redirect } from 'next/navigation'
import React from 'react'

import { MIN_PASSWORD_LENGTH } from '@/lib/accounts'
import { getCurrentUser, homeFor } from '@/lib/session'
import { ChangePasswordForm } from './ChangePasswordForm'

export const metadata = { title: 'Choose a new password · SHIFTS Tool' }

/** Required after the research team sets a temporary password; participants only. */
export default async function ChangePasswordPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role !== 'participant' || !user.mustChangePassword) redirect(homeFor(user))
  return (
    <div className="page-narrow">
      <p className="kicker">Your account</p>
      <h1>Choose a new password</h1>
      <p className="lead">
        You signed in with a temporary password from the research team. Choose your own password
        to continue. Use at least {MIN_PASSWORD_LENGTH} characters.
      </p>
      <section className="card" aria-label="Choose a password">
        <ChangePasswordForm username={user.username} />
      </section>
    </div>
  )
}
