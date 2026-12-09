import { YES_NO_OPTIONS } from './scales'
import type { Condition } from './types'

/** Answer labels by question key, then by stored value: { 'I.3': { yes: 'Yes' } }. */
export type OptionLabels = Record<string, Record<string, string>>

type QuestionLike = {
  key: string
  type: string
  options?: { value: string; label: string }[] | null
}

/** Builds the labels `describeCondition` uses from a version's questions. */
export function optionLabelsFor(questions: QuestionLike[]): OptionLabels {
  const labels: OptionLabels = {}
  for (const q of questions) {
    const options = q.type === 'yesno' ? YES_NO_OPTIONS : (q.options ?? [])
    labels[q.key] = Object.fromEntries(options.map((o) => [o.value, o.label]))
  }
  return labels
}

const orList = (values: string[]) =>
  values.length <= 1 ? (values[0] ?? '') : `${values.slice(0, -1).join(', ')} or ${values.at(-1)}`

/**
 * A display condition in plain words for the survey editor, e.g.
 * "I.3 is Yes or Unsure", "any of: I.2 includes Medicine; I.4 is Yes".
 * Client-safe. Returns null for an empty condition (always shown).
 */
export function describeCondition(condition: unknown, labels: OptionLabels = {}): string | null {
  if (condition == null || condition === '') return null
  if (typeof condition !== 'object') return null
  const c = condition as Condition
  if ('any' in c) return `any of: ${c.any.map((x) => describeCondition(x, labels)).join('; ')}`
  if ('all' in c) return `all of: ${c.all.map((x) => describeCondition(x, labels)).join('; ')}`
  const label = (v: string) => `“${labels[c.question]?.[v] ?? v}”`
  if ('in' in c) return `${c.question} is ${orList(c.in.map(label))}`
  if ('includes' in c) return `${c.question} includes ${label(c.includes)}`
  return null
}
