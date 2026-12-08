import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { execSql, inTransaction } from '@/lib/db'
import { EMBED_FAILURE, embedChunks, replaceChunks } from '@/lib/rag/store'
import type { Document } from '@/payload-types'

import { chunkBlocks } from './chunk'
import { readDocumentFile } from './files'
import { type Extraction, ExtractionFailed, extractPdf, extractUrl } from './ingestClient'

/** A claim older than this is assumed to belong to a worker that died. */
const STALE_CLAIM = '30 minutes'

export type IngestResult =
  | { status: 'embedded'; chunks: number }
  | { status: 'failed'; error: string }
  | { status: 'skipped'; reason: string }

const update = (payload: Payload, id: number, data: Partial<Document>) =>
  payload.update({
    collection: 'documents',
    id,
    data,
    overrideAccess: true,
    depth: 0,
    context: { ingesting: true, skipAudit: true },
  })

/**
 * Processes one document: extract (ingest service), chunk, store chunks, embed. Sets the
 * document's status to embedded, or to failed with a reason an admin can act on.
 * Only documents in "pending" are processed; a concurrent worker skips a claimed one.
 */
export async function ingestDocument(payload: Payload, id: number): Promise<IngestResult> {
  const claimed = await execSql(
    payload,
    sql`UPDATE documents SET processing_started_at = now()
        WHERE id = ${id} AND status = 'pending'
          AND (processing_started_at IS NULL OR processing_started_at < now() - ${STALE_CLAIM}::interval)
        RETURNING id`,
  )
  if (!claimed.rows.length) return { status: 'skipped', reason: 'Not pending, or already being processed.' }

  try {
    const doc = (await payload.findByID({
      collection: 'documents',
      id,
      depth: 0,
      overrideAccess: true,
    })) as Document

    let extraction: Extraction
    let fetchedAt: string | undefined
    if (doc.filename) {
      extraction = await extractPdf(await readDocumentFile(payload, doc), doc.filename)
    } else if (doc.type === 'web' && doc.sourceUrl) {
      extraction = await extractUrl(doc.sourceUrl)
      fetchedAt = new Date().toISOString()
    } else {
      throw new ExtractionFailed(
        doc.type === 'pdf'
          ? 'No PDF attached. Upload the file to this document, then click Retry.'
          : 'A web page needs a URL or a saved PDF of the page.',
      )
    }

    // Two workers can finish the same text at once, so the check and the claim on the text
    // hash happen under a lock on that hash.
    const twin = await inTransaction(payload, async (tx) => {
      await execSql(payload, sql`SELECT pg_advisory_xact_lock(hashtext(${extraction.textHash}))`, tx)
      const found = await execSql(
        payload,
        sql`SELECT id, title FROM documents WHERE text_hash = ${extraction.textHash} AND id <> ${id} LIMIT 1`,
        tx,
      )
      if (!found.rows[0])
        await execSql(payload, sql`UPDATE documents SET text_hash = ${extraction.textHash} WHERE id = ${id}`, tx)
      return found.rows[0] as { id: number; title: string } | undefined
    })
    if (twin)
      throw new ExtractionFailed(
        `Same text as “${twin.title}” (document ${twin.id}), so probably a duplicate. Delete one of them.`,
      )

    const chunks = chunkBlocks(extraction.blocks)
    if (!chunks.length) throw new ExtractionFailed('No text was left after removing references and boilerplate.')

    const ids = await inTransaction(payload, async (tx) => {
      const ids = await replaceChunks(payload, id, chunks, tx)
      await payload.update({
        collection: 'documents',
        id,
        data: {
          status: 'parsed',
          error: null,
          pageCount: extraction.pageCount,
          chunkCount: chunks.length,
          textHash: extraction.textHash,
          extractedTitle: extraction.title,
          extractionStats: { ...extraction.stats, ...(extraction.finalUrl ? { finalUrl: extraction.finalUrl } : {}) },
          processedAt: new Date().toISOString(),
          ...(fetchedAt ? { fetchedAt } : {}),
        },
        overrideAccess: true,
        depth: 0,
        req: { transactionID: tx } as never,
        context: { ingesting: true, skipAudit: true },
      })
      return ids
    })

    let model: string
    try {
      model = await embedChunks(
        payload,
        doc.title,
        chunks.map((c, i) => ({ id: ids[i]!, heading: c.heading, text: c.text })),
      )
    } catch (err) {
      // Chunks are kept; `pnpm library:embed` or Retry finishes the job later.
      const error = `${EMBED_FAILURE}${chunks.length} chunks) but embedding failed: ${(err as Error).message} Run \`pnpm library:embed\` to finish.`
      await update(payload, id, { status: 'failed', error })
      return { status: 'failed', error }
    }
    await update(payload, id, { status: 'embedded', embeddingModel: model })
    return { status: 'embedded', chunks: chunks.length }
  } catch (err) {
    const error =
      err instanceof ExtractionFailed ? err.message : `Processing failed: ${(err as Error).message}`
    await update(payload, id, { status: 'failed', error }).catch(() => undefined)
    return { status: 'failed', error }
  } finally {
    await execSql(payload, sql`UPDATE documents SET processing_started_at = NULL WHERE id = ${id}`).catch(
      () => undefined,
    )
  }
}
