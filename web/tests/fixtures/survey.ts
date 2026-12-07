import { allowedValues, computeVisibility, locateAnswerKey } from '@/lib/survey/tree'
import type { AnswerMap, SurveyTree } from '@/lib/survey/types'

/**
 * Builds a complete answer set: the given answers plus a default for every other visible
 * question or row (rating '3', first option, or the first value for multi-select).
 */
export function completeAnswers(tree: SurveyTree, given: AnswerMap, rating = '3'): AnswerMap {
  const answers: AnswerMap = { ...given }
  // Visibility depends on earlier answers, so repeat until nothing new appears.
  for (let pass = 0; pass < 5; pass++) {
    let added = false
    for (const key of computeVisibility(tree, answers).answerKeys) {
      if (answers[key] !== undefined) continue
      const { question } = locateAnswerKey(tree, key)!
      const values = allowedValues(question)
      answers[key] =
        question.type === 'multi' ? [values[0]] : values.includes(rating) ? rating : values[0]
      added = true
    }
    if (!added) break
  }
  return answers
}
