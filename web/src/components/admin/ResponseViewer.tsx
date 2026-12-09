import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import type { DocumentViewServerProps } from 'payload'
import React from 'react'

import { userIsAdmin } from '@/access'
import { labelledAnswers, type LabelledAnswer } from '@/lib/admin/answers'
import { apaReferenceText } from '@/lib/feedback/apa'
import { withReferenceDetails } from '@/lib/feedback/referenceDetails'
import { partsToString, renderFeedback, type RenderedText } from '@/lib/feedback/render'
import { getReportFor } from '@/lib/feedback/store'
import type { ReportContent } from '@/lib/feedback/types'
import { participantIdFor } from '@/lib/participants'
import { BANDS, SECTION_NAMES } from '@/lib/scoring'
import { getScoresFor } from '@/lib/scoring/store'
import { loadAnswers } from '@/lib/survey/responses'
import { loadSurveyTree } from '@/lib/survey/versions'
import type { Response as ResponseDoc } from '@/payload-types'

import { ResponseActions } from './ResponseActions'
import { Pill } from './StatusPill'

const plural = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`

const INSTITUTIONS: Record<string, string> = { uoft: 'U of T', york: 'York', other: 'Other' }

const when = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleString('en-CA', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'America/Toronto',
      })
    : '—'

const idOf = (v: unknown) => (v && typeof v === 'object' ? (v as { id: number }).id : (v as number | null))

const Text = ({ value }: { value: RenderedText | null | undefined }) =>
  value ? <p>{partsToString(value.parts)}</p> : <p className="shifts-muted">None</p>

function groupBySection(rows: LabelledAnswer[]) {
  const groups: { key: string; title: string; rows: LabelledAnswer[] }[] = []
  for (const row of rows) {
    let g = groups.at(-1)
    if (!g || g.key !== row.sectionKey) {
      g = { key: row.sectionKey, title: row.sectionTitle, rows: [] }
      groups.push(g)
    }
    g.rows.push(row)
  }
  return groups
}

/**
 * The response page in the admin panel (it replaces the field form; responses are never
 * edited): who and when, section percentages and bands, every shown answer in survey order,
 * and the AI report. Staff only, as is the Responses collection.
 */
export async function ResponseViewer({ doc, initPageResult }: DocumentViewServerProps) {
  const { req } = initPageResult
  const payload = req.payload
  const response = doc as ResponseDoc
  if (!response?.id) return null
  const admin = userIsAdmin(req.user as never)

  const userId = idOf(response.user)
  const versionId = idOf(response.surveyVersion)!
  const [tree, answers, scores, report, user] = await Promise.all([
    loadSurveyTree(payload, versionId),
    loadAnswers(payload, response.id),
    getScoresFor(payload, response.id),
    getReportFor(payload, response.id),
    userId != null
      ? payload.findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true }).catch(() => null)
      : null,
  ])

  const rows = labelledAnswers(tree, answers).filter((r) => r.shown)
  const groups = groupBySection(rows)
  const disciplines = rows.find((r) => r.answerKey === 'I.2')?.valueLabel
  const participantId = response.participantId ?? (userId != null ? participantIdFor(userId) : `#${response.id}`)
  const submitted = response.status === 'submitted'
  const view = report?.content
    ? renderFeedback(await withReferenceDetails(payload, report.content as ReportContent))
    : null
  const sections = new Map((scores?.sections ?? []).map((s) => [s.sectionKey, s]))
  const exportHref = `/api/responses/export?format=wide&response=${response.id}`

  return (
    <Gutter className="shifts-viewer">
      <nav className="shifts-crumbs" aria-label="Breadcrumb">
        <Link href="/admin/collections/responses">Responses</Link> <span aria-hidden="true">/</span>{' '}
        {participantId}
      </nav>
      <div className="shifts-page-head">
        <div>
          <div className="shifts-page-head__title">
            <h1>{participantId}</h1>
            <Pill value={response.status} />
          </div>
          <p>
            {submitted ? `Submitted ${when(response.submittedAt)}` : `In progress · started ${when(response.startedAt)}`}
            {response.anonymizedAt && ` · anonymized ${when(response.anonymizedAt)}`}
            {` · ${tree.versionLabel}`}
          </p>
        </div>
        <div className="shifts-page-head__actions">
          <a className="shifts-btn" href={`/staff/responses/${response.id}/answers`}>
            View answers on site
          </a>
          {submitted && (
            <a className="shifts-btn" href={`/staff/responses/${response.id}/results`}>
              View results on site
            </a>
          )}
          {submitted && (
            <a className="shifts-btn" href={exportHref} download>
              Export this response
            </a>
          )}
          {admin && userId != null && <ResponseActions />}
        </div>
      </div>

      <dl className="shifts-card shifts-meta">
        <div>
          <dt>Participant ID</dt>
          <dd>{participantId}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>
            <Pill value={response.status} />
            {user?.status && user.status !== 'active' && <> <Pill value={user.status} /></>}
          </dd>
        </div>
        <div>
          <dt>Cohort</dt>
          <dd>{response.cohort ?? user?.cohort ?? '—'}</dd>
        </div>
        <div>
          <dt>Institution</dt>
          <dd>{INSTITUTIONS[response.institution ?? user?.institution ?? ''] ?? '—'}</dd>
        </div>
        <div>
          <dt>Disciplines</dt>
          <dd>{disciplines || '—'}</dd>
        </div>
        <div>
          <dt>Survey version</dt>
          <dd>{tree.versionLabel}</dd>
        </div>
        <div>
          <dt>Account</dt>
          <dd>
            {user ? (
              admin ? (
                <Link href={`/admin/collections/users/${user.id}`}>{user.username}</Link>
              ) : (
                'Linked'
              )
            ) : (
              'None (anonymized)'
            )}
          </dd>
        </div>
      </dl>

      <div className="shifts-viewer__cols">
        <div className="shifts-viewer__main">
          <section className="shifts-card" aria-labelledby="scores-h">
            <div className="shifts-card__head shifts-card__head--plain">
              <h2 id="scores-h">Scores by section</h2>
              <span className="shifts-staff-only">
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <rect x="5" y="11" width="14" height="9" rx="2" />
                  <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                </svg>
                Percentages are staff only
              </span>
            </div>
            {scores ? (
              <>
                <table className="shifts-scores">
                  <thead className="visually-hidden">
                    <tr>
                      <th scope="col">Section</th>
                      <th scope="col">Percent</th>
                      <th scope="col">Band</th>
                      <th scope="col">Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(SECTION_NAMES).map(([key, name]) => {
                      const s = sections.get(key as never)
                      const assessed = Boolean(s?.assessed && s.percent != null)
                      const percent = assessed ? Number(s!.percent) : 0
                      const band = s?.assessed && s.band ? BANDS.find((b) => b.key === s.band) : null
                      const flags = [s?.strongest && 'Strongest', s?.growth && 'Growth area', s?.shareSuccesses && 'Share successes']
                        .filter(Boolean)
                        .join(' · ')
                      return (
                        <tr key={key}>
                          <th scope="row">
                            {name}
                            <span className="shifts-muted shifts-scores__items">{plural(s?.scorableCount ?? 0, 'scored item')}</span>
                          </th>
                          <td className="shifts-scores__bar">
                            <span className="shifts-meter" aria-hidden="true">
                              <span style={{ width: `${percent}%` }} />
                            </span>
                            <span className="shifts-scores__pct">{assessed ? `${percent.toFixed(1)}%` : '—'}</span>
                          </td>
                          <td>
                            {band ? (
                              <span className={`shifts-band shifts-band--${band.key}`}>{band.label}</span>
                            ) : (
                              <span className="shifts-muted">Not assessed</span>
                            )}
                          </td>
                          <td className="shifts-muted">{flags || '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <p className="shifts-muted shifts-small">
                  Scale mode {scores.scaleMode}, matrix scoring {scores.matrixScoring} · computed {when(scores.computedAt)}
                </p>
              </>
            ) : (
              <p className="shifts-muted">{submitted ? 'No scores stored for this response.' : 'Scores are written when the participant submits.'}</p>
            )}
          </section>

          <section className="shifts-card shifts-card--flush" aria-labelledby="answers-h">
            <div className="shifts-card__head">
              <h2 id="answers-h">Answers</h2>
              {groups.length > 0 && (
                <span className="shifts-muted">
                  {plural(rows.length, 'answer')} in {plural(groups.length, 'section')}
                </span>
              )}
            </div>
            {groups.length === 0 && <p className="shifts-muted shifts-card__pad">No answers yet.</p>}
            {groups.map((g, i) => (
              <details key={g.key} className="shifts-viewer__section" open={i === 0}>
                <summary>
                  <h3>{g.title}</h3>
                  <span className="shifts-muted">{plural(g.rows.length, 'answer')}</span>
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </summary>
                <table className="shifts-table shifts-table--answers">
                  <thead className="visually-hidden">
                    <tr>
                      <th scope="col">Key</th>
                      <th scope="col">Question</th>
                      <th scope="col">Answer</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.rows.map((r) => (
                      <tr key={r.answerKey}>
                        <td>{r.answerKey}</td>
                        <td>
                          {r.item ? (
                            <>
                              <span className="shifts-muted">{r.question}: </span>
                              {r.item}
                            </>
                          ) : (
                            r.question
                          )}
                        </td>
                        <td>
                          {r.value == null ? (
                            <span className="shifts-muted">Not answered yet</span>
                          ) : (
                            <>
                              {r.valueLabel}
                              {r.points != null && <span className="shifts-muted"> ({r.points})</span>}
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            ))}
          </section>
        </div>

        <aside className="shifts-viewer__side">
          <section className="shifts-card" aria-labelledby="report-h">
            <div className="shifts-viewer__report-head">
              <h2 id="report-h">AI feedback report</h2>
              {report && <Pill value={report.status} />}
            </div>
            {!report ? (
              <p className="shifts-muted">
                {submitted
                  ? response.anonymizedAt
                    ? 'Removed when the response was anonymized.'
                    : 'No report yet.'
                  : 'Generated after the participant submits.'}
              </p>
            ) : (
              <>
                {report.error && <p className="shifts-error">{report.error}</p>}
                <p className="shifts-muted shifts-small">
                  Prompt {report.promptVersion ?? '—'} · {report.generationModel ?? 'model not recorded'}
                  {report.generatedAt && ` · generated ${when(report.generatedAt)}`}
                </p>
                <p>
                  <Link href={`/admin/collections/reports/${report.id}`}>
                    {admin ? 'Open report, passages and Regenerate' : 'Open report and passages'}
                  </Link>
                </p>
                {view && (
                  <div className="shifts-viewer__report">
                    {view.goals.map((goal) => {
                      const area = view.areas[goal.key]
                      return (
                        <div key={goal.key}>
                          <h3>{goal.name}</h3>
                          <h4>Strengths</h4>
                          <Text value={area?.strengths} />
                          <h4>Growth</h4>
                          <Text value={area?.growth} />
                          <h4>Goals</h4>
                          <Text value={goal.shortTerm} />
                          <Text value={goal.longerTerm} />
                        </div>
                      )
                    })}
                    {view.priorities.map((p) => (
                      <div key={`p-${p.key}`}>
                        <h3>Priority: {p.name}</h3>
                        {p.strategies.map((s, i) => (
                          <Text key={i} value={s} />
                        ))}
                      </div>
                    ))}
                    {view.references.length > 0 && (
                      <>
                        <h3>References</h3>
                        <ol className="shifts-viewer__refs">
                          {view.references.map((ref) => (
                            <li key={ref.n} value={ref.n}>
                              {apaReferenceText(ref)}
                            </li>
                          ))}
                        </ol>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </aside>
      </div>
    </Gutter>
  )
}
