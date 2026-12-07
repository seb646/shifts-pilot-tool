import path from 'node:path'
import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { readSurveyFile } from '@/lib/survey/content'
import {
  loadAnswers,
  resetResponse,
  saveAnswers,
  startResponse,
  submitResponse,
} from '@/lib/survey/responses'
import type { AnswerMap, SurveyTree } from '@/lib/survey/types'
import {
  createVersionFromTree,
  duplicateVersion,
  getPublishedVersionId,
  loadSurveyTree,
  publishVersion,
  SurveyVersionError,
} from '@/lib/survey/versions'
import config from '@/payload.config'
import type { PayloadRequest } from 'payload'
import type { User } from '@/payload-types'
import { completeAnswers } from '../fixtures/survey'

let payload: Payload
let admin: User
let tree: SurveyTree
let publishedId: number
const run = Math.random().toString(36).slice(2, 8)
let n = 0
const uniq = (prefix: string) => `${prefix}${run}${++n}`.toLowerCase()
const password = 'correct-horse-battery'

const draft3 = () => readSurveyFile(path.resolve(__dirname, '../../../content/survey-draft-3.yaml'))

async function makeUser(role: User['role'] = 'participant') {
  return payload.create({
    collection: 'users',
    data: { username: uniq(`${role}-`), password, role, status: 'active' },
    overrideAccess: true,
  })
}

/** Payload operations performed as `user`, with access control on. */
const as = (user: User) => ({
  user: { ...user, collection: 'users' } as unknown as PayloadRequest['user'],
})

const changes = (answers: AnswerMap) =>
  Object.entries(answers).map(([answerKey, value]) => ({ answerKey, value: value ?? null }))

beforeAll(async () => {
  payload = await getPayload({ config: await config })
  admin = await makeUser('admin')
  // Publish a fresh copy of Draft 3 for these tests (same content, unique label).
  const created = await createVersionFromTree(payload, {
    ...draft3(),
    versionLabel: uniq('Test Draft 3 '),
  })
  await publishVersion(payload, created.id, admin)
  publishedId = created.id
  tree = await loadSurveyTree(payload, publishedId)
})

