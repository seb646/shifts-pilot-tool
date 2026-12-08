import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { unzipSync } from 'fflate'
import type { Payload, PayloadRequest } from 'payload'

import type { Document } from '@/payload-types'

import { baseName, type FileMatch, matchFiles, WEAK_MATCHES } from './match'
import { type LibraryRow, rowsFromSheet, type Sheet } from './rows'

/** Where the PDFs for an import come from: a folder (CLI) or a zip (admin upload). */
export type FileSource = { names: string[]; read: (name: string) => Promise<Buffer> }

export async function folderSource(dir: string): Promise<FileSource> {
  const entries = await fs.readdir(dir, { recursive: true })
  const names = entries.map(String).filter((n) => /\.pdf$/i.test(n) && !n.split(path.sep).some((p) => p.startsWith('.')))
  return { names, read: (name) => fs.readFile(path.join(dir, name)) }
}

export function zipSource(zip: Uint8Array): FileSource {
  const files = unzipSync(zip, {
    filter: (f) => /\.pdf$/i.test(f.name) && !f.name.startsWith('__MACOSX/') && !baseName(f.name).startsWith('.'),
  })
  return { names: Object.keys(files), read: async (name) => Buffer.from(files[name]!) }
}

export type ReportItem = { origin: string; title: string; file?: string; note?: string; id?: number }

export type ImportReport = {
  dryRun: boolean
  rows: number
  created: ReportItem[]
  updated: ReportItem[]
  unchanged: number
  skipped: ReportItem[]
  held: ReportItem[]
  /** Rows created without the PDF they need (status failed until a file is uploaded). */
  missingFiles: ReportItem[]
  /** Web pages to be fetched from their URL. */
  toFetch: ReportItem[]
  /** Matches made by year-one-off, surname or title words: confirm them. */
  weakMatches: ReportItem[]
  problems: ReportItem[]
  /** PDFs no row claimed. */
  unusedFiles: string[]
}

const METADATA_FIELDS = [
  'title',
  'type',
  'sourceUrl',
  'doi',
  'authors',
  'year',
  'publication',
  'areas',
  'institution',
  'licence',
  'itemType',
  'origin',
  'importNotes',
  'excluded',
  'exclusionReason',
] as const

