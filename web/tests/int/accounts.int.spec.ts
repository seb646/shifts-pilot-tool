import config from '@/payload.config'
import { CODE_MESSAGES, requestWithdrawal, signupParticipant } from '@/lib/accounts'
import type { SignupCode, User } from '@/payload-types'
import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const run = Math.random().toString(36).slice(2, 8)
let n = 0
const uniq = (prefix: string) => `${prefix}${run}${++n}`.toLowerCase()
const password = 'correct-horse-battery'

async function makeCode(data: Partial<Omit<SignupCode, 'id'>> = {}) {
  return payload.create({
    collection: 'signup-codes',
    data: { code: uniq('CODE-').toUpperCase(), cohort: 'test-cohort', ...data } as Omit<
      SignupCode,
      'id' | 'createdAt' | 'updatedAt'
    >,
    overrideAccess: true,
  })
}

const signup = (code: string, username = uniq('p-')) =>
  signupParticipant(payload, { code, username, password, confirmPassword: password })

async function makeUser(role: User['role']) {
  return payload.create({
    collection: 'users',
    data: { username: uniq(`${role}-`), password, role, status: 'active' },
    overrideAccess: true,
  })
}

beforeAll(async () => {
  payload = await getPayload({ config: await config })
})

describe('signup codes', () => {
  it('allows exactly maxUses signups, then refuses with a clear message', async () => {
    const code = await makeCode({ maxUses: 2 })
    expect((await signup(code.code)).ok).toBe(true)
    expect((await signup(code.code)).ok).toBe(true)
    const third = await signup(code.code)
    expect(third).toEqual({ ok: false, errors: { code: CODE_MESSAGES.full } })
    const after = await payload.findByID({
      collection: 'signup-codes',
      id: code.id,
      overrideAccess: true,
    })
    expect(after.useCount).toBe(2)
  })

  it('never exceeds maxUses under concurrent signups', async () => {
    const code = await makeCode({ maxUses: 3 })
    const results = await Promise.all(Array.from({ length: 8 }, () => signup(code.code)))
    expect(results.filter((r) => r.ok)).toHaveLength(3)
    const after = await payload.findByID({
      collection: 'signup-codes',
      id: code.id,
      overrideAccess: true,
    })
    expect(after.useCount).toBe(3)
  })

  it('refuses expired, inactive and unknown codes', async () => {
    const expired = await makeCode({ expiresAt: new Date(Date.now() - 60_000).toISOString() })
    const inactive = await makeCode({ active: false })
    expect(await signup(expired.code)).toMatchObject({ errors: { code: CODE_MESSAGES.expired } })
    expect(await signup(inactive.code)).toMatchObject({ errors: { code: CODE_MESSAGES.inactive } })
    expect(await signup('NO-SUCH-CODE')).toMatchObject({ errors: { code: CODE_MESSAGES.invalid } })
  })

  it('matches codes case-insensitively and copies the cohort onto the user', async () => {
    const code = await makeCode({ cohort: 'eeb-jan' })
    const result = await signup(`  ${code.code.toLowerCase()} `)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.user.role).toBe('participant')
    expect(result.user.cohort).toBe('eeb-jan')
  })

  it('rolls back the code use when the username is taken', async () => {
    const code = await makeCode({ maxUses: 5 })
    const username = uniq('dup-')
    expect((await signup(code.code, username)).ok).toBe(true)
    expect(await signup(code.code, username.toUpperCase())).toMatchObject({
      ok: false,
      errors: { username: expect.stringMatching(/taken/) },
    })
    const after = await payload.findByID({
      collection: 'signup-codes',
      id: code.id,
      overrideAccess: true,
    })
    expect(after.useCount).toBe(1)
  })

  it('validates username and password before touching the code', async () => {
    const code = await makeCode({ maxUses: 1 })
    const bad = await signupParticipant(payload, {
      code: code.code,
      username: 'x',
      password: 'short',
      confirmPassword: 'different',
    })
    expect(bad.ok).toBe(false)
    if (bad.ok) return
    expect(Object.keys(bad.errors).sort()).toEqual(['confirmPassword', 'password', 'username'])
    expect((await signup(code.code)).ok).toBe(true)
  })
})

