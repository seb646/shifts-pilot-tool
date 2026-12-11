'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { markSectionAction, saveAnswersAction } from '@/app/(frontend)/(participant)/survey/actions'
import { neighbours, REVIEW, sectionHref } from '@/lib/survey/navigation'
import { JOIN_STEP, REVIEW_STEP, sectionLabel } from '@/lib/survey/steps'
import { type FrameStep, SurveyFrame } from './SurveyFrame'
import { computeVisibility, liveItems, liveQuestions, unansweredFor } from '@/lib/survey/tree'
import { answerKeyFor, type AnswerMap, type AnswerValue, type SurveyTree } from '@/lib/survey/types'
import { Question } from './Questions'
import { RichText } from './RichText'

const SAVE_DELAY_MS = 600

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

export function SurveySection({
  tree,
  sectionKey,
  initialAnswers,
}: {
  tree: SurveyTree
  sectionKey: string
  initialAnswers: AnswerMap
}) {
  const router = useRouter()
  const [answers, setAnswers] = useState<AnswerMap>(initialAnswers)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [error, setError] = useState<string | null>(null)
  const pending = useRef(new Map<string, AnswerValue | null>())
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const chain = useRef<Promise<boolean>>(Promise.resolve(true))
  const errorRef = useRef<HTMLDivElement>(null)

  const section = tree.sections.find((s) => s.key === sectionKey)!
  const visibility = useMemo(() => computeVisibility(tree, answers), [tree, answers])
  const nav = useMemo(() => neighbours(tree, answers, sectionKey), [tree, answers, sectionKey])
  const titles = useMemo(() => Object.fromEntries(tree.sections.map((s) => [s.key, s])), [tree])
  const incomplete = useMemo(
    () => new Set(unansweredFor(tree, answers).map((m) => m.sectionKey)),
    [tree, answers],
  )

  useEffect(() => {
    void markSectionAction(sectionKey)
  }, [sectionKey])

  /** Sends pending changes; resolves true when everything is saved. Calls run one at a time. */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current)
    chain.current = chain.current.then(async () => {
      if (!pending.current.size) return true
      const batch = [...pending.current.entries()].map(([answerKey, value]) => ({
        answerKey,
        value,
      }))
      pending.current.clear()
      setSaveState('saving')
      try {
        const result = await saveAnswersAction(batch)
        if (!result.ok) throw new Error(result.error)
        setSaveState(pending.current.size ? 'saving' : 'saved')
        setError(null)
        return true
      } catch (err) {
        // Put the batch back (unless newer edits replaced it) so a retry sends it.
        for (const c of batch)
          if (!pending.current.has(c.answerKey)) pending.current.set(c.answerKey, c.value)
        setSaveState('error')
        setError(
          err instanceof Error && err.message && !/fetch|network/i.test(err.message)
            ? err.message
            : 'Your latest answers couldn’t be saved. Check your connection, then try again.',
        )
        return false
      }
    })
    return chain.current
  }, [])

  const onChange = useCallback(
    (answerKey: string, value: AnswerValue | null) => {
      setAnswers((prev) => ({ ...prev, [answerKey]: value ?? undefined }))
      pending.current.set(answerKey, value)
      setSaveState('saving')
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS)
    },
    [flush],
  )

  // Warn before leaving with unsaved answers; try to save when the tab is hidden.
  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (pending.current.size) e.preventDefault()
    }
    const hidden = () => {
      if (document.visibilityState === 'hidden') void flush()
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [flush])

  useEffect(() => {
    if (saveState === 'error') errorRef.current?.focus()
  }, [saveState])

  const go = async (step: string) => {
    if (await flush()) router.push(sectionHref(step))
  }
  const link = (step: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    void go(step)
  }

  const leaveTo = (href: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    void flush().then((ok) => ok && router.push(href))
  }

  const steps: FrameStep[] = [
    { key: 'join', label: JOIN_STEP, state: 'done' },
    ...nav.steps.map((step, i): FrameStep => ({
      key: step,
      label: step === REVIEW ? REVIEW_STEP : sectionLabel(titles[step]),
      state:
        step === sectionKey
          ? 'current'
          : step !== REVIEW && i < nav.index && !incomplete.has(step)
            ? 'done'
            : 'todo',
      href: sectionHref(step),
      onClick: link(step),
    })),
  ]

  // Group the section's visible questions under their subsection headings.
  const groups: {
    key: string
    title?: string
    description?: string | null
    questions: typeof section.questions
  }[] = []
  for (const question of liveQuestions(section)) {
    if (!visibility.questions.has(question.key)) continue
    const groupKey = question.subsection ?? ''
    let group = groups[groups.length - 1]
    if (!group || group.key !== groupKey) {
      const sub = section.subsections?.find((s) => s.key === groupKey)
      group = { key: groupKey, title: sub?.title, description: sub?.description, questions: [] }
      groups.push(group)
    }
    group.questions.push(question)
  }

  // Questions are numbered 1, 2, 3… within the section, in the order they're shown.
  const numbers = new Map(groups.flatMap((g) => g.questions).map((q, i) => [q.key, i + 1] as const))

  return (
    <SurveyFrame steps={steps}>
      <div className="survey-card">
        <p className="kicker">Step {nav.index + 2}</p>
        <h1>{section.title}</h1>
        <RichText text={section.description} className="section-intro" />

        {saveState === 'error' && (
          <div className="error-summary" role="alert" tabIndex={-1} ref={errorRef}>
            <h2>Not saved</h2>
            <p>{error}</p>
            <button type="button" className="button--secondary" onClick={() => void flush()}>
              Try saving again
            </button>
          </div>
        )}

        <form
          className="survey-form"
          onSubmit={(e) => (e.preventDefault(), void (nav.next && go(nav.next)))}
          noValidate
        >
          {groups.length === 0 && (
            <p>There are no questions for you in this section. Continue to the next section.</p>
          )}
          {groups.map((group) => (
            <section
              key={group.key || 'main'}
              aria-labelledby={group.title ? `sub-${group.key}` : undefined}
              className="question-group"
            >
              {(group.title || group.description) && (
                <div className="question-group__head">
                  {group.title && <h2 id={`sub-${group.key}`}>{group.title}</h2>}
                  {group.description && <RichText text={group.description} />}
                </div>
              )}
              {group.questions.map((question) => (
                <Question
                  key={question.key}
                  number={numbers.get(question.key)}
                  question={question}
                  answers={answers}
                  items={liveItems(question).filter((item) =>
                    visibility.answerKeys.has(answerKeyFor(question.key, item.key)),
                  )}
                  onChange={onChange}
                />
              ))}
            </section>
          ))}

          <div className="survey-nav">
            {nav.previous && (
              <button
                type="button"
                className="button--secondary"
                onClick={() => void go(nav.previous!)}
              >
                Back
              </button>
            )}
            {nav.next && (
              <button type="submit" className="survey-nav__next button--accent">
                {nav.next === REVIEW ? 'Review your answers' : `Next: ${titles[nav.next].title}`}
              </button>
            )}
            <span className={`save-status save-status--${saveState}`} aria-hidden="true">
              {saveState === 'saving'
                ? 'Saving…'
                : saveState === 'saved'
                  ? 'All answers saved'
                  : ''}
            </span>
          </div>
        </form>
      </div>

      <p className="survey-footer">
        <Link href="/survey?about=1" prefetch={false} onClick={leaveTo('/survey?about=1')}>
          About this survey
        </Link>{' '}
        ·{' '}
        <Link href="/withdraw" prefetch={false} onClick={leaveTo('/withdraw')}>
          Withdraw from the study
        </Link>
      </p>
      <p className="survey-footer survey-footer__note">
        Your answers save automatically. You can sign out and come back later.
      </p>
    </SurveyFrame>
  )
}
