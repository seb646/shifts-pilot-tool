import { getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadResultsView } from '@/lib/results/view'
import { getScoresFor, recomputeAllScores } from '@/lib/scoring/store'
import {
  getResponseForUser,
  resetResponse,
  saveAnswers,
  startResponse,
  submitResponse,
} from '@/lib/survey/responses'
import type { AnswerMap } from '@/lib/survey/types'
import { loadSurveyTree } from '@/lib/survey/versions'
import config from '@/payload.config'
import type { Score, User } from '@/payload-types'
import { completeAnswers } from '../fixtures/survey'

let payload: Payload
let admin: User
const run = Math.random().toString(36).slice(2, 8)
let n = 0
const uniq = (prefix: string) => `${prefix}${run}${++n}`.toLowerCase()

async function makeUser(role: User['role'] = 'participant') {
  return payload.create({
    collection: 'users',
    data: { username: uniq(`${role}-`), password: 'correct-horse-battery', role, status: 'active' },
    overrideAccess: true,
  })
}

const as = (user: User) => ({
  user: { ...user, collection: 'users' } as unknown as PayloadRequest['user'],
})

const adminReq = () =>
  ({ payload, user: { ...admin, collection: 'users' } }) as unknown as PayloadRequest

/** Signs up a participant, answers the whole survey and submits. */
async function submitWith(intake: AnswerMap, overrides: AnswerMap, rating: string) {
  const user = await makeUser()
  const response = (await startResponse(payload, user))!
  const versionId =
    typeof response.surveyVersion === 'object' ? response.surveyVersion.id : response.surveyVersion
  const tree = await loadSurveyTree(payload, versionId)
  const answers = completeAnswers(tree, { ...intake, ...overrides }, rating)
  const saved = await saveAnswers(
    payload,
    user,
    Object.entries(answers).map(([answerKey, value]) => ({ answerKey, value: value ?? null })),
  )
  expect(saved.ok).toBe(true)
  expect(await submitResponse(payload, user)).toEqual({ ok: true })
  const fresh = (await payload.findByID({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
  })) as User
  return { user: fresh, response: (await getResponseForUser(payload, user.id))! }
}

const bySection = (scores: Score) =>
  Object.fromEntries(
    (scores.sections ?? []).map((s) => [
      s.sectionKey,
      { percent: s.percent ?? null, band: s.band ?? null },
    ]),
  )
const flagged = (scores: Score, flag: 'strongest' | 'growth' | 'shareSuccesses') =>
  (scores.sections ?? []).filter((s) => s[flag]).map((s) => s.sectionKey)

const socialScience = {
  'I.1': 'uoft',
  'I.2': ['social_sciences'],
  'I.3': 'yes',
  'I.4': 'no',
  'I.5': 'no',
  'II.8': 'no',
}
const medicine = {
  'I.1': 'york',
  'I.2': ['medicine'],
  'I.3': 'no',
  'I.4': 'no',
  'I.5': 'no',
  'II.8': 'yes',
}

const rows = (key: string, items: string, value: string) =>
  Object.fromEntries([...items].map((i) => [`${key}.${i}`, value]))

let sampleA: Awaited<ReturnType<typeof submitWith>>

