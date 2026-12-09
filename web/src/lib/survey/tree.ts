import { conditionErrors, isVisible, referencedQuestions } from './conditions'
import { isScaleKey, SCALES, scaleValues, YES_NO_OPTIONS } from './scales'
import {
  answerKeyFor,
  type AnswerMap,
  type AnswerValue,
  type SurveyItem,
  type SurveyQuestion,
  type SurveySection,
  type SurveyTree,
} from './types'

/** Live (non-archived) questions and items. */
export const liveQuestions = (section: SurveySection) =>
  section.questions.filter((q) => !q.archived)
export const liveItems = (question: SurveyQuestion) =>
  (question.items ?? []).filter((i) => !i.archived)

/** The option labels a participant picked, in display order (empty when unanswered). */
export function answerLabels(question: SurveyQuestion, value: AnswerValue | undefined): string[] {
  if (value == null) return []
  const options =
    question.type === 'likert' || question.type === 'matrix'
      ? SCALES[question.scale ?? 'withNA']
      : choiceOptions(question)
  const label = (v: string) => options.find((o) => o.value === v)?.label ?? v
  return (Array.isArray(value) ? value : [value]).map(label)
}

/** The values a question (or one of its matrix rows) accepts. */
export function allowedValues(question: SurveyQuestion): string[] {
  switch (question.type) {
    case 'yesno':
      return YES_NO_OPTIONS.map((o) => o.value)
    case 'single':
    case 'multi':
      return (question.options ?? []).map((o) => o.value)
    case 'likert':
    case 'matrix':
      return isScaleKey(question.scale) ? scaleValues(question.scale) : []
  }
}

export const choiceOptions = (question: SurveyQuestion) =>
  question.type === 'yesno' ? YES_NO_OPTIONS : (question.options ?? [])

/** Whether a value is acceptable for a question. Multi answers may be empty lists. */
export function isValidValue(question: SurveyQuestion, value: unknown): value is AnswerValue {
  const allowed = allowedValues(question)
  if (question.type === 'multi') {
    return (
      Array.isArray(value) &&
      value.every((v) => typeof v === 'string' && allowed.includes(v)) &&
      new Set(value).size === value.length
    )
  }
  return typeof value === 'string' && allowed.includes(value)
}

/** True when an answer counts as given (an empty multi-select doesn't). */
export const isAnswered = (value: AnswerValue | undefined) =>
  value != null && (Array.isArray(value) ? value.length > 0 : value !== '')

export type Visibility = {
  sections: Set<string>
  subsections: Set<string> // `${sectionKey}/${subsectionKey}`
  questions: Set<string>
  /** Answer keys (questions and matrix rows) that are shown and so must be answered. */
  answerKeys: Set<string>
  /** Answers restricted to what is visible: the set that is kept on submit. */
  visibleAnswers: AnswerMap
}

/**
 * Works out what a participant sees, in survey order. Conditions are evaluated against
 * the answers of questions that are themselves visible, so hiding an intake answer's
 * question also hides everything that depended on it.
 */
export function computeVisibility(tree: SurveyTree, answers: AnswerMap): Visibility {
  const v: Visibility = {
    sections: new Set(),
    subsections: new Set(),
    questions: new Set(),
    answerKeys: new Set(),
    visibleAnswers: {},
  }

  for (const section of tree.sections) {
    if (!isVisible(section, v.visibleAnswers)) continue
    v.sections.add(section.key)

    const shownSubsections = new Set<string>()
    for (const sub of section.subsections ?? []) {
      if (isVisible(sub, v.visibleAnswers)) {
        shownSubsections.add(sub.key)
        v.subsections.add(`${section.key}/${sub.key}`)
      }
    }

    for (const question of liveQuestions(section)) {
      if (question.subsection && !shownSubsections.has(question.subsection)) continue
      if (!isVisible(question, v.visibleAnswers)) continue
      v.questions.add(question.key)

      if (question.type === 'matrix') {
        for (const item of liveItems(question)) {
          if (!isVisible(item, v.visibleAnswers)) continue
          const key = answerKeyFor(question.key, item.key)
          v.answerKeys.add(key)
          if (answers[key] !== undefined) v.visibleAnswers[key] = answers[key]
        }
      } else {
        v.answerKeys.add(question.key)
        if (answers[question.key] !== undefined)
          v.visibleAnswers[question.key] = answers[question.key]
      }
    }
  }
  return v
}

export type Unanswered = {
  sectionKey: string
  questionKey: string
  itemKey?: string
  answerKey: string
  text: string
}

/** Visible, required questions and rows without an answer, in survey order. */
export function unansweredFor(tree: SurveyTree, answers: AnswerMap): Unanswered[] {
  const v = computeVisibility(tree, answers)
  const missing: Unanswered[] = []
  for (const section of tree.sections) {
    if (!v.sections.has(section.key)) continue
    for (const question of liveQuestions(section)) {
      if (!v.questions.has(question.key) || question.optional) continue
      const base = { sectionKey: section.key, questionKey: question.key }
      const title = question.label || question.prompt
      if (question.type === 'matrix') {
        for (const item of liveItems(question)) {
          const answerKey = answerKeyFor(question.key, item.key)
          if (v.answerKeys.has(answerKey) && !isAnswered(answers[answerKey]))
            missing.push({ ...base, itemKey: item.key, answerKey, text: `${title}: ${item.text}` })
        }
      } else if (!isAnswered(answers[question.key])) {
        missing.push({ ...base, answerKey: question.key, text: title })
      }
    }
  }
  return missing
}

