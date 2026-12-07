import React from 'react'

import { INSTITUTION_NAMES, type AreaView, type Institution } from '@/lib/results/view'

export const areaId = (key: string) => `area-${key}`

function Resources({ area, institution }: { area: AreaView; institution: Institution | null }) {
  if (!institution || !area.resources.length) return null
  const name = INSTITUTION_NAMES[institution].short
  return (
    <div className="area__resources">
      <h3 className="eyebrow">{name} resources</h3>
      {area.resources.map((block, i) => (
        <div key={i} className="resource-block">
          {block.intro && <p>{block.intro}</p>}
          {block.links.length > 0 && (
            <ul className="inline-list">
              {block.links.map((link) => (
                <li key={link.label}>
                  {link.url ? (
                    <a href={link.url} rel="noreferrer">
                      {link.label}
                    </a>
                  ) : (
                    link.label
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

/** One research area: its band, the AI feedback slot (Phase 5) and institution resources. */
export function AreaSection({
  area,
  institution,
}: {
  area: AreaView
  institution: Institution | null
}) {
  const headingId = `${areaId(area.key)}-heading`
  return (
    <section id={areaId(area.key)} aria-labelledby={headingId} className="area">
      <header>
        <p className="area__number" aria-hidden="true">
          {area.number}
        </p>
        <h2 id={headingId}>{area.name}</h2>
        <p className="area__status">
          {area.assessed ? (
            <>
              You are <strong>{area.bandLabel}</strong> in this area
            </>
          ) : (
            <strong>Not assessed</strong>
          )}
          {area.priority && <> · Priority area</>}
        </p>
      </header>

      {area.assessed ? (
        <div className="feedback-placeholder">
          <p>
            Written feedback for this area will appear here: what you’re already doing well, where
            you could grow, and a goal for the next six months and a longer-term goal, each drawn
            from the research literature.
          </p>
        </div>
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