describe('survey versions', () => {
  it('loads Draft 3 with every section, question and row', () => {
    expect(tree.sections).toHaveLength(7)
    expect(tree.sections.flatMap((s) => s.questions)).toHaveLength(47)
    const ii9 = tree.sections[1].questions.find((q) => q.key === 'II.9')!
    expect(ii9.items?.map((i) => i.key)).toEqual(['b', 'c', 'd', 'e', 'f', 'g', 'h'])
    expect(ii9.displayCondition).toEqual({ question: 'II.8', in: ['yes'] })
  })

  it('has exactly one published version, and archives the previous one on publish', async () => {
    const published = await payload.find({
      collection: 'survey-versions',
      where: { status: { equals: 'published' } },
      overrideAccess: true,
    })
    expect(published.docs.map((d) => d.id)).toEqual([publishedId])
    expect(await getPublishedVersionId(payload)).toBe(publishedId)
  })

  it('locks published versions: no edits to the version, its sections or questions', async () => {
    const question = await payload.find({
      collection: 'survey-questions',
      where: { and: [{ surveyVersion: { equals: publishedId } }, { key: { equals: 'II.1' } }] },
      overrideAccess: true,
    })
    await expect(
      payload.update({
        collection: 'survey-questions',
        id: question.docs[0].id,
        data: { prompt: 'Changed' },
        overrideAccess: false,
        ...as(admin),
      }),
    ).rejects.toThrow(/locked|can’t be changed/)
    await expect(
      payload.update({
        collection: 'survey-versions',
        id: publishedId,
        data: { versionLabel: 'Renamed' },
        overrideAccess: false,
        ...as(admin),
      }),
    ).rejects.toThrow(/can’t be changed/)
    const section = await payload.find({
      collection: 'survey-sections',
      where: { surveyVersion: { equals: publishedId } },
      limit: 1,
      overrideAccess: true,
    })
    await expect(
      payload.delete({
        collection: 'survey-sections',
        id: section.docs[0].id,
        overrideAccess: false,
        ...as(admin),
      }),
    ).rejects.toThrow(/can’t be changed/)
  })

  it('duplicates a version as an editable draft without touching the original', async () => {
    const copy = await duplicateVersion(payload, publishedId, admin)
    const version = await payload.findByID({
      collection: 'survey-versions',
      id: copy.id,
      overrideAccess: true,
    })
    expect(version.status).toBe('draft')
    expect(version.versionLabel).toMatch(/\(copy\)$/)

    const copyTree = await loadSurveyTree(payload, copy.id)
    expect(copyTree.sections.flatMap((s) => s.questions)).toHaveLength(47)

    const q = await payload.find({
      collection: 'survey-questions',
      where: { and: [{ surveyVersion: { equals: copy.id } }, { key: { equals: 'II.1' } }] },
      overrideAccess: true,
    })
    await payload.update({
      collection: 'survey-questions',
      id: q.docs[0].id,
      data: { prompt: 'Edited in draft' },
      overrideAccess: false,
      ...as(admin),
    })

    const original = await loadSurveyTree(payload, publishedId)
    expect(original.sections[1].questions[0].prompt).not.toBe('Edited in draft')
    expect((await loadSurveyTree(payload, copy.id)).sections[1].questions[0].prompt).toBe(
      'Edited in draft',
    )
  })

  it('refuses to publish a draft with broken conditions, listing the problems', async () => {
    const broken = structuredClone(draft3())
    broken.versionLabel = uniq('Broken ')
    broken.sections[1].questions[0].displayCondition = { question: 'Z.1', in: ['yes'] }
    const { id } = await createVersionFromTree(payload, broken)
    const err = await publishVersion(payload, id, admin).catch((e) => e)
    expect(err).toBeInstanceOf(SurveyVersionError)
    expect(err.problems.join(' ')).toContain('"Z.1"')
    expect(await getPublishedVersionId(payload)).toBe(publishedId)
  })

  it('copies the version from the section when a question is created', async () => {
    const copy = await duplicateVersion(payload, publishedId, admin)
    const section = await payload.find({
      collection: 'survey-sections',
      where: { and: [{ surveyVersion: { equals: copy.id } }, { key: { equals: 'team' } }] },
      overrideAccess: true,
    })
    const q = await payload.create({
      collection: 'survey-questions',
      data: {
        section: section.docs[0].id,
        key: 'II.10',
        type: 'likert',
        scale: 'noNA',
        prompt: 'New question',
        order: 999,
      } as never,
      overrideAccess: false,
      ...as(admin),
    })
    expect(typeof q.surveyVersion === 'object' ? q.surveyVersion.id : q.surveyVersion).toBe(copy.id)
  })
})

describe('participant access', () => {
  it('lets participants read only the published version’s content', async () => {
    const p = await makeUser()
    const draft = await duplicateVersion(payload, publishedId, admin)
    const versions = await payload.find({
      collection: 'survey-versions',
      overrideAccess: false,
      ...as(p),
    })
    expect(versions.docs.map((d) => d.id)).toEqual([publishedId])
    const draftSections = await payload.find({
      collection: 'survey-sections',
      where: { surveyVersion: { equals: draft.id } },
      overrideAccess: false,
      ...as(p),
    })
    expect(draftSections.totalDocs).toBe(0)
    const pubSections = await payload.find({
      collection: 'survey-sections',
      where: { surveyVersion: { equals: publishedId } },
      overrideAccess: false,
      ...as(p),
    })
    expect(pubSections.totalDocs).toBe(7)
  })

  it('lets participants read only their own response and answers', async () => {
    const [a, b] = [await makeUser(), await makeUser()]
    const ra = (await startResponse(payload, a))!
    const rb = (await startResponse(payload, b))!
    await saveAnswers(payload, a, [{ answerKey: 'I.1', value: 'uoft' }])
    await saveAnswers(payload, b, [{ answerKey: 'I.1', value: 'york' }])

    const seen = await payload.find({ collection: 'responses', overrideAccess: false, ...as(a) })
    expect(seen.docs.map((d) => d.id)).toEqual([ra.id])
    const answers = await payload.find({ collection: 'answers', overrideAccess: false, ...as(a) })
    expect(
      answers.docs.every(
        (d) => (typeof d.response === 'object' ? d.response.id : d.response) === ra.id,
      ),
    ).toBe(true)
    expect(answers.totalDocs).toBe(1)
    await expect(
      payload.findByID({ collection: 'responses', id: rb.id, overrideAccess: false, ...as(a) }),
    ).rejects.toThrow()
    await expect(
      payload.create({
        collection: 'answers',
        data: { response: ra.id } as never,
        overrideAccess: false,
        ...as(a),
      }),
    ).rejects.toThrow()
  })
})

