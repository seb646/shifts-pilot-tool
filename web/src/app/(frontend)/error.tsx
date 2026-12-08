'use client'

import Link from 'next/link'
import React, { useEffect } from 'react'

import { FOOTER } from '@/lib/site/footer'

/**
 * Shown inside the site layout when a page fails to render. Answers are saved as people go,
 * so the message says nothing was lost, offers to try again, and gives the team's email with
 * the error reference (the digest, which matches the server logs).
 */
export default function SiteError({
  error,
  retry,
  reset,
}: {
  error: unknown
  retry?: () => void
  reset?: () => void
}) {
  const digest =
    error instanceof Error && 'digest' in error && typeof error.digest === 'string' ? error.digest : null

  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="page-narrow">
      <p className="kicker">Something went wrong</p>
      <h1>Sorry, this page didn’t load</h1>
      <p className="lead">
        Something went wrong on our side. If you were taking the survey, the answers you’d already
        saved are safe.
      </p>
      <div className="actions">
        <button type="button" className="button--accent" onClick={() => (retry ?? reset)?.()}>
          Try again
        </button>
        <Link className="button button--secondary" href="/">
          Go to the home page
        </Link>
      </div>
      <p>
        If it keeps happening, email the research team at{' '}
        <a href={`mailto:${FOOTER.contact.email}`}>{FOOTER.contact.email}</a>
        {digest && (
          <>
            {' '}
            and mention reference <code>{digest}</code>
          </>
        )}
        .
      </p>
    </div>
  )
}
