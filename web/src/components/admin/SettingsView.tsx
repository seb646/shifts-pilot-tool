import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

const PAGES = [
  {
    href: '/admin/globals/scoring-settings',
    name: 'Scoring',
    blurb: 'Band thresholds and how answers count. Save, then recompute all scores.',
  },
  {
    href: '/admin/globals/withdrawal-settings',
    name: 'Withdrawal settings',
    blurb: 'Delete or anonymize when a withdrawal is completed. Keep it in line with the consent form.',
  },
  {
    href: '/admin/data',
    name: 'Data tables',
    blurb: 'The rows behind responses and the library: scores, reports, answers, chunks and media.',
  },
]

/** /admin/settings: the pages that used to fill the sidebar's System group. */
export function SettingsView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, visibleEntities, permissions, locale } = initPageResult
  if (!req.user) redirect('/admin/login')
  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter className="shifts-data">
        <div className="shifts-page-head">
          <div>
            <h1>Settings</h1>
          </div>
        </div>
        <ul className="shifts-data__list">
          {PAGES.map((p) => (
            <li key={p.href}>
              <Link className="shifts-card shifts-data__item" href={p.href}>
                <span className="shifts-data__name">{p.name}</span>
                <span className="shifts-data__blurb">{p.blurb}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Gutter>
    </DefaultTemplate>
  )
}
