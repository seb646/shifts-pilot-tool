import { sql } from '@payloadcms/db-postgres'
import { parse } from 'csv-parse/sync'
import { getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { requestWithdrawal } from '@/lib/accounts'
import { bulkCreateParticipants, setTemporaryPassword } from '@/lib/admin/accountsAdmin'
import { exportLines, selectResponses, wideAnswerColumns } from '@/lib/admin/exports'
import { completeWithdrawal, previewWithdrawal, WithdrawalError } from '@/lib/admin/withdrawals'
import { execSql } from '@/lib/db'
import { participantIdFor } from '@/lib/participants'
import { getResponseForUser, saveAnswers, startResponse, submitResponse } from '@/lib/survey/responses'
import type { AnswerMap } from '@/lib/survey/types'
import { getPublishedVersionId, loadSurveyTree } from '@/lib/survey/versions'
import config from '@/payload.config'
import type { User } from '@/payload-types'
import { completeAnswers } from '../fixtures/survey'

let payload: Payload
let admin: User
let researcher: User
const run = Math.random().toString(36).slice(2, 8)
let n = 0
const uniq = (prefix: string) => `${prefix}${run}${++n}`.toLowerCase()
const cohort = `Phase 6 ${run}`

async function makeUser(role: User['role'] = 'participant', extra: Partial<User> = {}) {
  return payload.create({
    collection: 'users',
    data: { username: uniq(`${role}-`), password: 'correct-horse-battery', role, status: 'active', ...extra },
    overrideAccess: true,
  })
}

const reqAs = (user: User) => ({ payload, user: { ...user, collection: 'users' }, context: {} }) as unknown as PayloadRequest

const intake = { 'I.1': 'uoft', 'I.2': ['social_sciences'], 'I.3': 'yes', 'I.4': 'no', 'I.5': 'no', 'II.8': 'no' }

async function submitted(extra: Partial<User> = {}, answers: AnswerMap = intake) {
  const user = await makeUser('participant', { cohort, ...extra })
  const response = (await startResponse(payload, user))!
  const versionId = typeof response.surveyVersion === 'object' ? response.surveyVersion.id : response.surveyVersion
  const tree = await loadSurveyTree(payload, versionId)
  const all = completeAnswers(tree, answers, '4')
  expect(
    (await saveAnswers(payload, user, Object.entries(all).map(([answerKey, value]) => ({ answerKey, value: value ?? null })))).ok,
  ).toBe(true)
  expect(await submitResponse(payload, user)).toEqual({ ok: true })
  return { user, response: (await getResponseForUser(payload, user.id))! }
}

const count = async (query: ReturnType<typeof sql>) => Number((await execSql(payload, query)).rows[0]?.n ?? 0)

async function csv(format: 'wide' | 'long', filters: Parameters<typeof selectResponses>[1]) {
  const rows = await selectResponses(payload, filters)
  let text = ''
  for await (const line of exportLines(payload, format, rows)) text += line
  return text
}

beforeAll(async () => {
  payload = await getPayload({ config: await config })
  admin = await makeUser('admin')
  researcher = await makeUser('researcher')
  await payload.updateGlobal({ slug: 'withdrawal-settings', data: { mode: 'delete' }, overrideAccess: true })
})

afterAll(async () => {
  await payload.updateGlobal({ slug: 'withdrawal-settings', data: { mode: 'delete' }, overrideAccess: true })
})

describe('participant IDs and response snapshots', () => {
  it('stamps the participant ID and cohort when a response starts, and institution on submit', async () => {
    const { user, response } = await submitted()
    expect(response.participantId).toBe(participantIdFor(user.id))
    expect(response.cohort).toBe(cohort)
    expect(response.institution).toBe('uoft')
  })
})

describe('CSV exports', () => {
  it('wide: one row per submitted response, participant IDs only, percentages and bands', async () => {
    const a = await submitted()
    const b = await submitted({}, { ...intake, 'I.1': 'york' })
    const inProgress = await makeUser('participant', { cohort })
    await startResponse(payload, inProgress)

    const text = await csv('wide', { cohort })
    expect(text.startsWith('﻿')).toBe(true)
    const records = parse(text.slice(1), { columns: true }) as Record<string, string>[]
    const ids = records.map((r) => r.participant_id)
    expect(ids).toEqual(expect.arrayContaining([a.response.participantId, b.response.participantId]))
    expect(ids).not.toContain(participantIdFor(inProgress.id))
    expect(text).not.toContain(a.user.username)

    const row = records.find((r) => r.participant_id === a.response.participantId)!
    expect(row.institution).toBe('uoft')
    expect(row.survey_version).toBeTruthy()
    expect(row['I.1']).toBe('uoft')
    expect(row['I.2']).toBe('social_sciences')
    expect(Number(row.team_percent)).toBeGreaterThan(0)
    expect(row.team_band).toMatch(/Beginning|Emerging|Progressing|Leading|Transforming/)
    // Section IV is shown (I.3 = Yes), so data is assessed; matrix rows have their own columns.
    expect(Object.keys(row).some((k) => /^II\.\d+\.[a-z]$/.test(k))).toBe(true)

    const york = parse((await csv('wide', { cohort, institution: 'york' })).slice(1), { columns: true }) as Record<string, string>[]
    expect(york.map((r) => r.participant_id)).toEqual([b.response.participantId])
  })

  it('long: one row per answer with labels and points, matching the wide file', async () => {
    const { response } = await submitted()
    const long = parse((await csv('long', { response: response.id })).slice(1), { columns: true }) as Record<string, string>[]
    const answers = await count(sql`SELECT count(*) AS n FROM answers WHERE response_id = ${response.id}`)
    expect(long).toHaveLength(answers)
    const rating = long.find((r) => r.points !== '')!
    expect(rating.value).toBe('4')
    expect(rating.points).toBe('4')
    expect(rating.value_label).toBe('I do this consistently')
    expect(rating.section).toBeTruthy()

    const wide = parse((await csv('wide', { response: response.id })).slice(1), { columns: true }) as Record<string, string>[]
    expect(wide).toHaveLength(1)
    for (const r of long) expect(wide[0][r.answer_key]).toBe(r.value)
  })

  it('filters by submission date (Toronto time) and leaves out pending withdrawals', async () => {
    const { user, response } = await submitted()
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
    const ids = async (f: Parameters<typeof selectResponses>[1]) => (await selectResponses(payload, f)).map((r) => r.id)
    expect(await ids({ cohort, from: today, to: today })).toContain(response.id)
    expect(await ids({ cohort, to: '2020-01-01' })).not.toContain(response.id)
    await requestWithdrawal(payload, user.id)
    expect(await ids({ cohort })).not.toContain(response.id)
  })

  it('orders answer columns by the newest version and defuses formula-like text', async () => {
    const tree = await loadSurveyTree(payload, (await getPublishedVersionId(payload))!)
    const cols = wideAnswerColumns([tree])
    expect(cols[0]).toBe('I.1')
    const { csvCell } = await import('@/lib/admin/exports')
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('-12.5')).toBe('-12.5')
    expect(csvCell('a,b')).toBe('"a,b"')
  })

  it('records each export in the audit log through the endpoint, and refuses participants', async () => {
    const before = await count(sql`SELECT count(*) AS n FROM audit_log WHERE action = 'responses.export'`)
    const endpoint = payload.collections.responses.config.endpoints
    const handler = (endpoint || []).find((e) => e.path === '/export')!.handler
    const call = (user: User, query: string) =>
      handler({ ...reqAs(user), url: `http://localhost/api/responses/export?${query}` } as PayloadRequest)
    const ok = await call(researcher, `format=long&cohort=${encodeURIComponent(cohort)}`)
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toContain('text/csv')
    await ok.text()
    expect(await count(sql`SELECT count(*) AS n FROM audit_log WHERE action = 'responses.export'`)).toBe(before + 1)
    expect((await call(await makeUser(), 'format=wide')).status).toBe(403)
    expect((await call(admin, 'format=tall')).status).toBe(400)
  })
})

