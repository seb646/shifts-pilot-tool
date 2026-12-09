import { surveyLockedFor } from '@/lib/accounts'
import { LIMITS, rateLimiter } from '@/lib/rateLimit'
import { pdfResponse, renderAnswersPdf, reportFilename } from '@/lib/report/pdf'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { loadParticipantSurvey } from '@/lib/survey/responses'

const text = (body: string, status: number) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })

/**
 * The participant's submitted answers as a PDF, built for this request and sent as a download.
 * Nothing is stored. Route handlers don't run the participant layout's checks, so they're
 * repeated here.
 */
export async function GET() {
  const user = await getCurrentUser()
  if (!user) return text('Sign in to download your answers.', 401)
  if (user.role !== 'participant' || user.mustChangePassword || surveyLockedFor(user)) {
    return text('Your answers aren’t available to download.', 403)
  }
  if (!rateLimiter.hit(`report:user:${user.id}`, LIMITS.reportPerUser).allowed) {
    return text('Too many downloads in a short time. Try again in a few minutes.', 429)
  }

  const payload = await getPayloadClient()
  const { response, tree, answers } = await loadParticipantSurvey(payload, user)
  // Before submitting, answers are still editable, as on the page.
  if (!response || !tree || response.status !== 'submitted') {
    return text('There are no submitted answers to download yet.', 404)
  }

  try {
    const pdf = await renderAnswersPdf({
      tree,
      answers,
      submittedAt: response.submittedAt ?? null,
      username: user.username,
    })
    return pdfResponse(pdf, reportFilename(undefined, 'answers'))
  } catch (err) {
    payload.logger.error({ err, responseId: response.id }, 'Answers PDF failed')
    return text('We couldn’t create your PDF just now. Please try again.', 500)
  }
}
