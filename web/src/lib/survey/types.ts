import type { ScaleKey } from './scales'

/**
 * Display conditions are structured rules, never free text.
 *
 *   { question: 'I.3', in: ['yes', 'unsure'] }      answer is one of the values
 *   { question: 'I.2', includes: 'medicine' }        multi-select answer contains the value
 *   { any: [rule, …] } / { all: [rule, …] }          combinations (may nest)
 *
 * Rules may only refer to non-matrix questions that come earlier in the survey.
 */
export type ConditionRule =
  { question: string; in: string[] } | { question: string; includes: string }
export type Condition = ConditionRule | { any: Condition[] } | { all: Condition[] }

export type QuestionType = 'single' | 'multi' | 'yesno' | 'likert' | 'matrix'

export type Citation = { label: string; url?: string | null }
export type ChoiceOption = { value: string; label: string }

export type SurveyItem = {
  key: string
  text: string
  displayCondition?: Condition | null
  citations?: Citation[]
  archived?: boolean
}

export type SurveyQuestion = {
  id?: number
  key: string
  type: QuestionType
  label?: string | null
  prompt: string
  helpText?: string | null
  scale?: ScaleKey | null
  options?: ChoiceOption[]
  optional?: boolean
  subsection?: string | null
  displayCondition?: Condition | null
  citations?: Citation[]
  items?: SurveyItem[]
  archived?: boolean
}

export type SurveySubsection = {
  key: string
  title: string
  description?: string | null
  displayCondition?: Condition | null
}

export type SurveySection = {
  id?: number
  key: string
  numeral?: string | null
  title: string
  description?: string | null
  scored: boolean
  displayCondition?: Condition | null
  subsections?: SurveySubsection[]
  questions: SurveyQuestion[]
}

export type SurveyTree = {
  id?: number
  versionLabel: string
  status?: 'draft' | 'published' | 'archived'
  preamble?: string | null
  dataNotice?: string | null
  sections: SurveySection[]
}

/** A stored answer: a string for single/yesno/likert/matrix rows, a string[] for multi. */
export type AnswerValue = string | string[]

/** Answers keyed by answerKey: 'II.3' for a question, 'II.3.b' for a matrix row. */
export type AnswerMap = Record<string, AnswerValue | undefined>

export const answerKeyFor = (questionKey: string, itemKey?: string | null) =>
  itemKey ? `${questionKey}.${itemKey}` : questionKey