beforeAll(async () => {
  payload = await getPayload({ config: await config })
  admin = await makeUser('admin')
  await payload.updateGlobal({
    slug: 'scoring-settings',
    data: { scaleMode: 'spec', matrixScoring: 'mean' },
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.updateGlobal({
    slug: 'scoring-settings',
    data: { scaleMode: 'spec', matrixScoring: 'mean' },
    overrideAccess: true,
  })
})

describe('hand-scored sample responses (Draft 3)', () => {
  it('A: Social Sciences, human data — mixed bands', async () => {
    // Visible and scored for this profile:
    //  team: II.1, II.2, II.3[b–e], II.4[b–i], II.5, II.6, II.7[b–d]      (II.9 hidden: II.8 = No)
    //    5, 4, mean(2, –, 4, 3) = 3, 3, 1, N/A, 3  → 19 / 30 = 63.33% Leading
    //  design: III.1, III.3–III.9: N/A, 5, then six 3s → 23 / 35 = 65.71% Leading
    //  data: IV.1, IV.2, IV.3, IV.4, IV.6 all 2 → 10 / 25 = 40% Emerging
    //  dissemination: V.1[b–d] = 4, V.2–V.7 = 4 → 28 / 35 = 80% Leading
    //  grants: VI.1–VI.4 = 1, VI.5 rows all N/A (excluded) → 4 / 20 = 20% Beginning
    sampleA = await submitWith(
      socialScience,
      {
        'II.1': '5',
        'II.2': '4',
        'II.3.b': '2',
        'II.3.c': 'unsure',
        'II.3.d': '4',
        'II.5': '1',
        'II.6': 'na',
        'III.1': 'na',
        'III.3': '5',
        ...Object.fromEntries(
          ['IV.1', 'IV.2', 'IV.3', 'IV.4', 'IV.5', 'IV.6'].map((k) => [k, '2']),
        ),
        ...rows('V.1', 'bcd', '4'),
        ...Object.fromEntries(['V.2', 'V.3', 'V.4', 'V.5', 'V.6', 'V.7'].map((k) => [k, '4'])),
        ...Object.fromEntries(['VI.1', 'VI.2', 'VI.3', 'VI.4'].map((k) => [k, '1'])),
        ...rows('VI.5', 'bcdefg', 'na'),
        'VII.1': ['grants', 'data'],
      },
      '3',
    )
    const scores = (await getScoresFor(payload, sampleA.response.id))!
    expect(bySection(scores)).toEqual({
      team: { percent: 63.33, band: 'leading' },
      design: { percent: 65.71, band: 'leading' },
      data: { percent: 40, band: 'emerging' },
      dissemination: { percent: 80, band: 'leading' },
      grants: { percent: 20, band: 'beginning' },
    })
    expect(flagged(scores, 'strongest')).toEqual(['dissemination'])
    expect(flagged(scores, 'growth')).toEqual(['data', 'grants'])
    expect(flagged(scores, 'shareSuccesses')).toEqual(['dissemination'])
    expect(scores.consistent).toBe(false)
    expect(scores.summary).toBe(
      'Team 63.33% Leading · Design 65.71% Leading · Data 40% Emerging · Dissemination 80% Leading · Grants 20% Beginning',
    )
  })

  it('B: Medicine only, no human data — two areas not assessed', async () => {
    //  team (II.8 = Yes shows II.9): every rating 4 → 80% Leading
    //  design: III.10, III.13 both Unsure → not assessed
    //  data: hidden by I.3–I.5 → not assessed
    //  dissemination: V.1[b–d] = 4, V.7 = 2 → 6 / 10 = 60% Progressing
    //  grants: VI.1–VI.4 = 4, VI.5[b, c, e, g] = 5, 5, 3, 3 → mean 4 → 20 / 25 = 80% Leading
    const { response } = await submitWith(
      medicine,
      {
        'III.10': 'unsure',
        'III.13': 'unsure',
        'V.7': '2',
        'VI.5.b': '5',
        'VI.5.c': '5',
        'VI.5.e': '3',
        'VI.5.g': '3',
      },
      '4',
    )
    const scores = (await getScoresFor(payload, response.id))!
    expect(bySection(scores)).toEqual({
      team: { percent: 80, band: 'leading' },
      design: { percent: null, band: null },
      data: { percent: null, band: null },
      dissemination: { percent: 60, band: 'progressing' },
      grants: { percent: 80, band: 'leading' },
    })
    expect(flagged(scores, 'strongest')).toEqual(['team', 'grants'])
    expect(flagged(scores, 'growth')).toEqual(['dissemination'])
    expect(flagged(scores, 'shareSuccesses')).toEqual(['team', 'grants'])
  })

  it('C: one weak area against an even profile', async () => {
    //  every rating 2 (40% Emerging) except section IV, all 1 (20% Beginning)
    const { response } = await submitWith(
      socialScience,
      Object.fromEntries(['IV.1', 'IV.2', 'IV.3', 'IV.4', 'IV.5', 'IV.6'].map((k) => [k, '1'])),
      '2',
    )
    const scores = (await getScoresFor(payload, response.id))!
    expect(bySection(scores)).toEqual({
      team: { percent: 40, band: 'emerging' },
      design: { percent: 40, band: 'emerging' },
      data: { percent: 20, band: 'beginning' },
      dissemination: { percent: 40, band: 'emerging' },
      grants: { percent: 40, band: 'emerging' },
    })
    expect(flagged(scores, 'strongest')).toEqual(['team', 'design', 'dissemination', 'grants'])
    expect(flagged(scores, 'growth')).toEqual(['data'])
    expect(flagged(scores, 'shareSuccesses')).toEqual([])
  })
})

describe('recomputing', () => {
  it('switching scaleMode and recomputing changes bands as expected', async () => {
    await payload.updateGlobal({
      slug: 'scoring-settings',
      data: { scaleMode: 'rescaled' },
      overrideAccess: true,
    })
    const count = await recomputeAllScores(payload, adminReq())
    expect(count).toBeGreaterThanOrEqual(3)
    const scores = (await getScoresFor(payload, sampleA.response.id))!
    // Means: team 19/6, design 23/7, data 2, dissemination 4, grants 1.
    expect(bySection(scores)).toEqual({
      team: { percent: 54.17, band: 'progressing' },
      design: { percent: 57.14, band: 'progressing' },
      data: { percent: 25, band: 'emerging' },
      dissemination: { percent: 75, band: 'leading' },
      grants: { percent: 0, band: 'beginning' },
    })
    expect(scores.scaleMode).toBe('rescaled')
    const audit = await payload.find({
      collection: 'audit-log',
      where: { action: { equals: 'scores.recompute' } },
      sort: '-at',
      limit: 1,
      overrideAccess: true,
    })
    expect(audit.docs[0]?.actor).toBeTruthy()

    await payload.updateGlobal({
      slug: 'scoring-settings',
      data: { scaleMode: 'spec' },
      overrideAccess: true,
    })
    await recomputeAllScores(payload, adminReq())
    const back = (await getScoresFor(payload, sampleA.response.id))!
    expect(bySection(back).team).toEqual({ percent: 63.33, band: 'leading' })
  })
})

describe('who sees percentages', () => {
  it('participants can’t read scores through the API', async () => {
    await expect(
      payload.find({ collection: 'scores', overrideAccess: false, ...as(sampleA.user) }),
    ).rejects.toThrow()
  })

  it('researchers can read but not change scores', async () => {
    const researcher = await makeUser('researcher')
    const found = await payload.find({
      collection: 'scores',
      where: { response: { equals: sampleA.response.id } },
      overrideAccess: false,
      ...as(researcher),
    })
    expect(found.docs[0]?.sections?.[0]?.percent).toBe(63.33)
    await expect(
      payload.update({
        collection: 'scores',
        id: found.docs[0].id,
        data: { summary: 'x' },
        overrideAccess: false,
        ...as(researcher),
      }),
    ).rejects.toThrow()
  })

  it('the results view holds bands and text, never percentages', async () => {
    const view = await loadResultsView(payload, sampleA.user, sampleA.response)
    const json = JSON.stringify(view)
    expect(json).not.toMatch(/percent/i)
    expect(json).not.toMatch(/63\.33|65\.71/)
    expect(view.areas.map((a) => [a.key, a.bandLabel, a.strongest, a.growth, a.priority])).toEqual([
      ['team', 'Leading', false, false, false],
      ['design', 'Leading', false, false, false],
      ['data', 'Emerging', false, true, true],
      ['dissemination', 'Leading', true, false, false],
      ['grants', 'Beginning', false, true, true],
    ])
    expect(view.overview).toEqual([
      'Your strongest area was Dissemination.',
      'Your opportunities for growth are in Data and Analysis and Grant Writing and Reporting.',
    ])
    expect(view.priority).toBe(
      'You asked for additional advice on Data and Analysis and Grant Writing and Reporting.',
    )
    expect(view.institution).toBe('uoft')
    expect(view.shareSuccesses?.body).toContain('You are an EDI leader in Dissemination.')
    // University of Toronto resources from content/results-content.yaml.
    const dissemination = view.areas.find((a) => a.key === 'dissemination')!
    expect(dissemination.resources[0].links.map((l) => l.label)).toContain(
      'Centre for Community Partnerships',
    )
  })
})

describe('lifecycle', () => {
  it('scores a response submitted before scoring existed on first view', async () => {
    const { user, response } = await submitWith(socialScience, {}, '3')
    await payload.delete({
      collection: 'scores',
      where: { response: { equals: response.id } },
      overrideAccess: true,
    })
    expect(await getScoresFor(payload, response.id)).toBeNull()
    const view = await loadResultsView(payload, user, response)
    expect(view.overview).toEqual(['You are consistent in strength across areas.'])
    expect(await getScoresFor(payload, response.id)).not.toBeNull()
  })

  it('resetting a response deletes its scores', async () => {
    const { response } = await submitWith(medicine, {}, '3')
    expect(await getScoresFor(payload, response.id)).not.toBeNull()
    await resetResponse(payload, response.id, adminReq())
    expect(await getScoresFor(payload, response.id)).toBeNull()
  })
})