describe('autosave', () => {
  it('starts one response per participant on the published version', async () => {
    const p = await makeUser()
    const [r1, r2] = await Promise.all([startResponse(payload, p), startResponse(payload, p)])
    expect(r1!.id).toBe(r2!.id)
    const v = r1!.surveyVersion
    expect(typeof v === 'object' ? v.id : v).toBe(publishedId)
    expect(r1!.status).toBe('in_progress')
  })

  it('upserts, overwrites and clears answers', async () => {
    const p = await makeUser()
    const r = (await startResponse(payload, p))!
    expect(
      await saveAnswers(payload, p, [
        { answerKey: 'I.2', value: ['medicine'] },
        { answerKey: 'II.3.b', value: '2' },
      ]),
    ).toMatchObject({ ok: true })
    expect(await saveAnswers(payload, p, [{ answerKey: 'II.3.b', value: '4' }])).toMatchObject({
      ok: true,
    })
    expect(await loadAnswers(payload, r.id)).toEqual({ 'I.2': ['medicine'], 'II.3.b': '4' })
    await saveAnswers(payload, p, [
      { answerKey: 'II.3.b', value: null },
      { answerKey: 'I.2', value: [] },
    ])
    expect(await loadAnswers(payload, r.id)).toEqual({})
  })

  it('rejects unknown questions and invalid values', async () => {
    const p = await makeUser()
    await startResponse(payload, p)
    expect(await saveAnswers(payload, p, [{ answerKey: 'II.99', value: '3' }])).toMatchObject({
      ok: false,
    })
    expect(await saveAnswers(payload, p, [{ answerKey: 'II.1', value: 'na' }])).toMatchObject({
      ok: false,
    })
    expect(await saveAnswers(payload, p, [{ answerKey: 'II.3', value: '3' }])).toMatchObject({
      ok: false,
    })
  })

  it('refuses saves from withdrawn accounts', async () => {
    const p = await makeUser()
    await startResponse(payload, p)
    const withdrawn = { ...p, status: 'withdrawal_requested' as const }
    expect(
      await saveAnswers(payload, withdrawn, [{ answerKey: 'I.1', value: 'uoft' }]),
    ).toMatchObject({ ok: false })
  })
})

