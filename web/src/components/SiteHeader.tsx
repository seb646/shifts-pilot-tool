import Link from 'next/link'
import React from 'react'

import { logoutAction } from '@/app/(frontend)/actions'
import shiftsLogo from '@/assets/brand/shifts-logo-white.png'
import tideLogo from '@/assets/brand/toronto-tide.svg'
import { HeaderSignIn } from '@/components/HeaderSignIn'

/**
 * The participant site's navy header: SHIFTS | TIDE, then either "Already started? Sign in" or
 * who is signed in with Sign out. Used by the site layout and by the 404 page, which renders
 * outside the layout.
 */
export function SiteHeader({ username }: { username?: string | null }) {
  return (
    <header className="site-header" id="top">
      <div className="site-header__inner">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand marks, no resizing needed */}
          <img className="brand__shifts" src={shiftsLogo.src} alt="SHIFTS" width={150} height={36} />
          <span className="brand__rule" aria-hidden="true" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="brand__tide"
            src={tideLogo.src}
            alt="Toronto TIDE: Toronto Initiative for Diversity and Excellence"
            width={194}
            height={40}
          />
        </Link>
        {username ? (
          <nav aria-label="Account" className="account-nav">
            <span className="account-nav__user">
              Signed in as <strong>{username}</strong>
            </span>
            <form action={logoutAction}>
              <button type="submit" className="button--link">
                Sign out
              </button>
            </form>
          </nav>
        ) : (
          <HeaderSignIn />
        )}
      </div>
    </header>
  )
}
