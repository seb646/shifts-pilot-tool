'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import React, { useEffect, useState } from 'react'

import { apaReferenceText } from '@/lib/feedback/apa'
import { partsToString, type FeedbackView, type RenderedText } from '@/lib/feedback/render'
import type { CallRecord } from '@/lib/feedback/types'
import { SECTION_NAMES } from '@/lib/scoring'

import { Pill } from './StatusPill'

type Inspect = { status: string; error: string | null; view: FeedbackView | null; calls: CallRecord[] }

const Text = ({ value }: { value: RenderedText | null }) =>
  value ? (
    <>
      {partsToString(value.parts)}
      {value.rationaleParts && <em> Why: {partsToString(value.rationaleParts)}</em>}
    </>
  ) : (
    <span className="report-inspector__none">None</span>
  )

/**
 * The report as the participant sees it, then each generation call with the passages it was
 * given (scores, scope) and anything retried or dropped. Read-only.
 */
export function ReportInspector() {
  const { id } = useDocumentInfo()
  const [data, setData] = useState<Inspect | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    fetch(`/api/reports/${id}/inspect`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: Inspect) => !cancelled && setData(d))
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [id])

  if (error) return <p className="report-inspector__error">Couldn’t load the report ({error}).</p>
  if (!data) return <p className="report-inspector__none">Loading report…</p>
  const { view } = data

  return (
    <div className="report-inspector">
      <p>
        <Pill value={data.status} />
        {data.error && <span className="report-inspector__error"> {data.error}</span>}
      </p>

      {view && (
        <section>
          <h2>Report</h2>
          {Object.entries(view.areas).map(([key, a]) => {
            const goals = view.goals.find((g) => g.key === key)
            return (
              <div key={key} className="report-inspector__area">
                <h3>{SECTION_NAMES[key]}</h3>
                <dl>
                  <dt>Strengths</dt>
                  <dd><Text value={a!.strengths} /></dd>
                  <dt>Growth{a!.growthMode === 'stretch' ? ' (stretch: all 4+)' : ''}</dt>
                  <dd><Text value={a!.growth} /></dd>
                  <dt>Next six months</dt>
                  <dd><Text value={goals?.shortTerm ?? null} /></dd>
                  <dt>Longer term</dt>
                  <dd><Text value={goals?.longerTerm ?? null} /></dd>
                </dl>
              </div>
            )
          })}
          {view.priorities.map((p) => (
            <div key={p.key} className="report-inspector__area">
              <h3>Priority: {p.name}</h3>
              <ol>
                {p.strategies.map((s, i) => (
                  <li key={i}><Text value={s} /></li>
                ))}
              </ol>
            </div>
          ))}
          {view.references.length > 0 && (
            <div className="report-inspector__area">
              <h3>References</h3>
              <ol>
                {view.references.map((r) => (
                  <li key={r.n}>
                    {apaReferenceText({ ...r, href: null })}
                    {r.href && (
                      <>
                        {' '}
                        <a href={r.href} target="_blank" rel="noreferrer">link</a>
                      </>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}

      {data.calls.length > 0 && (
        <section>
          <h2>What each call was given</h2>
          {data.calls.map((c, i) => (
            <details key={i} className="report-inspector__call">
              <summary>
                {SECTION_NAMES[c.sectionKey]} · {c.kind === 'area' ? 'area feedback' : 'priority strategies'} ·{' '}
                {c.passages.length} passages · {c.attempts} {c.attempts === 1 ? 'attempt' : 'attempts'}
                {c.dropped.length > 0 && ` · ${c.dropped.length} dropped`}
              </summary>
              <p className="report-inspector__query">Rerank query: {c.query}</p>
              {(c.problems.length > 0 || c.dropped.length > 0) && (
                <ul className="report-inspector__problems">
                  {c.problems.map((p, j) => <li key={`p${j}`}>Problem: {p}</li>)}
                  {c.dropped.map((d, j) => <li key={`d${j}`}>Dropped: {d}</li>)}
                </ul>
              )}
              <table className="report-inspector__passages">
                <thead>
                  <tr>
                    <th scope="col">Id</th>
                    <th scope="col">Rerank</th>
                    <th scope="col">Found by</th>
                    <th scope="col">Passage</th>
                  </tr>
                </thead>
                <tbody>
                  {c.passages.map((p) => (
                    <tr key={p.id}>
                      <td>{p.id}</td>
                      <td>{p.rerankScore.toFixed(3)}</td>
                      <td>{p.scope === 'area' ? 'Area search' : p.scope === 'library' ? 'Whole library' : 'Draft 3 citation'}</td>
                      <td>
                        {p.label && <>{p.label}. </>}
                        <a href={`/admin/collections/documents/${p.documentId}`}>{p.title}</a>
                        {p.page != null && `, p. ${p.page}`}
                        <p>{p.text}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ))}
        </section>
      )}
    </div>
  )
}
