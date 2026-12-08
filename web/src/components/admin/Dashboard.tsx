import { sql } from '@payloadcms/db-postgres'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps, Payload } from 'payload'
import React from 'react'

import { userIsAdmin } from '@/access'
import { execSql } from '@/lib/db'

const rows = async (payload: Payload, query: ReturnType<typeof sql>) => (await execSql(payload, query)).rows
const n = (v: unknown) => Number(v ?? 0)
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

const VERBS: Record<string, string> = {
  create: 'created',
  update: 'updated',
  delete: 'deleted',
  reset: 'reset',
  retry: 'retried processing of',
  refetch: 're-fetched',
  import: 'imported into',
  recompute: 'recomputed',
  publish: 'published',
  duplicate: 'duplicated',
  export: 'exported',
  complete: 'completed',
  'temporary-password': 'set a temporary password for',
}
const NOUNS: Record<string, string> = {
  users: 'an account',
  'signup-codes': 'a signup code',
  'withdrawal-requests': 'a withdrawal request',
  responses: 'a response',
  documents: 'a library document',
  'survey-versions': 'a survey version',
  'survey-questions': 'a survey question',
  'survey-sections': 'a survey section',
  'scoring-settings': 'the scoring settings',
  'withdrawal-settings': 'the withdrawal settings',
  scores: 'scores',
}

/** "signup-codes.create" → "created a signup code". */
function describe(action: string, target: string) {
  const [collection = target, verb = ''] = action.split('.')
  if (action === 'documents.import') return 'imported library documents'
  if (action === 'documents.retry-failed') return 'retried failed library documents'
  if (action === 'responses.export') return 'exported responses'
  if (action === 'users.bulk-create') return 'created accounts in bulk'
  const noun = NOUNS[collection] ?? collection.replace(/-/g, ' ')
  return `${VERBS[verb] ?? verb} ${noun}`
}

/** Self-signups are logged with the actor "signup"; show them as a participant. */
const actor = (label: unknown) => {
  const name = String(label ?? 'system')
  return name === 'signup'
    ? { name: 'A participant', initials: 'P', staff: false }
    : { name, initials: name.slice(0, 2).toUpperCase(), staff: true }
}

const when = (iso: string) => {
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  return today
    ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Toronto' })
    : d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'America/Toronto' })
}

/** The admin home page: pilot numbers, what needs attention, recent activity, library status. */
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
  const [withdrawals] = await rows(
    payload,
    sql`SELECT count(*) AS open FROM withdrawal_requests WHERE status = 'open'`,
  )
  const expiring = await rows(
    payload,
    sql`SELECT id, code, expires_at FROM signup_codes
        WHERE active AND expires_at BETWEEN now() AND now() + interval '7 days' ORDER BY expires_at`,
  )
  const codes = admin
    ? await rows(
        payload,
        sql`SELECT id, code, label, cohort, use_count FROM signup_codes
            WHERE active AND (expires_at IS NULL OR expires_at > now())
            ORDER BY created_at DESC LIMIT 4`,
      )
    : []
  const activity = admin
    ? await rows(
        payload,
        sql`SELECT actor_label, action, target_collection, at FROM audit_log ORDER BY at DESC LIMIT 6`,
      )
    : []

  const participants = n(people?.participants)
  const submitted = n(responses?.submitted)
  const openWithdrawals = n(withdrawals?.open)

  const attention: { text: string; href: string; action: string }[] = []
  if (openWithdrawals)
    attention.push({
      text: `${plural(openWithdrawals, 'withdrawal request')} waiting`,
      href: '/admin/collections/withdrawal-requests?where[status][equals]=open',
      action: 'Review',
    })
  if (lib.failed)
    attention.push({
      text: `${plural(lib.failed, 'library document')} failed to process`,
      href: '/admin/collections/documents?where[status][equals]=failed',
      action: 'Review',
    })
  for (const code of expiring)
    attention.push({
      text: `Code ${code.code} expires ${when(String(code.expires_at))}`,
      href: `/admin/collections/signup-codes/${code.id}`,
      action: 'Extend',
    })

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
          <p className="shifts-kicker">SHIFTS pilot</p>
          <h1>Dashboard</h1>
          <p>Where the pilot stands today. Figures update each time you open this page.</p>
        </div>
      </div>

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
          <p className="shifts-stat__label">Withdrawal requests</p>
          <p className="shifts-stat__value">{openWithdrawals}</p>
          <p className="shifts-stat__note">
            {openWithdrawals ? (
              <Link href="/admin/collections/withdrawal-requests?where[status][equals]=open">Review</Link>
            ) : (
              'None open'
            )}
          </p>
        </div>
      </div>

      <div className="shifts-dash__cols">
        <div className="shifts-dash__main">
          <section
            className={`shifts-card shifts-attention${attention.length ? ' shifts-attention--warn' : ''}`}
            aria-labelledby="attention"
          >
            <h2 id="attention">Needs attention</h2>
            {attention.length ? (
              <ul>
                {attention.map((a) => (
                  <li key={a.text}>
                    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 3l10 18H2z" />
                      <path d="M12 10v5M12 18h.01" />
                    </svg>
                    <span>{a.text}</span>
                    <Link className="shifts-btn shifts-btn--small" href={a.href}>
                      {a.action}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="shifts-muted">Nothing needs attention.</p>
            )}
          </section>

          {admin && (
            <section className="shifts-card shifts-card--flush" aria-labelledby="activity">
              <div className="shifts-card__head">
                <h2 id="activity">Recent activity</h2>
                <Link href="/admin/collections/audit-log">Full audit log</Link>
              </div>
              {activity.length ? (
                <ul className="shifts-activity">
                  {activity.map((a, i) => {
                    const who = actor(a.actor_label)
                    return (
                      <li key={i}>
                        <span className={`shifts-avatar${who.staff ? ' shifts-avatar--staff' : ''}`} aria-hidden="true">
                          {who.initials}
                        </span>
                        <span className="shifts-activity__text">
                          <strong>{who.name}</strong> {describe(String(a.action), String(a.target_collection))}
                        </span>
                        <span className="shifts-activity__when">{when(String(a.at))}</span>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="shifts-muted shifts-card__pad">No activity yet.</p>
              )}
            </section>
          )}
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
