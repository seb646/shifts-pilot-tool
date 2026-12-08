/**
 * Moves a processed library between installations (test server → U of T) without parsing
 * or embedding anything again.
 *
 * An export is a folder:
 *   manifest.json     format version, embedding models and dimension, counts
 *   documents.jsonl   one document per line: metadata, status, processing details
 *   chunks.jsonl      one chunk per line, with its embedding vector
 *   files/            the PDFs
 *
 * Restoring creates each document through Payload (so its PDF goes into the new
 * installation's own storage), then writes its chunks and vectors directly. Nothing is
 * queued for processing.
 */
import { createReadStream, createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import readline from 'node:readline'

import { sql } from '@payloadcms/db-postgres'
import type { Payload, Where } from 'payload'

import { EMBED_DIMENSION, embeddingModel } from '@/lib/ai'
import { execSql, inTransaction } from '@/lib/db'
import type { Document } from '@/payload-types'

import { readDocumentFile } from './files'

const FORMAT = 'shifts-library-export'
const VERSION = 1

export type Manifest = {
  format: typeof FORMAT
  version: number
  createdAt: string
  embeddingModels: string[]
  dimension: number
  documents: number
  chunks: number
  files: number
}

/** Fields that belong to this installation's storage, not to the document. */
const LOCAL_FIELDS = new Set([
  'id',
  'url',
  'thumbnailURL',
  'filename',
  'mimeType',
  'filesize',
  'width',
  'height',
  'focalX',
  'focalY',
  'prefix',
  '_objectKey',
  'processingStartedAt',
  'updatedAt',
  'createdAt',
])

type ExportedDocument = { exportId: number; file: string | null; data: Partial<Document> }
type ExportedChunk = {
  document: number
  ordinal: number
  heading: string | null
  page: number | null
  pageEnd: number | null
  text: string
  tokenCount: number | null
  embeddingModel: string | null
  embedding: string | null
}

/** Writes one JSON line, waiting when the stream's buffer is full. Errors surface on close. */
const writeLine = (stream: NodeJS.WritableStream, value: unknown) =>
  new Promise<void>((resolve) => {
    if (stream.write(`${JSON.stringify(value)}\n`)) resolve()
    else stream.once('drain', resolve)
  })

const close = (stream: NodeJS.WritableStream & { close?: () => void }) =>
  new Promise<void>((resolve, reject) => {
    stream.once('error', reject)
    stream.end(() => resolve())
  })

export async function exportLibrary(
  payload: Payload,
  dir: string,
  {
    where,
    onDocument,
  }: { where?: Where; onDocument?: (done: number, total: number, title: string) => void } = {},
): Promise<Manifest> {
  await fs.mkdir(path.join(dir, 'files'), { recursive: true })
  if ((await fs.readdir(path.join(dir, 'files'))).length || (await exists(path.join(dir, 'manifest.json'))))
    throw new Error(`${dir} already holds an export. Choose an empty folder.`)

  const docs = await payload.find({
    collection: 'documents',
    pagination: false,
    depth: 0,
    overrideAccess: true,
    sort: 'id',
    ...(where ? { where } : {}),
  })
  const documents = createWriteStream(path.join(dir, 'documents.jsonl'))
  const chunks = createWriteStream(path.join(dir, 'chunks.jsonl'))
  const models = new Set<string>()
  let chunkCount = 0
  let fileCount = 0
  const usedNames = new Set<string>()

  for (const [i, doc] of docs.docs.entries()) {
    let file: string | null = null
    if (doc.filename) {
      // Keep the stored name; disambiguate the rare repeat so no file overwrites another.
      file = doc.filename
      for (let n = 2; usedNames.has(file); n++) file = doc.filename.replace(/(\.pdf)?$/i, `-${n}$1`)
      usedNames.add(file)
      await fs.writeFile(path.join(dir, 'files', file), await readDocumentFile(payload, doc))
      fileCount++
    }
    const data = Object.fromEntries(
      Object.entries(doc).filter(([k]) => !LOCAL_FIELDS.has(k)),
    ) as Partial<Document>
    await writeLine(documents, { exportId: doc.id, file, data } satisfies ExportedDocument)

    const rows = await execSql(
      payload,
      sql`SELECT ordinal, heading, page, page_end, text, token_count, embedding_model, embedding::text AS embedding
          FROM chunks WHERE document_id = ${doc.id} ORDER BY ordinal`,
    )
    for (const r of rows.rows) {
      if (r.embedding_model) models.add(String(r.embedding_model))
      await writeLine(chunks, {
        document: doc.id,
        ordinal: Number(r.ordinal),
        heading: (r.heading as string | null) ?? null,
        page: r.page == null ? null : Number(r.page),
        pageEnd: r.page_end == null ? null : Number(r.page_end),
        text: String(r.text),
        tokenCount: r.token_count == null ? null : Number(r.token_count),
        embeddingModel: (r.embedding_model as string | null) ?? null,
        embedding: (r.embedding as string | null) ?? null,
      } satisfies ExportedChunk)
      chunkCount++
    }
    onDocument?.(i + 1, docs.docs.length, doc.title)
  }
  await close(documents)
  await close(chunks)

  const manifest: Manifest = {
    format: FORMAT,
    version: VERSION,
    createdAt: new Date().toISOString(),
    embeddingModels: [...models].sort(),
    dimension: EMBED_DIMENSION,
    documents: docs.docs.length,
    chunks: chunkCount,
    files: fileCount,
  }
  await fs.writeFile(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  return manifest
}

async function exists(p: string) {
  return fs
    .access(p)
    .then(() => true)
    .catch(() => false)
}

async function* lines<T>(file: string): AsyncGenerator<T> {
  const rl = readline.createInterface({ input: createReadStream(file), crlfDelay: Infinity })
  for await (const line of rl) if (line.trim()) yield JSON.parse(line) as T
}

export type RestoreReport = {
  manifest: Manifest
  restored: number
  skipped: { title: string; reason: string }[]
  chunks: number
}

/**
 * Restores an export. Refuses if the library already has documents (unless `skipExisting`,
 * which adds only documents whose source ID and file aren't there yet), or if the export
 * was embedded with a different model than this installation uses (unless
 * `allowModelChange`; then run `pnpm library:embed` afterwards).
 */
export async function restoreLibrary(
  payload: Payload,
  dir: string,
  {
    skipExisting = false,
    allowModelChange = false,
    onDocument,
  }: {
    skipExisting?: boolean
    allowModelChange?: boolean
    onDocument?: (done: number, total: number, title: string) => void
  } = {},
): Promise<RestoreReport> {
  const manifest = JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8')) as Manifest
  if (manifest.format !== FORMAT || manifest.version !== VERSION)
    throw new Error(`${dir} isn't a library export this version can read.`)
  if (manifest.dimension !== EMBED_DIMENSION)
    throw new Error(`The export's vectors have ${manifest.dimension} dimensions; this installation uses ${EMBED_DIMENSION}.`)
  const model = embeddingModel()
  const otherModels = manifest.embeddingModels.filter((m) => m !== model)
  if (otherModels.length && !allowModelChange)
    throw new Error(
      `The export was embedded with ${otherModels.join(', ')}, but this installation uses ${model}. ` +
        'Set COHERE_API_KEY / COHERE_EMBED_MODEL to match, or pass --allow-model-change and run `pnpm library:embed` afterwards.',
    )
  const existing = await payload.count({ collection: 'documents', overrideAccess: true })
  if (existing.totalDocs > 0 && !skipExisting)
    throw new Error(
      `This library already has ${existing.totalDocs} documents. Restore into an empty library, or pass --skip-existing to add only what's missing.`,
    )

  // Chunks are grouped by document in the export, in document order.
  const chunkIterator = lines<ExportedChunk>(path.join(dir, 'chunks.jsonl'))[Symbol.asyncIterator]()
  let pending = await chunkIterator.next()
  const chunksFor = async (exportId: number) => {
    const out: ExportedChunk[] = []
    while (!pending.done && pending.value.document === exportId) {
      out.push(pending.value)
      pending = await chunkIterator.next()
    }
    return out
  }

  const report: RestoreReport = { manifest, restored: 0, skipped: [], chunks: 0 }
  let done = 0
  for await (const item of lines<ExportedDocument>(path.join(dir, 'documents.jsonl'))) {
    const chunks = await chunksFor(item.exportId)
    const title = item.data.title ?? `document ${item.exportId}`
    onDocument?.(++done, manifest.documents, title)

    if (item.data.sourceId) {
      const same = await payload.count({
        collection: 'documents',
        where: { sourceId: { equals: item.data.sourceId } },
        overrideAccess: true,
      })
      if (same.totalDocs) {
        report.skipped.push({ title, reason: 'Already in the library (same source ID).' })
        continue
      }
    }

    const fileData = item.file ? await fs.readFile(path.join(dir, 'files', item.file)) : null
    try {
      await inTransaction(payload, async (tx) => {
        const doc = await payload.create({
          collection: 'documents',
          data: item.data as Document,
          ...(fileData
            ? { file: { data: fileData, name: item.file!, mimetype: 'application/pdf', size: fileData.length } }
            : {}),
          overrideAccess: true,
          depth: 0,
          req: { transactionID: tx } as never,
          // Keep the exported status and details; don't queue processing or audit each row.
          context: { ingesting: true, skipQueue: true, skipAudit: true },
        })
        for (let i = 0; i < chunks.length; i += 200) {
          const rows = chunks
            .slice(i, i + 200)
            .map(
              (c) =>
                sql`(${doc.id}, ${c.ordinal}, ${c.heading}, ${c.page}, ${c.pageEnd}, ${c.text}, ${c.tokenCount},
                     ${c.embeddingModel}, ${c.embedding}::vector, now(), now())`,
            )
          await execSql(
            payload,
            sql`INSERT INTO chunks (document_id, ordinal, heading, page, page_end, text, token_count,
                                    embedding_model, embedding, updated_at, created_at)
                VALUES ${sql.join(rows, sql`, `)}`,
            tx,
          )
        }
      })
      report.restored++
      report.chunks += chunks.length
    } catch (err) {
      report.skipped.push({ title, reason: (err as Error).message })
    }
  }
  return report
}
