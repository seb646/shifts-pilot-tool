/* eslint-disable @next/next/no-img-element */
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import shiftsWhite from '@/assets/brand/shifts-logo-white.png'
import tideLogo from '@/assets/brand/toronto-tide.svg'

import { PresentControls } from './PresentControls'
import { signupCodeStatus } from './StatusPill'

/** Where participants go, without the protocol: "shifts.example.ca/signup". */
async function signupAddress() {
  const base = process.env.APP_URL || `http://${(await headers()).get('host') ?? 'localhost:3000'}`
  try {
    const url = new URL('/signup', base)
    return `${url.host}${url.pathname}`
  } catch {
    return '/signup'
  }
}

/**
 * /admin/signup-codes/:id/present: a signup code full screen, for a projector in a session
 * (AD8 in the mockups). Esc or the Exit button goes back to the list.
 */
export async function SignupCodePresent({ initPageResult, params }: AdminViewServerProps) {
  const { req } = initPageResult
  if (!req.user) redirect('/admin/login')
  const segments = ((await params)?.segments ?? []) as string[]
  const id = segments[1]
  if (!id) notFound()

  const code = await req.payload
    .findByID({ collection: 'signup-codes', id, depth: 0, overrideAccess: false, user: req.user })
    .catch(() => null)
  if (!code) notFound()

  const { tone, label } = signupCodeStatus(code)
  const works = tone === 'active' || tone === 'pending'
  const address = await signupAddress()

  return (
    <div className="shifts-present" role="main">
      <header className="shifts-present__top">
        {/* The participant site's logo (SiteHeader), larger: SHIFTS | TIDE. */}
        <div className="shifts-present__brand">
          <img className="shifts-present__shifts" src={shiftsWhite.src} alt="SHIFTS" width={150} height={36} />
          <span className="shifts-present__rule" aria-hidden="true" />
          <img
            className="shifts-present__tide"
            src={tideLogo.src}
            alt="Toronto TIDE: Toronto Initiative for Diversity and Excellence"
            width={194}
            height={40}
          />
        </div>
        <PresentControls back="/admin/collections/signup-codes" />
      </header>

      {!works && (
        <p className="shifts-present__warning" role="alert">
          This code is {label.toLowerCase()}: participants can’t use it right now.
        </p>
      )}

      <div className="shifts-present__main">
        <h1>Join the SHIFTS study</h1>
        <p className="shifts-present__kicker">Your signup code</p>
        <div className="shifts-present__code">
          <span>{code.code}</span>
        </div>
        {code.label && <p className="shifts-present__label">{code.label}</p>}
      </div>

      <ol className="shifts-present__steps">
        <li>
          <span className="shifts-present__num">1</span>
          <span>
            Go to <strong>{address}</strong>
          </span>
        </li>
        <li>
          <span className="shifts-present__num">2</span>
          <span>Enter the code above</span>
        </li>
        <li>
          <span className="shifts-present__num">3</span>
          <span>
            Choose a <strong>username and password</strong>
          </span>
        </li>
      </ol>
    </div>
  )
}
