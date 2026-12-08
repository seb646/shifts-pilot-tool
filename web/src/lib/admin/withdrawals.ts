import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadHandler, PayloadRequest } from 'payload'

import { userIsAdmin, userIsStaff } from '@/access'
import type { WithdrawalMode } from '@/globals/WithdrawalSettings'
import { writeAudit } from '@/hooks/audit'
import { execSql, inTransaction } from '@/lib/db'
import { anonymousId, participantIdFor } from '@/lib/participants'

export type WithdrawalPreview = {
  requestId: number
  status: 'open' | 'completed'
  participantId: string | null
  mode: WithdrawalMode
  /** False when the account was already deleted by hand. */
  accountExists: boolean
  responses: { id: number; status: string }[]
  answers: number
  scores: number
  reports: number
  /** Audit-log entries whose actor label is this account's username (relabelled, not deleted). */
  auditEntries: number
}

export type WithdrawalResult = {
  outcome: 'deleted' | 'anonymized'
  participantId: string | null
  anonymousIds: string[]
  removed: Record<string, number>
}

export class WithdrawalError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

const n = (v: unknown) => Number(v ?? 0)

export async function getWithdrawalMode(payload: Payload, req?: Partial<PayloadRequest>): Promise<WithdrawalMode> {
  const settings = await payload.findGlobal({
    slug: 'withdrawal-settings',
    overrideAccess: true,
    req,
  })
  return settings?.mode === 'anonymize' ? 'anonymize' : 'delete'
}

type RequestRow = { id: number; status: 'open' | 'completed'; user_id: number | null; participant_id: string | null }

async function loadRequest(payload: Payload, id: number, tx?: number | string, lock = false) {
  const rows = await execSql(
    payload,
    lock
      ? sql`SELECT id, status, user_id, participant_id FROM withdrawal_requests WHERE id = ${id} FOR UPDATE`
      : sql`SELECT id, status, user_id, participant_id FROM withdrawal_requests WHERE id = ${id}`,
    tx,
  )
  return (rows.rows[0] as RequestRow | undefined) ?? null
}

async function countFor(payload: Payload, userId: number | null, tx?: number | string) {
  if (userId == null) return { accountExists: false, responses: [], answers: 0, scores: 0, reports: 0, auditEntries: 0 }
  const [user, responses, counts, audit] = await Promise.all([
    execSql(payload, sql`SELECT id, username FROM users WHERE id = ${userId}`, tx),
    execSql(payload, sql`SELECT id, status FROM responses WHERE user_id = ${userId} ORDER BY id`, tx),
    execSql(
      payload,
      sql`SELECT
            (SELECT count(*) FROM answers a JOIN responses r ON r.id = a.response_id WHERE r.user_id = ${userId}) AS answers,
            (SELECT count(*) FROM scores s JOIN responses r ON r.id = s.response_id WHERE r.user_id = ${userId}) AS scores,
            (SELECT count(*) FROM reports p JOIN responses r ON r.id = p.response_id WHERE r.user_id = ${userId}) AS reports`,
      tx,
    ),
    execSql(
      payload,
      sql`SELECT count(*) AS n FROM audit_log WHERE actor_id = ${userId}
          OR actor_label = (SELECT username FROM users WHERE id = ${userId})`,
      tx,
    ),
  ])
  const c = counts.rows[0] ?? {}
  return {
    accountExists: user.rows.length > 0,
    responses: responses.rows.map((r) => ({ id: n(r.id), status: String(r.status) })),
    answers: n(c.answers),
    scores: n(c.scores),
    reports: n(c.reports),
    auditEntries: n(audit.rows[0]?.n),
  }
}

/** What completing a request would remove, shown on the request page before confirming. */
export async function previewWithdrawal(payload: Payload, requestId: number): Promise<WithdrawalPreview | null> {
  const request = await loadRequest(payload, requestId)
  if (!request) return null
  const counts = await countFor(payload, request.user_id)
  return {
    requestId,
    status: request.status,
    participantId: request.participant_id ?? (request.user_id != null ? participantIdFor(request.user_id) : null),
    mode: await getWithdrawalMode(payload),
    ...counts,
  }
}

/**
 * Completes a withdrawal in one transaction:
 *  - delete mode: deletes the account, which removes its response, answers, scores and report
 *    (ON DELETE CASCADE);
 *  - anonymize mode: detaches submitted responses from the account under a new random ID
 *    (keeping cohort and institution), deletes their reports and any unsubmitted response,
 *    then deletes the account.
 * Either way, audit entries that named the account's username are relabelled with the
 * participant ID, the request records the outcome, who completed it and when, and one audit
 * entry records the counts.
 */
