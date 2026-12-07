import { SECTION_NAMES, type ScoreResult } from './index'

const nameOf = (key: string) => SECTION_NAMES[key] ?? key

/** "A", "A and B", "A, B and C". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * The code-written overview sentences (Feedback Format, "Results Overview"). Either the
 * consistency message, or the strongest and growth sentences.
 */
export function overviewSentences(
  result: Pick<ScoreResult, 'consistent' | 'strongest' | 'growth'>,
): string[] {
  if (result.consistent) return ['You are consistent in strength across areas.']
  const out: string[] = []
  const strongest = result.strongest.map(nameOf)
  if (strongest.length === 1) out.push(`Your strongest area was ${strongest[0]}.`)
  else if (strongest.length > 1) out.push(`Your strongest areas were ${joinNames(strongest)}.`)
  const growth = result.growth.map(nameOf)
  if (growth.length === 1) out.push(`Your opportunity for growth is in ${growth[0]}.`)
  else if (growth.length > 1) out.push(`Your opportunities for growth are in ${joinNames(growth)}.`)
  return out
}

/** The VII.1 sentence, or null when no areas were chosen. */
export function prioritySentence(sectionKeys: string[]): string | null {
  // Always in survey order, whatever order the answer was stored in.
  const names = Object.keys(SECTION_NAMES)
    .filter((k) => sectionKeys.includes(k))
    .map(nameOf)
  if (!names.length) return null
  return `You asked for additional advice on ${joinNames(names)}.`
}
