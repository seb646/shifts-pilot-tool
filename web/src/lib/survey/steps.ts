import type { SurveyTree } from './types'

/**
 * The participant journey as one list of steps: joining the study (account creation) comes
 * first, then the survey's sections, then review. Client-safe: no server imports here.
 */
export const JOIN_STEP = 'Join the study'
export const REVIEW_STEP = 'Review and submit'

/** Sections are shown by title only: steps are the survey's one numbering for participants. */
export const sectionLabel = (s: { title: string }) => s.title

/** Every step label, in order, for a survey (or just join/review when none is published). */
export const journeySteps = (tree: SurveyTree | null) => [
  JOIN_STEP,
  ...(tree?.sections.map(sectionLabel) ?? []),
  REVIEW_STEP,
]
