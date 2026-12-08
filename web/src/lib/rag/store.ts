/**
 * Chunk storage. Payload has no vector field, so chunks are written with SQL here: the
 * `chunks.embedding` column is vector(1024) with an HNSW index (see the library migration).
 */
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { embed, embeddingModel } from '@/lib/ai'
import { execSql } from '@/lib/db'
import type { Chunk } from '@/lib/library/chunk'

/** How an embedding failure starts on a document, so `embedOutdated` can find and finish it. */
export const EMBED_FAILURE = 'Text extracted ('

/** pgvector's text form: [0.1,0.2,…]. */
export const toVector = (v: number[]) => `[${v.map((x) => (Number.isFinite(x) ? x.toFixed(7) : '0')).join(',')}]`

/** Replaces all of a document's chunks (no embeddings yet) and returns their ids in order. */
export async function replaceChunks(
  payload: Payload,
  documentId: number,
  chunks: Chunk[],
  transactionID?: number | string,
): Promise<number[]> {
  await execSql(payload, sql`DELETE FROM chunks WHERE document_id = ${documentId}`, transactionID)
  const ids: number[] = []
  for (let i = 0; i < chunks.length; i += 200) {
    const rows = chunks.slice(i, i + 200).map(
      (c) =>
        sql`(${documentId}, ${c.ordinal}, ${c.heading}, ${c.page}, ${c.pageEnd}, ${c.text}, ${c.tokenCount}, now(), now())`,
    )
    const res = await execSql(
      payload,
      sql`INSERT INTO chunks (document_id, ordinal, heading, page, page_end, text, token_count, updated_at, created_at)
          VALUES ${sql.join(rows, sql`, `)}
          RETURNING id`,
      transactionID,
    )
    ids.push(...res.rows.map((r) => Number(r.id)))
  }
  return ids
}

/** The text embedded for a chunk: its document and section give the passage context. */
export const embeddingText = (title: string, chunk: { heading: string | null; text: string }) =>
  `${title}${chunk.heading && chunk.heading !== title ? `\n${chunk.heading}` : ''}\n\n${chunk.text}`

export async function storeEmbeddings(
  payload: Payload,
  model: string,
  items: { id: number; vector: number[] }[],
) {
  for (let i = 0; i < items.length; i += 100) {
    const values = items
      .slice(i, i + 100)
      .map(({ id, vector }) => sql`(${id}::int, ${toVector(vector)}::vector)`)
    await execSql(
      payload,
      sql`UPDATE chunks SET embedding = v.embedding, embedding_model = ${model}, updated_at = now()
          FROM (VALUES ${sql.join(values, sql`, `)}) AS v(id, embedding)
          WHERE chunks.id = v.id`,
    )
  }
}

/** Embeds the given chunks of one document with the current model. */
export async function embedChunks(
  payload: Payload,
  title: string,
  chunks: { id: number; heading: string | null; text: string }[],
): Promise<string> {
  const { model, vectors } = await embed(
    chunks.map((c) => embeddingText(title, c)),
    'document',
  )
  await storeEmbeddings(
    payload,
    model,
    chunks.map((c, i) => ({ id: c.id, vector: vectors[i]! })),
  )
  return model
}

/**
 * Embeds every chunk that has no embedding or was embedded with another model (e.g. the
 * stand-in model before the Cohere key was added), document by document, and marks
 * those documents embedded. Also finishes documents that failed only at the embedding step. Returns how many chunks were embedded.
 */
export async function embedOutdated(
  payload: Payload,
  { onDocument }: { onDocument?: (title: string, chunks: number) => void } = {},
): Promise<{ chunks: number; documents: number; failed: { id: number; title: string; error: string }[] }> {
  const model = embeddingModel()
  const docs = await execSql(
    payload,
    sql`SELECT DISTINCT d.id, d.title FROM documents d JOIN chunks c ON c.document_id = d.id
        WHERE (d.status IN ('parsed', 'embedded')
               -- Failed only at the embedding step (e.g. a rate limit): text and chunks are fine.
               OR (d.status = 'failed' AND d.error LIKE ${EMBED_FAILURE + '%'}))
          AND (c.embedding IS NULL OR c.embedding_model IS DISTINCT FROM ${model})
        ORDER BY d.id`,
  )
  let total = 0
  const failed: { id: number; title: string; error: string }[] = []
  for (const row of docs.rows) {
    const id = Number(row.id)
    const title = String(row.title)
    const chunks = await execSql(
      payload,
      sql`SELECT id, heading, text FROM chunks WHERE document_id = ${id}
          AND (embedding IS NULL OR embedding_model IS DISTINCT FROM ${model}) ORDER BY ordinal`,
    )
    try {
      await embedChunks(
        payload,
        title,
        chunks.rows.map((c) => ({ id: Number(c.id), heading: c.heading as string | null, text: String(c.text) })),
      )
      await payload.update({
        collection: 'documents',
        id,
        data: { status: 'embedded', embeddingModel: model, error: null },
        overrideAccess: true,
        context: { ingesting: true, skipAudit: true },
      })
      total += chunks.rows.length
      onDocument?.(title, chunks.rows.length)
    } catch (err) {
      failed.push({ id, title, error: (err as Error).message })
      // Rate limits and outages are worth retrying later; stop instead of failing everything.
      if ((err as { retryable?: boolean }).retryable) break
    }
  }
  return { chunks: total, documents: docs.rows.length - failed.length, failed }
}
