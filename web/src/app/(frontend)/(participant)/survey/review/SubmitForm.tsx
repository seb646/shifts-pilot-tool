'use client'

import Link from 'next/link'
import React, { useActionState, useEffect, useRef } from 'react'

import { type SubmitState, submitSurveyAction } from '../actions'

export function SubmitForm() {
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitSurveyAction, {})
  const summary = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (state.error || state.missing?.length) summary.current?.focus()
  }, [state])

  return (
    <form action={action} noValidate>
      {(state.error || state.missing?.length) && (
        <div className="error-summary" role="alert" tabIndex={-1} ref={summary}>
          <h2>There’s a problem</h2>
          {state.error && <p>{state.error}</p>}
          {state.missing?.length ? (
            <>
              <p>Answer these questions before you submit:</p>
              <ul>
                {state.missing.map((m) => (
                  <li key={m.href + m.text}>
                    <Link href={m.href}>{m.text}</Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      )}
      <div className="checkbox checkbox--boxed">
        <input type="checkbox" id="confirm" name="confirm" value="yes" />
        <label htmlFor="confirm">
          I’ve reviewed my answers and I’m ready to submit. I understand I can’t change them
          afterwards.
        </label>
      </div>
      <button type="submit" className="button--accent" disabled={pending} aria-disabled={pending}>
        {pending ? 'Submitting…' : 'Submit my answers'}
      </button>
    </form>
  )
}
