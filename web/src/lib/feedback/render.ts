/**
 * Turns a stored report into what the results page shows: texts with numbered citations,
 * numbered by first appearance in reading order (goals table, then each area's summaries,
 * then priority strategies), and one reference-list entry per document.
 */
import { AREA_KEYS, type AreaKey } from '@/lib/library/rows'
import { SECTION_NAMES } from '@/lib/scoring'

import type { CitedText, ReferenceSnapshot, ReportContent } from './types'

/** A run of text, or the numbered references cited at that point. */
export type Part = string | { refs: number[] }

/**
 * `parts` interleave text and citations where they occur; `text` is the plain text. Goals
 * (prompt v2+) also have a rationale, in the same two forms. `refs` is every reference cited.
 */
export type RenderedText = {
  text: string
  parts: Part[]
  refs: number[]
  rationale?: string
  rationaleParts?: Part[]
}

const CHUNK_MARKER = /\s*\[\[chunk:([\d,]+)\]\]/g

/** Plain text of parts, with references as [1, 2] (review files, admin inspector). */
export const partsToString = (parts: Part[]) =>
  parts.map((p) => (typeof p === 'string' ? p : ` [${p.refs.join(', ')}]`)).join('')

export type ReferenceEntry = {
  n: number
  title: string
  authors: string | null
  year: number | null
  /** DOI link when there is a DOI, else the source URL, else null. */
  href: string | null
  publication: string | null
  itemType: string | null
}

export type FeedbackView = {
  goals: { key: AreaKey; name: string; shortTerm: RenderedText | null; longerTerm: RenderedText | null }[]
  areas: Partial<
    Record<
      AreaKey,
      {
        strengths: RenderedText | null
        growth: RenderedText | null
        growthMode: 'improve' | 'stretch'
      }
    >
  >
  priorities: { key: AreaKey; name: string; strategies: RenderedText[] }[]
  references: ReferenceEntry[]
}

export const referenceHref = (ref: Pick<ReferenceSnapshot, 'doi' | 'url'>): string | null => {
  const doi = ref.doi?.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
  if (doi) return `https://doi.org/${doi}`
  const url = ref.url?.trim()
  return url && /^https?:\/\//i.test(url) ? url : null
}

export function renderFeedback(content: ReportContent, areaOrder: readonly AreaKey[] = AREA_KEYS): FeedbackView {
  const numbers = new Map<number, number>()
  const references: ReferenceEntry[] = []

  const numberFor = (chunkId: number): number | null => {
    const documentId = content.passages[String(chunkId)]?.documentId
    const ref = documentId != null ? content.references[String(documentId)] : undefined
    if (!ref) return null
    let n = numbers.get(ref.documentId)
    if (n == null) {
      n = references.length + 1
      numbers.set(ref.documentId, n)
      references.push({
        n,
        title: ref.title,
        authors: ref.authors,
        year: ref.year,
        href: referenceHref(ref),
        publication: ref.publication ?? null,
        itemType: ref.itemType ?? null,
      })
    }
    return n
  }
  const toNumbers = (chunkIds: number[]) =>
    [...new Set(chunkIds.map(numberFor).filter((n): n is number => n != null))].sort((a, b) => a - b)

  /** Splits stored text at its [[chunk:…]] markers. */
  const split = (text: string): Part[] => {
    const parts: Part[] = []
    let last = 0
    for (const m of text.matchAll(CHUNK_MARKER)) {
      if (m.index! > last) parts.push(text.slice(last, m.index))
      const refs = toNumbers(m[1]!.split(',').map(Number))
      if (refs.length) parts.push({ refs })
      last = m.index! + m[0].length
    }
    if (last < text.length) parts.push(text.slice(last))
    return parts
  }
  const plain = (parts: Part[]) => parts.filter((p): p is string => typeof p === 'string').join('').replace(/\s+([.,;:!?])/g, '$1')

  const cite = (cited: CitedText | null): RenderedText | null => {
    if (!cited?.text) return null
    const inline = CHUNK_MARKER.test(cited.text) || (cited.rationale != null && /\[\[chunk:/.test(cited.rationale))
    CHUNK_MARKER.lastIndex = 0
    const textParts = split(cited.text)
    const whyParts = cited.rationale ? split(cited.rationale) : undefined
    const all = toNumbers(cited.chunkIds)
    // Reports from before inline citations: everything cited goes after the text.
    if (!inline && all.length) (whyParts ?? textParts).push({ refs: all })
    return {
      text: plain(textParts),
      parts: textParts,
      refs: all,
      ...(whyParts ? { rationale: plain(whyParts), rationaleParts: whyParts } : {}),
    }
  }

  const goals = areaOrder
    .filter((key) => content.areas[key])
    .map((key) => {
      const a = content.areas[key]!
      return { key, name: SECTION_NAMES[key] ?? key, shortTerm: cite(a.shortTermGoal), longerTerm: cite(a.longerTermGoal) }
    })
    .filter((g) => g.shortTerm || g.longerTerm)

  const areas: FeedbackView['areas'] = {}
  for (const key of areaOrder) {
    const a = content.areas[key]
    if (!a) continue
    areas[key] = { strengths: cite(a.strengthsSummary), growth: cite(a.growthSummary), growthMode: a.growthMode }
  }

  const priorities = areaOrder
    .filter((key) => content.priorities[key]?.strategies.length)
    .map((key) => ({
      key,
      name: SECTION_NAMES[key] ?? key,
      strategies: content.priorities[key]!.strategies.map(cite).filter((s): s is RenderedText => s != null),
    }))

  return { goals, areas, priorities, references }
}
