import { redirect } from 'next/navigation'
import React from 'react'

import { ScrollToTop } from '@/components/ScrollToTop'
import { getCurrentUser } from '@/lib/session'

/** Participant-only area. Staff are sent to the admin panel; visitors to sign in. */
export default async function ParticipantLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role !== 'participant') redirect('/admin')
  if (user.mustChangePassword) redirect('/change-password')
  return (
    <>
      <ScrollToTop />
      {children}
    </>
  )
}
