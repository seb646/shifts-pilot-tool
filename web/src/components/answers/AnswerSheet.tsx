import React from 'react'

import { RichText } from '@/components/survey/RichText'
import { answerLabels, computeVisibility, liveItems, liveQuestions } from '@/lib/survey/tree'
import {
  answerKeyFor,
  type AnswerMap,
  type AnswerValue,
  type SurveyQuestion,
  type SurveySection,
  type SurveyTree,
} from '@/lib/survey/types'

/** One answer: several picks are a list, a single pick is plain text. */
function Answer({ question, value }: { question: SurveyQuestion; value: AnswerValue | undefined }) {
  const labels = answerLabels(question, value)
  if (!labels.length) return <span className="answer-sheet__none">Not answered</span>
  if (labels.length === 1) return <>{labels[0]}</>
  return (
    <ul>
      {labels.map((label) => (
        <li key={label}>{label}</li>
      ))}
    </ul>
  )
}

/** The question's wording, as the survey showed it: a separate short label comes first, in bold. */
function Prompt({ question }: { question: SurveyQuestion }) {
  const showLabel = question.label && question.label !== question.prompt
  return (
    <>
      {showLabel && <strong>{question.label}: </strong>}
      {question.prompt}
    </>
  )
}

type Group = { key: string; title?: string; description?: string | null; questions: SurveyQuestion[] }

/** The section's shown questions, grouped under their subsection headings (as in the survey). */
function groupsFor(section: SurveySection, shown: Set<string>): Group[] {
  const groups: Group[] = []
  for (const question of liveQuestions(section)) {
    if (!shown.has(question.key)) continue
    const key = question.subsection ?? ''
    let group = groups[groups.length - 1]
    if (!group || group.key !== key) {
      const sub = section.subsections?.find((s) => s.key === key)
      group = { key, title: sub?.title, description: sub?.description, questions: [] }
      groups.push(group)
    }
    group.questions.push(question)
  }
  return groups
}

/**
 * A read-only copy of a response: every question the participant was shown, in survey order,
 * with what they chose. Used by the participant's "Your answers" page and the research team's
 * view of the same page, so both always show the same thing.
 */
export function AnswerSheet({ tree, answers }: { tree: SurveyTree; answers: AnswerMap }) {
  const visibility = computeVisibility(tree, answers)
  const sections = tree.sections
    .filter((s) => visibility.sections.has(s.key))
    .map((section) => ({ section, groups: groupsFor(section, visibility.questions) }))
    .filter(({ groups }) => groups.length > 0)

  return (
    <>
      <nav aria-label="Sections" className="answers-page__toc">
        <ol>
          {sections.map(({ section }) => (
            <li key={section.key}>
              <a href={`#answers-${section.key}`}>{section.title}</a>
            </li>
          ))}
        </ol>
      </nav>

      {sections.map(({ section, groups }) => {
        // Numbered 1, 2, 3… within the section, as in the survey.
        let number = 0
        return (
          <section
            key={section.key}
            id={`answers-${section.key}`}
            className="answer-sheet"
            aria-labelledby={`answers-${section.key}-heading`}
          >
            <h2 id={`answers-${section.key}-heading`}>{section.title}</h2>
            {groups.map((group) => (
              <div key={group.key || 'main'} className="answer-sheet__group">
                {group.title && <h3>{group.title}</h3>}
                {group.description && <RichText text={group.description} />}
                <ol className="answer-sheet__questions">
                  {group.questions.map((q) => {
                    number += 1
                    const rows =
                      q.type === 'matrix'
                        ? liveItems(q).filter((i) =>
                            visibility.answerKeys.has(answerKeyFor(q.key, i.key)),
                          )
                        : []
                    return (
                      <li key={q.key} className="answer-sheet__question">
                        <p className="answer-sheet__prompt">
                          <span className="answer-sheet__number">{number}.</span> <Prompt question={q} />
                        </p>
                        {q.type === 'matrix' ? (
                          <dl className="answer-sheet__rows">
                            {rows.map((item) => (
                              <div key={item.key}>
                                <dt>{item.text}</dt>
                                <dd>
                                  <Answer question={q} value={answers[answerKeyFor(q.key, item.key)]} />
                                </dd>
                              </div>
                            ))}
                          </dl>
                        ) : (
                          <div className="answer-sheet__answer">
                            <span className="visually-hidden">Answer: </span>
                            <Answer question={q} value={answers[q.key]} />
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ol>
              </div>
            ))}
          </section>
        )
      })}
    </>
  )
}
