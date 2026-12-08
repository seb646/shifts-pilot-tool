import type { PayloadHandler } from 'payload'

import { writeAudit } from '@/hooks/audit'

import { importLibrary, zipSource } from './importer'
import type { Sheet } from './rows'
import { readSheets } from './sheets'

/** Uploads through the admin panel are held in memory; the first full load uses the CLI. */
const MAX_ZIP = 300 * 1024 * 1024

/**
 * POST /api/documents/import (admins only), multipart:
 *   sheets   one or more .xlsx or .csv files
 *   zip      optional .zip of PDFs
 *   dryRun   "1" to preview without writing
 */
export const importHandler: PayloadHandler = async (req) => {
  let form: FormData
  try {
    form = await (req as unknown as Request).formData()
  } catch {
    return Response.json({ ok: false, message: 'Send the spreadsheet as a file upload.' }, { status: 400 })
  }
  const sheetFiles = form.getAll('sheets').filter((f): f is File => f instanceof File && f.size > 0)
  if (!sheetFiles.length)
    return Response.json({ ok: false, message: 'Choose at least one spreadsheet (.xlsx or .csv).' }, { status: 400 })
  const zip = form.get('zip')
  if (zip instanceof File && zip.size > MAX_ZIP)
    return Response.json(
      {
        ok: false,
        message: `The zip is larger than ${MAX_ZIP / 1024 / 1024} MB. Import large batches with \`pnpm library:import\` instead (see the README).`,
      },
      { status: 413 },
    )

  try {
    const sheets: Sheet[] = []
    for (const f of sheetFiles) sheets.push(...(await readSheets(Buffer.from(await f.arrayBuffer()), f.name)))
    const files =
      zip instanceof File && zip.size > 0
        ? zipSource(new Uint8Array(await zip.arrayBuffer()))
        : { names: [], read: async () => Buffer.alloc(0) }
    const dryRun = form.get('dryRun') === '1'
    const report = await importLibrary(req.payload, sheets, files, { dryRun, req })
    if (!dryRun) {
      await writeAudit(req, {
        action: 'documents.import',
        targetCollection: 'documents',
        targetId: '-',
        details: {
          sheets: sheetFiles.map((f) => f.name),
          created: report.created.length,
          updated: report.updated.length,
          skipped: report.skipped.length,
          missingFiles: report.missingFiles.length,
        },
      })
    }
    return Response.json({ ok: true, report })
  } catch (err) {
    return Response.json({ ok: false, message: (err as Error).message }, { status: 400 })
  }
}
