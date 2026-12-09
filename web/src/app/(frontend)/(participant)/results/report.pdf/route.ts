import { surveyLockedFor } from '@/lib/accounts'
import { loadFeedback } from '@/lib/feedback/view'
import { LIMITS, rateLimiter } from '@/lib/rateLimit'
import { pdfResponse, renderResultsPdf, reportFilename } from '@/lib/report/pdf'
import { loadAreaPercents } from '@/lib/results/percents'
import { loadResultsView } from '@/lib/results/view'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { getResponseForUser } from '@/lib/survey/responses'

const text = (body: string, status: number) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })

/**
 * The participant's results as a PDF, built for this request and sent as a download. Nothing
 * is stored. Route handlers don't run the participant layout's checks, so they're repeated here.
 */
export async function GET() {
  const user = await getCurrentUser()
  if (!user) return text('Sign in to download your results.', 401)
  if (user.role !== 'participant' || user.mustChangePassword || surveyLockedFor(user)) {
    return text('Your results aren’t available to download.', 403)
  }
  if (!rateLimiter.hit(`report:user:${user.id}`, LIMITS.reportPerUser).allowed) {
    return text('Too many downloads in a short time. Try again in a few minutes.', 429)
  }

  const payload = await getPayloadClient()
  const response = await getResponseForUser(payload, user.id)
  if (!response || response.status !== 'submitted')
    return text('There are no results to download yet.', 404)

  try {
    const [view, feedback] = await Promise.all([
      loadResultsView(payload, user, response),
      loadFeedback(payload, response.id),
    ])
    const percents = await loadAreaPercents(payload, response.id)
    const pdf = await renderResultsPdf({ view, feedback, percents, username: user.username })
    return pdfResponse(pdf, reportFilename())
  } catch (err) {
    payload.logger.error({ err, responseId: response.id }, 'Results PDF failed')
    return text('We couldn’t create your PDF just now. Please try again.', 500)
  }
}
