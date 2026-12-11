import Link from 'next/link'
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
import { DownloadReportLink } from '@/components/results/DownloadReportLink'
import { ResultsToc, type TocItem } from '@/components/results/ResultsToc'
import type { FeedbackState } from '@/lib/feedback/view'
import type { ResultsView } from '@/lib/results/view'
import { BANDS, SECTION_NAMES } from '@/lib/scoring'

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'long',
  timeZone: 'America/Toronto',
})

/** TIDE's home page, for the "Our work" button under Share your successes. */
const TIDE_URL = 'https://www.toronto-tide.ca/'

const AREA_NAMES = Object.values(SECTION_NAMES)
const AREA_NAME_PATTERN = new RegExp(
  `(${AREA_NAMES.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
)

/** The overview sentences with each research area's name in bold. */
function Emphasized({ text }: { text: string }) {
  return (
    <>
      {text
        .split(AREA_NAME_PATTERN)
        .map((part, i) =>
          AREA_NAMES.includes(part) ? (
            <strong key={i}>{part}</strong>
          ) : (
            <React.Fragment key={i}>{part}</React.Fragment>
          ),
        )}
    </>
  )
}

/** Set when the research team is looking at a participant's results instead of the participant. */
export type StaffContext = {
  participantId: string
  answersHref: string
  adminHref: string
  /** The PDF route for this participant's results. */
  reportHref: string
}

/**
 * A participant's results, rendered on the server from stored scores. Band names and text reach
 * the browser, and each area's score only as how far its level bar is filled: the numbers are
 * never printed (they stay in the admin panel). The participant's /results page and
 * the research team's view of it both render this, so they always match. In the staff view, the
 * participant's own actions (withdraw, retry feedback, keep your results) are left out.
 */
export function ResultsReport({
  view,
  feedback,
  percents = {},
  justSubmitted = false,
  staff,
}: {
  view: ResultsView
  feedback: FeedbackState
  /** Each area's score as a percentage, to fill the level bars. Drawn, never printed. */
  percents?: Record<string, number>
  justSubmitted?: boolean
  staff?: StaffContext
}) {
  const ai = feedback.view
  const lead = [...view.overview, view.priority].filter(Boolean).join(' ')
  const hasGoals = Boolean(ai?.goals.length)
  // The PDF waits for the written feedback; the poller refreshes the page when it's ready.
  const canDownload = feedback.state !== 'pending'
  const reportHref = staff ? staff.reportHref : '/results/report.pdf'

  const toc: TocItem[] = [
    ...(hasGoals ? [{ id: 'goals', label: 'Your goals' }] : []),
    ...view.areas.map((a) => ({ id: areaId(a.key), number: a.number, label: a.name })),
    ...(ai?.priorities.length ? [{ id: 'priorities', number: '6', label: 'Further strategies' }] : []),
    ...(view.shareSuccesses ? [{ id: 'share', label: view.shareSuccesses.heading }] : []),
    ...(ai?.references.length ? [{ id: 'references', label: 'References' }] : []),
    ...(staff ? [] : [{ id: 'participation', label: 'Your participation' }]),
  ]

  return (
    <>
      <section className="results-hero" aria-labelledby="results-heading">
        <div className="results-hero__inner">
          {staff && (
            <div className="results-hero__staff" role="note">
              <svg
                className="results-hero__staff-icon"
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <p>
                <strong>Research team view.</strong> This is the participant’s results page, as
                they see it.
              </p>
              <Link className="results-hero__staff-back" href={staff.adminHref}>
                <span aria-hidden="true">← </span>Back to {staff.participantId} in the admin panel
              </Link>
            </div>
          )}
          {view.submittedAt && (
            <p className="results-hero__date">
              Submitted {dateFormat.format(new Date(view.submittedAt))}
            </p>
          )}
          <h1 id="results-heading">
            {staff ? `Results for ${staff.participantId}` : 'Your results'}
          </h1>
          {justSubmitted && !staff && (
            <p className="results-hero__notice" role="status">
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 12l4 4 10-10" />
              </svg>
              <span>
                <strong>Thank you.</strong> Your answers have been submitted.
              </span>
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
                See {staff ? 'the' : 'your'} goals
              </a>
            )}
            <Link
              className="button button--on-dark"
              href={staff ? staff.answersHref : '/results/answers'}
            >
              View {staff ? 'the' : 'your'} answers
            </Link>
            {canDownload && (
              <DownloadReportLink href={reportHref} className="button button--on-dark">
                Download PDF
              </DownloadReportLink>
            )}
            {!staff && (
              <Link className="results-hero__withdraw" href="/withdraw">
                Withdraw from the study
              </Link>
            )}
          </div>
        </div>
      </section>

      <div className="results-content">
        <section aria-labelledby="glance-heading" className="card profile">
          <div className="profile__head">
            <h2 id="glance-heading">Your progress in each research area</h2>
          </div>
          <div className="profile__scroll">
            <table className="profile__table">
              <caption className="visually-hidden">Your progress in each research area</caption>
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
                    <ProfileCells
                      level={area.level}
                      bandLabel={area.bandLabel}
                      percent={percents[area.key]}
                    />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="disclosure profile__how">
            <summary>
              <svg
                className="disclosure__chevron"
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 6l6 6-6 6" />
              </svg>
              How your levels are calculated
            </summary>
            <p>
              Each rated question scores from 1 to 5; answers of “Unsure” or “Not applicable” aren’t
              counted. A grid question counts as one question, scored as the average of its rows.
              Your total in each area, as a share of the highest possible total, places you in one
              of five equal bands, from {BANDS[0]!.label} (the lowest fifth) to{' '}
              {BANDS[BANDS.length - 1]!.label} (the highest). Levels come directly from your
              answers: no AI is used to calculate them.
            </p>
          </details>
        </section>

        {feedback.about && <AiNote about={feedback.about} />}
        {feedback.state === 'pending' && <FeedbackPending staff={Boolean(staff)} />}
        {feedback.state === 'failed' && (
          <FeedbackFailed canRetry={!staff && feedback.canRetry} staff={Boolean(staff)} />
        )}

        <div className="results-body">
          <ResultsToc items={toc} />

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
                {view.shareSuccesses.tideText && (
                  <p className="share__tide">{view.shareSuccesses.tideText}</p>
                )}
                <div className="actions">
                  {view.shareSuccesses.ctaLabel && view.shareSuccesses.ctaUrl && (
                    <a className="button" href={view.shareSuccesses.ctaUrl} rel="noreferrer">
                      {view.shareSuccesses.ctaLabel}
                    </a>
                  )}
                  <a className="button button--secondary" href={TIDE_URL} rel="noreferrer">
                    Our work<span className="visually-hidden"> at TIDE</span>
                  </a>
                </div>
              </section>
            )}

            {ai && <References references={ai.references} />}

            {!staff && (
              <section
                id="participation"
                aria-labelledby="participation-heading"
                className="card participation"
              >
                <p className="kicker">Your participation</p>
                <h2 id="participation-heading">Your results and your data</h2>
                <div className="participation__columns">
                  <div>
                    <h3>Keep your results</h3>
                    <p>
                      Your results stay on this account. Sign in any time to see them again, or
                      download a PDF copy to keep.{' '}
                      <Link href="/results/answers">See the answers you submitted</Link>, question
                      by question.
                    </p>
                    {canDownload && (
                      <DownloadReportLink href={reportHref} className="button">
                        Download PDF
                      </DownloadReportLink>
                    )}
                  </div>
                  <div className="participation__withdraw">
                    <h3>Withdraw from the study</h3>
                    <p>
                      You can withdraw at any time, for any reason. If you withdraw, the research
                      team deletes your survey responses, results, and account.
                    </p>
                    <Link className="button button--secondary" href="/withdraw">
                      Withdraw
                    </Link>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
