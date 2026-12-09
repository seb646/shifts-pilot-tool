import { userIsStaff } from '@/access'
import { participantIdFor } from '@/lib/participants'
import { pdfResponse, renderAnswersPdf, reportFilename } from '@/lib/report/pdf'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { loadAnswers } from '@/lib/survey/responses'
import { loadSurveyTree } from '@/lib/survey/versions'
import type { Response as ResponseDoc } from '@/payload-types'

const text = (body: string, status: number) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })

const idOf = (v: unknown) =>
  v && typeof v === 'object' ? (v as { id: number }).id : (v as number | null | undefined)

/**
 * The research team's PDF of a participant's answers (staff only), identified by participant
 * ID. Like the staff answers page, it also works for a response still in progress. Route
 * handlers don't run the staff layout's checks, so they're repeated here.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return text('Sign in to download answers.', 401)
  if (!userIsStaff({ ...user, collection: 'users' }) || user.mustChangePassword) {
    return text('Not allowed.', 403)
  }

  const { id } = await params
  if (!/^\d+$/.test(id)) return text('Not found.', 404)
  const payload = await getPayloadClient()
  const response = (await payload
    .findByID({ collection: 'responses', id: Number(id), depth: 0, overrideAccess: true })
    .catch(() => null)) as ResponseDoc | null
  if (!response) return text('Not found.', 404)

  const userId = idOf(response.user)
  const participantId =
    response.participantId ?? (userId != null ? participantIdFor(userId) : `#${response.id}`)

  try {
    const [tree, answers] = await Promise.all([
      loadSurveyTree(payload, idOf(response.surveyVersion)!),
      loadAnswers(payload, response.id),
    ])
    const pdf = await renderAnswersPdf({
      tree,
      answers,
      submittedAt: response.status === 'submitted' ? (response.submittedAt ?? null) : null,
      participantId,
    })
    return pdfResponse(pdf, reportFilename(participantId, 'answers'))
  } catch (err) {
    payload.logger.error({ err, responseId: response.id }, 'Answers PDF failed')
    return text('The PDF couldn’t be created just now. Please try again.', 500)
  }
}