describe('withdrawals', () => {
  it('previews, then deletes everything linked to the account in delete mode', async () => {
    const { user, response } = await submitted()
    const request = await requestWithdrawal(payload, user.id)
    const preview = (await previewWithdrawal(payload, request.id))!
    expect(preview).toMatchObject({ status: 'open', mode: 'delete', accountExists: true, participantId: participantIdFor(user.id) })
    expect(preview.responses).toEqual([{ id: response.id, status: 'submitted' }])
    expect(preview.answers).toBeGreaterThan(10)
    expect(preview.scores).toBe(1)

    const result = await completeWithdrawal(payload, request.id, reqAs(admin))
    expect(result.outcome).toBe('deleted')
    expect(result.removed).toMatchObject({ accounts: 1, responses: 1, scores: 1, answers: preview.answers })

    expect(await count(sql`SELECT count(*) AS n FROM users WHERE id = ${user.id}`)).toBe(0)
    expect(await count(sql`SELECT count(*) AS n FROM responses WHERE id = ${response.id}`)).toBe(0)
    expect(await count(sql`SELECT count(*) AS n FROM answers WHERE response_id = ${response.id}`)).toBe(0)
    expect(await count(sql`SELECT count(*) AS n FROM scores WHERE response_id = ${response.id}`)).toBe(0)
    expect(await count(sql`SELECT count(*) AS n FROM reports WHERE response_id = ${response.id}`)).toBe(0)
    expect(await count(sql`SELECT count(*) AS n FROM audit_log WHERE actor_label = ${user.username}`)).toBe(0)

    const done = await payload.findByID({ collection: 'withdrawal-requests', id: request.id, depth: 0, overrideAccess: true })
    expect(done).toMatchObject({ status: 'completed', outcome: 'deleted', participantId: participantIdFor(user.id), user: null })
    expect(done.completedBy).toBe(admin.id)
    expect(done.completedAt).toBeTruthy()
    const audit = await execSql(
      payload,
      sql`SELECT actor_label, details FROM audit_log WHERE action = 'withdrawal-requests.complete' AND target_id = ${String(request.id)}`,
    )
    expect(audit.rows[0]?.actor_label).toBe(admin.username)
    expect(JSON.stringify(audit.rows[0]?.details)).not.toContain(user.username)

    await expect(completeWithdrawal(payload, request.id, reqAs(admin))).rejects.toThrow(WithdrawalError)
  })

  it('anonymizes in anonymize mode: answers and scores kept under a random ID, nothing links back', async () => {
    await payload.updateGlobal({ slug: 'withdrawal-settings', data: { mode: 'anonymize' }, overrideAccess: true })
    try {
      const { user, response } = await submitted()
      const answers = await count(sql`SELECT count(*) AS n FROM answers WHERE response_id = ${response.id}`)
      const request = await requestWithdrawal(payload, user.id)
      const result = await completeWithdrawal(payload, request.id, reqAs(admin))
      expect(result.outcome).toBe('anonymized')
      expect(result.removed).toMatchObject({ accounts: 1, anonymizedResponses: 1, anonymizedAnswers: answers, responses: 0 })

      const row = (await execSql(payload, sql`SELECT * FROM responses WHERE id = ${response.id}`)).rows[0]!
      expect(row.user_id).toBeNull()
      expect(String(row.participant_id)).toMatch(/^A-[0-9a-f]{8}$/)
      expect(row.participant_id).toBe(result.anonymousIds[0])
      expect(row.cohort).toBe(cohort)
      expect(row.institution).toBe('uoft')
      expect(row.anonymized_at).toBeTruthy()
      expect(await count(sql`SELECT count(*) AS n FROM answers WHERE response_id = ${response.id}`)).toBe(answers)
      expect(await count(sql`SELECT count(*) AS n FROM scores WHERE response_id = ${response.id}`)).toBe(1)
      expect(await count(sql`SELECT count(*) AS n FROM reports WHERE response_id = ${response.id}`)).toBe(0)
      expect(await count(sql`SELECT count(*) AS n FROM users WHERE id = ${user.id}`)).toBe(0)
      // The audit log doesn't record the new ID, so it can't be matched back to P-….
      expect(await count(sql`SELECT count(*) AS n FROM audit_log WHERE details::text LIKE ${'%' + result.anonymousIds[0] + '%'}`)).toBe(0)

      // Still exported, under the anonymous ID.
      const wide = parse((await csv('wide', { cohort })).slice(1), { columns: true }) as Record<string, string>[]
      expect(wide.map((r) => r.participant_id)).toContain(result.anonymousIds[0])
      expect(wide.map((r) => r.participant_id)).not.toContain(participantIdFor(user.id))
    } finally {
      await payload.updateGlobal({ slug: 'withdrawal-settings', data: { mode: 'delete' }, overrideAccess: true })
    }
  })

  it('deletes an unsubmitted response even in anonymize mode', async () => {
    await payload.updateGlobal({ slug: 'withdrawal-settings', data: { mode: 'anonymize' }, overrideAccess: true })
    try {
      const user = await makeUser('participant', { cohort })
      const response = (await startResponse(payload, user))!
      const request = await requestWithdrawal(payload, user.id)
      const result = await completeWithdrawal(payload, request.id, reqAs(admin))
      expect(result.removed).toMatchObject({ anonymizedResponses: 0, responses: 1 })
      expect(await count(sql`SELECT count(*) AS n FROM responses WHERE id = ${response.id}`)).toBe(0)
    } finally {
      await payload.updateGlobal({ slug: 'withdrawal-settings', data: { mode: 'delete' }, overrideAccess: true })
    }
  })

  it('only admins complete withdrawals, and never for staff accounts', async () => {
    const user = await makeUser()
    const request = await requestWithdrawal(payload, user.id)
    await expect(completeWithdrawal(payload, request.id, reqAs(researcher))).rejects.toThrow(/Only admins/)
    expect(await count(sql`SELECT count(*) AS n FROM users WHERE id = ${user.id}`)).toBe(1)

    const staff = await payload.create({
      collection: 'withdrawal-requests',
      data: { user: researcher.id, status: 'open', requestedAt: new Date().toISOString() },
      overrideAccess: true,
    })
    await expect(completeWithdrawal(payload, staff.id, reqAs(admin))).rejects.toThrow(/Only participant/)
    expect(await count(sql`SELECT count(*) AS n FROM users WHERE id = ${researcher.id}`)).toBe(1)
  })
})

