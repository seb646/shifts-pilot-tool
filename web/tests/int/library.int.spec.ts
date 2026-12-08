import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'

import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { execSql } from '@/lib/db'
import { folderSource, importLibrary } from '@/lib/library/importer'
import { ingestDocument } from '@/lib/library/ingest'
import { LIBRARY_QUEUE } from '@/lib/library/queue'
import { search } from '@/lib/rag/search'
import { embedOutdated } from '@/lib/rag/store'
import { exportLibrary, restoreLibrary } from '@/lib/library/transfer'
import config from '@/payload.config'
import type { Document, User } from '@/payload-types'

/**
 * A stand-in for the Python ingest service. A test "PDF" is `%PDF-1.4` plus a line
 * `TOPIC: <words>`; the fake returns a few paragraphs about that topic on two pages.
 * `TOPIC: unreadable` answers 422 like the real service does for a broken file.
 */
let fake: http.Server
const fakeCalls: string[] = []
const blocksAbout = (topic: string) => [
  { text: `${topic}. ${'Researchers describe practical steps for '.concat(topic, '. ').repeat(30)}`, page: 1, heading: 'Introduction', ocr: false },
  { text: `${'In practice, '.concat(topic, ' requires planning and review. ').repeat(40)}`, page: 2, heading: 'Practice', ocr: false },
]
function startFakeIngest(): Promise<string> {
  fake = http.createServer((req, res) => {
    let body = ''
    req.setEncoding('latin1')
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      fakeCalls.push(req.url!)
      if (req.headers.authorization !== `Bearer ${process.env.INGEST_TOKEN}`) {
        res.writeHead(401).end()
        return
      }
      const topic =
        req.url === '/extract/url'
          ? `web page about ${JSON.parse(body).url.split('/').pop()}`
          : (body.match(/TOPIC: ([^\r\n]+)/)?.[1] ?? 'nothing')
      if (topic === 'unreadable') {
        res.writeHead(422, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ detail: 'The PDF is password-protected.' }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          title: topic,
          pageCount: 2,
          textHash: crypto.createHash('sha256').update(topic).digest('hex'),
          stats: { blocks: 2 },
          blocks: blocksAbout(topic),
          ...(req.url === '/extract/url' ? { finalUrl: JSON.parse(body).url } : {}),
        }),
      )
    })
  })
  return new Promise((resolve) =>
    fake.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(fake.address() as AddressInfo).port}`)),
  )
}

const run = Math.random().toString(36).slice(2, 8)
const fakePdf = (topic: string, salt = "") =>
  Buffer.from(`%PDF-1.4\nTOPIC: ${topic}\n%${salt}${run}\nxref\n0 1\ntrailer <<>>\nstartxref\n0\n%%EOF\n`, "latin1")
const pdfFile = (name: string, data: Buffer) => ({ name, data, mimetype: 'application/pdf', size: data.length })

let payload: Payload
let admin: User
const created: number[] = []

const adminReq = () => ({ user: { ...admin, collection: 'users' } }) as unknown as Partial<PayloadRequest>

async function addDoc(data: Partial<Document>, file?: Buffer, name = `doc-${run}-${created.length}.pdf`) {
  const doc = await payload.create({
    collection: 'documents',
    data: { title: `T ${run} ${created.length}`, type: 'pdf', ...data } as Document,
    ...(file ? { file: pdfFile(name, file) } : {}),
    overrideAccess: true,
  })
  created.push(doc.id)
  return doc
}

const drain = async () => {
  for (let i = 0; i < 20; i++) {
    const r = await payload.jobs.run({ queue: LIBRARY_QUEUE, limit: 10, overrideAccess: true, silent: true })
    if (r.noJobsRemaining || !Object.keys(r.jobStatus ?? {}).length) break
  }
}
const reload = (id: number) => payload.findByID({ collection: 'documents', id, depth: 0, overrideAccess: true })
const chunkCount = async (id: number, embedded = false) =>
  Number(
    (
      await execSql(
        payload,
        embedded
          ? sql`SELECT count(*)::int AS n FROM chunks WHERE document_id = ${id} AND embedding IS NOT NULL`
          : sql`SELECT count(*)::int AS n FROM chunks WHERE document_id = ${id}`,
      )
    ).rows[0]!.n,
  )

beforeAll(async () => {
  process.env.EMBED_PROVIDER = 'standin'
  process.env.INGEST_TOKEN ||= 'test-ingest-token'
  process.env.INGEST_URL = await startFakeIngest()
  process.env.LIBRARY_FILES_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'library-files-'))
  payload = await getPayload({ config })
  admin = await payload.create({
    collection: 'users',
    data: { username: `libadmin${run}`, password: 'correct-horse-battery', role: 'admin', status: 'active' },
    overrideAccess: true,
  })
  // Jobs left by earlier runs would otherwise be processed here.
  await payload.delete({ collection: 'payload-jobs', where: { queue: { equals: LIBRARY_QUEUE } }, overrideAccess: true })
})

afterAll(async () => {
  if (created.length)
    await payload.delete({ collection: 'documents', where: { id: { in: created } }, overrideAccess: true })
  await payload.delete({ collection: 'users', id: admin.id, overrideAccess: true })
  fake.close()
})

describe('processing a document', () => {
  it('extracts, chunks and embeds an uploaded PDF through the job queue', async () => {
    const doc = await addDoc({ areas: ['team'] }, fakePdf(`mentorship of trainees ${run}`))
    expect(doc.status).toBe('pending')
    expect(doc.contentHash).toHaveLength(64)
    await drain()
    const done = await reload(doc.id)
    expect(done.status).toBe('embedded')
    expect(done.embeddingModel).toBe('stand-in-hash-v1')
    expect(done.chunkCount).toBeGreaterThan(0)
    expect(await chunkCount(doc.id, true)).toBe(done.chunkCount)
    const chunks = await payload.find({
      collection: 'chunks',
      where: { document: { equals: doc.id } },
      sort: 'ordinal',
      overrideAccess: true,
    })
    expect(chunks.docs[0]).toMatchObject({ page: 1, heading: 'Introduction', ordinal: 0 })
    expect(chunks.docs.at(-1)!.heading).toBe('Practice')
  })

  it('refuses the same file twice', async () => {
    const bytes = fakePdf(`duplicate check ${run}`)
    const first = await addDoc({}, bytes)
    await expect(addDoc({}, bytes, `copy-${run}.pdf`)).rejects.toThrow(/already in the library as “/)
    expect(first.id).toBeGreaterThan(0)
  })

  it('flags a different file with the same text as a duplicate', async () => {
    const a = await addDoc({}, fakePdf(`same text ${run}`, 'a'))
    const b = await addDoc({}, fakePdf(`same text ${run}`, 'b'))
    await drain()
    const states = [await reload(a.id), await reload(b.id)].map((d) => d.status).sort()
    expect(states).toEqual(['embedded', 'failed'])
    const failed = [await reload(a.id), await reload(b.id)].find((d) => d.status === 'failed')!
    expect(failed.error).toMatch(/Same text as/)
  })

  it('stores a readable reason when extraction fails, and can be retried', async () => {
    const doc = await addDoc({}, fakePdf('unreadable'))
    await drain()
    const failed = await reload(doc.id)
    expect(failed.status).toBe('failed')
    expect(failed.error).toBe('The PDF is password-protected.')
    // Retry only processes pending documents.
    expect((await ingestDocument(payload, doc.id)).status).toBe('skipped')
  })

  it('marks a PDF row without a file as failed with instructions', async () => {
    const doc = await addDoc({ title: `No file ${run}` })
    expect(doc.status).toBe('failed')
    expect(doc.error).toMatch(/Upload the file/)
  })

  it('fetches a web page by URL', async () => {
    const doc = await addDoc({ type: 'web', sourceUrl: `https://example.org/inclusive-grants-${run}` })
    await drain()
    const done = await reload(doc.id)
    expect(done.status).toBe('embedded')
    expect(done.fetchedAt).toBeTruthy()
    expect(fakeCalls).toContain('/extract/url')
  })

  it('finishes a document whose embedding failed (e.g. a rate limit) with library:embed', async () => {
    const doc = await addDoc({}, fakePdf(`embed later ${run}`))
    await drain()
    // As if Cohere had refused the embed call: chunks without vectors, status failed.
    await execSql(payload, sql`UPDATE chunks SET embedding = NULL, embedding_model = NULL WHERE document_id = ${doc.id}`)
    await payload.update({
      collection: 'documents',
      id: doc.id,
      data: { status: 'failed', error: 'Text extracted (2 chunks) but embedding failed: Cohere rate limit reached (429).' },
      overrideAccess: true,
      context: { ingesting: true, skipAudit: true },
    })
    const result = await embedOutdated(payload)
    expect(result.failed).toEqual([])
    const done = await reload(doc.id)
    expect(done).toMatchObject({ status: 'embedded', error: null })
    expect(await chunkCount(doc.id, true)).toBe(done.chunkCount)
  })

  it('deletes chunks with their document', async () => {
    const doc = await addDoc({}, fakePdf(`to be deleted ${run}`))
    await drain()
    expect(await chunkCount(doc.id)).toBeGreaterThan(0)
    await payload.delete({ collection: 'documents', id: doc.id, overrideAccess: true })
    expect(await chunkCount(doc.id)).toBe(0)
  })
})

