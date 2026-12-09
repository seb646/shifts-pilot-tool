import { userIsStaff } from '@/access'
import { loadFeedback } from '@/lib/feedback/view'
import { participantIdFor } from '@/lib/participants'
import { pdfResponse, renderResultsPdf, reportFilename } from '@/lib/report/pdf'
import { loadAreaPercents } from '@/lib/results/percents'
import { loadResultsView } from '@/lib/results/view'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import type { Response as ResponseDoc, User } from '@/payload-types'

const text = (body: string, status: number) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })

const idOf = (v: unknown) =>
  v && typeof v === 'object' ? (v as { id: number }).id : (v as number | null | undefined)

/**
 * The research team's PDF of a participant's results (staff only), identified by participant
 * ID. Same content as the participant's own copy. Route handlers don't run the staff layout's
 * checks, so they're repeated here.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return text('Sign in to download results.', 401)
  if (!userIsStaff({ ...user, collection: 'users' }) || user.mustChangePassword)
    return text('Not allowed.', 403)

  const { id } = await params
  if (!/^\d+$/.test(id)) return text('Not found.', 404)
  const payload = await getPayloadClient()
  const response = (await payload
    .findByID({ collection: 'responses', id: Number(id), depth: 0, overrideAccess: true })
    .catch(() => null)) as ResponseDoc | null
  if (!response || response.status !== 'submitted')
    return text('This response has no results yet.', 404)

  const userId = idOf(response.user)
  const participantId =
    response.participantId ?? (userId != null ? participantIdFor(userId) : `#${response.id}`)

  try {
    // The participant's institution picks the local resources, as on their own page.
    const owner = (
      userId != null
        ? await payload
            .findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true })
            .catch(() => null)
        : null
    ) as User | null
    const [view, feedback] = await Promise.all([
      loadResultsView(
        payload,
        { institution: owner?.institution ?? response.institution ?? null },
        response,
      ),
      loadFeedback(payload, response.id),
    ])
    const percents = await loadAreaPercents(payload, response.id)
    const pdf = await renderResultsPdf({ view, feedback, percents, participantId })
    return pdfResponse(pdf, reportFilename(participantId))
  } catch (err) {
    payload.logger.error({ err, responseId: response.id }, 'Results PDF failed')
    return text('The PDF couldn’t be created just now. Please try again.', 500)
  }
}
