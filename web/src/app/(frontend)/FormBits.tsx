'use client'

import React, { useEffect, useRef } from 'react'

/**
 * Error summary shown when a form submission fails. It takes focus and scrolls into view, so
 * the person sees it even when they submitted from the bottom of a long form, and screen
 * readers announce it.
 */
export function ErrorSummary({ errors }: { errors?: Record<string, string | undefined> }) {
  const ref = useRef<HTMLDivElement>(null)
  const messages = Object.entries(errors ?? {}).filter(([, m]) => m)
  const hasErrors = messages.length > 0
  // Each submission returns a new errors object, so this runs again on every failed attempt.
  useEffect(() => {
    if (!hasErrors || !ref.current) return
    ref.current.scrollIntoView({ block: 'start', behavior: 'smooth' })
    ref.current.focus({ preventScroll: true })
  }, [errors, hasErrors])
  if (!messages.length) return null
  return (
    <div className="error-summary" role="alert" tabIndex={-1} ref={ref}>
      <h2>There’s a problem</h2>
      <ul>
        {messages.map(([field, message]) => (
          <li key={field}>{field === 'form' ? message : <a href={`#${field}`}>{message}</a>}</li>
        ))}
      </ul>
    </div>
  )
}

type FieldProps = {
  id: string
  label: string
  hint?: string
  error?: string
  /** A small control shown inside the input's right edge (e.g. a "Generate one" link button). */
  inlineAction?: React.ReactNode
} & React.InputHTMLAttributes<HTMLInputElement>

export function Field({
  id,
  label,
  hint,
  error,
  inlineAction,
  'aria-describedby': extra,
  ...input
}: FieldProps) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`, extra]
    .filter(Boolean)
    .join(' ')
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="error" id={`${id}-error`}>
          <span className="visually-hidden">Error: </span>
          {error}
        </p>
      )}
      {inlineAction ? (
        <div className="field__control">
          <input
            id={id}
            name={id}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy || undefined}
            {...input}
          />
          {inlineAction}
        </div>
      ) : (
        <input
          id={id}
          name={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...input}
        />
      )}
    </div>
  )
}
