import { redirect } from 'next/navigation'
import React from 'react'

import { userIsStaff } from '@/access'
import { getCurrentUser } from '@/lib/session'

/**
 * Research-team pages on the participant site (admins and researchers). Visitors sign in at the
 * admin panel; participants are sent back to their own survey.
 */
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  if (!user) redirect('/admin/login')
  if (!userIsStaff({ ...user, collection: 'users' })) redirect('/survey')
  if (user.mustChangePassword) redirect('/change-password')
  return <>{children}</>
}
