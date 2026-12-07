/**
 * Scoring for the SHIFTS Tool. Pure functions, no I/O: the same inputs always give the same
 * result, and the AI never computes scores.
 *
 * Rules (Build Plan, "Scoring"; SHIFTS Tool Scoring and Feedback Format):
 *  - Ratings score 1–5; Unsure and Not applicable are left out of the calculation.
 *  - Section percent = sum of question scores / (5 × scorable questions) × 100 ("spec"), or
 *    (mean − 1) / 4 × 100 ("rescaled", which maps 1 to 0% and 5 to 100%).
 *  - A matrix counts as one question scored as the mean of its rated rows ("mean"), or each
 *    rated row counts as its own question ("perRow").
 *  - Bands: ≤20 Beginning, ≤40 Emerging, ≤60 Progressing, ≤80 Leading, >80 Transforming.
 *  - Only questions the participant could see are scored; only likert and matrix questions in
 *    sections marked `scored` count.
 */
import { computeVisibility, liveItems, liveQuestions } from '@/lib/survey/tree'
import { answerKeyFor, type AnswerMap, type SurveyTree } from '@/lib/survey/types'

export type Band = 'beginning' | 'emerging' | 'progressing' | 'leading' | 'transforming'

export const BANDS: { key: Band; label: string; max: number }[] = [
  { key: 'beginning', label: 'Beginning', max: 20 },
  { key: 'emerging', label: 'Emerging', max: 40 },
  { key: 'progressing', label: 'Progressing', max: 60 },
  { key: 'leading', label: 'Leading', max: 80 },
  { key: 'transforming', label: 'Transforming', max: 100 },
]

export const BAND_KEYS = BANDS.map((b) => b.key)
export const bandLabel = (band: Band) => BANDS.find((b) => b.key === band)!.label
/** 1 (Beginning) to 5 (Transforming). */
export const bandLevel = (band: Band) => BAND_KEYS.indexOf(band) + 1

export type MatrixScoring = 'mean' | 'perRow'
export type ScaleMode = 'spec' | 'rescaled'
export type ScoringSettings = { matrixScoring: MatrixScoring; scaleMode: ScaleMode }

export const DEFAULT_SETTINGS: ScoringSettings = { matrixScoring: 'mean', scaleMode: 'spec' }

/** Canonical research-area names, used everywhere (results, VII.1 options, feedback). */
export const SECTION_NAMES: Record<string, string> = {
  team: 'Team and Environment',
  design: 'Design and Methodology',
  data: 'Data and Analysis',
  dissemination: 'Dissemination',
  grants: 'Grant Writing and Reporting',
}

/** Percentages are rounded to 2 decimals before banding and ranking (avoids 20.000000000000004). */
const round2 = (n: number) => Math.round(n * 100) / 100

export function bandFor(percent: number): Band {
  const p = round2(percent)
  return (BANDS.find((b) => p <= b.max) ?? BANDS[BANDS.length - 1]).key
}

/** One rated thing: a likert question or one matrix row. */
export type ItemScore = {
  answerKey: string
  questionKey: string
  itemKey: string | null
  /** The question's short label, e.g. "Recruitment". */
  label: string
  /** The row text for matrix rows, else the question prompt. */
  text: string
  citations: string[]
  value: string
  /** 1–5, or null for Unsure / Not applicable. */
  points: number | null
}

export type SectionScore = {
  key: string
  name: string
  assessed: boolean
  /** Admin-only. Null when not assessed. */
  percent: number | null
  band: Band | null
  scorableCount: number
  /** Every visible rated item, in survey order, including Unsure/N/A ones (points null). */
  items: ItemScore[]
  /** Up to 3 items scoring 3 or more, highest first. Empty: use an encouraging opening. */
  strengthItems: ItemScore[]
  /**
   * Items scoring 1–3, lowest first ("improve"). If none, the lowest-scoring items, to be framed
   * as moving from consistent to leading ("stretch"). Null mode when nothing was rated.
   */
  growthItems: ItemScore[]
  growthMode: 'improve' | 'stretch' | null
}

export type ScoreResult = {
  settings: ScoringSettings
  sections: SectionScore[]
  /** Highest-scoring assessed section(s). Empty when `consistent` or nothing was assessed. */
  strongest: string[]
  /** Two lowest assessed sections (more on a tie), never including a strongest one. */
  growth: string[]
  /** Two or more assessed sections, all in the same band. */
  consistent: boolean
  /** The highest section(s) above 60%, for "Share Your Successes". */
  shareSuccesses: string[]
}

const pointsOf = (value: unknown): number | null => {
  if (typeof value !== 'string') return null
  const n = Number(value)
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null
}

const byPointsDesc = (a: ItemScore, b: ItemScore) => b.points! - a.points!
const byPointsAsc = (a: ItemScore, b: ItemScore) => a.points! - b.points!