describe('access control', () => {
  it('lets a participant read only their own user record', async () => {
    const me = await makeUser('participant')
    const other = await makeUser('participant')
    const found = await payload.find({
      collection: 'users',
      user: me,
      overrideAccess: false,
      limit: 100,
    })
    expect(found.docs.map((d) => d.id)).toEqual([me.id])
    await expect(
      payload.findByID({ collection: 'users', id: other.id, user: me, overrideAccess: false }),
    ).rejects.toThrow()
  })

  it('hides staff-only fields and blocks participants from changing their role or status', async () => {
    const me = await makeUser('participant')
    const self = await payload.findByID({
      collection: 'users',
      id: me.id,
      user: me,
      overrideAccess: false,
    })
    expect(self.cohort).toBeUndefined()
    await payload.update({
      collection: 'users',
      id: me.id,
      data: { role: 'admin', status: 'withdrawn' },
      user: me,
      overrideAccess: false,
    })
    const after = await payload.findByID({ collection: 'users', id: me.id, overrideAccess: true })
    expect(after.role).toBe('participant')
    expect(after.status).toBe('active')
  })

  it('blocks participants from signup codes, withdrawal requests and the audit log', async () => {
    const me = await makeUser('participant')
    for (const collection of ['signup-codes', 'withdrawal-requests', 'audit-log'] as const) {
      await expect(payload.find({ collection, user: me, overrideAccess: false })).rejects.toThrow()
    }
  })

  it('lets a researcher read but not edit or delete users or codes', async () => {
    const researcher = await makeUser('researcher')
    const target = await makeUser('participant')
    const code = await makeCode()
    const users = await payload.find({
      collection: 'users',
      user: researcher,
      overrideAccess: false,
    })
    expect(users.totalDocs).toBeGreaterThan(1)
    await expect(
      payload.update({
        collection: 'users',
        id: target.id,
        data: { cohort: 'x' },
        user: researcher,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({
        collection: 'users',
        id: target.id,
        user: researcher,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'signup-codes',
        id: code.id,
        data: { active: false },
        user: researcher,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.find({ collection: 'audit-log', user: researcher, overrideAccess: false }),
    ).rejects.toThrow()
  })

  it('does not let an admin set useCount directly', async () => {
    const admin = await makeUser('admin')
    const code = await payload.create({
      collection: 'signup-codes',
      data: { code: uniq('ADM-').toUpperCase(), useCount: 99 },
      user: admin,
      overrideAccess: false,
    })
    expect(code.useCount).toBe(0)
  })
})

describe('withdrawal and audit log', () => {
  it('files one open request, marks the account and records it in the audit log', async () => {
    const me = await makeUser('participant')
    const first = await requestWithdrawal(payload, me.id)
    const second = await requestWithdrawal(payload, me.id)
    expect(second.id).toBe(first.id)

    const user = await payload.findByID({ collection: 'users', id: me.id, overrideAccess: true })
    expect(user.status).toBe('withdrawal_requested')

    const audit = await payload.find({
      collection: 'audit-log',
      where: { targetId: { in: [String(first.id), String(me.id)] } },
      overrideAccess: true,
    })
    const actions = audit.docs.map((d) => d.action)
    expect(actions).toContain('withdrawal-requests.create')
    expect(actions).toContain('users.update')
    const update = audit.docs.find((d) => d.action === 'users.update')
    expect(update?.details).toEqual({ fields: ['status'] })
  })

  it('records the acting admin and never logs password changes as field values', async () => {
    const admin = await makeUser('admin')
    const target = await makeUser('participant')
    await payload.update({
      collection: 'users',
      id: target.id,
      data: { password: 'a-brand-new-password', cohort: 'moved' },
      user: admin,
      overrideAccess: false,
    })
    const audit = await payload.find({
      collection: 'audit-log',
      where: {
        and: [{ targetId: { equals: String(target.id) } }, { action: { equals: 'users.update' } }],
      },
      overrideAccess: true,
    })
    const entry = audit.docs[0]!
    expect(entry.actorLabel).toBe(admin.username)
    expect(JSON.stringify(entry.details)).not.toContain('a-brand-new-password')
  })
})
