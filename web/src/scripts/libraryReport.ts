/**
 * Writes the library's status to docs/library-status.md: counts, every failure with its
 * reason (the list for the team), excluded documents, and chunk statistics.
 *
 *   pnpm library:report [--out ../docs/library-status.md]
 */
import fs from 'node:fs/promises'

import { sql } from '@payloadcms/db-postgres'
import config from '@payload-config'
import { getPayload } from 'payload'

import { embeddingModel } from '@/lib/ai'
import { execSql } from '@/lib/db'

import { reportPath } from './args'

const out = reportPath('library-status.md', 'out')
const payload = await getPayload({ config })
const q = async (query: ReturnType<typeof sql>) => (await execSql(payload, query)).rows

const status = await q(sql`SELECT status, count(*)::int AS n FROM documents GROUP BY status ORDER BY status`)
const failed = await q(sql`SELECT id, title, origin, error FROM documents WHERE status = 'failed' ORDER BY title`)
const excluded = await q(sql`SELECT id, title, exclusion_reason FROM documents WHERE excluded ORDER BY title`)
const chunks = await q(sql`SELECT count(*)::int AS n, round(avg(token_count))::int AS avg_tokens,
  count(DISTINCT document_id)::int AS docs, count(*) FILTER (WHERE embedding_model = ${embeddingModel()})::int AS current
  FROM chunks`)
const areas = await q(sql`SELECT a.value AS area, count(*)::int AS n FROM documents_areas a GROUP BY a.value ORDER BY a.value`)
const untagged = await q(sql`SELECT count(*)::int AS n FROM documents d WHERE NOT EXISTS (SELECT 1 FROM documents_areas a WHERE a.parent_id = d.id)`)
const ocr = await q(sql`SELECT title, (extraction_stats->>'ocrPages')::int AS pages FROM documents
  WHERE (extraction_stats->>'ocrPages')::int > 0 ORDER BY title`)

const c = chunks[0]!
const md = [
  '# Literature library status',
  '',
  `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. Current embedding model: \`${embeddingModel()}\`.`,
  '',
  `| Status | Documents |`,
  `| --- | --- |`,
  ...status.map((s) => `| ${s.status} | ${s.n} |`),
  '',
  `${c.n} chunks across ${c.docs} documents (average ${c.avg_tokens} tokens); ${c.current} embedded with the current model.`,
  '',
  `Area tags: ${areas.map((a) => `${a.area} ${a.n}`).join(', ')}; ${untagged[0]!.n} documents untagged (found by whole-library search only).`,
  '',
  `## Failed (${failed.length})`,
  '',
  ...(failed.length ? failed.map((f) => `- **${f.title}** (document ${f.id}, ${f.origin ?? 'added in admin'}): ${f.error}`) : ['- None']),
  '',
  `## Excluded from feedback (${excluded.length})`,
  '',
  ...(excluded.length ? excluded.map((e) => `- ${e.title}: ${e.exclusion_reason ?? 'no reason given'}`) : ['- None']),
  '',
  `## Read with OCR (${ocr.length})`,
  '',
  'Scanned pages; worth a spot check.',
  '',
  ...(ocr.length ? ocr.map((o) => `- ${o.title} (${o.pages} pages)`) : ['- None']),
  '',
].join('\n')
await fs.writeFile(out, md)
payload.logger.info(`Wrote ${out}`)
process.exit(0)
