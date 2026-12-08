/**
 * Regenerates one feedback report now (same as Regenerate in the admin panel) and writes it
 * as Markdown, with every passage each part was given, for reviewing prompt changes.
 *
 *   pnpm feedback:regenerate [--response <id> | --latest] [--keep] [--out file]
 *
 * --latest   the most recently submitted response (default)
 * --keep     don't regenerate; just write out the stored report
 * Writes docs/report-<response id>.md by default. It quotes library passages: don't commit it.
 */
import fs from 'node:fs/promises'

import config from '@payload-config'
import { getPayload } from 'payload'

import { generateReport } from '@/lib/feedback/generate'
import { reportMarkdown } from '@/lib/feedback/reviewSet'
import { getReportFor, queueReport } from '@/lib/feedback/store'
import type { CallRecord, ReportContent } from '@/lib/feedback/types'
import { SECTION_NAMES, bandLabel } from '@/lib/scoring'
import { getScoresFor } from '@/lib/scoring/store'

import { flag, reportPath, value } from './args'

const payload = await getPayload({ config })
const given = value('response')
const responseId = given
  ? Number(given)
  : (
      await payload.find({
        collection: 'responses',
        where: { status: { equals: 'submitted' } },
        sort: '-submittedAt',
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
    ).docs[0]?.id
if (!responseId) {
  payload.logger.error('No submitted response found.')
  process.exit(1)
}

if (!flag('keep')) {
  payload.logger.info(`Regenerating the report for response ${responseId}…`)
  await queueReport(payload, responseId, { force: true })
  const outcome = await generateReport(payload, responseId)
  if (outcome.status !== 'ready') {
    payload.logger.error(`Generation ${outcome.status}: ${outcome.error ?? ''}`)
    process.exit(1)
  }
}
const report = await getReportFor(payload, responseId)
if (!report?.content) {
  payload.logger.error('This response has no generated report yet.')
  process.exit(1)
}
const scores = await getScoresFor(payload, responseId)
const bands = Object.fromEntries((scores?.sections ?? []).filter((s) => s.band).map((s) => [s.sectionKey, bandLabel(s.band!)]))
const calls = (report.retrieval as CallRecord[]) ?? []
const passages = calls
  .map((c) =>
    [
      `### ${SECTION_NAMES[c.sectionKey]} (${c.kind}): ${c.passages.length} passages, ${c.attempts} attempt(s)`,
      '',
      ...c.problems.map((p) => `- Problem: ${p}`),
      ...c.dropped.map((d) => `- Dropped: ${d}`),
      ...c.passages.map(
        (p) => `- **${p.id}** (rerank ${p.rerankScore.toFixed(3)}, ${p.scope}) ${p.label ? `${p.label}. ` : ''}${p.title}${p.page != null ? `, p. ${p.page}` : ''}\n  > ${p.text.replace(/\s+/g, ' ').slice(0, 600)}${p.text.length > 600 ? '…' : ''}`,
      ),
      '',
    ].join('\n'),
  )
  .join('\n')
const out = reportPath(`report-${responseId}.md`, 'out')
await fs.writeFile(
  out,
  [
    `# Report for response ${responseId}`,
    '',
    `Prompt ${report.promptVersion}, ${report.generationModel}, rerank ${report.rerankModel}, embeddings ${report.embeddingModel}; ${report.inputTokens ?? '?'} input / ${report.outputTokens ?? '?'} output tokens.`,
    '',
    reportMarkdown(report.content as ReportContent, calls, bands),
    '## Passages given to each call',
    '',
    passages,
  ].join('\n'),
)
payload.logger.info(`Wrote ${out}`)
process.exit(0)
