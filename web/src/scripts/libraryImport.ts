/**
 * Imports the literature library from spreadsheet(s) and a folder of PDFs.
 *
 *   pnpm library:import --sheet "../ingest/documents/2026-11-05 RAG Library.xlsx" \
 *                       --sheet "../ingest/documents/Document Library for RAG.xlsx" \
 *                       --files ../ingest/documents [--dry-run] [--report ../docs/library-import.md]
 *
 * Creates or updates one document per row (re-running updates, never duplicates), uploads
 * matched PDFs to storage, and queues processing. Then run `pnpm library:work`.
 */
import fs from 'node:fs/promises'
import path from 'node:path'

import config from '@payload-config'
import { getPayload } from 'payload'

import { folderSource, importLibrary, reportMarkdown } from '@/lib/library/importer'
import type { Sheet } from '@/lib/library/rows'
import { readSheets } from '@/lib/library/sheets'

import { flag, reportPath, value, values } from './args'

const sheetPaths = values('sheet')
const filesDir = value('files')
if (!sheetPaths.length || !filesDir) {
  console.error('Usage: pnpm library:import --sheet <file.xlsx> [--sheet …] --files <folder> [--dry-run] [--report <file.md>]')
  process.exit(1)
}
const dryRun = flag('dry-run')
const reportFile = reportPath('library-import.md', 'report')

const payload = await getPayload({ config })
const sheets: Sheet[] = []
for (const p of sheetPaths) sheets.push(...(await readSheets(await fs.readFile(p), path.basename(p))))
const files = await folderSource(filesDir)
payload.logger.info(`${sheets.length} sheets, ${files.names.length} PDFs in ${filesDir}${dryRun ? ' (dry run)' : ''}.`)

const report = await importLibrary(payload, sheets, files, {
  dryRun,
  onRow: (done, total) => {
    if (done % 25 === 0 || done === total) payload.logger.info(`  ${done}/${total} rows`)
  },
})
await fs.writeFile(reportFile, reportMarkdown(report))
payload.logger.info(
  `${report.created.length} created, ${report.updated.length} updated, ${report.unchanged} unchanged, ${report.skipped.length} skipped, ${report.held.length} held, ${report.missingFiles.length} without a PDF, ${report.weakMatches.length} matches to confirm, ${report.problems.length} problems. Report: ${reportFile}`,
)
process.exit(0)
