import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { getCurrentUser, homeFor } from '@/lib/session'

export default async function HomePage() {
  const user = await getCurrentUser()
  if (user) redirect(homeFor(user))
  return (
    <div className="split">
      <div className="split__intro">
        <p className="kicker">Toronto TIDE · University of Toronto</p>
        <h1 className="display">Reflect on your inclusive research practices</h1>
        <p className="lead">
          A reflective survey for researchers on equity, diversity, inclusion and accessibility in
          their research practice, from the SHIFTS Project. When you finish, you’ll get results for
          each area of your research, with resources to explore.
        </p>
      </div>
      <section className="card split__card" aria-labelledby="start-heading">
        <h2 id="start-heading">Get started</h2>
        <ul className="actions actions--stacked">
          <li>
            <Link className="button" href="/signup">
              Create an account
            </Link>
          </li>
          <li>
            <Link className="button button--secondary" href="/login">
              Sign in
            </Link>
          </li>
        </ul>
        <p className="hint">You’ll need the signup code shown by the research team.</p>
      </section>
    </div>
  )
}
