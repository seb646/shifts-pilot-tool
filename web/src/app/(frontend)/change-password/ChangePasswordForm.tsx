'use client'

import React, { useActionState } from 'react'

import { changePasswordAction, type FormState } from '../actions'
import { ErrorSummary, Field } from '../FormBits'

export function ChangePasswordForm({ username }: { username: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(changePasswordAction, {})
  const e = state.errors ?? {}
  return (
    <form action={action} noValidate>
      <ErrorSummary errors={e} />
      {/* Lets password managers save the new password against the right account. */}
      <input type="text" name="username" value={username} autoComplete="username" readOnly hidden />
      <Field id="password" label="New password" error={e.password} type="password" autoComplete="new-password" required />
      <Field
        id="confirmPassword"
        label="Confirm new password"
        error={e.confirmPassword}
        type="password"
        autoComplete="new-password"
        required
      />
      <button type="submit" disabled={pending} aria-disabled={pending}>
        {pending ? 'Saving…' : 'Save and continue'}
      </button>
    </form>
  )
}
