'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

import { DATA_TABLES } from './dataTables'

/** Stroke icons for the sidebar, drawn at 18px in the link's text colour. */
const ICONS: Record<string, React.ReactNode> = {
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="9" />
      <rect x="14" y="3" width="7" height="5" />
      <rect x="14" y="12" width="7" height="9" />
      <rect x="3" y="16" width="7" height="5" />
    </>
  ),
  responses: (
    <>
      <path d="M9 4h6v3H9z" />
      <path d="M15 5h3v16H6V5h3" />
      <path d="M9 12h6M9 16h4" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .8 3.2 2.6 3.6 5.2" />
    </>
  ),
  codes: (
    <>
      <path d="M3 10a2 2 0 0 0 0 4v4a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-4a2 2 0 0 1 0-4V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z" />
      <path d="M14 6v2M14 11v2M14 16v2" />
    </>
  ),
  withdraw: (
    <>
      <path d="M14 4h5v16h-5" />
      <path d="M10 8l-4 4 4 4" />
      <path d="M6 12h10" />
    </>
  ),
  survey: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17" />
    </>
  ),
  library: (
    <>
      <path d="M4 4h5v16H4zM9 4h5v16H9z" />
      <path d="M13.5 5.2l4.6-1.2 3 15.6-4.6 1.2z" />
    </>
  ),
  results: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M14 3v5h5M9 13h7M9 17h5" />
    </>
  ),
  settings: (
    <>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  audit: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3 2" />
    </>
  ),
}

type Item = {
  label: string
  href: string
  icon: keyof typeof ICONS
  /** Paths (prefixes) that count as this section; the href's own path is exact unless listed. */
  matches: string[]
  badge?: { count: number; tone: 'accent' | 'warn'; what: string }
}

const col = (slug: string) => `/admin/collections/${slug}`

const isCurrent = (path: string, item: Item) =>
  item.href === '/admin' ? path === '/admin' : item.matches.some((m) => path === m || path.startsWith(`${m}/`))

function NavItem({ item, path }: { item: Item; path: string }) {
  const current = isCurrent(path, item)
  const b = item.badge && item.badge.count > 0 ? item.badge : null
  return (
    <Link
      href={item.href}
      className={`nav__link shifts-nav-item${current ? ' shifts-nav-current' : ''}`}
      aria-current={current ? 'page' : undefined}
      aria-label={b ? `${item.label}, ${b.count} ${b.what}` : undefined}
    >
      <svg
        className="shifts-nav-item__icon"
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {ICONS[item.icon]}
      </svg>
      <span className="nav__link-label">{item.label}</span>
      {b && (
        <span className={`shifts-nav-badge shifts-nav-badge--${b.tone}`} aria-hidden="true">
          {b.count}
        </span>
      )}
    </Link>
  )
}

/**
 * The sidebar's main links (Sidebar B in the design canvas): Dashboard, then two quiet groups,
 * Pilot and Content, each link with an icon. Payload's own generated lists are hidden
 * (admin.group = false in lib/admin/polish.ts). Counts come from NavMenu on the server.
 */
export function NavMain({ openWithdrawals, failedDocuments }: { openWithdrawals: number; failedDocuments: number }) {
  const path = usePathname()
  const groups: { label: string | null; items: Item[] }[] = [
    { label: null, items: [{ label: 'Dashboard', href: '/admin', icon: 'dashboard', matches: [] }] },
    {
      label: 'Pilot',
      items: [
        { label: 'Responses', href: col('responses'), icon: 'responses', matches: [col('responses')] },
        { label: 'Participants', href: col('users'), icon: 'people', matches: [col('users'), '/admin/accounts', '/admin/account'] },
        { label: 'Signup codes', href: col('signup-codes'), icon: 'codes', matches: [col('signup-codes'), '/admin/signup-codes'] },
        {
          label: 'Withdrawals',
          href: col('withdrawal-requests'),
          icon: 'withdraw',
          matches: [col('withdrawal-requests')],
          badge: { count: openWithdrawals, tone: 'accent', what: 'open' },
        },
      ],
    },
    {
      label: 'Content',
      items: [
        {
          label: 'Survey',
          href: '/admin/survey',
          icon: 'survey',
          matches: ['/admin/survey', col('survey-versions'), col('survey-sections'), col('survey-questions')],
        },
        {
          label: 'Literature library',
          href: col('documents'),
          icon: 'library',
          matches: [col('documents'), '/admin/library'],
          badge: { count: failedDocuments, tone: 'warn', what: 'failed to process' },
        },
        { label: 'Results page', href: '/admin/globals/results-content', icon: 'results', matches: ['/admin/globals/results-content'] },
      ],
    },
  ]

  return (
    <div className="shifts-nav-main">
      {groups.map((g) => (
        <div key={g.label ?? 'top'} className="shifts-nav-group">
          {g.label && <p className="shifts-nav-group__label">{g.label}</p>}
          {g.items.map((item) => (
            <NavItem key={item.href} item={item} path={path} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Settings, at the bottom of the sidebar just above the account footer. */
export function NavBottom() {
  const path = usePathname()
  const items: Item[] = [
    {
      label: 'Settings',
      href: '/admin/settings',
      icon: 'settings',
      matches: [
        '/admin/settings',
        '/admin/globals/scoring-settings',
        '/admin/globals/withdrawal-settings',
        '/admin/data',
        ...DATA_TABLES.map(col),
      ],
    },
    // Audit log is hidden from the sidebar for now; the page is still at /admin/collections/audit-log.
  ]
  return (
    <div className="shifts-nav-bottom">
      {items.map((item) => (
        <NavItem key={item.href} item={item} path={path} />
      ))}
    </div>
  )
}
