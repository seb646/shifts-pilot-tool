import React from 'react'

import { retryFeedbackAction } from '@/app/(frontend)/(participant)/results/actions'
import { apaReference } from '@/lib/feedback/apa'
import type { FeedbackView, Part, ReferenceEntry, RenderedText } from '@/lib/feedback/render'
import type { AiAbout } from '@/lib/feedback/view'
import type { AreaView } from '@/lib/results/view'

import { BandMeter } from './BandMeter'
import { FeedbackPoller } from './FeedbackPoller'

export const refId = (n: number) => `ref-${n}`

/** Numbered citations after a sentence: [1, 3], each linking to the reference list. */
export function Cites({ refs }: { refs: number[] }) {
  if (!refs.length) return null
  return (
    <span className="cites">
      {' '}
      [
      {refs.map((n, i) => (
        <React.Fragment key={n}>
          {i > 0 && ', '}
          <a href={`#${refId(n)}`}>
            <span className="visually-hidden">reference </span>
            {n}
          </a>
        </React.Fragment>
      ))}
      ]
    </span>
  )
}

/** Text with its citations where they occur ("…heterogeneity [2]."). */
export function Parts({ parts }: { parts: Part[] }) {
  return (
    <>
      {parts.map((p, i) => (typeof p === 'string' ? <React.Fragment key={i}>{p}</React.Fragment> : <Cites key={i} refs={p.refs} />))}
    </>
  )
}

export function CitedText({ value }: { value: RenderedText }) {
  return <Parts parts={value.parts} />
}

/** Shown while the report is queued or generating; checks back and refreshes when ready. */
export function FeedbackPending({ staff = false }: { staff?: boolean }) {
  return (
    <section aria-labelledby="feedback-status-heading" className="feedback-status">
      <h2 id="feedback-status-heading" className="eyebrow">
        Your written feedback
      </h2>
      {/* The poller checks the signed-in participant's own report, so staff reload instead. */}
      {staff ? (
        <p>The written feedback is still being prepared. Reload this page in a minute to see it.</p>
      ) : (
        <FeedbackPoller />
      )}
      <noscript>
        <p>
          <a href="/results">Reload this page</a> in a minute to see it.
        </p>
      </noscript>
    </section>
  )
}

export function FeedbackFailed({ canRetry, staff = false }: { canRetry: boolean; staff?: boolean }) {
  return (
    <section aria-labelledby="feedback-status-heading" className="feedback-status feedback-status--failed">
      <h2 id="feedback-status-heading" className="eyebrow">
        Your written feedback
      </h2>
      <p>
        We couldn’t prepare your written feedback just now. Your results above are complete, and
        nothing you entered has been lost.
      </p>
      {staff ? (
        <p>An admin can regenerate the report from this response in the admin panel.</p>
      ) : canRetry ? (
        <form action={retryFeedbackAction}>
          <button type="submit" className="button button--secondary">
            Try again
          </button>
        </form>
      ) : (
        <p>The research team has been notified and can prepare it for you. Sign in again later to see it.</p>
      )}
    </section>
  )
}

const dateFormat = new Intl.DateTimeFormat('en-CA', { dateStyle: 'long', timeZone: 'America/Toronto' })

/** Collapsed note on how the written feedback was made: which parts, how, with what. */
export function AiNote({ about }: { about: AiAbout }) {
  return (
    <details className="disclosure disclosure--card ai-note">
      <summary>
        <svg className="disclosure__icon" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5" />
          <path d="M12 8h.01" />
        </svg>
        <span className="disclosure__title">About the written feedback on this page</span>
        <span className="pill">Written with AI</span>
        <span className="disclosure__toggle" aria-hidden="true">
          <span className="disclosure__closed">Show details</span>
          <span className="disclosure__open">Hide details</span>
        </span>
      </summary>
      <div className="ai-note__body">
        <div className="ai-note__text">
          <p>
            Your goals, the strengths and opportunities for growth in each area, and any further
            strategies were written by an AI language model. Your levels were not: they come
            straight from your answers.
          </p>
          <p>
            For each research area, the tool searched a library of research articles, guidelines and
            reports chosen by the SHIFTS team, selected the passages most relevant to your answers,
            and asked the model to write feedback using only those passages. Each sentence that draws
            on a source ends with a number linking to it in the references.
          </p>
          <p>
            AI can misread a source or overstate what it says. Check the references before relying
            on a point, and treat this feedback as a starting point for reflection rather than an
            assessment.
          </p>
        </div>
        <dl className="ai-note__facts">
          {about.generationModel && (
            <>
              <dt>Language model</dt>
              <dd>Cohere {about.generationModel}</dd>
            </>
          )}
          {(about.embeddingModel || about.rerankModel) && (
            <>
              <dt>Search</dt>
              <dd>Cohere {[about.embeddingModel, about.rerankModel].filter(Boolean).join(' and ')}</dd>
            </>
          )}
          {about.libraryCount != null && (
            <>
              <dt>Library</dt>
              <dd>{about.libraryCount} documents</dd>
            </>
          )}
          {about.promptVersion && (
            <>
              <dt>Instructions</dt>
              <dd>Prompt version {about.promptVersion.replace(/^v/, '')}</dd>
            </>
          )}
          {about.generatedAt && (
            <>
              <dt>Written</dt>
              <dd>{dateFormat.format(new Date(about.generatedAt))}</dd>
            </>
          )}
        </dl>
      </div>
      {about.instructions && (
        <details className="disclosure ai-note__prompt">
          <summary>
            <svg className="disclosure__chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 6l6 6-6 6" />
            </svg>
            Read the instructions given to the model
          </summary>
          <div className="ai-note__instructions">{about.instructions}</div>
        </details>
      )}
    </details>
  )
}