describe('temporary passwords and bulk accounts', () => {
  it('sets a temporary password, unlocks the account and forces a change for participants', async () => {
    const user = await makeUser()
    await execSql(payload, sql`UPDATE users SET login_attempts = 5, lock_until = now() + interval '1 hour' WHERE id = ${user.id}`)
    const result = (await setTemporaryPassword(payload, user.id, reqAs(admin)))!
    expect(result.password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/)
    expect(result.forced).toBe(true)
    const fresh = await payload.findByID({ collection: 'users', id: user.id, overrideAccess: true })
    expect(fresh.mustChangePassword).toBe(true)
    expect(fresh.lockUntil ?? null).toBeNull()
    const login = await payload.login({ collection: 'users', data: { username: user.username, password: result.password } })
    expect(login.user?.id).toBe(user.id)
    await expect(
      payload.login({ collection: 'users', data: { username: user.username, password: 'correct-horse-battery' } }),
    ).rejects.toThrow()
  })

  it('does not force staff accounts to change', async () => {
    const staff = await makeUser('researcher')
    expect((await setTemporaryPassword(payload, staff.id, reqAs(admin)))!.forced).toBe(false)
  })

  it('creates participant accounts from a CSV, skipping bad, repeated and taken usernames', async () => {
    const taken = await makeUser()
    const a = uniq('bulk-')
    const b = uniq('bulk-')
    const text = `Username,Note\n${a},x\n${b}\n${a.toUpperCase()}\nNo Spaces Allowed\n${taken.username}\n`
    const result = await bulkCreateParticipants(payload, { text, cohort, institution: 'york' }, reqAs(admin))
    expect(result.created.map((c) => c.username)).toEqual([a, b])
    expect(result.skipped.map((s) => s.reason)).toEqual([
      'Listed more than once.',
      expect.stringContaining('Not a valid username'),
      'That username is taken.',
    ])
    const users = await payload.find({ collection: 'users', where: { username: { in: [a, b] } }, overrideAccess: true })
    expect(users.docs.every((u) => u.role === 'participant' && u.mustChangePassword && u.cohort === cohort && u.institution === 'york')).toBe(true)
    const login = await payload.login({ collection: 'users', data: { username: a, password: result.created[0].password } })
    expect(login.user?.id).toBeTruthy()
    expect(await count(sql`SELECT count(*) AS n FROM audit_log WHERE action = 'users.bulk-create' AND details::text LIKE ${'%' + a + '%'}`)).toBe(0)
  })
})
