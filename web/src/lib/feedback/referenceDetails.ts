/** Server only. */
import type { Payload } from 'payload'

import type { ReportContent } from './types'

/**
 * Reports made before APA references have no journal or item type in their reference
 * snapshot. Fills those two fields from the library, leaving everything else as recorded.
 */
export async function withReferenceDetails(payload: Payload, content: ReportContent): Promise<ReportContent> {
  const missing = Object.values(content.references).filter((r) => r.publication === undefined || r.itemType === undefined)
  if (!missing.length) return content
  const found = await payload.find({
    collection: 'documents',
    where: { id: { in: missing.map((r) => r.documentId) } },
    limit: 0,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { publication: true, itemType: true },
  })
  const byId = new Map(found.docs.map((d) => [d.id, d]))
  const references = { ...content.references }
  for (const r of missing) {
    const d = byId.get(r.documentId)
    references[String(r.documentId)] = {
      ...r,
      publication: r.publication ?? d?.publication ?? null,
      itemType: r.itemType ?? d?.itemType ?? null,
    }
  }
  return { ...content, references }
}