describe('submit', () => {
  it('lists unanswered visible questions and keeps the response open', async () => {
    const p = await makeUser()
    const r = (await startResponse(payload, p))!
    await saveAnswers(payload, p, [{ answerKey: 'I.1', value: 'york' }])
    const result = await submitResponse(payload, p)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.missing?.map((m) => m.answerKey)).toContain('I.2')
    const after = await payload.findByID({
      collection: 'responses',
      id: r.id,
      overrideAccess: true,
    })
    expect(after.status).toBe('in_progress')
  })

  it('stores only visible answers, locks the response and records the institution', async () => {
    const p = await makeUser()
    const r = (await startResponse(payload, p))!
    // First answer as a social scientist with human data, then change I.3 so those answers hide.
    const full = completeAnswers(tree, {
      'I.1': 'york',
      'I.2': ['social_sciences'],
      'I.3': 'yes',
      'I.4': 'no',
      'I.5': 'no',
      'II.8': 'yes',
    })
    expect(full['III.3']).toBeDefined()
    expect(full['IV.1']).toBeDefined()
    expect(await saveAnswers(payload, p, changes(full))).toMatchObject({ ok: true })
    await saveAnswers(payload, p, [
      { answerKey: 'I.3', value: 'no' },
      { answerKey: 'II.8', value: 'no' },
    ])

    // Hidden answers are kept while in progress…
    expect((await loadAnswers(payload, r.id))['III.3']).toBe('3')

    expect(await submitResponse(payload, p)).toEqual({ ok: true })
    const stored = await loadAnswers(payload, r.id)
    // …and dropped on submit.
    expect(stored['III.3']).toBeUndefined()
    expect(stored['IV.1']).toBeUndefined()
    expect(stored['II.9.b']).toBeUndefined()
    expect(stored['II.1']).toBe('3')
    expect(stored['I.3']).toBe('no')

    const response = await payload.findByID({
      collection: 'responses',
      id: r.id,
      overrideAccess: true,
    })
    expect(response.status).toBe('submitted')
    expect(response.submittedAt).toBeTruthy()
    const user = await payload.findByID({ collection: 'users', id: p.id, overrideAccess: true })
    expect(user.institution).toBe('york')

    // Locked: further saves are refused and submitting again is a no-op.
    expect(await saveAnswers(payload, p, [{ answerKey: 'II.1', value: '5' }])).toMatchObject({
      ok: false,
    })
    expect(await submitResponse(payload, p)).toEqual({ ok: true })
    expect((await loadAnswers(payload, r.id))['II.1']).toBe('3')
  })

  it('accepts a submission with VII.1 left empty (optional)', async () => {
    const p = await makeUser()
    await startResponse(payload, p)
    const full = completeAnswers(tree, {
      'I.1': 'uoft',
      'I.2': ['engineering'],
      'I.3': 'no',
      'I.4': 'no',
      'I.5': 'yes',
      'II.8': 'no',
    })
    delete full['VII.1']
    await saveAnswers(payload, p, changes(full))
    expect(await submitResponse(payload, p)).toEqual({ ok: true })
  })
})

describe('admin reset', () => {
  it('deletes the response and answers, audits it, and lets the participant start again', async () => {
    const p = await makeUser()
    const r = (await startResponse(payload, p))!
    await saveAnswers(payload, p, [{ answerKey: 'I.1', value: 'uoft' }])

    const req = {
      payload,
      user: { ...admin, collection: 'users' },
      context: {},
    } as unknown as PayloadRequest
    expect(await resetResponse(payload, r.id, req)).toBe(true)

    expect(
      (
        await payload.find({
          collection: 'responses',
          where: { id: { equals: r.id } },
          overrideAccess: true,
        })
      ).totalDocs,
    ).toBe(0)
    expect(
      (
        await payload.find({
          collection: 'answers',
          where: { response: { equals: r.id } },
          overrideAccess: true,
        })
      ).totalDocs,
    ).toBe(0)
    const audit = await payload.find({
      collection: 'audit-log',
      where: {
        and: [{ action: { equals: 'responses.reset' } }, { targetId: { equals: String(r.id) } }],
      },
      overrideAccess: true,
    })
    expect(audit.docs[0]?.actorLabel).toBe(admin.username)

    const fresh = await startResponse(payload, p)
    expect(fresh!.id).not.toBe(r.id)
  })

  it('deleting a participant removes their response and answers', async () => {
    const p = await makeUser()
    const r = (await startResponse(payload, p))!
    await saveAnswers(payload, p, [{ answerKey: 'I.1', value: 'uoft' }])
    await payload.delete({ collection: 'users', id: p.id, overrideAccess: true })
    expect(
      (
        await payload.find({
          collection: 'responses',
          where: { id: { equals: r.id } },
          overrideAccess: true,
        })
      ).totalDocs,
    ).toBe(0)
    expect(await loadAnswers(payload, r.id)).toEqual({})
  })
})
