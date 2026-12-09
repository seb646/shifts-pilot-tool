import type { Payload } from 'payload'

import { type Band, bandLabel, bandLevel, SECTION_NAMES } from '@/lib/scoring'
import { computeAndStoreScores, getScoresFor } from '@/lib/scoring/store'
import { joinNames, overviewSentences, prioritySentence } from '@/lib/scoring/summary'
import { loadAnswers } from '@/lib/survey/responses'
import type { Response as ResponseDoc, ResultsContent, Score, User } from '@/payload-types'

export type Institution = 'uoft' | 'york'

export const INSTITUTION_NAMES: Record<Institution, { full: string; short: string }> = {
  uoft: { full: 'University of Toronto', short: 'U of T' },
  york: { full: 'York University', short: 'York' },
}

export type ResourceBlock = { intro: string | null; links: { label: string; url: string | null }[] }

/** What the results page shows for one research area. Bands only, never percentages. */
export type AreaView = {
  key: string
  name: string
  number: string
  assessed: boolean
  /** Why an area wasn't assessed: hidden by intake answers, or every answer Unsure / N/A. */
  notAssessedReason: 'not_shown' | 'unsure_or_na' | null
  band: Band | null
  bandLabel: string | null
  /** 1–5; 0 when not assessed. */
  level: number
  strongest: boolean
  growth: boolean
  priority: boolean
  resources: ResourceBlock[]
}

export type ResultsView = {
  submittedAt: string | null
  institution: Institution | null
  overview: string[]
  priority: string | null
  areas: AreaView[]
  shareSuccesses: {
    heading: string
    body: string
    tideText: string | null
    ctaLabel: string | null
    ctaUrl: string | null
  } | null
}

const SECTION_ORDER = ['team', 'design', 'data', 'dissemination', 'grants']

/**
 * Builds the participant's results page from stored scores. Runs on the server only: the
 * returned view holds band names and text, never percentages, so nothing numeric reaches
 * the browser.
 */
export async function loadResultsView(
  payload: Payload,
  user: Pick<User, 'institution'>,
  response: ResponseDoc,
): Promise<ResultsView> {
  const [answers, content, stored] = await Promise.all([
    loadAnswers(payload, response.id),
    payload.findGlobal({
      slug: 'results-content',
      overrideAccess: true,
      depth: 0,
    }) as Promise<ResultsContent>,
    getScoresFor(payload, response.id),
  ])
  // Responses submitted before scoring existed are scored on first view.
  const scores: Score = stored ?? (await computeAndStoreScores(payload, response))

  const priorities = Array.isArray(answers['VII.1']) ? answers['VII.1'] : []
  const fromAnswer = typeof answers['I.1'] === 'string' ? answers['I.1'] : null
  const institutionValue = user.institution ?? fromAnswer
  const institution =
    institutionValue === 'uoft' || institutionValue === 'york' ? institutionValue : null

  const sections = [...(scores.sections ?? [])].sort(
    (a, b) => SECTION_ORDER.indexOf(a.sectionKey) - SECTION_ORDER.indexOf(b.sectionKey),
  )

  const areas: AreaView[] = sections.map((s, index) => {
    const band = s.assessed && s.band ? s.band : null
    const detail = (s.detail ?? {}) as { items?: unknown[] }
    return {
      key: s.sectionKey,
      name: SECTION_NAMES[s.sectionKey] ?? s.sectionKey,
      number: String(index + 1),
      assessed: band != null,
      notAssessedReason: band ? null : detail.items?.length ? 'unsure_or_na' : 'not_shown',
      band,
      bandLabel: band ? bandLabel(band) : null,
      level: band ? bandLevel(band) : 0,
      strongest: Boolean(s.strongest),
      growth: Boolean(s.growth),
      priority: priorities.includes(s.sectionKey),
      resources: institution
        ? (content.resources ?? [])
            .filter((r) => r.institution === institution && r.sectionKey === s.sectionKey)
            .map((r) => ({
              intro: r.intro?.trim() || null,
              links: (r.links ?? []).map((l) => ({ label: l.label, url: l.url?.trim() || null })),
            }))
        : [],
    }
  })

  const shareAreas = areas
    .filter((a) => sections.find((s) => s.sectionKey === a.key)?.shareSuccesses)
    .map((a) => a.name)
  const share = content.shareSuccesses
  const shareSuccesses =
    shareAreas.length && share?.body
      ? {
          heading: share.heading || 'Share your successes',
          body: share.body.replaceAll('{areas}', joinNames(shareAreas)),
          tideText: share.tideText?.trim() || null,
          ctaLabel: share.ctaLabel?.trim() || null,
          ctaUrl: share.ctaUrl?.trim() || null,
        }
      : null

  return {
    submittedAt: response.submittedAt ?? null,
    institution,
    overview: overviewSentences({
      consistent: Boolean(scores.consistent),
      strongest: areas.filter((a) => a.strongest).map((a) => a.key),
      growth: areas.filter((a) => a.growth).map((a) => a.key),
    }),
    priority: prioritySentence(priorities),
    areas,
    shareSuccesses,
  }
}
