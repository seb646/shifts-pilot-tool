'use server'

import { after } from 'next/server'
import { redirect } from 'next/navigation'

import { surveyLockedFor } from '@/lib/accounts'
import { runQueuedReports } from '@/lib/feedback/store'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { questionAnchor, sectionHref } from '@/lib/survey/navigation'
import {
  type AnswerChange,
  markSection,
  type SaveResult,
  saveAnswers,
  startResponse,
  submitResponse,
} from '@/lib/survey/responses'

async function participant() {
  const user = await getCurrentUser()
  if (!user || user.role !== 'participant') redirect('/login')
  return user
}

export async function startSurveyAction() {
  const user = await participant()
  if (surveyLockedFor(user)) redirect('/survey')
  const payload = await getPayloadClient()
  await startResponse(payload, user)
  redirect('/survey?go=1')
}

/** Autosave, called from the survey page with the answers changed since the last save. */
export async function saveAnswersAction(changes: AnswerChange[]): Promise<SaveResult> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'participant')
    return { ok: false, error: 'Your session has ended. Sign in again to continue.' }
  const payload = await getPayloadClient()
  return saveAnswers(payload, user, changes)
}

export async function markSectionAction(sectionKey: string) {
  const user = await getCurrentUser()
  if (!user || user.role !== 'participant') return
  await markSection(await getPayloadClient(), user, sectionKey)
}

export type SubmitState = {
  error?: string
  missing?: { href: string; text: string }[]
}

export async function submitSurveyAction(_prev: SubmitState, form: FormData): Promise<SubmitState> {
  const user = await participant()
  if (form.get('confirm') !== 'yes')
    return { error: 'Tick the box to confirm you’re ready to submit.' }
  const payload = await getPayloadClient()
  const result = await submitResponse(payload, user)
  if (result.ok) {
    // Start the feedback report now rather than at the next job tick (every 5 seconds).
    after(() => runQueuedReports(payload).catch((err) => payload.logger.error({ msg: 'Report run failed', err })))
    redirect('/results?submitted=1')
  }
  return {
    error: result.error,
    missing: result.missing?.map((m) => ({
      href: `${sectionHref(m.sectionKey)}#${questionAnchor(m.questionKey)}`,
      text: m.text,
    })),
  }
}
