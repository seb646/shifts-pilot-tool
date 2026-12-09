/**
 * Adds a sample participant for demos and testing: "sample-participant", in the TEST code's
 * cohort ("Testing"), with a submitted response (Leading in two areas, Progressing in two,
 * Emerging in one) and an open withdrawal request.
 * Run after `pnpm seed` (which creates the TEST code) and `pnpm seed:survey`.
 * Safe to run repeatedly: does nothing if the account already exists, unless --reset.
 *
 *   pnpm seed:sample           # only if the sample participant doesn't exist yet
 *   pnpm seed:sample --reset   # delete the existing one (and its data) and seed it again
 *
 * The password is printed once; set a new one from the admin if you need to sign in as them.
 * The TEST code's use count isn't changed: the account is seeded, not a real signup.
 */
import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres'
import { randomBytes } from 'node:crypto'
import { getPayload } from 'payload'

import { requestWithdrawal } from '@/lib/accounts'
import { execSql, inTransaction } from '@/lib/db'
import {
  getResponseForUser,
  saveAnswers,
  startResponse,
  submitResponse,
} from '@/lib/survey/responses'
import { bandLabel, scoreResponse, type Band, type ScoringSettings } from '@/lib/scoring'
import { getScoringSettings } from '@/lib/scoring/store'
import { allowedValues, computeVisibility, locateAnswerKey } from '@/lib/survey/tree'
import type { AnswerMap, SurveyTree } from '@/lib/survey/types'
import { loadSurveyTree } from '@/lib/survey/versions'

const USERNAME = 'sample-participant'
const CODE = 'TEST'

/** Intake answers, so the response covers the human-data sections. */
const INTAKE: AnswerMap = {
  'I.1': 'uoft',
  'I.2': ['social_sciences', 'medicine'],
  'I.3': 'yes',
  'I.4': 'no',
  'I.5': 'yes',
}

/**
 * A realistic, uneven profile: two Leading areas, two Progressing and one Emerging, none
 * Transforming. Each area cycles through its own ratings, chosen so its mean sits in the middle
 * of the target band (with the default "spec" scoring, a mean of m scores 20 × m percent).
 */
const PROFILE: Record<string, { band: Band; ratings: string[] }> = {
  team: { band: 'leading', ratings: ['4', '4', '3', '4', '3', '4'] }, // ≈ 73%
  dissemination: { band: 'leading', ratings: ['3', '4', '3', '4', '3', '4'] }, // ≈ 70%
  design: { band: 'progressing', ratings: ['3', '3', '2', '3', '3', '2'] }, // ≈ 53%
  grants: { band: 'progressing', ratings: ['2', '3', '2', '3', '2', '2'] }, // ≈ 47%
  data: { band: 'emerging', ratings: ['2', '1', '2', '2', '1', '2'] }, // ≈ 33%
}
const DEFAULT_RATINGS = ['3']

/**
 * The intake answers plus an answer to every other visible question or matrix row. `offsets`
 * shifts where each area starts in its rating cycle.
 */
function sampleAnswers(tree: SurveyTree, offsets: Record<string, number>): AnswerMap {
  const answers: AnswerMap = { ...INTAKE }
  const used: Record<string, number> = {}
  // Visibility depends on earlier answers, so repeat until nothing new appears.
  for (let pass = 0; pass < 5; pass++) {
    let added = false
    for (const key of computeVisibility(tree, answers).answerKeys) {
      if (answers[key] !== undefined) continue
      const { section, question } = locateAnswerKey(tree, key)!
      const values = allowedValues(question)
      const ratings = PROFILE[section.key]?.ratings ?? DEFAULT_RATINGS
      const i = (offsets[section.key] ?? 0) + (used[section.key] = (used[section.key] ?? -1) + 1)
      const rating = ratings[i % ratings.length]
      answers[key] =
        question.type === 'multi' ? [values[0]] : values.includes(rating) ? rating : values[0]
      added = true
    }
    if (!added) break
  }
  return answers
}