describe('search', () => {
  const query = `${run}zeugma ${run}mentorvok ${run}gradqui`
  let tagged: Document, untagged: Document, uoft: Document, excluded: Document
  beforeAll(async () => {
    // Words no real library document contains, so results don't depend on what's loaded.
    const topic = query
    tagged = await addDoc({ areas: ['team'] }, fakePdf(`${topic} in labs`))
    untagged = await addDoc({}, fakePdf(`${topic} across departments`))
    uoft = await addDoc({ institution: 'uoft', areas: ['team'] }, fakePdf(`${topic} under university policy`))
    excluded = await addDoc({ excluded: true, exclusionReason: 'test', areas: ['team'] }, fakePdf(`${topic} excluded`))
    await drain()
  })

  // Stand-in embeddings hash words into 1024 slots, so unrelated chunks can share a slot with
  // the query and score a little above zero; a stricter threshold keeps only real matches.
  const minScore = 0.15
  const docsIn = (hits: Awaited<ReturnType<typeof search>>) => new Set(hits.map((h) => h.documentId))

  it('searches the area first, then widens to the whole library', async () => {
    const hits = await search(payload, query, { sectionKey: 'team', limit: 10, minScore })
    const ids = docsIn(hits)
    expect(ids.has(tagged.id)).toBe(true)
    expect(ids.has(untagged.id)).toBe(true)
    expect(hits.find((h) => h.documentId === tagged.id)!.scope).toBe('area')
    expect(hits.find((h) => h.documentId === untagged.id)!.scope).toBe('library')
    expect(hits[0]!.document.title).toBeTruthy()
    expect(hits.every((h, i) => i === 0 || hits[i - 1]!.score >= h.score)).toBe(true)
  })

  it('never returns excluded documents, and institution documents only for that institution', async () => {
    const none = docsIn(await search(payload, query, { questionKey: 'II.4', limit: 20, minScore }))
    expect(none.has(excluded.id)).toBe(false)
    expect(none.has(uoft.id)).toBe(false)
    expect(docsIn(await search(payload, query, { sectionKey: 'team', institution: 'uoft', limit: 20, minScore })).has(uoft.id)).toBe(true)
    expect(docsIn(await search(payload, query, { sectionKey: 'team', institution: 'york', limit: 20, minScore })).has(uoft.id)).toBe(false)
  })

  it('drops passages below the relevance threshold', async () => {
    const hits = await search(payload, 'completely unrelated quasar telemetry calibration', { limit: 10, minScore: 0.3 })
    expect(hits).toEqual([])
  })
})

