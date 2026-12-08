/**
 * Stored report shapes. A report is generated once per submitted response and kept, so the
 * results page never calls Cohere. `content` is what participants see; `retrieval` is the
 * admin-only record of what each call was given.
 */
import type { AreaKey } from '@/lib/library/rows'

/**
 * Text plus the library passages (chunk ids) it draws on. From prompt v3, `text` and
 * `rationale` carry inline citations as [[chunk:812,904]] at the end of the sentence that uses
 * them; earlier reports have none, and their citations show after the text. Goals (v2+) also
 * carry a `rationale`: what the cited literature says and why the goal applies.
 */
export type CitedText = { text: string; chunkIds: number[]; rationale?: string }

export type AreaFeedback = {
  /** "improve": items rated 1–3; "stretch": everything is 4+, so goals move toward leading. */
  growthMode: 'improve' | 'stretch'
  /** "strengths": items rated 3+ exist; "encourage": none, so an encouraging opening. */
  strengthsMode: 'strengths' | 'encourage'
  strengthsSummary: CitedText | null
  growthSummary: CitedText | null
  shortTermGoal: CitedText | null
  longerTermGoal: CitedText | null
}

export type PriorityFeedback = { strategies: CitedText[] }

/** Bibliographic snapshot, so a report still renders if a document is later deleted. */
export type ReferenceSnapshot = {
  documentId: number
  title: string
  authors: string | null
  year: number | null
  doi: string | null
  url: string | null
  type: 'pdf' | 'web'
  /** Journal, book title or publisher. Missing in reports made before APA references. */
  publication?: string | null
  /** Zotero item type. Missing in reports made before APA references. */
  itemType?: string | null
}

export type ReportContent = {
  version: 1
  areas: Partial<Record<AreaKey, AreaFeedback>>
  priorities: Partial<Record<AreaKey, PriorityFeedback>>
  /** Keyed by chunk id: which document each cited passage belongs to. */
  passages: Record<string, { documentId: number; page: number | null }>
  /** Keyed by document id. */
  references: Record<string, ReferenceSnapshot>
}

/** One passage as given to the model, recorded for the admin report view. */
export type PassageRecord = {
  id: string
  chunkId: number
  documentId: number
  title: string
  /** How the model may name the source in text, e.g. "Evans et al. (2024)". */
  label?: string
  page: number | null
  text: string
  /** Cosine similarity from the vector search (null for cited sources found directly). */
  vectorScore: number | null
  /** Rerank relevance, after any repeat-document penalty. */
  rerankScore: number
  scope: 'area' | 'library' | 'cited'
}

export type CallRecord = {
  kind: 'area' | 'priority'
  sectionKey: AreaKey
  query: string
  passages: PassageRecord[]
  attempts: number
  /** Problems found in replies (first attempt, then the retry). */
  problems: string[]
  /** Items dropped after the retry still failed validation, or for lack of passages. */
  dropped: string[]
}

export const emptyContent = (): ReportContent => ({
  version: 1,
  areas: {},
  priorities: {},
  passages: {},
  references: {},
})
