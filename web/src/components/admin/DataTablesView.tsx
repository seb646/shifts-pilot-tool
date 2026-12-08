import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps, CollectionSlug } from 'payload'
import React from 'react'

import { DATA_TABLES } from './dataTables'

const BLURBS: Record<(typeof DATA_TABLES)[number], string> = {
  scores: 'Section percentages for each submitted response. Participants see bands only.',
  reports: 'AI feedback for each submitted response, with the passages each part was given.',
  answers: 'Every stored answer. Matrix rows are stored one by one, e.g. II.3.b.',
  chunks: 'The library passages retrieval searches, in document order.',
  media: 'Files uploaded through the admin.',
}

/**
 * /admin/data: the raw record collections, which stay out of the sidebar to keep it short.
 * Most work happens from a response or a document; these are for checking the underlying rows.
 */
export async function DataTablesView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, visibleEntities, permissions, locale } = initPageResult
  if (!req.user) redirect('/admin/login')
  const payload = req.payload
  const visible = DATA_TABLES.filter((slug) => visibleEntities.collections.includes(slug as CollectionSlug))
  const tables = await Promise.all(
    visible.map(async (slug) => {
      const config = payload.collections[slug as CollectionSlug]?.config
      const label = config?.labels?.plural
      const total = await payload
        .count({ collection: slug as CollectionSlug, req, overrideAccess: false })
        .then((r) => r.totalDocs)
        .catch(() => null)
      return { slug, label: typeof label === 'string' ? label : slug, total }
    }),
  )

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter className="shifts-data">
        <div className="shifts-page-head">
          <div>
            <h1>Data tables</h1>
            <p>The rows behind responses and the library. Read-only except for media.</p>
          </div>
        </div>
        <ul className="shifts-data__list">
          {tables.map((t) => (
            <li key={t.slug}>
              <Link className="shifts-card shifts-data__item" href={`/admin/collections/${t.slug}`}>
                <span className="shifts-data__name">{t.label}</span>
                <span className="shifts-data__blurb">{BLURBS[t.slug]}</span>
                {t.total != null && (
                  <span className="shifts-data__count">
                    {t.total.toLocaleString('en-CA')} {t.total === 1 ? 'row' : 'rows'}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </Gutter>
    </DefaultTemplate>
  )
}
