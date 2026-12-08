import { reportState, getReportFor } from '@/lib/feedback/store'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { getResponseForUser } from '@/lib/survey/responses'

/** Polled by the results page while feedback is being prepared. Returns only a state word. */
export async function GET() {
  const user = await getCurrentUser()
  if (!user) return Response.json({ state: 'none' }, { status: 401 })
  const payload = await getPayloadClient()
  const response = await getResponseForUser(payload, user.id)
  if (!response || response.status !== 'submitted') return Response.json({ state: 'none' })
  const state = reportState(await getReportFor(payload, response.id))
  return Response.json({ state }, { headers: { 'Cache-Control': 'no-store' } })
}
