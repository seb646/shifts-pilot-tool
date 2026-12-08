import Link from 'next/link'
import React from 'react'

export type FrameStep = {
  key: string
  label: string
  state: 'done' | 'current' | 'todo'
  /** Where the step links to; omitted for steps you can't jump to (joining, before sign-up). */
  href?: string
  onClick?: (e: React.MouseEvent) => void
}

function Marker({ step, number }: { step: FrameStep; number: number }) {
  return (
    <span className="step__marker" aria-hidden="true">
      {step.state === 'done' ? (
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12l4 4 10-10" />
        </svg>
      ) : (
        number
      )}
    </span>
  )
}

/**
 * The frame every survey step shares, from joining the study to review: a sticky list of steps
 * beside the step's content on wide screens, and a compact progress strip under the site header
 * on narrow ones (where the list is hidden). No hooks, so server pages and
 * the client survey section can both use it.
 */
export function SurveyFrame({
  steps,
  children,
}: {
  steps: FrameStep[]
  children: React.ReactNode
}) {
  const current = Math.max(
    0,
    steps.findIndex((s) => s.state === 'current'),
  )
  return (
    <div className="survey-frame">
      <div className="survey-band">
        <div className="survey-band__inner">
          <p className="survey-band__label">
            <strong>
              Step {current + 1} of {steps.length}
            </strong>{' '}
            · {steps[current]?.label}
          </p>
          <div
            className="survey-band__bar"
            aria-hidden="true"
            style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
          >
            {steps.map((step, i) => (
              <span
                key={step.key}
                className={
                  i === current ? 'is-current' : step.state === 'done' ? 'is-done' : undefined
                }
              />
            ))}
          </div>
        </div>
      </div>

      <div className="survey-shell">
        <aside className="survey-progress">
          <nav aria-label="Survey steps">
            <ol>
              {steps.map((step, i) => {
                const content = (
                  <>
                    <Marker step={step} number={i + 1} />
                    <span className="step__label">
                      {step.label}
                      {step.state === 'done' && (
                        <span className="visually-hidden"> (complete)</span>
                      )}
                    </span>
                  </>
                )
                return (
                  <li key={step.key} className={`step step--${step.state}`}>
                    {step.href && step.state !== 'current' ? (
                      <Link href={step.href} prefetch={false} onClick={step.onClick}>
                        {content}
                      </Link>
                    ) : (
                      <span aria-current={step.state === 'current' ? 'step' : undefined}>
                        {content}
                      </span>
                    )}
                  </li>
                )
              })}
            </ol>
          </nav>
        </aside>
        <div className="survey-main">{children}</div>
      </div>
    </div>
  )
}