type AreaInfo = Pick<AreaView, 'key' | 'number' | 'level' | 'bandLabel'>

/** A goal: the action, then why, each with its citations in place. */
function Goal({ value }: { value: RenderedText }) {
  return (
    <>
      <p className="goals__text">
        <Parts parts={value.parts} />
      </p>
      {value.rationaleParts && (
        <p className="goals__why">
          <Parts parts={value.rationaleParts} />
        </p>
      )}
    </>
  )
}

export function GoalsTable({ goals, areas }: { goals: FeedbackView['goals']; areas: AreaInfo[] }) {
  if (!goals.length) return null
  const byKey = new Map(areas.map((a) => [a.key, a]))
  return (
    <section aria-labelledby="goals-heading" className="goals" id="goals">
      <h2 id="goals-heading">Your goals</h2>
      <p className="section-lead">
        For each research area, one goal you can work on in the next six months and one for the
        longer term. Numbers in brackets refer to the references at the end of this page.
      </p>
      <div className="card goals__card">
        <table className="goals__table">
          <caption className="visually-hidden">Short-term and longer-term goals by research area</caption>
          <thead>
            <tr>
              <th scope="col">Research area</th>
              <th scope="col">Next six months</th>
              <th scope="col">Longer term</th>
            </tr>
          </thead>
          <tbody>
            {goals.map((g) => {
              const area = byKey.get(g.key)
              return (
                <tr key={g.key}>
                  <th scope="row">
                    {area && <span className="goals__number">{area.number}</span>}
                    <span className="goals__area">{g.name}</span>
                    {area?.bandLabel && (
                      <>
                        <BandMeter level={area.level} size="small" />
                        <span className="goals__band">{area.bandLabel}</span>
                      </>
                    )}
                  </th>
                  <td data-label="Next six months">{g.shortTerm ? <Goal value={g.shortTerm} /> : <span className="goals__none">No goal this time</span>}</td>
                  <td data-label="Longer term">{g.longerTerm ? <Goal value={g.longerTerm} /> : <span className="goals__none">No goal this time</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** Splits a strategy into its first sentence (shown as a title) and the rest. */
function splitTitle(parts: Part[]): { title: Part[]; rest: Part[] } {
  const first = parts[0]
  if (typeof first !== 'string') return { title: [], rest: parts }
  const m = first.match(/^(.+?[.!?])\s+([\s\S]*)$/)
  if (!m) return { title: [], rest: parts }
  return { title: [m[1]!], rest: [m[2]!, ...parts.slice(1)] }
}

export function PriorityStrategies({ priorities, sentence }: { priorities: FeedbackView['priorities']; sentence: string | null }) {
  if (!priorities.length) return null
  const single = priorities.length === 1
  // Strategies are numbered 6.1, 6.2, … straight through every priority area.
  const offsets = priorities.map((_, i) => priorities.slice(0, i).reduce((sum, p) => sum + p.strategies.length, 0))
  return (
    <section id="priorities" aria-labelledby="priorities-heading" className="card priorities">
      <p className="kicker">Section 6 · {single ? 'Your priority' : 'Your priorities'}</p>
      <h2 id="priorities-heading">
        {single ? `Further strategies for ${priorities[0]!.name}` : 'Further strategies for your priority areas'}
      </h2>
      {sentence && (
        <p className="section-lead">{sentence} In addition to your goals above, the literature suggests these approaches.</p>
      )}
      {priorities.map((p, pi) => (
        <div key={p.key} className="priority">
          {!single && <h3>{p.name}</h3>}
          <ol className="strategies">
            {p.strategies.map((s, i) => {
              const { title, rest } = splitTitle(s.parts)
              return (
                <li key={i}>
                  <span className="strategies__key">6.{offsets[pi]! + i + 1}</span>
                  <div>
                    {title.length > 0 && (
                      <p className="strategies__title">
                        <Parts parts={title} />
                      </p>
                    )}
                    <p className="strategies__body">
                      <Parts parts={rest} />
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        </div>
      ))}
    </section>
  )
}

/** One APA 7 reference: italics where APA puts them, then the DOI or URL as a link. */
function referenceLine(ref: ReferenceEntry) {
  return (
    <>
      {apaReference(ref).map((s, i) => (s.italic ? <em key={i}>{s.text}</em> : <React.Fragment key={i}>{s.text}</React.Fragment>))}
      {ref.href && (
        <>
          {' '}
          <a href={ref.href} rel="noreferrer">
            {ref.href}
          </a>
        </>
      )}
    </>
  )
}

export function References({ references }: { references: ReferenceEntry[] }) {
  if (!references.length) return null
  return (
    <section id="references" aria-labelledby="references-heading" className="references-section">
      <h2 id="references-heading">References</h2>
      <ol className="references">
        {references.map((r) => (
          <li key={r.n} id={refId(r.n)}>
            <span className="references__n">
              [{r.n}]
            </span>
            <span>{referenceLine(r)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
