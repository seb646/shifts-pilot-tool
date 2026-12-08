import { sql } from '@payloadcms/db-postgres'
import Link from 'next/link'
import type { ServerProps } from 'payload'
import React from 'react'

import { userIsAdmin } from '@/access'
import { embeddingModel, STANDIN_MODEL } from '@/lib/ai'
import { execSql } from '@/lib/db'

import { RetryFailedButton } from './RetryFailedButton'

const BASE = '/admin/collections/documents'

/** Failed-documents banner and status filters (with counts) above the Documents table. */
export async function LibraryListHeader({ payload, searchParams, user }: ServerProps) {
  const counts = await execSql(
    payload,
    sql`SELECT status, count(*)::int AS n, count(*) FILTER (WHERE excluded)::int AS excluded
        FROM documents GROUP BY status`,
  )
  const model = embeddingModel()
  const outdated = await execSql(
    payload,
    sql`SELECT count(*)::int AS n FROM chunks WHERE embedding IS NULL OR embedding_model IS DISTINCT FROM ${model}`,
  )
  const by = Object.fromEntries(counts.rows.map((r) => [String(r.status), Number(r.n)])) as Record<string, number>
  const total = Object.values(by).reduce((a, b) => a + b, 0)
  const excluded = counts.rows.reduce((n, r) => n + Number(r.excluded), 0)
  const stale = Number(outdated.rows[0]?.n ?? 0)

  // Which pill matches the list's current filter. Next passes the query string's keys as
  // they are ("where[status][equals]"), or nested if Payload parsed them; handle both.
  const params = (searchParams ?? {}) as Record<string, unknown>
  const filter = Object.entries(params).filter(([k]) => k.startsWith('where'))
  const text = JSON.stringify(filter)
  const current = !filter.length
    ? 'all'
    : text.includes('"failed"')
      ? 'failed'
      : text.includes('"pending"')
        ? 'processing'
        : text.includes('"embedded"')
          ? 'embedded'
          : text.includes('excluded')
            ? 'excluded'
            : null

  const pills = [
    { key: 'all', label: 'All', count: total, href: BASE, tone: 'neutral' },
    { key: 'embedded', label: 'Embedded', count: by.embedded ?? 0, href: `${BASE}?where[status][equals]=embedded`, tone: 'success' },
    {
      key: 'processing',
      label: 'Processing',
      count: (by.pending ?? 0) + (by.parsed ?? 0),
      href: `${BASE}?where[status][in][0]=pending&where[status][in][1]=parsed`,
      tone: 'warning',
    },
    { key: 'failed', label: 'Failed', count: by.failed ?? 0, href: `${BASE}?where[status][equals]=failed`, tone: 'danger' },
    { key: 'excluded', label: 'Excluded', count: excluded, href: `${BASE}?where[excluded][equals]=true`, tone: 'neutral' },
  ]

  const failed = by.failed ?? 0

  return (
    <div className="library-header">
      {failed > 0 && (current === 'all' || current === 'failed') && (
        <div className="shifts-banner shifts-banner--warn" role="status">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l10 18H2z" />
            <path d="M12 10v5M12 18h.01" />
          </svg>
          <p>
            <strong>
              {failed} {failed === 1 ? 'document' : 'documents'} failed to process.
            </strong>{' '}
            {failed === 1 ? 'It’s' : 'They’re'} left out of AI feedback until processed.
          </p>
          {current !== 'failed' && (
            <Link className="shifts-btn shifts-btn--small" href={`${BASE}?where[status][equals]=failed`}>
              Show failed
            </Link>
          )}
          {userIsAdmin(user as never) && <RetryFailedButton count={failed} />}
        </div>
      )}
      <nav className="library-header__filters" aria-label="Filter documents by status">
        {pills.map((p) => (
          <Link
            key={p.key}
            href={p.href}
            className={`library-header__tab library-header__tab--${p.tone}`}
            aria-current={current === p.key ? 'page' : undefined}
          >
            {p.label} <span>{p.count}</span>
          </Link>
        ))}
      </nav>
      {model === STANDIN_MODEL ? (
        <p className="library-header__note">
          No Cohere key is set, so documents use stand-in embeddings (word matching only). Add
          COHERE_API_KEY and run <code>pnpm library:embed</code> to embed with Cohere.
        </p>
      ) : (
        stale > 0 && (
          <p className="library-header__note">
            {stale} chunks aren’t embedded with {model} yet. Run <code>pnpm library:embed</code>.
          </p>
        )
      )}
    </div>
  )
}

/**
 * The Documents description, plus "Import spreadsheet" (admins only). The button is placed in
 * the page head beside Create New by CSS (.shifts-head-actions in custom.scss); Payload has no
 * slot there once its top bar is hidden.
 */
export function LibraryDescription({
  description,
  user,
}: ServerProps & { description?: unknown }) {
  return (
    <>
      {typeof description === 'string' && <div className="custom-view-description">{description}</div>}
      {userIsAdmin(user as never) && (
        <div className="shifts-head-actions">
          <Link className="shifts-btn" href="/admin/library/import">
            Import spreadsheet
          </Link>
        </div>
      )}
    </>
  )
}
