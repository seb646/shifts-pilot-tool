'use client'

import React, { useActionState } from 'react'

import { MIN_PASSWORD_LENGTH } from '@/lib/accounts'
import { type FormState, signupAction } from '../actions'
import { ErrorSummary, Field } from '../FormBits'

export function SignupForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(signupAction, {})
  const e = state.errors ?? {}
  return (
    <form action={action} noValidate>
      <ErrorSummary errors={e} />
      <Field
        id="code"
        label="Signup code"
        hint="The code shown on screen by the research team."
        error={e.code}
        defaultValue={state.values?.code}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        required
      />
      <Field
        id="username"
        label="Username"
        hint="Choose a name that doesn’t identify you, such as a nickname or random word. 3–32 letters, numbers, dots, hyphens or underscores."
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
        hint={`At least ${MIN_PASSWORD_LENGTH} characters. There is no email reset, so keep it somewhere safe.`}
        error={e.password}
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        required
      />
      <Field
        id="confirmPassword"
        label="Confirm password"
        error={e.confirmPassword}
        type="password"
        autoComplete="new-password"
        required
      />
      <button type="submit" disabled={pending} aria-disabled={pending}>
        {pending ? 'Creating your account…' : 'Create account'}
      </button>
    </form>
  )
}
