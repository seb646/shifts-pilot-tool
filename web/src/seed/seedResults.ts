/**
 * Loads content/results-content.yaml into the "Results page content" global.
 *
 *   pnpm seed:results           # only if the global is still empty
 *   pnpm seed:results --force   # overwrite what's there (admins' edits are lost)
 */
import config from '@payload-config'
import fs from 'node:fs'
import path from 'node:path'
import { getPayload } from 'payload'
import { parse } from 'yaml'

import { contentDir } from '@/lib/survey/content'
import type { ResultsContent } from '@/payload-types'

const force = process.argv.includes('--force')
const file = path.resolve(contentDir(), 'results-content.yaml')

const payload = await getPayload({ config })
const current = (await payload.findGlobal({
  slug: 'results-content',
  overrideAccess: true,
})) as ResultsContent

if (!force && (current.resources?.length || current.shareSuccesses?.body)) {
  payload.logger.info(
    'Results page content is already set; nothing to do (use --force to overwrite).',
  )
  process.exit(0)
}

const data = parse(fs.readFileSync(file, 'utf8')) as Pick<
  ResultsContent,
  'resources' | 'shareSuccesses'
>
await payload.updateGlobal({
  slug: 'results-content',
  data: { resources: data.resources ?? [], shareSuccesses: data.shareSuccesses },
  overrideAccess: true,
  context: { skipAudit: true },
})
payload.logger.info(`Loaded results page content from ${path.basename(file)}.`)
process.exit(0)
