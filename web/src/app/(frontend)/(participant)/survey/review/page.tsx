import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { questionAnchor, sectionHref } from '@/lib/survey/navigation'
import { currentSurvey } from '@/lib/survey/request'
import { markSection } from '@/lib/survey/responses'
import { SCALES } from '@/lib/survey/scales'
import {
  choiceOptions,
  computeVisibility,
  liveItems,
  liveQuestions,
  unansweredFor,
} from '@/lib/survey/tree'
import { answerKeyFor, type AnswerValue, type SurveyQuestion } from '@/lib/survey/types'
import { SubmitForm } from './SubmitForm'
import { type FrameStep, SurveyFrame } from '@/components/survey/SurveyFrame'
import { JOIN_STEP, REVIEW_STEP, sectionLabel } from '@/lib/survey/steps'

export const metadata = { title: 'Review and submit · SHIFTS Tool' }

function labelFor(question: SurveyQuestion, value: AnswerValue | undefined): string {
  if (value == null || (Array.isArray(value) && !value.length)) return 'Not answered'
  const options =
    question.type === 'likert' || question.type === 'matrix'
      ? SCALES[question.scale ?? 'withNA']
      : choiceOptions(question)
  const label = (v: string) => options.find((o) => o.value === v)?.label ?? v
  return Array.isArray(value) ? value.map(label).join(', ') : label(value)
}

export default async function ReviewPage() {
  const { user, payload, response, tree, answers } = await currentSurvey()
  if (!response || !tree || response.status !== 'in_progress') redirect('/survey')
  await markSection(payload, user, 'review')

  const visibility = computeVisibility(tree, answers)
  const missing = unansweredFor(tree, answers)
  const missingBySection = new Map<string, number>()
  for (const m of missing)
    missingBySection.set(m.sectionKey, (missingBySection.get(m.sectionKey) ?? 0) + 1)
  const sections = tree.sections.filter((s) => visibility.sections.has(s.key))
  const last = sections[sections.length - 1]

  const steps: FrameStep[] = [
    { key: 'join', label: JOIN_STEP, state: 'done' },
    ...sections.map((section): FrameStep => ({
      key: section.key,
      label: sectionLabel(section),
      state: missingBySection.has(section.key) ? 'todo' : 'done',
      href: sectionHref(section.key),
    })),
    { key: 'review', label: REVIEW_STEP, state: 'current' },
  ]

  return (
    <SurveyFrame steps={steps}>
      <div className="review-page">
        <p>
          <Link href={sectionHref(last.key)}>Back to {last.title}</Link>
        </p>
        <p className="kicker">Almost done</p>
        <h1>Review and submit</h1>
        <p>
          Check your answers below. You can go back to any section to change them. Once you submit,
          your answers are final.
        </p>

        {missing.length > 0 && (
          <div className="notice notice--warning">
            <h2>
              {missing.length === 1
                ? '1 question still needs an answer'
                : `${missing.length} questions still need an answer`}
            </h2>
            <ul>
              {missing.map((m) => (
                <li key={m.answerKey}>
                  <Link href={`${sectionHref(m.sectionKey)}#${questionAnchor(m.questionKey)}`}>
                    {m.text}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {sections.map((section) => {
          const count = missingBySection.get(section.key) ?? 0
          const questions = liveQuestions(section).filter((q) => visibility.questions.has(q.key))
          return (
            <section
              key={section.key}
              className="review-section"
              aria-labelledby={`review-${section.key}`}
            >
              <div className="review-section__head">
                <h2 id={`review-${section.key}`}>{section.title}</h2>
                <Link href={sectionHref(section.key)}>
                  Change<span className="visually-hidden"> answers in {section.title}</span>
                </Link>
              </div>
              <p className={count ? 'review-status review-status--missing' : 'review-status'}>
                {count ? `${count} unanswered` : 'All answered'}
              </p>
              <details>
                <summary>
                  Show your answers<span className="visually-hidden"> for {section.title}</span>
                </summary>
                <dl className="review-answers">
                  {questions.flatMap((q, qi) =>
                    q.type === 'matrix'
                      ? liveItems(q)
                          .filter((i) => visibility.answerKeys.has(answerKeyFor(q.key, i.key)))
                          .map((i) => (
                            <div key={answerKeyFor(q.key, i.key)}>
                              <dt>
                                {qi + 1}. {q.label ? `${q.label}: ` : ''}
                                {i.text}
                              </dt>
                              <dd>{labelFor(q, answers[answerKeyFor(q.key, i.key)])}</dd>
                            </div>
                          ))
                      : [
                          <div key={q.key}>
                            <dt>
                              {qi + 1}. {q.label || q.prompt}
                            </dt>
                            <dd>{labelFor(q, answers[q.key])}</dd>
                          </div>,
                        ],
                  )}
                </dl>
              </details>
            </section>
          )
        })}

        <section className="card card--accent submit-card" aria-labelledby="submit-heading">
          <h2 id="submit-heading">Submit your answers</h2>
          <p>
            Once you submit, your answers are locked and can’t be changed. Your results will be
            ready right away.
          </p>
          <SubmitForm />
        </section>
      </div>
    </SurveyFrame>
  )
}
