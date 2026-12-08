import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { AreaSection, areaId } from '@/components/results/AreaSection'
import { ProfileCells } from '@/components/results/BandMeter'
import {
  AiNote,
  FeedbackFailed,
  FeedbackPending,
  GoalsTable,
  PriorityStrategies,
  References,
} from '@/components/results/Feedback'
import { PrintButton } from '@/components/results/PrintButton'
import { loadFeedback } from '@/lib/feedback/view'
import { BANDS, SECTION_NAMES } from '@/lib/scoring'
import { loadResultsView } from '@/lib/results/view'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { getResponseForUser } from '@/lib/survey/responses'

export const metadata = { title: 'Your results · SHIFTS Tool' }

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'long',
  timeZone: 'America/Toronto',
})

const AREA_NAMES = Object.values(SECTION_NAMES)
const AREA_NAME_PATTERN = new RegExp(`(${AREA_NAMES.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`)

/** The overview sentences with each research area's name in bold. */
function Emphasized({ text }: { text: string }) {
  return (
    <>
      {text.split(AREA_NAME_PATTERN).map((part, i) =>
        AREA_NAMES.includes(part) ? <strong key={i}>{part}</strong> : <React.Fragment key={i}>{part}</React.Fragment>,
      )}
    </>
  )
}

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

  const [view, feedback] = await Promise.all([
    loadResultsView(payload, user, response),
    loadFeedback(payload, response.id),
  ])
  const { submitted } = await searchParams
  const ai = feedback.view
  const lead = [...view.overview, view.priority].filter(Boolean).join(' ')
  const hasGoals = Boolean(ai?.goals.length)

  const toc = [
    ...(hasGoals ? [{ href: '#goals', label: 'Your goals' }] : []),
    ...view.areas.map((a) => ({ href: `#${areaId(a.key)}`, label: `${a.number}. ${a.name}` })),
    ...(ai?.priorities.length ? [{ href: '#priorities', label: '6. Advice for your priority' }] : []),
    ...(view.shareSuccesses ? [{ href: '#share', label: view.shareSuccesses.heading }] : []),
    ...(ai?.references.length ? [{ href: '#references', label: 'References' }] : []),
    { href: '#participation', label: 'Your participation' },
  ]

  return (
    <>
      <section className="results-hero" aria-labelledby="results-heading">
        <div className="results-hero__inner">
          {view.submittedAt && (
            <p className="results-hero__date">Submitted {dateFormat.format(new Date(view.submittedAt))}</p>
          )}
          <h1 id="results-heading">Your results</h1>
          {submitted && (
            <p className="results-hero__notice" role="status">
              Thank you. Your answers have been submitted.
            </p>
          )}
          {lead && (
            <p className="results-hero__lead">
              <Emphasized text={lead} />
            </p>
          )}
          <div className="results-hero__actions">
            {hasGoals && (
              <a className="button button--accent" href="#goals">
                See your goals
              </a>
            )}
            <PrintButton className="button button--on-dark">Print or save as PDF</PrintButton>
            <Link className="button button--on-dark results-hero__withdraw" href="/withdraw">
              Withdraw from the study
            </Link>
          </div>
        </div>
      </section>

      <div className="results-content">
        <section aria-labelledby="glance-heading" className="card profile">
          <div className="profile__head">
            <h2 id="glance-heading">Your level in each research area</h2>
            <p>Five levels, from Beginning to Transforming</p>
          </div>
          <div className="profile__scroll">
            <table className="profile__table">
              <caption className="visually-hidden">Your level in each research area</caption>
              <thead>
                <tr>
                  <th scope="col">Research area</th>
                  {BANDS.map((b, i) => (
                    <th scope="col" key={b.key}>
                      <span className="profile__band-number">{i + 1}</span> {b.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.areas.map((area) => (
                  <tr key={area.key}>
                    <th scope="row">
                      <a href={`#${areaId(area.key)}`}>{area.name}</a>
                      {(area.strongest || area.growth || area.priority) && (
                        <span className="profile__tags">
                          {area.strongest && <span className="pill pill--accent">Strongest</span>}
                          {area.growth && <span className="pill">Growth area</span>}
                          {area.priority && <span className="pill pill--ink">Your priority</span>}
                        </span>
                      )}
                    </th>
                    <ProfileCells level={area.level} bandLabel={area.bandLabel} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="disclosure profile__how">
            <summary>
              <svg className="disclosure__chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 6l6 6-6 6" />
              </svg>
              How your levels are calculated
            </summary>
            <p>
              Each rated question scores from 1 to 5; answers of “Unsure” or “Not applicable” aren’t
              counted. A grid question counts as one question, scored as the average of its rows.
              Your total in each area, as a share of the highest possible total, places you in one
              of five equal bands, from {BANDS[0]!.label} (the lowest fifth) to{' '}
              {BANDS[BANDS.length - 1]!.label} (the highest). Levels come directly from your answers:
              no AI is used to calculate them.
            </p>
          </details>
        </section>

        {feedback.about && <AiNote about={feedback.about} />}
        {feedback.state === 'pending' && <FeedbackPending />}
        {feedback.state === 'failed' && <FeedbackFailed canRetry={feedback.canRetry} />}

        <div className="results-body">
          <nav aria-label="On this page" className="toc">
            <p className="eyebrow">On this page</p>
            <ol>
              {toc.map((item) => (
                <li key={item.href}>
                  <a href={item.href}>{item.label}</a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="results-main">
            {ai && <GoalsTable goals={ai.goals} areas={view.areas} />}

            <section aria-labelledby="areas-heading" className="areas">
              <h2 id="areas-heading">Feedback by research area</h2>
              {view.areas.map((area) => (
                <AreaSection
                  key={area.key}
                  area={area}
                  institution={view.institution}
                  feedbackState={feedback.state}
                  feedback={ai?.areas[area.key as keyof typeof ai.areas] ?? null}
                />
              ))}
            </section>

            {ai && <PriorityStrategies priorities={ai.priorities} sentence={view.priority} />}

            {view.shareSuccesses && (
              <section id="share" aria-labelledby="share-heading" className="card share">
                <h2 id="share-heading">{view.shareSuccesses.heading}</h2>
                <p>
                  <Emphasized text={view.shareSuccesses.body} />
                </p>
                {view.shareSuccesses.tideText && <p className="share__tide">{view.shareSuccesses.tideText}</p>}
                {view.shareSuccesses.ctaLabel && view.shareSuccesses.ctaUrl && (
                  <p>
                    <a className="button" href={view.shareSuccesses.ctaUrl} rel="noreferrer">
                      {view.shareSuccesses.ctaLabel}
                    </a>
                  </p>
                )}
              </section>
            )}

            {ai && <References references={ai.references} />}

            <section id="participation" aria-labelledby="participation-heading" className="card participation">
              <p className="kicker">Your participation</p>
              <h2 id="participation-heading">Your results and your data</h2>
              <div className="participation__columns">
                <div>
                  <h3>Keep your results</h3>
                  <p>
                    Your results stay on this account. Sign in any time to see them again, or print
                    or save a copy to keep.
                  </p>
                  <PrintButton className="button">Print or save as PDF</PrintButton>
                </div>
                <div className="participation__withdraw">
                  <h3>Withdraw from the study</h3>
                  <p>You can withdraw at any time, for any reason. You don’t need to explain why. If you withdraw:</p>
                  <ul>
                    <li>the research team removes your survey responses, results and account</li>
                    <li>the survey and your results are no longer available on this account</li>
                  </ul>
                  <Link className="button button--secondary" href="/withdraw">
                    Withdraw from the study
                  </Link>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  )
}
