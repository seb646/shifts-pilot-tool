import { sql } from '@payloadcms/db-postgres'
import { parse } from 'csv-parse/sync'
import { randomInt } from 'crypto'
import type { Payload, PayloadHandler, PayloadRequest } from 'payload'

import { userIsAdmin } from '@/access'
import { USERNAME_PATTERN } from '@/collections/Users'
import { writeAudit } from '@/hooks/audit'
import { execSql, inTransaction } from '@/lib/db'

// No 0/o, 1/l/i: temporary passwords are read off a screen and typed.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

/** A temporary password like "k7m2-p9xq-4hnt": easy to read out, 14 characters. */
export function temporaryPassword(): string {
  const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
  return `${group()}-${group()}-${group()}`
}

const noAudit = (transactionID: number | string) =>
  ({ transactionID, context: { skipAudit: true } }) as Partial<PayloadRequest>

/**
 * Sets a temporary password, unlocks the account and signs it out everywhere. Participants
 * must choose a new password at their next sign-in; staff accounts aren't forced (the admin
 * panel has its own account page for that).
 */
export async function setTemporaryPassword(payload: Payload, userId: number, req: PayloadRequest) {
  const user = await payload.findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true }).catch(() => null)
  if (!user) return null
  const password = temporaryPassword()
  const forced = user.role === 'participant'
  await inTransaction(payload, async (tx) => {
    await payload.update({
      collection: 'users',
      id: userId,
      data: { password, mustChangePassword: forced },
      overrideAccess: true,
      req: noAudit(tx),
    })
    await execSql(payload, sql`UPDATE users SET login_attempts = 0, lock_until = NULL WHERE id = ${userId}`, tx)
    await execSql(payload, sql`DELETE FROM users_sessions WHERE _parent_id = ${userId}`, tx)
    await writeAudit({ ...req, transactionID: tx } as PayloadRequest, {
      action: 'users.temporary-password',
      targetCollection: 'users',
      targetId: String(userId),
      details: { mustChangePassword: forced },
    })
  })
  return { password, forced, username: user.username }
}

export const temporaryPasswordHandler: PayloadHandler = async (req) => {
  if (!userIsAdmin(req.user as never))
    return Response.json({ ok: false, message: 'Only admins can reset passwords.' }, { status: 403 })
  const id = Number(req.routeParams?.id)
  if (id === (req.user as { id: number }).id)
    return Response.json(
      { ok: false, message: 'To change your own password, use your account page.' },
      { status: 400 },
    )
  const result = await setTemporaryPassword(req.payload, id, req)
  return result
    ? Response.json({ ok: true, ...result })
    : Response.json({ ok: false, message: 'Account not found.' }, { status: 404 })
}

// --- Bulk creation -------------------------------------------------------------------------

export const BULK_LIMIT = 500

export type BulkInput = { text: string; cohort?: string | null; institution?: string | null }
export type BulkSkip = { username: string; reason: string }
export type BulkResult = { created: { username: string; password: string }[]; skipped: BulkSkip[] }

/** Usernames from pasted text or a CSV: the first column of each row, ignoring a "username" header. */
export function parseUsernames(text: string): string[] {
  const rows = parse(text.replace(/^﻿/, ''), {
    relax_column_count: true,
    skip_empty_lines: true,
    trim: true,
    delimiter: [',', ';', '\t'],
  }) as string[][]
  const names = rows.map((r) => (r[0] ?? '').trim()).filter(Boolean)
  if (names[0] && /^user ?names?$/i.test(names[0])) names.shift()
  return names
}

/** Validates usernames against the rules and each other, without touching the database. */
export function checkUsernames(raw: string[]): { valid: string[]; skipped: BulkSkip[] } {
  const valid: string[] = []
  const skipped: BulkSkip[] = []
  const seen = new Set<string>()
  for (const original of raw) {
    const username = original.trim().toLowerCase()
    if (!USERNAME_PATTERN.test(username))
      skipped.push({ username: original, reason: 'Not a valid username (3–32 letters, numbers, dots, hyphens or underscores).' })
    else if (seen.has(username)) skipped.push({ username: original, reason: 'Listed more than once.' })
    else {
      seen.add(username)
      valid.push(username)
    }
  }
  return { valid, skipped }
}

/**
 * Creates participant accounts with temporary passwords, all or nothing. Usernames that are
 * invalid, repeated or already taken are skipped and reported; the rest are created.
 */
export async function bulkCreateParticipants(payload: Payload, input: BulkInput, req: PayloadRequest): Promise<BulkResult> {
  const { valid, skipped } = checkUsernames(parseUsernames(input.text))
  if (valid.length + skipped.length > BULK_LIMIT)
    throw new Error(`Create at most ${BULK_LIMIT} accounts at a time.`)
  const taken = valid.length
    ? new Set(
        (
          await execSql(
            payload,
            sql`SELECT username FROM users WHERE username IN (SELECT jsonb_array_elements_text(${JSON.stringify(valid)}::jsonb))`,
          )
        ).rows.map((r) => String(r.username)),
      )
    : new Set<string>()
  const toCreate = valid.filter((u) => !taken.has(u))
  for (const u of valid) if (taken.has(u)) skipped.push({ username: u, reason: 'That username is taken.' })

  const cohort = input.cohort?.trim() || null
  const institution = input.institution === 'uoft' || input.institution === 'york' ? input.institution : null
  const created: BulkResult['created'] = []
  if (!toCreate.length) return { created, skipped }

  await inTransaction(payload, async (tx) => {
    const ids: number[] = []
    for (const username of toCreate) {
      const password = temporaryPassword()
      const user = await payload.create({
        collection: 'users',
        data: {
          username,
          password,
          role: 'participant',
          status: 'active',
          cohort,
          institution,
          mustChangePassword: true,
        },
        overrideAccess: true,
        req: noAudit(tx),
      })
      ids.push(user.id)
      created.push({ username, password })
    }
    await writeAudit({ ...req, transactionID: tx } as PayloadRequest, {
      action: 'users.bulk-create',
      targetCollection: 'users',
      targetId: ids.join(','),
      details: { created: ids.length, skipped: skipped.length, cohort, institution },
    })
  })
  return { created, skipped }
}

export const bulkCreateHandler: PayloadHandler = async (req) => {
  if (!userIsAdmin(req.user as never))
    return Response.json({ ok: false, message: 'Only admins can create accounts.' }, { status: 403 })
  const body = ((await req.json?.().catch(() => null)) ?? {}) as Partial<BulkInput>
  if (typeof body.text !== 'string' || !body.text.trim())
    return Response.json({ ok: false, message: 'Add at least one username.' }, { status: 400 })
  try {
    const result = await bulkCreateParticipants(req.payload, body as BulkInput, req)
    return Response.json({ ok: true, ...result })
  } catch (err) {
    return Response.json({ ok: false, message: (err as Error).message }, { status: 400 })
  }
}
