/**
 * Embeds every chunk that isn't embedded with the current model yet: run this once after
 * adding COHERE_API_KEY (chunks made earlier used stand-in embeddings), or after changing
 * COHERE_EMBED_MODEL. Safe to stop and re-run; it continues where it left off.
 *
 *   pnpm library:embed
 */
import config from '@payload-config'
import { getPayload } from 'payload'

import { embeddingModel } from '@/lib/ai'
import { embedOutdated } from '@/lib/rag/store'

const payload = await getPayload({ config })
payload.logger.info(`Embedding outdated chunks with ${embeddingModel()}…`)
let n = 0
const result = await embedOutdated(payload, {
  onDocument: (title, chunks) => payload.logger.info(`  ${++n}. ${title.slice(0, 80)} (${chunks} chunks)`),
})
for (const f of result.failed) payload.logger.error(`Failed: ${f.title} (document ${f.id}): ${f.error}`)
payload.logger.info(`${result.chunks} chunks embedded in ${n} documents.${result.failed.length ? ' Re-run to continue after the errors above.' : ''}`)
process.exit(result.failed.length ? 1 : 0)
