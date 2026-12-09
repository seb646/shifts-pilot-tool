/**
 * Adds a sample participant for demos and testing: "sample-participant", in the TEST code's
 * cohort ("Testing"), with a submitted response and an open withdrawal request.
 * Run after `pnpm seed` (which creates the TEST code) and `pnpm seed:survey`.
 * Safe to run repeatedly: does nothing if the account already exists.
 *
 *   pnpm seed:sample
 *
 * The password is printed once; set a new one from the admin if you need to sign in as them.
 * The TEST code's use count isn't changed: the account is seeded, not a real signup.
 */
import config from '@payload-config'
import { randomBytes } from 'node:crypto'
import { getPayload } from 'payload'

import { requestWithdrawal } from '@/lib/accounts'
import {
  getResponseForUser,
  saveAnswers,
  startResponse,
  submitResponse,
} from '@/lib/survey/responses'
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

/** Ratings cycled through the rest of the survey, so results show a mix of bands. */
const RATINGS = ['4', '3', '5', '2', '4', '3', '1', '4', '5', '3']

/** The intake answers plus an answer to every other visible question or matrix row. */
function sampleAnswers(tree: SurveyTree): AnswerMap {
  const answers: AnswerMap = { ...INTAKE }
  let i = 0
  // Visibility depends on earlier answers, so repeat until nothing new appears.
  for (let pass = 0; pass < 5; pass++) {
    let added = false
    for (const key of computeVisibility(tree, answers).answerKeys) {
      if (answers[key] !== undefined) continue
      const { question } = locateAnswerKey(tree, key)!
      const values = allowedValues(question)
      const rating = RATINGS[i++ % RATINGS.length]
      answers[key] =
        question.type === 'multi' ? [values[0]] : values.includes(rating) ? rating : values[0]
      added = true
    }
    if (!added) break
  }
  return answers
}

const payload = await getPayload({ config })

const existing = await payload.count({
  collection: 'users',
  where: { username: { equals: USERNAME } },
  overrideAccess: true,
})
if (existing.totalDocs > 0) {
  payload.logger.info(`"${USERNAME}" already exists; nothing to do.`)
  process.exit(0)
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
const answers = sampleAnswers(await loadSurveyTree(payload, versionId))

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

const final = await getResponseForUser(payload, user.id)
payload.logger.info(
  `Created "${USERNAME}" (password ${password}) in cohort “${code.cohort}”: ` +
    `response ${final?.participantId} submitted with ${Object.keys(answers).length} answers, ` +
    'withdrawal request open.',
)
process.exit(0)