describe('spreadsheet import', () => {
  let dir: string
  const header = ['Item Type', 'Publication Year', 'Author', 'Title', 'DOI', 'Url', 'Tag 1', 'Tag 2', 'File Name', 'Notes']
  const sheets = () => [
    {
      file: 'lib.xlsx',
      sheet: 'Sheet1',
      data: [
        header,
        ['journalArticle', 2020, `Imp${run}, A; Other, B; Third, C`, `Imported paper ${run}`, `10.9/${run}.1`, null, 'Open Access', 'Research Analysis', null, null],
        ['journalArticle', 2021, `Gone${run}, A`, `Removed paper ${run}`, `10.9/${run}.2`, null, null, null, null, 'Removed'],
        ['journalArticle', 2022, `Held${run}, A`, `Held paper ${run}`, `10.9/${run}.3`, null, null, null, null, 'Not open access?'],
        ['journalArticle', 2023, `Absent${run}, A`, `Missing paper ${run}`, `10.9/${run}.4`, null, null, null, null, null],
      ],
    },
  ]

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'library-import-'))
    await fs.writeFile(path.join(dir, `Imp${run} et al 2020.pdf`), fakePdf(`imported ${run}`))
    await fs.writeFile(path.join(dir, `Held${run} 2022.pdf`), fakePdf(`held ${run}`))
    await fs.writeFile(path.join(dir, `Gone${run} 2021.pdf`), fakePdf(`gone ${run}`))
    await fs.writeFile(path.join(dir, `Stray${run} 2019.pdf`), fakePdf(`stray ${run}`))
  })

  const bySource = async (doi: string) =>
    (await payload.find({ collection: 'documents', where: { sourceId: { equals: `doi:${doi}` } }, overrideAccess: true })).docs[0]

  it('previews without writing, then imports and applies the rules', async () => {
    const preview = await importLibrary(payload, sheets(), await folderSource(dir), { dryRun: true })
    expect(preview.created).toHaveLength(3)
    expect(await bySource(`10.9/${run}.1`)).toBeUndefined()

    const report = await importLibrary(payload, sheets(), await folderSource(dir), { req: adminReq() as PayloadRequest })
    const imported = (await bySource(`10.9/${run}.1`))!
    const held = (await bySource(`10.9/${run}.3`))!
    const missing = (await bySource(`10.9/${run}.4`))!
    created.push(imported.id, held.id, missing.id)
    expect(report.created.map((c) => c.title).sort()).toEqual([`Held paper ${run}`, `Imported paper ${run}`, `Missing paper ${run}`])
    expect(report.skipped.map((s) => s.title)).toEqual([`Removed paper ${run}`])
    expect(await bySource(`10.9/${run}.2`)).toBeUndefined()
    expect(imported).toMatchObject({ areas: ['data'], licence: 'open_access', status: 'pending', authors: `Imp${run}, A; Other, B; Third, C` })
    expect(held).toMatchObject({ excluded: true })
    expect(missing).toMatchObject({ status: 'failed' })
    expect(report.missingFiles.map((m) => m.title)).toEqual([`Missing paper ${run}`])
    expect(report.unusedFiles).toEqual([`Stray${run} 2019.pdf`])

    await drain()
    expect((await reload(imported.id)).status).toBe('embedded')
  })

  it('updates instead of duplicating on a second import, and excludes newly removed rows', async () => {
    const again = await importLibrary(payload, sheets(), await folderSource(dir))
    expect(again.created).toHaveLength(0)
    expect(again.updated.map((u) => u.note)).toEqual([])
    expect(again.unchanged).toBe(3)

    const changed = sheets()
    changed[0]!.data[1]![9] = 'Removed'
    const third = await importLibrary(payload, changed, await folderSource(dir))
    expect(third.skipped.map((s) => s.title)).toContain(`Imported paper ${run}`)
    expect((await bySource(`10.9/${run}.1`))!).toMatchObject({ excluded: true })
  })
})

