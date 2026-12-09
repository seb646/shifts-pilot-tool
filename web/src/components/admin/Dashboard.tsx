import { sql } from '@payloadcms/db-postgres'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps, Payload } from 'payload'
import React from 'react'

import { userIsAdmin } from '@/access'
import { execSql } from '@/lib/db'

import { Pill } from './StatusPill'

const rows = async (payload: Payload, query: ReturnType<typeof sql>) => (await execSql(payload, query)).rows
const n = (v: unknown) => Number(v ?? 0)
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

const INSTITUTIONS: Record<string, string> = { uoft: 'U of T', york: 'York', other: 'Other' }

/** "Waiting 3 days" since a request was filed. */
const waiting = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  return days < 1 ? 'today' : `waiting ${plural(days, 'day')}`
}

const when = (iso: string) => {
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  return today
    ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Toronto' })
    : d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'America/Toronto' })
}

/** The admin home page: open withdrawals, pilot numbers, the newest responses, library status, codes. */
export async function Dashboard({ initPageResult }: AdminViewServerProps) {
  // Payload wraps the dashboard in its page template itself (unlike other custom views).
  const { req } = initPageResult
  if (!req.user) redirect('/admin/login')
  const payload = req.payload
  const admin = userIsAdmin(req.user as never)

  const [people] = await rows(
    payload,
    sql`SELECT count(*) FILTER (WHERE role = 'participant') AS participants,
               count(DISTINCT cohort) FILTER (WHERE role = 'participant' AND cohort IS NOT NULL) AS cohorts
        FROM users`,
  )
  const [responses] = await rows(
    payload,
    sql`SELECT count(*) FILTER (WHERE status = 'submitted') AS submitted,
               count(*) FILTER (WHERE status = 'in_progress') AS in_progress
        FROM responses`,
  )
  const library = await rows(payload, sql`SELECT status, count(*)::int AS n FROM documents GROUP BY status`)
  const lib = Object.fromEntries(library.map((r) => [String(r.status), n(r.n)]))
  const libTotal = library.reduce((t, r) => t + n(r.n), 0)
  const libWorking = n(lib.pending) + n(lib.parsed)
  // Open withdrawal requests, oldest first: participants are waiting on these.
  const pending = await rows(
    payload,
    sql`SELECT id, participant_id, requested_at FROM withdrawal_requests
        WHERE status = 'open' ORDER BY requested_at`,
  )
  // Feedback reports by status, for the fourth figure.
  const reportRows = await rows(payload, sql`SELECT status, count(*)::int AS n FROM reports GROUP BY status`)
  const reports = Object.fromEntries(reportRows.map((r) => [String(r.status), n(r.n)]))
  const reportsWorking = n(reports.queued) + n(reports.generating)
  const codes = admin
    ? await rows(
        payload,
        sql`SELECT id, code, label, cohort, use_count FROM signup_codes
            WHERE active AND (expires_at IS NULL OR expires_at > now())
            ORDER BY created_at DESC LIMIT 4`,
      )
    : []
  const latest = (
    await payload.find({
      collection: 'responses',
      sort: '-startedAt',
      limit: 8,
      depth: 0,
      select: { participantId: true, cohort: true, institution: true, status: true, startedAt: true, submittedAt: true },
    })
  ).docs

  const participants = n(people?.participants)
  const submitted = n(responses?.submitted)
  const openWithdrawals = pending.length

  const pct = participants ? Math.round((submitted / participants) * 100) : 0
  const legend = [
    { key: 'embedded', label: 'Embedded', count: n(lib.embedded), href: '/admin/collections/documents?where[status][equals]=embedded' },
    { key: 'working', label: 'Processing', count: libWorking, href: null },
    { key: 'failed', label: 'Failed', count: n(lib.failed), href: '/admin/collections/documents?where[status][equals]=failed' },
  ]

  return (
    <Gutter className="shifts-dash">
      <div className="shifts-topbar">
        <form className="shifts-search" method="get" action="/admin/collections/responses" role="search">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <label className="visually-hidden" htmlFor="dash-search">
            Find a response by participant ID
          </label>
          <input id="dash-search" type="search" name="search" placeholder="Find a participant ID, e.g. P-0010" />
        </form>
        <div className="shifts-page-head__actions">
          <Link className="shifts-btn" href="/admin/collections/responses">
            Export responses
          </Link>
          {admin && (
            <Link className="shifts-btn shifts-btn--primary" href="/admin/collections/signup-codes/create">
              New signup code
            </Link>
          )}
        </div>
      </div>

      <div className="shifts-page-head">
        <div>
          <h1>Dashboard</h1>
        </div>
      </div>

      {openWithdrawals > 0 && (
        <section className="shifts-wd-alert" aria-labelledby="wd-alert">
          <div className="shifts-wd-alert__body">
            <h2 id="wd-alert">
              {openWithdrawals === 1
                ? '1 participant has asked to withdraw'
                : `${openWithdrawals} participants have asked to withdraw`}
            </h2>
            <p>Their account and answers are kept until someone completes the withdrawal. Exports already leave them out.</p>
            <ul>
              {pending.slice(0, 5).map((w) => (
                <li key={String(w.id)}>
                  <Link href={`/admin/collections/withdrawal-requests?id=${w.id}`}>
                    {String(w.participant_id ?? `Request ${w.id}`)}
                  </Link>
                  <span>
                    requested {when(String(w.requested_at))} · {waiting(String(w.requested_at))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <Link className="shifts-btn shifts-btn--accent" href="/admin/collections/withdrawal-requests">
            Review {openWithdrawals === 1 ? 'request' : 'requests'}
          </Link>
        </section>
      )}

      <div className="shifts-stats">
        <div className="shifts-card shifts-stat">
          <p className="shifts-stat__label">Participants</p>
          <p className="shifts-stat__value">{participants}</p>
          <p className="shifts-stat__note">Across {plural(n(people?.cohorts), 'cohort')}</p>
        </div>
        <div className="shifts-card shifts-stat">
          <p className="shifts-stat__label">Submitted</p>
          <p className="shifts-stat__value">{submitted}</p>
          <div className="shifts-meter" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </div>
          <p className="shifts-stat__note">{participants ? `${pct}% of participants` : 'No participants yet'}</p>
        </div>
        <div className="shifts-card shifts-stat">
          <p className="shifts-stat__label">In progress</p>
          <p className="shifts-stat__value">{n(responses?.in_progress)}</p>
          <p className="shifts-stat__note">Started, not yet submitted</p>
        </div>
        <div className="shifts-card shifts-stat">
          <p className="shifts-stat__label">Feedback reports</p>
          <p className="shifts-stat__value">{n(reports.ready)}</p>
          <p className="shifts-stat__note">
            {n(reports.failed) > 0 ? (
              <Link href="/admin/collections/reports?where[status][equals]=failed">
                {plural(n(reports.failed), 'failed', 'failed')}
              </Link>
            ) : (
              'Ready to read'
            )}
            {reportsWorking > 0 ? ` · ${reportsWorking} being written` : ''}
          </p>
        </div>
      </div>

      <div className="shifts-dash__cols">
        <div className="shifts-dash__main">
          <section className="shifts-card shifts-card--flush" aria-labelledby="dash-responses">
            <div className="shifts-card__head">
              <h2 id="dash-responses">Responses</h2>
              <Link href="/admin/collections/responses">All responses</Link>
            </div>
            {latest.length ? (
              <div className="shifts-dash-responses">
                <table>
                  <caption className="visually-hidden">Newest responses first</caption>
                  <thead>
                    <tr>
                      <th scope="col">Participant</th>
                      <th scope="col">Cohort</th>
                      <th scope="col">Institution</th>
                      <th scope="col">Status</th>
                      <th scope="col">Started</th>
                      <th scope="col">Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {latest.map((r) => (
                      <tr key={r.id}>
                        <th scope="row">
                          <Link href={`/admin/collections/responses/${r.id}`}>{r.participantId ?? `#${r.id}`}</Link>
                        </th>
                        <td>{r.cohort || <span className="shifts-empty">—</span>}</td>
                        <td>{r.institution ? INSTITUTIONS[r.institution] : <span className="shifts-empty">—</span>}</td>
                        <td>
                          <Pill value={r.status} />
                        </td>
                        <td>{when(r.startedAt)}</td>
                        <td>{r.submittedAt ? when(r.submittedAt) : <span className="shifts-empty">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="shifts-muted shifts-card__pad">No responses yet.</p>
            )}
          </section>
        </div>

        <div className="shifts-dash__side">
          <section className="shifts-card shifts-library" aria-labelledby="library">
            <div className="shifts-card__head shifts-card__head--plain">
              <h2 id="library">Literature library</h2>
              <Link href="/admin/collections/documents">Open</Link>
            </div>
            <p className="shifts-library__total">
              <strong>{libTotal.toLocaleString('en-CA')}</strong> {libTotal === 1 ? 'document' : 'documents'}
            </p>
            <div className="shifts-bar" aria-hidden="true">
              <span className="shifts-bar__ok" style={{ flexGrow: n(lib.embedded) }} />
              <span className="shifts-bar__wait" style={{ flexGrow: libWorking }} />
              <span className="shifts-bar__fail" style={{ flexGrow: n(lib.failed) }} />
            </div>
            <dl className="shifts-legend">
              {legend.map((l) => (
                <div key={l.key} className={`shifts-legend__row shifts-legend__row--${l.key}`}>
                  <dt>{l.href && l.count ? <Link href={l.href}>{l.label}</Link> : l.label}</dt>
                  <dd>{l.count}</dd>
                </div>
              ))}
            </dl>
          </section>

          {admin && (
            <section className="shifts-card shifts-card--flush" aria-labelledby="codes">
              <div className="shifts-card__head">
                <h2 id="codes">Active signup codes</h2>
                <Link href="/admin/collections/signup-codes">Manage</Link>
              </div>
              {codes.length ? (
                <ul className="shifts-codes">
                  {codes.map((c) => (
                    <li key={String(c.id)}>
                      <Link href={`/admin/collections/signup-codes/${c.id}`} className="shifts-code">
                        {String(c.code)}
                      </Link>
                      <span className="shifts-muted">
                        {[c.label || c.cohort, plural(n(c.use_count), 'use')].filter(Boolean).join(' · ')}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="shifts-muted shifts-card__pad">No active codes.</p>
              )}
            </section>
          )}
        </div>
      </div>
    </Gutter>
  )
}
