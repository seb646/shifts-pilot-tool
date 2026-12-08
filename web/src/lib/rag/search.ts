/**
 * Library search for AI feedback.
 *
 *   search(payload, query, { sectionKey, questionKey, institution, limit })
 *
 * Searches documents tagged to the area first; when fewer than `limit` passages clear the
 * relevance threshold, widens to the whole library and fills the rest. Never returns:
 * excluded documents, documents not yet embedded, chunks embedded with another model, or
 * another institution's policy documents (no institution → no institution documents).
 * Searches are exact by default (see below).
 */
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { embed, embeddingModel, STANDIN_MODEL } from '@/lib/ai'
import { execSql, inTransaction } from '@/lib/db'
import type { AreaKey, Institution } from '@/lib/library/rows'

import { toVector } from './store'

export type SearchOptions = {
  sectionKey?: AreaKey
  /** A question key such as "III.7"; its section is used when sectionKey isn't given. */
  questionKey?: string
  institution?: Institution | null
  limit?: number
  /** Minimum cosine similarity; defaults to RAG_MIN_SIMILARITY or a per-model default. */
  minScore?: number
  /** A query vector already embedded (see embedQueries), to skip the embed call. */
  embedded?: QueryVector
}

/** A query's embedding and the model that made it. */
export type QueryVector = { model: string; vector: number[] }

/**
 * Embeds many search queries in one call (up to 96 per request), so a report doesn't make
 * an embed call per query. Returns vectors keyed by query text.
 */
export async function embedQueries(queries: string[]): Promise<Map<string, QueryVector>> {
  const unique = [...new Set(queries)]
  if (!unique.length) return new Map()
  const { model, vectors } = await embed(unique, 'query')
  return new Map(unique.map((q, i) => [q, { model, vector: vectors[i]! }]))
}

const queryVector = async (query: string, embedded?: QueryVector): Promise<QueryVector> => {
  if (embedded) return embedded
  const { model, vectors } = await embed([query], 'query')
  return { model, vector: vectors[0]! }
}

export type SearchHit = {
  chunkId: number
  documentId: number
  score: number
  /** Found by the area search, added when widening to the whole library, or a cited source. */
  scope: 'area' | 'library' | 'cited'
  text: string
  page: number | null
  pageEnd: number | null
  heading: string | null
  document: {
    title: string
    authors: string | null
    year: number | null
    doi: string | null
    url: string | null
    type: 'pdf' | 'web'
  }
}

const SECTION_BY_NUMERAL: Record<string, AreaKey> = {
  II: 'team',
  III: 'design',
  IV: 'data',
  V: 'dissemination',
  VI: 'grants',
}

export const sectionForQuestion = (questionKey: string): AreaKey | undefined =>
  SECTION_BY_NUMERAL[questionKey.split('.')[0]!.toUpperCase()]

/** Cosine similarity below which a passage isn't considered relevant. */
export function defaultMinScore(model = embeddingModel()): number {
  const fromEnv = Number(process.env.RAG_MIN_SIMILARITY)
  if (process.env.RAG_MIN_SIMILARITY && Number.isFinite(fromEnv)) return fromEnv
  // Hashed word overlap scores much lower than semantic similarity.
  return model === STANDIN_MODEL ? 0.05 : 0.25
}

async function nearest(
  payload: Payload,
  tx: number | string,
  vector: string,
  model: string,
  {
    area,
    institution,
    limit,
    minScore,
    documentIds,
  }: { area?: AreaKey; institution: Institution | null; limit: number; minScore: number; documentIds?: number[] },
): Promise<Omit<SearchHit, 'scope'>[]> {
  const documentFilter = documentIds
    ? sql`AND d.id IN (SELECT jsonb_array_elements_text(${JSON.stringify(documentIds)}::jsonb)::int)`
    : sql``
  const areaFilter = area
    ? sql`AND EXISTS (SELECT 1 FROM documents_areas a WHERE a.parent_id = d.id AND a.value = ${area})`
    : sql``
  const institutionFilter = institution
    ? sql`AND (d.institution IS NULL OR d.institution = ${institution})`
    : sql`AND d.institution IS NULL`
  // Ordered by distance; the threshold is applied to what comes back.
  const res = await execSql(
    payload,
    sql`SELECT c.id, c.document_id, c.text, c.page, c.page_end, c.heading,
               1 - (c.embedding <=> ${vector}::vector) AS score,
               d.title, d.authors, d.year, d.doi, d.source_url, d.type
        FROM chunks c JOIN documents d ON d.id = c.document_id
        WHERE c.embedding IS NOT NULL AND c.embedding_model = ${model}
          AND d.status = 'embedded' AND d.excluded IS NOT TRUE
          ${institutionFilter} ${areaFilter} ${documentFilter}
        ORDER BY c.embedding <=> ${vector}::vector
        LIMIT ${limit}`,
    tx,
  )
  return res.rows
    .map((r) => ({
      chunkId: Number(r.id),
      documentId: Number(r.document_id),
      score: Number(r.score),
      text: String(r.text),
      page: r.page == null ? null : Number(r.page),
      pageEnd: r.page_end == null ? null : Number(r.page_end),
      heading: (r.heading as string | null) ?? null,
      document: {
        title: String(r.title),
        authors: (r.authors as string | null) ?? null,
        year: r.year == null ? null : Number(r.year),
        doi: (r.doi as string | null) ?? null,
        url: (r.source_url as string | null) ?? null,
        type: r.type as 'pdf' | 'web',
      },
    }))
    .filter((hit) => hit.score >= minScore)
}

