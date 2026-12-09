import type { Payload } from 'payload'

import { getScoresFor } from '@/lib/scoring/store'

/**
 * Each assessed area's score as a percentage, for drawing the level bars on the results page
 * and in the PDF. Server only. The numbers are never printed; the bars just show where a
 * participant sits within their band. Call after loadResultsView, which stores scores for
 * older responses.
 */
export async function loadAreaPercents(
  payload: Payload,
  responseId: number,
): Promise<Record<string, number>> {
  const scores = await getScoresFor(payload, responseId)
  return Object.fromEntries(
    (scores?.sections ?? [])
      .filter((s) => s.assessed && typeof s.percent === 'number')
      .map((s) => [s.sectionKey, s.percent as number]),
  )
}

/**
 * How full each of the five band segments is (0–1), for the level bars on the results page and
 * in the PDF. Segments below the participant's band are full; their own band's segment fills by
 * how far into the band they scored, with a sliver always showing; segments above are empty.
 * Without a percentage, their band's segment is simply full.
 */
export function segmentFills(level: number, percent: number | undefined): number[] {
  const within =
    percent == null ? 1 : Math.min(1, Math.max(0.06, (percent - (level - 1) * 20) / 20))
  return [1, 2, 3, 4, 5].map((n) => (n < level ? 1 : n === level ? within : 0))
}
