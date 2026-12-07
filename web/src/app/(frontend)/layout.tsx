import '@fontsource-variable/montserrat'
import '@fontsource-variable/nunito-sans'
import Link from 'next/link'
import React from 'react'

import { getCurrentUser } from '@/lib/session'
import { logoutAction } from './actions'
import './styles.css'

export const metadata = {
  title: 'SHIFTS Tool',
  description: 'A self-assessment of inclusive research practices, from the SHIFTS Project.',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  return (
    <html lang="en-CA">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <header className="site-header">
          <div className="site-header__inner">
            <Link href="/" className="brand">
              <span className="brand__name">SHIFTS</span>
              <span className="brand__rule" aria-hidden="true" />
              <span className="brand__tagline">
                Inclusive Research Self-Assessment
                <br />
                from <strong>Toronto TIDE</strong>
              </span>
            </Link>
            {user && (
              <nav aria-label="Account" className="account-nav">
                <span className="account-nav__user">
                  Signed in as <strong>{user.username}</strong>
                </span>
                <form action={logoutAction}>
                  <button type="submit" className="button--link">
                    Sign out
                  </button>
                </form>
              </nav>
            )}
          </div>
        </header>
        <main id="main" className="page" tabIndex={-1}>
          {children}
        </main>
        <footer className="site-footer">
          <div className="site-footer__inner">
            <p className="site-footer__mark">Toronto TIDE</p>
            <p>
              SHIFTS is a project of the Toronto Initiative for Diversity and Excellence (TIDE) at
              the University of Toronto.
            </p>
          </div>
        </footer>
      </body>
    </html>
  )
}
