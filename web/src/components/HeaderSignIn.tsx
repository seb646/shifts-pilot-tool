'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

/** Signed-out header link for people coming back (hidden on the sign-in page itself). */
export function HeaderSignIn() {
  const pathname = usePathname()
  if (pathname === '/login') return null
  return (
    <nav aria-label="Account" className="account-nav">
      <Link href="/login" className="account-nav__signin">
        Already started? Sign in
      </Link>
    </nav>
  )
}
