import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'

import { writeAudit } from '@/hooks/audit'
import { execSql, inTransaction } from '@/lib/db'
import { queueReport } from '@/lib/feedback/store'
import { computeAndStoreScores, getScoringSettings } from '@/lib/scoring/store'
import type { Response as ResponseDoc, User } from '@/payload-types'
import {
  computeVisibility,
  isValidValue,
  locateAnswerKey,
  unansweredFor,
  type Unanswered,
} from './tree'
import type { AnswerMap, AnswerValue, SurveyTree } from './types'
import { getPublishedVersionId, loadSurveyTree } from './versions'

/** Participant-driven writes aren't admin actions, so they skip the audit log. */
const participantReq = (transactionID?: number | string): Partial<PayloadRequest> => ({
  transactionID,
  context: { skipAudit: true },
})

const versionIdOf = (r: ResponseDoc) =>
  typeof r.surveyVersion === 'object' ? r.surveyVersion.id : r.surveyVersion

export async function getResponseForUser(
  payload: Payload,
  userId: number,
): Promise<ResponseDoc | null> {
  const found = await payload.find({
    collection: 'responses',
    where: { user: { equals: userId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return found.docs[0] ?? null
}

/** The participant's response, creating one on the published version if needed. */
export async function startResponse(payload: Payload, user: User): Promise<ResponseDoc | null> {
  const existing = await getResponseForUser(payload, user.id)
  if (existing) return existing
  const versionId = await getPublishedVersionId(payload)
  if (versionId == null) return null
  try {
    return await payload.create({
      collection: 'responses',
      data: {
        user: user.id,
        surveyVersion: versionId,
        status: 'in_progress',
        startedAt: new Date().toISOString(),
      },
      overrideAccess: true,
      req: participantReq(),
    })
  } catch (err) {
    // Two tabs starting at once: the unique index on user keeps one; use it.
    const again = await getResponseForUser(payload, user.id)
    if (again) return again
    throw err
  }
}

export async function loadAnswers(payload: Payload, responseId: number): Promise<AnswerMap> {
  const rows = await execSql(
    payload,
    sql`SELECT answer_key, value FROM answers WHERE response_id = ${responseId}`,
  )
  return Object.fromEntries(rows.rows.map((r) => [r.answer_key as string, r.value as AnswerValue]))
}

/** Everything a survey page needs, or a reason the participant can't continue. */
export async function loadParticipantSurvey(payload: Payload, user: User) {
  const response = await getResponseForUser(payload, user.id)
  if (!response) return { response: null, tree: null, answers: {} as AnswerMap }
  const [tree, answers] = await Promise.all([
    loadSurveyTree(payload, versionIdOf(response)),
    loadAnswers(payload, response.id),
  ])
  return { response, tree, answers }
}

export type AnswerChange = { answerKey: string; value: AnswerValue | null }
export type SaveResult = { ok: true; savedAt: string } | { ok: false; error: string }

const MAX_CHANGES = 200

/**
 * Autosave. Upserts or clears answers on the participant's in-progress response. Answers to
 * questions that are currently hidden are kept (they're dropped on submit).
 */
export async function saveAnswers(
  payload: Payload,
  user: User,
  changes: AnswerChange[],
): Promise<SaveResult> {
  if (user.status !== 'active')
    return { ok: false, error: 'This account can no longer take the survey.' }
  if (!Array.isArray(changes) || changes.length > MAX_CHANGES)
    return { ok: false, error: 'Invalid request.' }

  const response = await getResponseForUser(payload, user.id)
  if (!response) return { ok: false, error: 'Start the survey first.' }
  if (response.status !== 'in_progress')
    return { ok: false, error: 'Your answers have already been submitted.' }

  const tree = await loadSurveyTree(payload, versionIdOf(response))
  const writes: {
    answerKey: string
    questionId: number
    questionKey: string
    itemKey: string | null
    value: AnswerValue | null
  }[] = []
  for (const change of changes) {
    const found =
      typeof change?.answerKey === 'string' ? locateAnswerKey(tree, change.answerKey) : null
    if (!found?.question.id)
      return { ok: false, error: `Unknown question ${String(change?.answerKey)}.` }
    if (change.value !== null && !isValidValue(found.question, change.value))
      return { ok: false, error: `That isn’t a valid answer to ${found.question.key}.` }
    writes.push({
      answerKey: change.answerKey,
      questionId: found.question.id,
      questionKey: found.question.key,
      itemKey: found.item?.key ?? null,
      value: change.value,
    })
  }

  await inTransaction(payload, async (tx) => {
    for (const w of writes) {
      if (w.value === null || (Array.isArray(w.value) && w.value.length === 0)) {
        await execSql(
          payload,
          sql`DELETE FROM answers WHERE response_id = ${response.id} AND answer_key = ${w.answerKey}`,
          tx,
        )
      } else {
        await execSql(
          payload,
          sql`INSERT INTO answers (response_id, question_id, answer_key, question_key, item_key, value, updated_at, created_at)
              VALUES (${response.id}, ${w.questionId}, ${w.answerKey}, ${w.questionKey}, ${w.itemKey}, ${JSON.stringify(w.value)}::jsonb, now(), now())
              ON CONFLICT (response_id, answer_key)
              DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
          tx,
        )
      }
    }
    // Only touch the response while it's still in progress (guards a racing submit).
    const still = await execSql(
      payload,
      sql`UPDATE responses SET updated_at = now() WHERE id = ${response.id} AND status = 'in_progress' RETURNING id`,
      tx,
    )
    if (!still.rows.length) throw new SubmittedError()
  }).catch((err) => {
    if (err instanceof SubmittedError) return
    throw err
  })
  return { ok: true, savedAt: new Date().toISOString() }
}

class SubmittedError extends Error {}

/** Remembers the section the participant is on, so signing back in resumes there. */
export async function markSection(payload: Payload, user: User, sectionKey: string) {
  if (typeof sectionKey !== 'string' || sectionKey.length > 64) return
  await execSql(
    payload,
    sql`UPDATE responses SET last_section_key = ${sectionKey}
        WHERE user_id = ${user.id} AND status = 'in_progress'`,
  )
}

export type SubmitResult = { ok: true } | { ok: false; error?: string; missing?: Unanswered[] }

/**
 * Validates that every visible question is answered, removes answers to hidden questions,
 * locks the response, writes its scores and records the institution from I.1 on the account.
 */
export async function submitResponse(payload: Payload, user: User): Promise<SubmitResult> {
  if (user.status !== 'active')
    return { ok: false, error: 'This account can no longer take the survey.' }
  const response = await getResponseForUser(payload, user.id)
  if (!response) return { ok: false, error: 'Start the survey first.' }
  if (response.status === 'submitted') return { ok: true }

  const tree = await loadSurveyTree(payload, versionIdOf(response))
  const answers = await loadAnswers(payload, response.id)
  const missing = unansweredFor(tree, answers)
  if (missing.length) return { ok: false, missing }

  const visible = computeVisibility(tree, answers)
  const keep = Object.keys(visible.visibleAnswers)
  const institution = institutionFrom(tree, visible.visibleAnswers)
  const settings = await getScoringSettings(payload)

  await inTransaction(payload, async (tx) => {
    const locked = await execSql(
      payload,
      sql`UPDATE responses SET status = 'submitted', submitted_at = now(), updated_at = now(),
                 institution = ${institution}
          WHERE id = ${response.id} AND status = 'in_progress' RETURNING id`,
      tx,
    )
    if (!locked.rows.length) return // already submitted in another tab
    // Hidden answers are kept while in progress but never stored with a submission.
    await execSql(
      payload,
      sql`DELETE FROM answers WHERE response_id = ${response.id}
          AND answer_key NOT IN (SELECT jsonb_array_elements_text(${JSON.stringify(keep)}::jsonb))`,
      tx,
    )
    // Scores are written with the submission, so results never exist without them.
    await computeAndStoreScores(payload, response, {
      transactionID: tx,
      tree,
      answers: visible.visibleAnswers,
      settings,
    })
    // The AI feedback report is queued with it; the job starts after this commits.
    await queueReport(payload, response.id, { transactionID: tx })
    if (institution) {
      await payload.update({
        collection: 'users',
        id: user.id,
        data: { institution },
        overrideAccess: true,
        req: participantReq(tx),
      })
    }
  })
  return { ok: true }
}

const INSTITUTIONS = ['uoft', 'york'] as const
function institutionFrom(tree: SurveyTree, answers: AnswerMap): 'uoft' | 'york' | null {
  const first = tree.sections[0]?.questions.find((q) => q.key === 'I.1')
  const value = first ? answers[first.key] : undefined
  return typeof value === 'string' && (INSTITUTIONS as readonly string[]).includes(value)
    ? (value as 'uoft' | 'york')
    : null
}

export async function deleteAnswersFor(
  payload: Payload,
  responseId: number,
  req?: Partial<PayloadRequest>,
) {
  const tx = req?.transactionID instanceof Promise ? await req.transactionID : req?.transactionID
  await execSql(payload, sql`DELETE FROM answers WHERE response_id = ${responseId}`, tx)
}

/**
 * Admin action: removes a participant's response and answers so they can start afresh on the
 * current published version. Recorded in the audit log.
 */
export async function resetResponse(
  payload: Payload,
  responseId: number,
  req: PayloadRequest,
): Promise<boolean> {
  const found = await payload.find({
    collection: 'responses',
    where: { id: { equals: responseId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const response = found.docs[0]
  if (!response) return false
  await inTransaction(payload, async (tx) => {
    const treq = {
      transactionID: tx,
      user: req.user,
      context: { skipAudit: true },
    } as Partial<PayloadRequest>
    await deleteAnswersFor(payload, responseId, treq)
    await payload.delete({
      collection: 'responses',
      id: responseId,
      overrideAccess: true,
      req: treq,
    })
    await writeAudit({ ...treq, payload } as PayloadRequest, {
      action: 'responses.reset',
      targetCollection: 'responses',
      targetId: String(responseId),
      details: {
        user: response.user && typeof response.user === 'object' ? response.user.id : response.user,
        previousStatus: response.status,
      },
    })
  })
  return true
}
