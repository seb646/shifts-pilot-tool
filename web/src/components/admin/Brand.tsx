/* eslint-disable @next/next/no-img-element */
import Link from 'next/link'
import React from 'react'

import shiftsWhite from '@/assets/brand/shifts-logo-white.png'
import shiftsMark from '@/assets/brand/shifts-mark-ink.png'
import tideLogo from '@/assets/brand/toronto-tide.svg'

/** The SHIFTS logo at the top of the admin sidebar; it links to the dashboard. */
export function NavBrand() {
  return (
    <Link className="shifts-brand" href="/admin">
      <img src={shiftsWhite.src} alt="SHIFTS admin home" width={133} height={32} />
    </Link>
  )
}

/**
 * The admin login page's brand and heading. On wide screens the brand is a navy panel beside
 * the form; on narrow ones it becomes the participant site's navy header bar (SHIFTS | TIDE)
 * over a white card. See .shifts-login-brand in custom.scss.
 */
export function Logo() {
  return (
    <>
      <div className="shifts-login-brand">
        <img className="shifts-login-brand__logo" src={shiftsWhite.src} alt="SHIFTS" width={200} height={48} />
        <div>
          <p className="shifts-login-brand__kicker">Research team access</p>
          <p className="shifts-login-brand__title">
            Supporting Holistic Inclusive Frameworks in Tertiary STEMM &amp; Social Sciences
          </p>
        </div>
        <img
          className="shifts-login-brand__tide"
          src={tideLogo.src}
          alt="Toronto TIDE: Toronto Initiative for Diversity and Excellence"
          width={194}
          height={40}
        />
      </div>
      <div className="shifts-login-head">
        <p className="shifts-kicker">Research team</p>
        <h1>Sign in to the admin</h1>
        <p>
          For SHIFTS research staff. Participants sign in on the <Link href="/login">survey site</Link>.
        </p>
      </div>
    </>
  )
}

/** The small mark in the top bar (shown when the sidebar is closed). */
export function Icon() {
  return <img className="shifts-icon" src={shiftsMark.src} alt="" width={34} height={26} />
}

/** Under the login form: accounts have no email, so resets go through another admin. */
export function LoginNote() {
  return <p className="shifts-login-note">Locked out? Ask another administrator to reset your password.</p>
}
