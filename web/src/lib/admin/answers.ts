import { isScaleKey, SCALES } from '@/lib/survey/scales'
import { choiceOptions, computeVisibility, liveItems, liveQuestions } from '@/lib/survey/tree'
import { answerKeyFor, type AnswerMap, type AnswerValue, type SurveyQuestion, type SurveyTree } from '@/lib/survey/types'

/** One answer slot (a question, or a matrix row) in survey order, with labels for people. */
export type AnswerSlot = {
  sectionKey: string
  sectionTitle: string
  questionKey: string
  itemKey: string | null
  answerKey: string
  /** The question's short label, or its prompt when it has none. */
  question: string
  /** The matrix row text, or null for a plain question. */
  item: string | null
  type: SurveyQuestion['type']
}

/** Every answer slot of a survey version, in survey order (archived questions and rows left out). */
export function answerSlots(tree: SurveyTree): AnswerSlot[] {
  const slots: AnswerSlot[] = []
  for (const section of tree.sections) {
    for (const q of liveQuestions(section)) {
      const base = {
        sectionKey: section.key,
        sectionTitle: [section.numeral, section.title].filter(Boolean).join('. '),
        questionKey: q.key,
        question: q.label || q.prompt,
        type: q.type,
      }
      if (q.type === 'matrix') {
        for (const item of liveItems(q))
          slots.push({ ...base, itemKey: item.key, answerKey: answerKeyFor(q.key, item.key), item: item.text })
      } else {
        slots.push({ ...base, itemKey: null, answerKey: q.key, item: null })
      }
    }
  }
  return slots
}

const questionIndex = (tree: SurveyTree) => {
  const map = new Map<string, SurveyQuestion>()
  for (const s of tree.sections) for (const q of s.questions) map.set(q.key, q)
  return map
}

/** Human-readable label for one stored value of a question. */
export function valueLabel(question: SurveyQuestion | undefined, value: string): string {
  if (!question) return value
  if (question.type === 'likert' || question.type === 'matrix') {
    const scale = isScaleKey(question.scale) ? SCALES[question.scale] : []
    return scale.find((o) => o.value === value)?.label ?? value
  }
  return choiceOptions(question).find((o) => o.value === value)?.label ?? value
}

/** Points 1–5 for a rating, else null (Unsure, Not applicable, and non-rating answers). */
export const pointsOf = (question: SurveyQuestion | undefined, value: AnswerValue | undefined) =>
  question && (question.type === 'likert' || question.type === 'matrix') && typeof value === 'string' && /^[1-5]$/.test(value)
    ? Number(value)
    : null

/** Raw value for files: multi-select answers joined with ";". */
export const rawValue = (value: AnswerValue | undefined) =>
  value == null ? '' : Array.isArray(value) ? value.join(';') : value

export const labelOf = (question: SurveyQuestion | undefined, value: AnswerValue | undefined) =>
  value == null ? '' : Array.isArray(value) ? value.map((v) => valueLabel(question, v)).join('; ') : valueLabel(question, value)

export type LabelledAnswer = AnswerSlot & {
  value: AnswerValue | undefined
  valueLabel: string
  points: number | null
  /** Whether the participant was shown this slot (false for skipped-by-logic questions). */
  shown: boolean
}

/** A response's answers in survey order, labelled, with what the display logic showed. */
export function labelledAnswers(tree: SurveyTree, answers: AnswerMap): LabelledAnswer[] {
  const visibility = computeVisibility(tree, answers)
  const questions = questionIndex(tree)
  return answerSlots(tree).map((slot) => {
    const q = questions.get(slot.questionKey)
    const value = answers[slot.answerKey]
    return {
      ...slot,
      value,
      valueLabel: labelOf(q, value),
      points: pointsOf(q, value),
      shown: visibility.answerKeys.has(slot.answerKey),
    }
  })
}

export { questionIndex }
