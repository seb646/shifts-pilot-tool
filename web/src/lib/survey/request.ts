import { cache } from 'react'

import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { loadParticipantSurvey } from './responses'

/** The signed-in participant's survey state, loaded once per request (pages + metadata). */
export const currentSurvey = cache(async () => {
  const user = (await getCurrentUser())!
  const payload = await getPayloadClient()
  return { user, payload, ...(await loadParticipantSurvey(payload, user)) }
})
