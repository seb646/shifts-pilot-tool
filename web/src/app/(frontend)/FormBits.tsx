import React from 'react'

/** Error summary announced to screen readers when a form submission fails. */
export function ErrorSummary({ errors }: { errors?: Record<string, string | undefined> }) {
  const messages = Object.entries(errors ?? {}).filter(([, m]) => m)
  if (!messages.length) return null
  return (
    <div className="error-summary" role="alert" tabIndex={-1}>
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
} & React.InputHTMLAttributes<HTMLInputElement>

export function Field({ id, label, hint, error, ...input }: FieldProps) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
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
      <input
        id={id}
        name={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...input}
      />
    </div>
  )
}
