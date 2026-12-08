'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

/** "Dashboard" at the top of the sidebar, like the mockups; marked current on /admin. */
export function NavDashboardLink() {
  const current = usePathname() === '/admin'
  return (
    <Link
      href="/admin"
      className={`nav__link shifts-nav-home${current ? ' shifts-nav-current' : ''}`}
      aria-current={current ? 'page' : undefined}
    >
      <span className="nav__link-label">Dashboard</span>
    </Link>
  )
}
