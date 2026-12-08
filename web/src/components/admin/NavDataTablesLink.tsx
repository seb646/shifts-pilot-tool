'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

import { DATA_TABLES } from './dataTables'

/**
 * "Data tables" at the end of the System group (afterNavLinks). Marked current on /admin/data
 * and on the record collections it lists, whose own sidebar group is hidden.
 */
export function NavDataTablesLink() {
  const path = usePathname()
  const current =
    path === '/admin/data' || DATA_TABLES.some((slug) => path.startsWith(`/admin/collections/${slug}`))
  return (
    <Link
      href="/admin/data"
      className={`nav__link shifts-nav-data${current ? ' shifts-nav-current' : ''}`}
      aria-current={current ? 'page' : undefined}
    >
      <span className="nav__link-label">Data tables</span>
    </Link>
  )
}