/** Scores one section's visible items. */
function scoreSection(
  tree: SurveyTree,
  sectionKey: string,
  answers: AnswerMap,
  visibility: ReturnType<typeof computeVisibility>,
  settings: ScoringSettings,
): SectionScore {
  const section = tree.sections.find((s) => s.key === sectionKey)!
  const items: ItemScore[] = []
  const questionScores: number[] = []
  const visible = visibility.sections.has(section.key)

  for (const question of visible ? liveQuestions(section) : []) {
    if (!visibility.questions.has(question.key)) continue
    if (question.type !== 'likert' && question.type !== 'matrix') continue
    const label = question.label || question.key
    const cites = (list?: { label: string }[]) => (list ?? []).map((c) => c.label)

    if (question.type === 'likert') {
      const value = answers[question.key]
      if (typeof value !== 'string') continue
      const points = pointsOf(value)
      items.push({
        answerKey: question.key,
        questionKey: question.key,
        itemKey: null,
        label,
        text: question.prompt,
        citations: cites(question.citations),
        value,
        points,
      })
      if (points != null) questionScores.push(points)
      continue
    }

    const rowPoints: number[] = []
    for (const item of liveItems(question)) {
      const key = answerKeyFor(question.key, item.key)
      if (!visibility.answerKeys.has(key)) continue
      const value = answers[key]
      if (typeof value !== 'string') continue
      const points = pointsOf(value)
      items.push({
        answerKey: key,
        questionKey: question.key,
        itemKey: item.key,
        label,
        text: item.text,
        citations: [...cites(question.citations), ...cites(item.citations)],
        value,
        points,
      })
      if (points != null) rowPoints.push(points)
    }
    if (!rowPoints.length) continue
    if (settings.matrixScoring === 'perRow') questionScores.push(...rowPoints)
    else questionScores.push(rowPoints.reduce((a, b) => a + b, 0) / rowPoints.length)
  }

  const scorableCount = questionScores.length
  const sum = questionScores.reduce((a, b) => a + b, 0)
  const percent = !scorableCount
    ? null
    : round2(
        settings.scaleMode === 'rescaled'
          ? ((sum / scorableCount - 1) / 4) * 100
          : (sum / (5 * scorableCount)) * 100,
      )

  const rated = items.filter((i) => i.points != null)
  // Array.prototype.sort is stable, so equal scores keep survey order.
  const strengthItems = rated
    .filter((i) => i.points! >= 3)
    .sort(byPointsDesc)
    .slice(0, 3)
  let growthItems = rated.filter((i) => i.points! <= 3).sort(byPointsAsc)
  let growthMode: SectionScore['growthMode'] = rated.length ? 'improve' : null
  if (rated.length && !growthItems.length) {
    const lowest = Math.min(...rated.map((i) => i.points!))
    growthItems = rated.filter((i) => i.points === lowest)
    growthMode = 'stretch'
  }

  return {
    key: section.key,
    name: SECTION_NAMES[section.key] ?? section.title,
    assessed: scorableCount > 0,
    percent,
    band: percent == null ? null : bandFor(percent),
    scorableCount,
    items,
    strengthItems,
    growthItems,
    growthMode,
  }
}

/**
 * Scores a response. `answers` may include answers to hidden questions (as an in-progress
 * response does); only visible ones are scored.
 */
export function scoreResponse(
  tree: SurveyTree,
  answers: AnswerMap,
  settings: ScoringSettings = DEFAULT_SETTINGS,
): ScoreResult {
  const visibility = computeVisibility(tree, answers)
  const visibleAnswers = visibility.visibleAnswers
  const sections = tree.sections
    .filter((s) => s.scored)
    .map((s) => scoreSection(tree, s.key, visibleAnswers, visibility, settings))

  const assessed = sections.filter((s) => s.assessed)
  const result: ScoreResult = {
    settings,
    sections,
    strongest: [],
    growth: [],
    consistent: false,
    shareSuccesses: [],
  }
  if (!assessed.length) return result

  const top = Math.max(...assessed.map((s) => s.percent!))
  result.consistent = assessed.length >= 2 && assessed.every((s) => s.band === assessed[0].band)

  const above60 = assessed.filter((s) => s.percent! > 60)
  if (above60.length) {
    const best = Math.max(...above60.map((s) => s.percent!))
    result.shareSuccesses = above60.filter((s) => s.percent === best).map((s) => s.key)
  }

  if (result.consistent) return result

  result.strongest = assessed.filter((s) => s.percent === top).map((s) => s.key)
  if (assessed.length < 2) return result

  const rest = assessed
    .filter((s) => !result.strongest.includes(s.key))
    .sort((a, b) => a.percent! - b.percent!)
  if (rest.length) {
    const cutoff = rest[Math.min(1, rest.length - 1)].percent!
    result.growth = rest.filter((s) => s.percent! <= cutoff).map((s) => s.key)
  }
  return result
}
