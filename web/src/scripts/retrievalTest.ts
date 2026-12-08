/**
 * Retrieval test against Draft 3's own citations; writes docs/retrieval-test.md.
 *
 *   pnpm library:retrieval-test [--out ../docs/retrieval-test.md]
 */
import fs from 'node:fs/promises'

import config from '@payload-config'
import { getPayload } from 'payload'

import { embeddingModel } from '@/lib/ai'
import { type LibraryDoc, retrievalMarkdown, runRetrievalTest } from '@/lib/rag/retrievalTest'

import { reportPath } from './args'

const out = reportPath('retrieval-test.md', 'out')
const payload = await getPayload({ config })
const docs = await payload.find({
  collection: 'documents',
  where: { status: { equals: 'embedded' } },
  limit: 0,
  pagination: false,
  depth: 0,
  overrideAccess: true,
  select: { title: true, authors: true, year: true, filename: true },
})
const cases = await runRetrievalTest(payload, docs.docs as LibraryDoc[])
await fs.writeFile(out, retrievalMarkdown(cases, embeddingModel()))
const tested = cases.filter((c) => c.expected.length)
payload.logger.info(
  `${tested.filter((c) => c.rank != null).length} of ${tested.length} cited cases have a cited source in the top 10. Report: ${out}`,
)
process.exit(0)
