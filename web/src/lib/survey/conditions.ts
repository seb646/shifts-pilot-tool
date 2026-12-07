import type { AnswerMap, Condition } from './types'

/**
 * Evaluates a display condition against answers. The same function runs in the browser
 * (to show and hide questions as people answer) and on the server (to validate and to
 * decide which answers are kept on submit).
 *
 * A missing condition means "always shown". A rule about a question that has no answer,
 * or whose answer is hidden, is false.
 */
export function evaluateCondition(
  condition: Condition | null | undefined,
  answers: AnswerMap,
): boolean {
  if (!condition) return true
  if ('any' in condition) return condition.any.some((c) => evaluateCondition(c, answers))
  if ('all' in condition) return condition.all.every((c) => evaluateCondition(c, answers))

  const answer = answers[condition.question]
  if (answer == null) return false
  const given = Array.isArray(answer) ? answer : [answer]
  if ('in' in condition) return given.some((v) => condition.in.includes(v))
  return given.includes(condition.includes)
}

/** Anything with an optional display condition: a section, subsection, question or item. */
export type Conditional = { displayCondition?: Condition | null }

/** True when the node's own condition holds. Parents are checked by `computeVisibility`. */
export const isVisible = (node: Conditional, answers: AnswerMap) =>
  evaluateCondition(node.displayCondition, answers)

/** Every question key a condition refers to. */
export function referencedQuestions(condition: Condition | null | undefined): string[] {
  if (!condition) return []
  if ('any' in condition) return condition.any.flatMap(referencedQuestions)
  if ('all' in condition) return condition.all.flatMap(referencedQuestions)
  return [condition.question]
}

/**
 * Checks the shape of a condition coming from JSON (the admin panel or the YAML file).
 * Returns a list of problems; empty means valid.
 */
export function conditionErrors(value: unknown, path = 'condition'): string[] {
  if (value == null) return []
  if (typeof value !== 'object' || Array.isArray(value)) return [`${path} must be an object.`]
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj)

  for (const combinator of ['any', 'all'] as const) {
    if (combinator in obj) {
      if (keys.length !== 1) return [`${path}: "${combinator}" can't be combined with other keys.`]
      const list = obj[combinator]
      if (!Array.isArray(list) || list.length === 0)
        return [`${path}.${combinator} must be a non-empty list.`]
      return list.flatMap((c, i) =>
        c == null
          ? [`${path}.${combinator}[${i}] is empty.`]
          : conditionErrors(c, `${path}.${combinator}[${i}]`),
      )
    }
  }

  const errors: string[] = []
  if (typeof obj.question !== 'string' || !obj.question.trim())
    errors.push(`${path}.question must name a question key, e.g. "I.3".`)
  const hasIn = 'in' in obj
  const hasIncludes = 'includes' in obj
  if (hasIn === hasIncludes) errors.push(`${path} needs exactly one of "in" or "includes".`)
  if (
    hasIn &&
    (!Array.isArray(obj.in) || !obj.in.length || obj.in.some((v) => typeof v !== 'string'))
  )
    errors.push(`${path}.in must be a non-empty list of answer values.`)
  if (hasIncludes && typeof obj.includes !== 'string')
    errors.push(`${path}.includes must be an answer value.`)
  const extra = keys.filter((k) => !['question', 'in', 'includes'].includes(k))
  if (extra.length) errors.push(`${path} has unknown keys: ${extra.join(', ')}.`)
  return errors
}
