/**
 * Restores a library export made by `pnpm library:export`: documents, chunks and vectors go
 * into the database and the PDFs into this installation's storage. Nothing is re-parsed
 * or re-embedded, and nothing is queued.
 *
 *   pnpm library:restore --from library-export [--skip-existing] [--allow-model-change]
 *
 * Run migrations first. By default the library must be empty, and this installation must
 * use the embedding model the export was made with (COHERE_EMBED_MODEL, and a Cohere key).
 */
import path from 'node:path'

import config from '@payload-config'
import { getPayload } from 'payload'

import { restoreLibrary } from '@/lib/library/transfer'

import { flag, value } from './args'

const from = value('from')
if (!from) {
  console.error('Usage: pnpm library:restore --from <export folder> [--skip-existing] [--allow-model-change]')
  process.exit(1)
}
const payload = await getPayload({ config })
try {
  const report = await restoreLibrary(payload, path.resolve(from), {
    skipExisting: flag('skip-existing'),
    allowModelChange: flag('allow-model-change'),
    onDocument: (done, total) => {
      if (done % 25 === 0 || done === total) payload.logger.info(`  ${done}/${total} documents`)
    },
  })
  for (const s of report.skipped) payload.logger.warn(`Skipped: ${s.title}: ${s.reason}`)
  payload.logger.info(
    `Restored ${report.restored} documents and ${report.chunks} chunks (export of ${report.manifest.createdAt.slice(0, 10)}); ${report.skipped.length} skipped.`,
  )
  process.exit(0)
} catch (err) {
  payload.logger.error((err as Error).message)
  process.exit(1)
}
