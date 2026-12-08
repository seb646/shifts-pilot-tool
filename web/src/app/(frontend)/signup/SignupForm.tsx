'use client'

import Link from 'next/link'
import React, { useActionState, useState } from 'react'

import { MIN_PASSWORD_LENGTH } from '@/lib/accounts'
import { CODE_EXAMPLE, formatCodeAsTyped } from '@/lib/signupCode'
import { FOOTER } from '@/lib/site/footer'
import { type FormState, signupAction, suggestUsernameAction } from '../actions'
import { ErrorSummary, Field } from '../FormBits'

/** Formats the code in place as it's typed, keeping the caret where the person left it. */
function formatCodeInput(e: React.FormEvent<HTMLInputElement>) {
  const input = e.currentTarget
  const caret = input.selectionStart ?? input.value.length
  const formatted = formatCodeAsTyped(input.value)
  if (formatted === input.value) return
  const newCaret = formatCodeAsTyped(input.value.slice(0, caret)).length
  input.value = formatted
  input.setSelectionRange(newCaret, newCaret)
}

/** Fills the username field with a free, anonymous "shifts-1234" name from the server. */
function GenerateUsername() {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const generate = async () => {
    setBusy(true)
    setFailed(false)
    const name = await suggestUsernameAction().catch(() => null)
    setBusy(false)
    const input = document.getElementById('username') as HTMLInputElement | null
    if (!name || !input) return setFailed(true)
    input.value = name
    input.focus()
  }
  return (
    <button type="button" className="field__inline-action" onClick={generate} disabled={busy}>
      {busy ? 'Generating…' : failed ? 'Try again' : 'Generate one'}
    </button>
  )
}

export function SignupForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(signupAction, {})
  const e = state.errors ?? {}
  return (
    <form action={action} noValidate className="join-form">
      <ErrorSummary errors={e} />
      <Field
        id="code"
        label="Signup code"
        hint="Shown on screen by the research team."
        error={e.code}
        defaultValue={state.values?.code ? formatCodeAsTyped(state.values.code) : undefined}
        placeholder={`e.g., ${CODE_EXAMPLE}`}
        onInput={formatCodeInput}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        required
      />
      <Field
        id="username"
        label="Username"
        hint="Use our generated anonymized username, or pick something that doesn’t identify you. 3–32 letters, numbers, dots, hyphens or underscores."
        error={e.username}
        defaultValue={state.values?.username}
        inlineAction={<GenerateUsername />}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
      />
      <div className="field-row">
        <Field
          id="password"
          label="Password"
          error={e.password}
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          aria-describedby="password-rules"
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
      </div>
      <p className="hint field-row__hint" id="password-rules">
        At least {MIN_PASSWORD_LENGTH} characters. There’s no email reset, so keep it somewhere
        safe.
      </p>
      <div className={`checkbox checkbox--boxed${e.consent ? ' field--error' : ''}`}>
        <input
          type="checkbox"
          id="consent"
          name="consent"
          value="yes"
          aria-invalid={e.consent ? true : undefined}
          aria-describedby={e.consent ? 'consent-error' : undefined}
        />
        <label htmlFor="consent">
          I have read the study{' '}
          {FOOTER.consentFormUrl ? (
            <Link href={FOOTER.consentFormUrl} target="_blank" rel="noreferrer">
              consent form<span className="visually-hidden"> (opens in a new tab)</span>
            </Link>
          ) : (
            'consent form'
          )}{' '}
          and agree to take part.
          {e.consent && (
            <span className="error" id="consent-error">
              <span className="visually-hidden">Error: </span>
              {e.consent}
            </span>
          )}
        </label>
      </div>
      <div className="survey-nav">
        <Link className="button button--secondary" href="/">
          Back
        </Link>
        <button
          type="submit"
          className="survey-nav__next button--accent"
          disabled={pending}
          aria-disabled={pending}
        >
          {pending ? 'Setting up your account…' : 'Start the survey'}
        </button>
      </div>
    </form>
  )
}