let iterativeScans: Promise<boolean> | null = null
/** pgvector 0.8 added iterative index scans; older versions reject the setting outright. */
const supportsIterativeScans = (payload: Payload) =>
  (iterativeScans ??= execSql(payload, sql`SELECT extversion FROM pg_extension WHERE extname = 'vector'`)
    .then((r) => {
      const [major = 0, minor = 0] = String(r.rows[0]?.extversion ?? '0.0').split('.').map(Number)
      return major > 0 || minor >= 8
    })
    .catch(() => false))

export async function search(payload: Payload, query: string, options: SearchOptions = {}): Promise<SearchHit[]> {
  const limit = Math.max(1, Math.min(options.limit ?? 10, 100))
  const area = options.sectionKey ?? (options.questionKey ? sectionForQuestion(options.questionKey) : undefined)
  const institution = options.institution ?? null
  const q = await queryVector(query, options.embedded)
  const model = q.model
  const vector = toVector(q.vector)
  const minScore = options.minScore ?? defaultMinScore(model)

  const iterative = await supportsIterativeScans(payload)
  return inTransaction(payload, async (tx) => {
    // Exact search: the library is small (about 8,000 chunks, a few milliseconds to scan),
    // and an approximate HNSW scan combined with area and institution filters can miss
    // results. Set RAG_APPROXIMATE=true to use the HNSW index if the library grows large.
    if (process.env.RAG_APPROXIMATE === 'true') {
      await execSql(payload, sql`SELECT set_config('hnsw.ef_search', '100', true)`, tx)
      if (iterative)
        await execSql(payload, sql`SELECT set_config('hnsw.iterative_scan', 'relaxed_order', true)`, tx)
    } else {
      await execSql(payload, sql`SELECT set_config('enable_indexscan', 'off', true)`, tx)
    }
    const hits: SearchHit[] = []
    if (area) {
      const inArea = await nearest(payload, tx, vector, model, { area, institution, limit, minScore })
      hits.push(...inArea.map((h) => ({ ...h, scope: 'area' as const })))
    }
    if (hits.length < limit) {
      const seen = new Set(hits.map((h) => h.chunkId))
      const wide = await nearest(payload, tx, vector, model, {
        institution,
        limit: limit + hits.length,
        minScore,
      })
      for (const h of wide) {
        if (hits.length >= limit) break
        if (!seen.has(h.chunkId)) hits.push({ ...h, scope: 'library' })
      }
    }
    return hits.sort((a, b) => b.score - a.score)
  })
}

/**
 * The best passages from particular documents (e.g. the sources a Draft 3 question cites),
 * with the same exclusion, model and institution rules as `search`. Up to `perDocument`
 * passages from each document, no relevance threshold.
 */
export async function searchWithin(
  payload: Payload,
  query: string,
  documentIds: number[],
  options: { institution?: Institution | null; perDocument?: number; embedded?: QueryVector } = {},
): Promise<SearchHit[]> {
  if (!documentIds.length) return []
  const perDocument = options.perDocument ?? 2
  const q = await queryVector(query, options.embedded)
  const model = q.model
  const vector = toVector(q.vector)
  return inTransaction(payload, async (tx) => {
    await execSql(payload, sql`SELECT set_config('enable_indexscan', 'off', true)`, tx)
    const hits = await nearest(payload, tx, vector, model, {
      institution: options.institution ?? null,
      limit: documentIds.length * perDocument * 4,
      minScore: -1,
      documentIds,
    })
    const perDoc = new Map<number, number>()
    return hits
      .filter((h) => {
        const n = perDoc.get(h.documentId) ?? 0
        perDoc.set(h.documentId, n + 1)
        return n < perDocument
      })
      .map((h) => ({ ...h, scope: 'cited' as const }))
  })
}