function metadataFor(row: LibraryRow): Partial<Document> {
  const held = row.decision.action === 'hold'
  return {
    title: row.title,
    type: row.type,
    sourceUrl: row.url,
    doi: row.doi,
    authors: row.authors,
    year: row.year,
    publication: row.publication,
    areas: row.areas,
    institution: row.institution,
    licence: row.licence,
    itemType: row.itemType,
    origin: row.origin,
    importNotes: row.notes.join('\n') || null,
    excluded: held,
    exclusionReason: held && row.decision.action === 'hold' ? row.decision.reason : null,
    sourceId: row.sourceId,
  }
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(Array.isArray(a) ? [...a].sort() : (a ?? null)) ===
  JSON.stringify(Array.isArray(b) ? [...b].sort() : (b ?? null))

/**
 * Creates or updates one document per spreadsheet row and attaches its PDF. New files
 * and new web pages are queued for processing by the Documents hooks. With `dryRun`,
 * nothing is written and the report says what would happen.
 */
export async function importLibrary(
  payload: Payload,
  sheets: Sheet[],
  files: FileSource,
  { dryRun = false, req, onRow }: { dryRun?: boolean; req?: PayloadRequest; onRow?: (done: number, total: number) => void } = {},
): Promise<ImportReport> {
  const rows = sheets.flatMap(rowsFromSheet)
  const matches = matchFiles(rows, files.names)
  const report: ImportReport = {
    dryRun,
    rows: rows.length,
    created: [],
    updated: [],
    unchanged: 0,
    skipped: [],
    held: [],
    missingFiles: [],
    toFetch: [],
    weakMatches: [],
    problems: [],
    unusedFiles: files.names.filter((f) => ![...matches.values()].some((m) => m.file === f)),
  }
  const seen = new Map<string, LibraryRow>()
  // A row marked DUPLICATE shares its DOI with the row it duplicates; skipping it must not
  // exclude the document that row keeps.
  const keptIds = new Set(rows.filter((r) => r.decision.action !== 'skip').map((r) => r.sourceId))
  const write = { overrideAccess: true, depth: 0, ...(req ? { req } : {}) } as const

  let done = 0
  for (const row of rows) {
    onRow?.(++done, rows.length)
    const match = matches.get(row) as FileMatch
    const item: ReportItem = { origin: row.origin, title: row.title, ...(match.file ? { file: baseName(match.file) } : {}) }

    const existing = (
      await payload.find({
        collection: 'documents',
        where: { sourceId: { equals: row.sourceId } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
    ).docs[0]

    if (row.decision.action === 'skip') {
      const reason = row.decision.reason
      if (keptIds.has(row.sourceId)) {
        report.skipped.push({ ...item, note: `${reason} Another row with the same DOI/URL is imported.` })
        continue
      }
      if (existing && !existing.excluded && !dryRun) {
        await payload.update({
          collection: 'documents',
          id: existing.id,
          data: { excluded: true, exclusionReason: reason },
          ...write,
          context: { skipQueue: true },
        })
      }
      report.skipped.push({ ...item, note: existing ? `${reason} The existing document is now excluded.` : reason })
      continue
    }
    const first = seen.get(row.sourceId)
    if (first) {
      report.problems.push({ ...item, note: `Same DOI/URL as ${first.origin}; this row was ignored.` })
      continue
    }
    seen.set(row.sourceId, row)
    if (row.decision.action === 'hold') report.held.push({ ...item, note: row.decision.reason })
    if (match.how && WEAK_MATCHES.has(match.how))
      report.weakMatches.push({ ...item, note: weakNote(match.how, row) })

    let file: { data: Buffer; hash: string } | null = null
    if (match.file) {
      const data = await files.read(match.file)
      file = { data, hash: crypto.createHash('sha256').update(data).digest('hex') }
    }
    const needsFile = row.type === 'pdf' || row.expectsFile
    if (!file && needsFile && !existing?.filename) {
      report.missingFiles.push({ ...item, note: match.problem ?? 'No matching PDF found.' })
    } else if (match.problem && !file) {
      report.problems.push({ ...item, note: match.problem })
    }
    if (!file && row.type === 'web' && !row.expectsFile && row.url && !existing?.filename) {
      report.toFetch.push({ ...item, note: row.url })
    }

    const data = metadataFor(row)
    const upload = file
      ? { data: file.data, mimetype: 'application/pdf', name: baseName(match.file!), size: file.data.length }
      : undefined

    try {
      if (!existing) {
        if (!dryRun) {
          try {
            const doc = await payload.create({
              collection: 'documents',
              data: data as Document,
              ...(upload ? { file: upload } : {}),
              ...write,
            })
            item.id = doc.id
          } catch (err) {
            if ((err as { status?: number }).status !== 409 || !upload) throw err
            // The same PDF is already another document's: create this one without it, so it
            // shows up as Failed with the reason instead of going missing.
            const reason = `${(err as Error).message} One of the two is probably the wrong PDF: check both, then upload the right file here and click Retry.`
            const doc = await payload.create({ collection: 'documents', data: data as Document, ...write })
            await payload.update({
              collection: 'documents',
              id: doc.id,
              data: { status: 'failed', error: reason },
              ...write,
              context: { skipQueue: true, skipAudit: true },
            })
            item.id = doc.id
            report.problems.push({ ...item, note: reason })
          }
        }
        report.created.push(item)
        continue
      }
      item.id = existing.id
      const changed = METADATA_FIELDS.filter((f) => !same(existing[f], data[f]))
      const newFile = Boolean(file && file.hash !== existing.contentHash)
      if (!changed.length && !newFile) {
        report.unchanged++
        continue
      }
      if (!dryRun) {
        await payload.update({
          collection: 'documents',
          id: existing.id,
          data,
          ...(newFile && upload ? { file: upload } : {}),
          ...write,
          // Metadata-only changes don't need reprocessing; a new file does (via the hooks).
          ...(newFile ? {} : { context: { skipQueue: true } }),
        })
      }
      report.updated.push({ ...item, note: [newFile ? 'new file' : null, ...changed].filter(Boolean).join(', ') })
    } catch (err) {
      report.problems.push({ ...item, note: (err as Error).message })
    }
  }
  return report
}

function weakNote(how: string, row: LibraryRow) {
  if (how === 'nearYear') return `File year differs by one from the spreadsheet (${row.year}).`
  if (how === 'surname') return 'Matched by first author’s surname and year only.'
  return 'Matched by title words; the file name differs from the title.'
}

/** The report as Markdown, for the CLI and for keeping with the load's records. */
export function reportMarkdown(report: ImportReport, heading = 'Library import'): string {
  const list = (items: ReportItem[]) =>
    items.length
      ? items
          .map((i) => `- ${i.title}${i.file ? ` — \`${i.file}\`` : ''}${i.note ? `: ${i.note}` : ''} _(${i.origin})_`)
          .join('\n')
      : '- None'
  return [
    `# ${heading}${report.dryRun ? ' (dry run: nothing written)' : ''}`,
    '',
    `${report.rows} spreadsheet rows: ${report.created.length} created, ${report.updated.length} updated, ${report.unchanged} unchanged, ${report.skipped.length} skipped, ${report.held.length} held as excluded.`,
    '',
    `## Rows without their PDF (${report.missingFiles.length})`,
    '',
    'Created with status Failed. Upload the PDF to the document in the admin panel and click Retry, or add it to the folder and import again.',
    '',
    list(report.missingFiles),
    '',
    `## Matches to confirm (${report.weakMatches.length})`,
    '',
    list(report.weakMatches),
    '',
    `## Web pages fetched from their URL (${report.toFetch.length})`,
    '',
    list(report.toFetch),
    '',
    `## PDFs with no spreadsheet row (${report.unusedFiles.length})`,
    '',
    'Not imported. Add a row for each (or upload it in the admin panel) if it belongs in the library.',
    '',
    report.unusedFiles.length ? report.unusedFiles.map((f) => `- \`${f}\``).join('\n') : '- None',
    '',
    `## Problems (${report.problems.length})`,
    '',
    list(report.problems),
    '',
    `## Held as excluded (${report.held.length})`,
    '',
    list(report.held),
    '',
    `## Skipped (${report.skipped.length})`,
    '',
    list(report.skipped),
    '',
  ].join('\n')
}
