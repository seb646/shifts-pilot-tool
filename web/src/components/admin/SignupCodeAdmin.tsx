import Link from 'next/link'
import React from 'react'

import { userIsAdmin } from '@/access'

import { NewSignupCodeForm } from './NewSignupCodeForm'
import { signupCodeStatus } from './StatusPill'

type CodeRow = {
  id?: number | string
  active?: boolean | null
  expiresAt?: string | null
  maxUses?: number | null
  useCount?: number | null
}

/** Uses column: "12 / 40", or "12 / no limit" for a code without a maximum. */
export function UsesCell({ rowData }: { rowData?: CodeRow }) {
  const used = rowData?.useCount ?? 0
  return rowData?.maxUses ? (
    <span>
      {used} / {rowData.maxUses}
    </span>
  ) : (
    <span>
      {used} <span className="shifts-empty">/ no limit</span>
    </span>
  )
}

/** The path of a code's full-screen view (registered in payload.config.ts). */
export const presentPath = (id: number | string) => `/admin/signup-codes/${encodeURIComponent(String(id))}/present`

/**
 * Last column: "Show on screen · Edit". Codes that no longer work (expired, used up, off) only
 * get Edit, so nobody puts a dead code on the projector.
 */
export function CodeActionsCell({ rowData }: { rowData?: CodeRow }) {
  const id = rowData?.id
  if (id == null) return null
  const { tone } = signupCodeStatus(rowData ?? {})
  const works = tone === 'active' || tone === 'pending'
  return (
    <span className="shifts-code-actions">
      {works && (
        <>
          <Link href={presentPath(id)}>Show on screen</Link>
          <span aria-hidden="true"> · </span>
        </>
      )}
      <Link href={`/admin/collections/signup-codes/${encodeURIComponent(String(id))}`}>Edit</Link>
    </span>
  )
}

/** "New signup code" under the list. Researchers can read codes but only admins create them. */
export function NewSignupCodePanel({ user }: { user?: unknown }) {
  if (!user || !userIsAdmin(user as never)) return null
  return <NewSignupCodeForm />
}