export async function completeWithdrawal(
  payload: Payload,
  requestId: number,
  req: PayloadRequest,
  notes?: string,
): Promise<WithdrawalResult> {
  if (!userIsAdmin(req.user as never)) throw new WithdrawalError('Only admins can complete withdrawals.', 403)
  const actorId = (req.user as { id: number }).id

  return inTransaction(payload, async (tx) => {
    const request = await loadRequest(payload, requestId, tx, true)
    if (!request) throw new WithdrawalError('Withdrawal request not found.', 404)
    if (request.status === 'completed') throw new WithdrawalError('This withdrawal has already been completed.', 409)
    if (request.user_id === actorId) throw new WithdrawalError('You can’t complete a withdrawal for your own account.', 400)

    const userId = request.user_id
    const participantId = request.participant_id ?? (userId != null ? participantIdFor(userId) : null)
    const mode = await getWithdrawalMode(payload, { transactionID: tx })
    const counts = await countFor(payload, userId, tx)
    const anonymousIds: string[] = []
    const removed: Record<string, number> = {}

    if (userId != null && counts.accountExists) {
      const role = await execSql(payload, sql`SELECT role FROM users WHERE id = ${userId}`, tx)
      if (role.rows[0]?.role !== 'participant')
        throw new WithdrawalError('Only participant accounts can be withdrawn this way.', 400)

      // Relabel audit entries that carry the username, before the account (and its name) goes.
      await execSql(
        payload,
        sql`UPDATE audit_log SET actor_label = ${participantId}
            WHERE actor_id = ${userId} OR actor_label = (SELECT username FROM users WHERE id = ${userId})`,
        tx,
      )

      if (mode === 'anonymize') {
        const submitted = counts.responses.filter((r) => r.status === 'submitted')
        for (const r of submitted) {
          const id = anonymousId()
          anonymousIds.push(id)
          await execSql(
            payload,
            sql`UPDATE responses
                   SET user_id = NULL, participant_id = ${id}, anonymized_at = now(), last_section_key = NULL,
                       cohort = COALESCE(cohort, (SELECT cohort FROM users WHERE id = ${userId})),
                       institution = COALESCE(institution, (SELECT institution::text FROM users WHERE id = ${userId})::enum_responses_institution),
                       updated_at = now()
                 WHERE id = ${r.id}`,
            tx,
          )
          await execSql(payload, sql`DELETE FROM reports WHERE response_id = ${r.id}`, tx)
        }
        const kept = submitted.map((r) => r.id)
        const keptAnswers = kept.length
          ? n(
              (
                await execSql(
                  payload,
                  sql`SELECT count(*) AS n FROM answers WHERE response_id IN (SELECT jsonb_array_elements_text(${JSON.stringify(kept)}::jsonb)::int)`,
                  tx,
                )
              ).rows[0]?.n,
            )
          : 0
        const keptScores = kept.length
          ? n(
              (
                await execSql(
                  payload,
                  sql`SELECT count(*) AS n FROM scores WHERE response_id IN (SELECT jsonb_array_elements_text(${JSON.stringify(kept)}::jsonb)::int)`,
                  tx,
                )
              ).rows[0]?.n,
            )
          : 0
        removed.anonymizedResponses = kept.length
        removed.anonymizedAnswers = keptAnswers
        removed.anonymizedScores = keptScores
        removed.responses = counts.responses.length - kept.length
        removed.answers = counts.answers - keptAnswers
        removed.scores = counts.scores - keptScores
        removed.reports = counts.reports
      } else {
        removed.responses = counts.responses.length
        removed.answers = counts.answers
        removed.scores = counts.scores
        removed.reports = counts.reports
      }

      // Deleting the account removes whatever is still linked to it (cascade), and its sessions.
      await payload.delete({
        collection: 'users',
        id: userId,
        overrideAccess: true,
        req: { transactionID: tx, context: { skipAudit: true } } as Partial<PayloadRequest>,
      })
      removed.accounts = 1
    } else {
      removed.accounts = 0
    }
    removed.auditEntriesRelabelled = counts.auditEntries

    const outcome = mode === 'anonymize' ? 'anonymized' : 'deleted'
    await execSql(
      payload,
      sql`UPDATE withdrawal_requests
             SET status = 'completed', completed_at = now(), completed_by_id = ${actorId},
                 outcome = ${outcome}, removed = ${JSON.stringify(removed)}::jsonb,
                 participant_id = ${participantId}, user_id = NULL,
                 notes = COALESCE(${notes?.trim() || null}, notes), updated_at = now()
           WHERE id = ${requestId}`,
      tx,
    )
    await writeAudit({ ...req, transactionID: tx } as PayloadRequest, {
      action: 'withdrawal-requests.complete',
      targetCollection: 'withdrawal-requests',
      targetId: String(requestId),
      // Anonymous IDs are deliberately not logged, so the audit log can't re-link them.
      details: { participantId, mode, ...removed },
    })
    return { outcome, participantId, anonymousIds, removed }
  })
}

const idParam = (req: PayloadRequest) => Number(req.routeParams?.id)

export const previewHandler: PayloadHandler = async (req) => {
  if (!userIsStaff(req.user as never)) return Response.json({ message: 'Not allowed.' }, { status: 403 })
  const preview = await previewWithdrawal(req.payload, idParam(req))
  return preview
    ? Response.json(preview)
    : Response.json({ message: 'Withdrawal request not found.' }, { status: 404 })
}

export const completeHandler: PayloadHandler = async (req) => {
  let notes: string | undefined
  try {
    const body = (await req.json?.()) as { notes?: string } | undefined
    notes = typeof body?.notes === 'string' ? body.notes : undefined
  } catch {
    // No body: fine.
  }
  try {
    const result = await completeWithdrawal(req.payload, idParam(req), req, notes)
    return Response.json({ ok: true, ...result, anonymousIds: undefined })
  } catch (err) {
    if (err instanceof WithdrawalError)
      return Response.json({ ok: false, message: err.message }, { status: err.status })
    throw err
  }
}
