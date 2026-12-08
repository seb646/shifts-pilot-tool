import config from '@payload-config'
import { headers as getHeaders } from 'next/headers'
import { getPayload } from 'payload'

import type { User } from '@/payload-types'

export const getPayloadClient = async () => getPayload({ config })

/** The logged-in user for this request, or null. */
export async function getCurrentUser(): Promise<User | null> {
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: await getHeaders() })
  return (user as User | null) ?? null
}

/** Best-effort client IP for rate limiting. Behind the reverse proxy, X-Forwarded-For is set. */
export async function clientIp(): Promise<string> {
  const h = await getHeaders()
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
}

export const homeFor = (user: Pick<User, 'role' | 'mustChangePassword'>) =>
  user.role !== 'participant' ? '/admin' : user.mustChangePassword ? '/change-password' : '/survey'
