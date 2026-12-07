/**
 * Loads survey content from YAML into a new survey version.
 *
 *   pnpm seed:survey                         # content/survey-draft-3.yaml
 *   pnpm seed:survey path/to/file.yaml       # another file (absolute, or relative to content/)
 *   SURVEY_PUBLISH=always pnpm seed:survey   # publish even if another version is published
 *
 * Idempotent by `versionLabel`: if a version with the file's label exists, nothing changes.
 * The new version is published when no version is published yet (first run), so a fresh
 * environment has a survey to take. Set SURVEY_PUBLISH=never to always leave it as a draft.
 */
import config from '@payload-config'
import { getPayload } from 'payload'

import { readSurveyFile } from '@/lib/survey/content'
import { surveyErrors } from '@/lib/survey/tree'
import { createVersionFromTree, getPublishedVersionId, publishVersion } from '@/lib/survey/versions'

const file =
  process.argv.slice(2).find((a) => a.endsWith('.yaml') || a.endsWith('.yml')) ??
  'survey-draft-3.yaml'
const publishMode = (process.env.SURVEY_PUBLISH ?? 'if-none') as 'if-none' | 'always' | 'never'

const payload = await getPayload({ config })

const tree = readSurveyFile(file)
const problems = surveyErrors(tree)
if (problems.length) {
  payload.logger.error(`${file} has problems:\n  - ${problems.join('\n  - ')}`)
  process.exit(1)
}

const existing = await payload.find({
  collection: 'survey-versions',
  where: { versionLabel: { equals: tree.versionLabel } },
  limit: 1,
  overrideAccess: true,
})

if (existing.docs[0]) {
  payload.logger.info(
    `Survey version “${tree.versionLabel}” already exists (${existing.docs[0].status}); nothing to do.`,
  )
  process.exit(0)
}

const { id } = await createVersionFromTree(payload, tree, { notes: `Loaded from ${file}.` })
const questions = tree.sections.reduce((n, s) => n + s.questions.length, 0)
payload.logger.info(
  `Loaded “${tree.versionLabel}”: ${tree.sections.length} sections, ${questions} questions.`,
)

const published = await getPublishedVersionId(payload)
if (publishMode === 'always' || (publishMode === 'if-none' && published == null)) {
  await publishVersion(payload, id, null)
  payload.logger.info(`Published “${tree.versionLabel}”.`)
} else {
  payload.logger.info('Left as a draft. Publish it from the admin panel when ready.')
}

process.exit(0)
