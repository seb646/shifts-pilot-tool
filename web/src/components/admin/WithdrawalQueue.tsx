import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import type { Payload } from 'payload'
import React from 'react'

import { userIsAdmin } from '@/access'

import { Pill } from './StatusPill'
import { WithdrawalDetails } from './WithdrawalPanel'
import { WithdrawalNotes } from './WithdrawalNotes'

type Props = {
  payload: Payload
  user?: unknown
  searchParams?: Record<string, string | string[] | undefined>
}

const TZ = 'America/Toronto'
const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: TZ }) : '—'
const dayTime = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: TZ,
      })
    : '—'

const nameOf = (ref: unknown) =>
  ref && typeof ref === 'object' ? String((ref as { username?: string }).username ?? '') || null : null

/**
 * The Withdrawals list, replaced by a queue (AD7 in the mockups): requests on the left, open
 * ones first; the chosen request on the right with what completing it removes, notes and
 * "Complete withdrawal". ?id= picks a request; otherwise the oldest open one is shown.
 */
export async function WithdrawalQueue({ payload, user, searchParams }: Props) {
  const { docs } = await payload.find({
    collection: 'withdrawal-requests',
    depth: 1,
    pagination: false,
    sort: 'requestedAt',
    overrideAccess: false,
    user: user as never,
  })
  const open = docs.filter((d) => d.status === 'open')
  const done = docs.filter((d) => d.status !== 'open').reverse()
  const ordered = [...open, ...done]

  const wanted = typeof searchParams?.id === 'string' ? searchParams.id : null
  const current = ordered.find((d) => String(d.id) === wanted) ?? ordered[0]

  // Cohort and response status for the header line, while the account still exists.
  const account = current?.user && typeof current.user === 'object' ? current.user : null
  const response = account
    ? (
        await payload.find({
          collection: 'responses',
          where: { user: { equals: account.id } },
          depth: 0,
          limit: 1,
          sort: '-startedAt',
          select: { status: true },
        })
      ).docs[0]
    : undefined

  return (
    <Gutter className="shifts-wd-queue">
      <div className="shifts-page-head">
        <div>
          <h1>Withdrawal requests</h1>
        </div>
      </div>

      {!current ? (
        <div className="shifts-card">
          <p>No withdrawal requests yet. Participants can request one from their results page.</p>
        </div>
      ) : (
        <div className="shifts-wd-queue__layout">
          <nav className="shifts-card shifts-wd-queue__list" aria-label="Withdrawal requests">
            <ul>
              {ordered.map((d) => {
                const isCurrent = d.id === current.id
                const by = nameOf(d.completedBy)
                return (
                  <li key={d.id}>
                    <Link
                      href={`?id=${d.id}`}
                      scroll={false}
                      className={`shifts-wd-queue__item${isCurrent ? ' is-current' : ''}${d.status !== 'open' ? ' is-done' : ''}`}
                      aria-current={isCurrent ? 'true' : undefined}
                    >
                      <strong>{d.participantId ?? `Request ${d.id}`}</strong>
                      <span>
                        {d.status === 'open'
                          ? `Requested ${day(d.requestedAt)} · Open`
                          : `Completed ${day(d.completedAt)}${by ? ` by ${by}` : ''}`}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>

          <section className="shifts-card shifts-wd-queue__detail" aria-labelledby="wd-title">
            <div className="shifts-wd-queue__head">
              <h2 id="wd-title">{current.participantId ?? `Request ${current.id}`}</h2>
              <Pill value={current.status} />
            </div>
            <p className="shifts-wd-queue__meta">
              Requested {dayTime(current.requestedAt)}
              {account?.cohort ? ` · Cohort: ${account.cohort}` : ''}
              {account ? ` · Response: ${response ? response.status.replace(/_/g, ' ') : 'not started'}` : ''}
              {current.status !== 'open' && current.completedAt
                ? ` · Completed ${dayTime(current.completedAt)}${nameOf(current.completedBy) ? ` by ${nameOf(current.completedBy)}` : ''}`
                : ''}
            </p>
            <WithdrawalDetails
              key={current.id}
              id={current.id}
              embedded
              removed={(current.removed ?? null) as Record<string, number> | null}
              outcome={current.outcome ?? null}
            >
              <WithdrawalNotes
                key={`notes-${current.id}`}
                id={current.id}
                initial={current.notes ?? ''}
                editable={userIsAdmin(user as never)}
              />
            </WithdrawalDetails>
            <p className="shifts-wd-queue__record">
              <Link href={`/admin/collections/withdrawal-requests/${current.id}`}>Open the full record</Link>
            </p>
          </section>
        </div>
      )}
    </Gutter>
  )
}
