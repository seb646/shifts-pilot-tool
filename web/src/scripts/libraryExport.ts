/**
 * Exports the processed library (documents, chunks with vectors, PDFs) to a folder, so
 * another installation can restore it without parsing or embedding anything.
 *
 *   pnpm library:export [--out library-export]
 *
 * In Docker, `--out library-export` lands in web/library-export on the host. Copy the
 * folder to the new server (it's a few hundred MB, mostly PDFs), then `pnpm library:restore`.
 */
import path from 'node:path'

import config from '@payload-config'
import { getPayload } from 'payload'

import { exportLibrary } from '@/lib/library/transfer'

import { value } from './args'

const dir = path.resolve(value('out') ?? 'library-export')
const payload = await getPayload({ config })
payload.logger.info(`Exporting the library to ${dir}…`)
const manifest = await exportLibrary(payload, dir, {
  onDocument: (done, total) => {
    if (done % 25 === 0 || done === total) payload.logger.info(`  ${done}/${total} documents`)
  },
})
payload.logger.info(
  `${manifest.documents} documents, ${manifest.chunks} chunks (${manifest.embeddingModels.join(', ') || 'no embeddings'}), ${manifest.files} PDFs → ${dir}`,
)
process.exit(0)
