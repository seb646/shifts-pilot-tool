import Link from 'next/link'
import React from 'react'

import { FOOTER } from '@/lib/site/footer'

/** The body of the participant site's 404 pages (not-found and global-not-found). */
export function NotFoundMessage() {
  return (
    <div className="page-narrow">
      <p className="kicker">Page not found</p>
      <h1>We can’t find that page</h1>
      <p className="lead">
        The link may be out of date, or the address may have a typo. If you were taking the survey,
        your saved answers are safe: sign in to pick up where you left off.
      </p>
      <div className="actions">
        <Link className="button button--accent" href="/login">
          Sign in to continue
        </Link>
        <Link className="button button--secondary" href="/">
          Go to the home page
        </Link>
      </div>
      <p>
        Still stuck? Email the research team at{' '}
        <a href={`mailto:${FOOTER.contact.email}`}>{FOOTER.contact.email}</a>.
      </p>
    </div>
  )
}