/** Finds the question (and item) an answer key belongs to. */
export function locateAnswerKey(
  tree: SurveyTree,
  answerKey: string,
): { section: SurveySection; question: SurveyQuestion; item?: SurveyItem } | null {
  for (const section of tree.sections) {
    for (const question of liveQuestions(section)) {
      if (question.type === 'matrix') {
        for (const item of liveItems(question)) {
          if (answerKeyFor(question.key, item.key) === answerKey) return { section, question, item }
        }
      } else if (question.key === answerKey) {
        return { section, question }
      }
    }
  }
  return null
}

/**
 * Structural checks run before a version is seeded or published. Returns readable
 * problems; an empty list means the survey is consistent.
 */
export function surveyErrors(tree: SurveyTree): string[] {
  const errors: string[] = []
  const sectionKeys = new Set<string>()
  const seen = new Map<string, SurveyQuestion>() // questions earlier in the survey

  const checkCondition = (where: string, condition: unknown) => {
    const shape = conditionErrors(condition, `${where} condition`)
    if (shape.length) return errors.push(...shape)
    for (const ref of referencedQuestions(condition as never)) {
      const target = seen.get(ref)
      if (!target)
        errors.push(`${where}: condition refers to "${ref}", which isn't an earlier question.`)
      else if (target.type === 'matrix')
        errors.push(
          `${where}: condition refers to matrix question "${ref}", which isn't supported.`,
        )
    }
    // Check the values used exist on the referenced question.
    const walk = (c: unknown) => {
      if (!c || typeof c !== 'object') return
      const o = c as Record<string, unknown>
      if (Array.isArray(o.any)) return o.any.forEach(walk)
      if (Array.isArray(o.all)) return o.all.forEach(walk)
      const target = seen.get(o.question as string)
      if (!target) return
      const allowed = allowedValues(target)
      const used = Array.isArray(o.in) ? (o.in as string[]) : [o.includes as string]
      for (const value of used)
        if (!allowed.includes(value))
          errors.push(`${where}: "${value}" isn't an answer to "${target.key}".`)
    }
    walk(condition)
  }

  if (!tree.versionLabel?.trim()) errors.push('The version needs a label.')
  if (!tree.sections.length) errors.push('The survey has no sections.')

  for (const section of tree.sections) {
    const where = `Section "${section.key}"`
    if (!section.key) errors.push('A section is missing its key.')
    if (sectionKeys.has(section.key)) errors.push(`${where} appears twice.`)
    sectionKeys.add(section.key)
    if (!section.title) errors.push(`${where} needs a title.`)
    checkCondition(where, section.displayCondition)

    const subKeys = new Set<string>()
    for (const sub of section.subsections ?? []) {
      if (subKeys.has(sub.key)) errors.push(`${where}: subsection "${sub.key}" appears twice.`)
      subKeys.add(sub.key)
      checkCondition(`${where} subsection "${sub.key}"`, sub.displayCondition)
    }

    for (const question of liveQuestions(section)) {
      const qWhere = `Question "${question.key}"`
      if (!question.key) errors.push(`${where}: a question is missing its key.`)
      if (seen.has(question.key)) errors.push(`${qWhere} appears twice.`)
      if (!question.prompt?.trim()) errors.push(`${qWhere} needs a prompt.`)
      if (question.subsection && !subKeys.has(question.subsection))
        errors.push(
          `${qWhere} is in subsection "${question.subsection}", which ${where} doesn't have.`,
        )
      checkCondition(qWhere, question.displayCondition)

      if ((question.type === 'likert' || question.type === 'matrix') && !isScaleKey(question.scale))
        errors.push(`${qWhere} needs a scale (withNA or noNA).`)
      if (question.type === 'single' || question.type === 'multi') {
        const values = (question.options ?? []).map((o) => o.value)
        if (values.length < 2) errors.push(`${qWhere} needs at least two options.`)
        if (new Set(values).size !== values.length)
          errors.push(`${qWhere} has duplicate option values.`)
      }
      if (question.type === 'matrix') {
        const items = liveItems(question)
        if (!items.length) errors.push(`${qWhere} is a matrix with no rows.`)
        const itemKeys = new Set<string>()
        for (const item of items) {
          if (itemKeys.has(item.key)) errors.push(`${qWhere}: row "${item.key}" appears twice.`)
          itemKeys.add(item.key)
          if (!item.text?.trim()) errors.push(`${qWhere}: row "${item.key}" needs text.`)
          checkCondition(`${qWhere} row "${item.key}"`, item.displayCondition)
        }
      }
      seen.set(question.key, question)
    }
  }
  return errors
}
