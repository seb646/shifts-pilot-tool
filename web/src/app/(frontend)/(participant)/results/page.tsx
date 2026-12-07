import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { AreaSection, areaId } from '@/components/results/AreaSection'
import { BandMeter } from '@/components/results/BandMeter'
import { BANDS } from '@/lib/scoring'
import { loadResultsView } from '@/lib/results/view'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { getResponseForUser } from '@/lib/survey/responses'

export const metadata = { title: 'Your results · SHIFTS Tool' }

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'long',
  timeZone: 'America/Toronto',
})

/**
 * The participant's results, rendered on the server from stored scores. Only band names and
 * text reach the browser; percentages stay in the admin panel.
 */
export default async function ResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ submitted?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const payload = await getPayloadClient()
  const response = await getResponseForUser(payload, user.id)
  if (!response || response.status !== 'submitted') redirect('/survey')

  const view = await loadResultsView(payload, user, response)
  const { submitted } = await searchParams

  return (
    <>
      <div className="results-intro">
        {view.submittedAt && (
          <p className="results-date">Submitted {dateFormat.format(new Date(view.submittedAt))}</p>
        )}
        <h1>Your results</h1>
        {submitted && (
          <p className="notice" role="status">
            Thank you. Your answers have been submitted.
          </p>
        )}
        {(view.overview.length > 0 || view.priority) && (
          <p className="lead">{[...view.overview, view.priority].filter(Boolean).join(' ')}</p>
        )}
      </div>

      <section aria-labelledby="glance-heading" className="glance">
        <h2 id="glance-heading" className="eyebrow">
          At a glance
        </h2>
        <table className="glance__table">
          <caption className="visually-hidden">Your level in each research area</caption>
          <thead className="visually-hidden">
            <tr>
              <th scope="col">Research area</th>
              <th scope="col">Level</th>
            </tr>
          </thead>
          <tbody>
            {view.areas.map((area) => (
              <tr key={area.key}>
                <th scope="row">
                  <a href={`#${areaId(area.key)}`}>{area.name}</a>
                  {area.strongest && <span className="tag">Strongest</span>}
                  {area.growth && <span className="tag tag--muted">Growth area</span>}
                  {area.priority && <span className="tag">Priority</span>}
                </th>
                <td>
                  <span className="glance__level">
                    <BandMeter level={area.level} />
                    <span className={area.assessed ? undefined : 'glance__none'}>
                      {area.bandLabel ?? 'Not assessed'}
                    </span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="glance__legend">
          Levels, from first to fifth: {BANDS.map((b) => b.label).join(', ')}.
        </p>
      </section>

      <div className="results-body">
        <nav aria-label="On this page" className="toc">
          <p className="eyebrow">On this page</p>
          <ul>
            {view.areas.map((area) => (
              <li key={area.key}>
                <a href={`#${areaId(area.key)}`}>
                  <span className="toc__number" aria-hidden="true">
                    {area.number}
                  </span>
                  {area.name}
                </a>
              </li>
            ))}
            {view.shareSuccesses && (
              <li>
                <a href="#share">
                  <span className="toc__number" aria-hidden="true">
                    —
                  </span>
                  {view.shareSuccesses.heading}
                </a>
              </li>
            )}
          </ul>
        </nav>

        <div className="results-main">
          {view.areas.map((area) => (
            <AreaSection key={area.key} area={area} institution={view.institution} />
          ))}

          {view.shareSuccesses && (
            <section id="share" aria-labelledby="share-heading" className="area area--share">
              <h2 id="share-heading">{view.shareSuccesses.heading}</h2>
              <p>{view.shareSuccesses.body}</p>
              {view.shareSuccesses.tideText && <p>{view.shareSuccesses.tideText}</p>}
              {view.shareSuccesses.ctaLabel && view.shareSuccesses.ctaUrl && (
                <p>
                  <a className="button" href={view.shareSuccesses.ctaUrl} rel="noreferrer">
                    {view.shareSuccesses.ctaLabel}
                  </a>
                </p>
              )}
            </section>
          )}

          <section aria-labelledby="participation-heading" className="area area--quiet">
            <h2 id="participation-heading">Your participation</h2>
            <p>
              Your results stay here: sign in any time to see them again. You can also{' '}
              <Link href="/withdraw">withdraw from the study</Link>.
            </p>
          </section>
        </div>
      </div>
    </>
  )
}
