import { computeVisibility } from './tree'
import type { AnswerMap, SurveyTree } from './types'

export const REVIEW = 'review'

/** Section keys the participant currently sees, in order. */
export const visibleSectionKeys = (tree: SurveyTree, answers: AnswerMap) => {
  const visible = computeVisibility(tree, answers).sections
  return tree.sections.filter((s) => visible.has(s.key)).map((s) => s.key)
}

export const sectionHref = (key: string) =>
  key === REVIEW ? '/survey/review' : `/survey/${encodeURIComponent(key)}`

/** HTML id for a question's block, e.g. q-II-3. */
export const questionAnchor = (questionKey: string) =>
  `q-${questionKey.replace(/[^A-Za-z0-9]+/g, '-')}`

/** Neighbouring steps (sections plus the final review step) around `current`. */
export function neighbours(tree: SurveyTree, answers: AnswerMap, current: string) {
  const steps = [...visibleSectionKeys(tree, answers), REVIEW]
  const index = steps.indexOf(current)
  return {
    steps,
    index,
    previous: index > 0 ? steps[index - 1] : null,
    next: index >= 0 && index < steps.length - 1 ? steps[index + 1] : null,
  }
}
