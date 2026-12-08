/**
 * Generates the AI feedback review set for the SHIFTS team; writes docs/review-set.md.
 *
 *   pnpm feedback:review-set [--models command-a-03-2025,command-r-08-2024] [--profiles starting-out,mixed] [--out file]
 *
 * Needs COHERE_API_KEY for real output (stand-ins otherwise). Costs a few cents per report.
 */
import fs from 'node:fs/promises'

import config from '@payload-config'
import { getPayload } from 'payload'

import { promptVersion } from '@/lib/feedback/prompts'
import { buildReviewSet, PROFILES, reviewMarkdown } from '@/lib/feedback/reviewSet'

import { reportPath, value } from './args'

const out = reportPath('review-set.md', 'out')
const models = (value('models') ?? 'command-a-03-2025,command-r-08-2024').split(',').map((m) => m.trim()).filter(Boolean)
const only = value('profiles')?.split(',').map((p) => p.trim())
const profiles = only ? PROFILES.filter((p) => only.includes(p.key)) : PROFILES

const payload = await getPayload({ config })
const results = await buildReviewSet(payload, models, {
  profiles,
  onProgress: (msg) => payload.logger.info(`Generating ${msg}`),
})
await fs.writeFile(out, reviewMarkdown(results, { promptVersion: promptVersion(), date: new Date().toISOString().slice(0, 10) }))
const failed = results.filter((r) => r.error)
payload.logger.info(`Wrote ${out}: ${results.length} reports${failed.length ? `, ${failed.length} failed` : ''}.`)
process.exit(failed.length ? 1 : 0)
