/**
 * Candidate passages for one area of one report (Build Plan, "Citation selection"):
 * a library search per target item (area first, widening to the whole library), plus the
 * sources Draft 3 cites for those items (boosted, not guaranteed), then one Cohere rerank
 * against the area's focus. Selection (select.ts) happens later, across the whole report.
 */
import type { Payload } from 'payload'

import { rerank } from '@/lib/ai'
import type { AreaKey, Institution } from '@/lib/library/rows'
import { resolveCitation, type LibraryDoc } from '@/lib/rag/retrievalTest'
import { search, searchWithin, type QueryVector, type SearchHit } from '@/lib/rag/search'
import type { ItemScore } from '@/lib/scoring'

export type Ranked = SearchHit & { rerankScore: number; vectorScore: number | null }

export const MAX_TARGETS = 3
const PER_ITEM = 10
const RERANK_TOP = 25
/** Characters of each passage sent to the reranker (about 1,000 tokens). */
const RERANK_CHARS = 4000

/** The search text for one practice: its label and text, plus the sources Draft 3 cites. */
export const itemQuery = (item: Pick<ItemScore, 'label' | 'text' | 'citations'>) =>
  [`${item.label}: ${item.text}`, item.citations.length ? `(${item.citations.join('; ')})` : '']
    .filter(Boolean)
    .join(' ')

export const rerankText = (hit: Pick<SearchHit, 'text' | 'heading' | 'document'>) =>
  [hit.document.title, hit.heading && hit.heading !== hit.document.title ? hit.heading : '', hit.text]
    .filter(Boolean)
    .join('\n')
    .slice(0, RERANK_CHARS)

export async function loadLibraryDocs(payload: Payload): Promise<LibraryDoc[]> {
  const docs = await payload.find({
    collection: 'documents',
    where: { and: [{ status: { equals: 'embedded' } }, { excluded: { not_equals: true } }] },
    limit: 0,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { title: true, authors: true, year: true, filename: true },
  })
  return docs.docs as unknown as LibraryDoc[]
}

export type AreaRetrieval = { query: string; ranked: Ranked[] }

/** Every search query retrieveForArea will run for these targets, so they can be embedded together. */
export const areaQueries = (targets: Pick<ItemScore, 'label' | 'text' | 'citations'>[], extraQueries: string[] = []) => [
  ...targets.slice(0, MAX_TARGETS).map(itemQuery),
  ...extraQueries,
]

/**
 * Gathers and reranks candidates for an area. `targets` are the practices the feedback
 * focuses on (growth items first); `queryText` is what the reranker scores against.
 */
export async function retrieveForArea(
  payload: Payload,
  {
    sectionKey,
    institution,
    targets,
    extraQueries = [],
    queryText,
    docs,
    vectors,
    signal,
  }: {
    sectionKey: AreaKey
    institution: Institution | null
    targets: Pick<ItemScore, 'label' | 'text' | 'citations'>[]
    extraQueries?: string[]
    queryText: string
    docs: LibraryDoc[]
    /** Query vectors from embedQueries (one embed call per report); missing ones are embedded singly. */
    vectors?: Map<string, QueryVector>
    signal?: AbortSignal
  },
): Promise<AreaRetrieval> {
  const byChunk = new Map<number, SearchHit & { vectorScore: number | null }>()
  const add = (hits: SearchHit[], fromVector: boolean) => {
    for (const h of hits) {
      const existing = byChunk.get(h.chunkId)
      const vectorScore = fromVector ? h.score : null
      if (!existing) byChunk.set(h.chunkId, { ...h, vectorScore })
      else if (vectorScore != null && (existing.vectorScore ?? -1) < vectorScore)
        byChunk.set(h.chunkId, { ...existing, vectorScore, score: h.score })
    }
  }
  for (const q of areaQueries(targets, extraQueries))
    add(await search(payload, q, { sectionKey, institution, limit: PER_ITEM, embedded: vectors?.get(q) }), true)

  // Draft 3's own citations: always candidates, still have to win the rerank.
  for (const item of targets.slice(0, MAX_TARGETS)) {
    const ids = [...new Set(item.citations.flatMap((label) => resolveCitation(label, docs).map((d) => d.id)))]
    if (ids.length)
      add(await searchWithin(payload, itemQuery(item), ids, { institution, perDocument: 2, embedded: vectors?.get(itemQuery(item)) }), false)
  }

  const candidates = [...byChunk.values()]
  if (!candidates.length) return { query: queryText, ranked: [] }
  const { results } = await rerank(queryText, candidates.map(rerankText), RERANK_TOP, { signal })
  return {
    query: queryText,
    ranked: results.map((r) => ({ ...candidates[r.index]!, rerankScore: r.score })),
  }
}
