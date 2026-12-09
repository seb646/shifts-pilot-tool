import React from 'react'

import type { FeedbackView } from '@/lib/feedback/render'
import { INSTITUTION_NAMES, type AreaView, type Institution } from '@/lib/results/view'

import { BandMeter } from './BandMeter'
import { CitedText } from './Feedback'

export const areaId = (key: string) => `area-${key}`

const Arrow = () => (
  <svg className="resource-links__arrow" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h14" />
    <path d="M13 6l6 6-6 6" />
  </svg>
)

function Resources({ area, institution }: { area: AreaView; institution: Institution | null }) {
  if (!institution || !area.resources.length) return null
  return (
    <div className="area__resources">
      <h4 className="eyebrow">{INSTITUTION_NAMES[institution].full} resources</h4>
      {area.resources.map((block, i) => (
        <div key={i} className="resource-block">
          {block.intro && <p>{block.intro}</p>}
          {block.links.length > 0 && (
            <ul className="resource-links">
              {block.links.map((link) => (
                <li key={link.label}>
                  {link.url ? (
                    <a href={link.url} rel="noreferrer">
                      {link.label}
                      <Arrow />
                    </a>
                  ) : (
                    <span>{link.label}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  )
}

type AreaFeedback = NonNullable<FeedbackView['areas'][keyof FeedbackView['areas']]>

function Written({ feedback, state }: { feedback: AreaFeedback | null; state: 'pending' | 'ready' | 'failed' }) {
  if (feedback && (feedback.strengths || feedback.growth)) {
    return (
      <div className="area__feedback">
        {feedback.strengths && (
          <>
            <h4>Strengths</h4>
            <p>
              <CitedText value={feedback.strengths} />
            </p>
          </>
        )}
        {feedback.growth && (
          <>
            <h4>Opportunities for growth</h4>
            <p>
              <CitedText value={feedback.growth} />
            </p>
          </>
        )}
      </div>
    )
  }
  return (
    <div className="feedback-placeholder">
      <p>
        {state === 'pending'
          ? 'Your written feedback for this area is being prepared.'
          : 'Written feedback for this area isn’t available right now.'}
      </p>
    </div>
  )
}

/** One research area: its band, the AI-written summaries and institution resources. */
export function AreaSection({
  area,
  institution,
  feedback = null,
  feedbackState = 'pending',
}: {
  area: AreaView
  institution: Institution | null
  feedback?: AreaFeedback | null
  feedbackState?: 'pending' | 'ready' | 'failed'
}) {
  const headingId = `${areaId(area.key)}-heading`
  return (
    <section id={areaId(area.key)} aria-labelledby={headingId} className="area card">
      <p className="kicker">Section {area.number}</p>
      <h3 id={headingId}>{area.name}</h3>
      <p className="area__status">
        {area.assessed ? (
          <>
            <BandMeter level={area.level} />
            <span>
              You are <strong>{area.bandLabel}</strong> in this area
            </span>
          </>
        ) : (
          <strong>Not assessed</strong>
        )}
        {area.priority && <span className="area__priority">You chose this as a priority</span>}
      </p>

      {area.assessed ? (
        <Written feedback={feedback} state={feedbackState} />
      ) : (
        <p>
          {area.notAssessedReason === 'not_shown'
            ? 'Based on your answers to the intake questions, the questions in this area didn’t apply to your research.'
            : 'You answered “Unsure” or “Not applicable” to every question in this area, so it has no level.'}
        </p>
      )}

      <Resources area={area} institution={institution} />
    </section>
  )
}
