'use client'

import React, { useActionState } from 'react'

import { type FormState, loginAction } from '../actions'
import { ErrorSummary, Field } from '../FormBits'

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, {})
  const e = state.errors ?? {}
  return (
    <form action={action} noValidate>
      <ErrorSummary errors={e} />
      <Field
        id="username"
        label="Username"
        error={e.username}
        defaultValue={state.values?.username}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
      />
      <Field
        id="password"
        label="Password"
        error={e.password}
        type="password"
        autoComplete="current-password"
        required
      />
      <button type="submit" disabled={pending} aria-disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in and continue'}
      </button>
    </form>
  )
}
