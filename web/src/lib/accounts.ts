import { randomInt } from 'node:crypto'

import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'

import { USERNAME_PATTERN } from '@/collections/Users'
import { normalizeCode } from '@/collections/SignupCodes'
import type { User } from '@/payload-types'

export const MIN_PASSWORD_LENGTH = 10

export type SignupInput = {
  code: string
  username: string
  password: string
  confirmPassword: string
}

export type FieldErrors = Partial<Record<keyof SignupInput | 'form' | 'consent', string>>

export type SignupResult =
  { ok: true; user: User; username: string } | { ok: false; errors: FieldErrors }

/** Plain-language messages; never reveal whether a code exists beyond what helps a participant. */
export const CODE_MESSAGES = {
  invalid: 'That signup code wasn’t recognized. Check it against the code on screen.',
  inactive: 'That signup code is no longer active. Ask the research team for a current code.',
  expired: 'That signup code has expired. Ask the research team for a current code.',
  full: 'That signup code has reached its limit. Ask the research team for a new code.',
} as const

export function validateSignupInput(input: SignupInput): FieldErrors {
  const errors: FieldErrors = {}
  const username = input.username.trim().toLowerCase()
  if (!input.code.trim()) errors.code = 'Enter the signup code shown by the research team.'
  if (!username) errors.username = 'Choose a username.'
  else if (!USERNAME_PATTERN.test(username))
    errors.username =
      'Use 3–32 characters: letters, numbers, dots, hyphens or underscores, starting with a letter or number.'
  if (input.password.length < MIN_PASSWORD_LENGTH)
    errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`
  if (input.password !== input.confirmPassword)
    errors.confirmPassword = 'The two passwords don’t match.'
  return errors
}

/**
 * An anonymous username to offer on the signup form, like "shifts-2137", that isn't taken yet.
 * It's only a suggestion: signup checks again, so a name claimed in the meantime is refused
 * there with the usual "taken" message.
 */
export async function suggestUsername(payload: Payload): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    // Four digits normally; five if the four-digit names are getting crowded.
    const digits = attempt < 10 ? randomInt(1000, 10000) : randomInt(10000, 100000)
    const username = `shifts-${digits}`
    const { totalDocs } = await payload.count({
      collection: 'users',
      where: { username: { equals: username } },
      overrideAccess: true,
    })
    if (totalDocs === 0) return username
  }
  return `shifts-${randomInt(100000, 1000000)}`
}

type CodeRow = { id: number; cohort: string | null }

/** The drizzle transaction bound to a Payload transaction ID. */
const txFor = (payload: Payload, transactionID: number | string) => {
  const sessions = (payload.db as unknown as { sessions: Record<string, { db: unknown }> }).sessions
  return sessions[String(transactionID)]!.db as {
    execute: (query: ReturnType<typeof sql>) => Promise<{ rows: Record<string, unknown>[] }>
  }
}

/**
 * Creates a participant account from a signup code, all in one database transaction:
 * the code is claimed with a single conditional UPDATE (so concurrent signups can never
 * exceed maxUses), then the user is created. Any failure rolls both back.
 */
export async function signupParticipant(
  payload: Payload,
  input: SignupInput,
): Promise<SignupResult> {
  const errors = validateSignupInput(input)
  if (Object.keys(errors).length) return { ok: false, errors }

  const code = normalizeCode(input.code)
  const username = input.username.trim().toLowerCase()

  const transactionID = await payload.db.beginTransaction()
  if (transactionID == null) throw new Error('Database transactions are unavailable.')
  const req = { transactionID, context: { auditActor: 'signup' } } as Partial<PayloadRequest>

  try {
    const tx = txFor(payload, transactionID)
    const claimed = await tx.execute(sql`
      UPDATE signup_codes
         SET use_count = use_count + 1, updated_at = now()
       WHERE code = ${code}
         AND active IS TRUE
         AND (expires_at IS NULL OR expires_at > now())
         AND (max_uses IS NULL OR use_count < max_uses)
      RETURNING id, cohort`)
    const row = claimed.rows[0] as CodeRow | undefined

    if (!row) {
      await payload.db.rollbackTransaction(transactionID)
      return { ok: false, errors: { code: await whyCodeRefused(payload, code) } }
    }

    const existing = await payload.count({
      collection: 'users',
      where: { username: { equals: username } },
      overrideAccess: true,
      req,
    })
    if (existing.totalDocs > 0) {
      await payload.db.rollbackTransaction(transactionID)
      return { ok: false, errors: { username: 'That username is taken. Try another.' } }
    }

    const user = await payload.create({
      collection: 'users',
      data: {
        username,
        password: input.password,
        role: 'participant',
        status: 'active',
        signupCode: row.id,
        cohort: row.cohort,
      },
      overrideAccess: true,
      req,
    })

    await payload.db.commitTransaction(transactionID)
    return { ok: true, user, username }
  } catch (err) {
    await payload.db.rollbackTransaction(transactionID)
    throw err
  }
}

async function whyCodeRefused(payload: Payload, code: string): Promise<string> {
  const found = await payload.find({
    collection: 'signup-codes',
    where: { code: { equals: code } },
    limit: 1,
    overrideAccess: true,
  })
  const doc = found.docs[0]
  if (!doc) return CODE_MESSAGES.invalid
  if (!doc.active) return CODE_MESSAGES.inactive
  if (doc.expiresAt && new Date(doc.expiresAt) <= new Date()) return CODE_MESSAGES.expired
  return CODE_MESSAGES.full
}

/**
 * Files a data-removal request for a participant and marks the account so the survey locks.
 * Idempotent: a second call returns the existing open request.
 */
export async function requestWithdrawal(payload: Payload, userId: number) {
  const open = await payload.find({
    collection: 'withdrawal-requests',
    where: { and: [{ user: { equals: userId } }, { status: { equals: 'open' } }] },
    limit: 1,
    overrideAccess: true,
  })
  if (open.docs[0]) return open.docs[0]

  const transactionID = await payload.db.beginTransaction()
  const req = {
    transactionID: transactionID ?? undefined,
    context: { auditActor: 'participant' },
  } as Partial<PayloadRequest>
  try {
    const request = await payload.create({
      collection: 'withdrawal-requests',
      data: { user: userId, requestedAt: new Date().toISOString(), status: 'open' },
      overrideAccess: true,
      req,
    })
    await payload.update({
      collection: 'users',
      id: userId,
      data: { status: 'withdrawal_requested' },
      overrideAccess: true,
      req,
    })
    if (transactionID != null) await payload.db.commitTransaction(transactionID)
    return request
  } catch (err) {
    if (transactionID != null) await payload.db.rollbackTransaction(transactionID)
    throw err
  }
}

/** Participants whose account is withdrawing or withdrawn can't open the survey. */
export const surveyLockedFor = (user: Pick<User, 'status'>) => user.status !== 'active'