/**
 * Answers that land each area in its target band under the current scoring settings. Matrix
 * averaging can nudge an area across a boundary, so an area that misses is retried from a
 * different point in its cycle.
 */
function profiledAnswers(tree: SurveyTree, settings: ScoringSettings) {
  const offsets: Record<string, number> = {}
  let answers = sampleAnswers(tree, offsets)
  for (let attempt = 0; attempt < 6; attempt++) {
    const misses = scoreResponse(tree, answers, settings).sections.filter(
      (s) => s.assessed && PROFILE[s.key] && s.band !== PROFILE[s.key].band,
    )
    if (!misses.length) break
    for (const s of misses) offsets[s.key] = (offsets[s.key] ?? 0) + 1
    answers = sampleAnswers(tree, offsets)
  }
  return answers
}

const payload = await getPayload({ config })

const reset = process.argv.includes('--reset')
const existing = await payload.find({
  collection: 'users',
  where: { username: { equals: USERNAME } },
  limit: 1,
  depth: 0,
  overrideAccess: true,
})
if (existing.docs[0] && !reset) {
  payload.logger.info(`"${USERNAME}" already exists; nothing to do (use --reset to replace it).`)
  process.exit(0)
}
if (existing.docs[0]) {
  // Deleting the account removes its response, answers, scores and report (ON DELETE
  // CASCADE); withdrawal requests only lose the link, so they're deleted first.
  const id = existing.docs[0].id
  await inTransaction(payload, async (tx) => {
    await execSql(payload, sql`DELETE FROM withdrawal_requests WHERE user_id = ${id}`, tx)
    await execSql(payload, sql`DELETE FROM users WHERE id = ${id}`, tx)
  })
  payload.logger.info(`Removed the existing "${USERNAME}" and everything linked to it.`)
}

const codes = await payload.find({
  collection: 'signup-codes',
  where: { code: { equals: CODE } },
  limit: 1,
  depth: 0,
  overrideAccess: true,
})
const code = codes.docs[0]
if (!code) {
  payload.logger.error(`Signup code ${CODE} not found. Run \`pnpm seed\` first.`)
  process.exit(1)
}

const password = randomBytes(9).toString('base64url')
const user = await payload.create({
  collection: 'users',
  data: {
    username: USERNAME,
    password,
    role: 'participant',
    status: 'active',
    signupCode: code.id,
    cohort: code.cohort,
  },
  overrideAccess: true,
  context: { auditActor: 'seed' },
})

const response = await startResponse(payload, user)
if (!response) {
  payload.logger.error('No published survey version. Run `pnpm seed:survey` first.')
  process.exit(1)
}
const versionId =
  typeof response.surveyVersion === 'object' ? response.surveyVersion.id : response.surveyVersion
const tree = await loadSurveyTree(payload, versionId)
const answers = profiledAnswers(tree, await getScoringSettings(payload))

const saved = await saveAnswers(
  payload,
  user,
  Object.entries(answers).map(([answerKey, value]) => ({ answerKey, value: value ?? null })),
)
if (!saved.ok) {
  payload.logger.error(`Couldn't save the sample answers: ${saved.error}`)
  process.exit(1)
}
const submitted = await submitResponse(payload, user)
if (!submitted.ok) {
  const missing = submitted.missing?.map((m) => m.answerKey).join(', ')
  payload.logger.error(
    `Couldn't submit the sample response: ${submitted.error ?? `missing ${missing}`}`,
  )
  process.exit(1)
}

await requestWithdrawal(payload, user.id)

const bands = scoreResponse(tree, answers, await getScoringSettings(payload))
  .sections.filter((s) => s.assessed && s.band)
  .map((s) => `${s.name}: ${bandLabel(s.band!)}`)
  .join(', ')

const final = await getResponseForUser(payload, user.id)
payload.logger.info(
  `Created "${USERNAME}" (password ${password}) in cohort “${code.cohort}”: ` +
    `response ${final?.participantId} submitted with ${Object.keys(answers).length} answers, ` +
    `withdrawal request open.\n  Bands: ${bands}`,
)
process.exit(0)