describe('export and restore', () => {
  it('moves processed documents, chunks and vectors without processing them again', async () => {
    const query = `${run}transferquux ${run}movable`
    const a = await addDoc({ areas: ['grants'], sourceId: `test:${run}:a` }, fakePdf(`${query} alpha`))
    const b = await addDoc({ type: 'web', sourceUrl: `https://example.org/${run}-moved`, sourceId: `test:${run}:b` })
    await drain()
    const before = await Promise.all([a, b].map((d) => reload(d.id)))
    expect(before.map((d) => d.status)).toEqual(['embedded', 'embedded'])
    const chunksBefore = await chunkCount(a.id, true)

    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'library-export-'))
    const manifest = await exportLibrary(payload, dir, { where: { id: { in: [a.id, b.id] } } })
    expect(manifest).toMatchObject({ documents: 2, files: 1, embeddingModels: ['stand-in-hash-v1'] })
    await expect(exportLibrary(payload, dir, { where: { id: { in: [a.id] } } })).rejects.toThrow(/already holds/)

    await payload.delete({ collection: 'documents', where: { id: { in: [a.id, b.id] } }, overrideAccess: true })
    // The library isn't empty (other tests' documents), so a plain restore refuses.
    await expect(restoreLibrary(payload, dir)).rejects.toThrow(/already has/)

    const callsBefore = fakeCalls.length
    const report = await restoreLibrary(payload, dir, { skipExisting: true })
    expect(report).toMatchObject({ restored: 2, chunks: chunksBefore + before[1]!.chunkCount! })
    expect(fakeCalls.length).toBe(callsBefore) // nothing re-extracted
    const jobs = await payload.count({ collection: 'payload-jobs', where: { queue: { equals: LIBRARY_QUEUE } }, overrideAccess: true })
    expect(jobs.totalDocs).toBe(0) // nothing queued

    const restored = (
      await payload.find({ collection: 'documents', where: { sourceId: { like: `test:${run}:` } }, sort: 'sourceId', overrideAccess: true })
    ).docs
    created.push(...restored.map((d) => d.id))
    expect(restored[0]).toMatchObject({ status: 'embedded', areas: ['grants'], contentHash: before[0]!.contentHash, chunkCount: before[0]!.chunkCount })
    expect(restored[0]!.filename).toBeTruthy()
    expect(restored[1]).toMatchObject({ status: 'embedded', fetchedAt: before[1]!.fetchedAt })
    expect(await chunkCount(restored[0]!.id, true)).toBe(chunksBefore)
    const hits = await search(payload, query, { sectionKey: 'grants', minScore: 0.15 })
    expect(hits.some((h) => h.documentId === restored[0]!.id)).toBe(true)

    // Restoring again skips what's already there.
    const again = await restoreLibrary(payload, dir, { skipExisting: true })
    expect(again.restored).toBe(0)
    expect(again.skipped).toHaveLength(2)

    // An export made with another embedding model is refused unless allowed.
    const m = JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8'))
    await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify({ ...m, embeddingModels: ['embed-v4.0'] }))
    await expect(restoreLibrary(payload, dir, { skipExisting: true })).rejects.toThrow(/embedded with embed-v4.0/)
  })
})

describe('access', () => {
  it('lets researchers read the library but only admins change it; participants see nothing', async () => {
    const make = (role: User['role']) =>
      payload.create({
        collection: 'users',
        data: { username: `${role}lib${run}`, password: 'correct-horse-battery', role, status: 'active' },
        overrideAccess: true,
      })
    const researcher = await make('researcher')
    const participant = await make('participant')
    const as = (u: User) => ({ user: { ...u, collection: 'users' } as never, overrideAccess: false })
    try {
      expect((await payload.find({ collection: 'documents', ...as(researcher), limit: 1 })).totalDocs).toBeGreaterThan(0)
      await expect(
        payload.create({ collection: 'documents', data: { title: 'x', type: 'web', sourceUrl: 'https://a.org' } as Document, ...as(researcher) }),
      ).rejects.toThrow()
      await expect(payload.find({ collection: 'documents', ...as(participant) })).rejects.toThrow()
      await expect(payload.find({ collection: 'chunks', ...as(participant) })).rejects.toThrow()
    } finally {
      await payload.delete({ collection: 'users', where: { id: { in: [researcher.id, participant.id] } }, overrideAccess: true })
    }
  })
})
