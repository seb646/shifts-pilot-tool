import React from 'react'

type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'info'

/** Colours for every status value shown in admin lists. Text always names the status too. */
const TONES: Record<string, Tone> = {
  embedded: 'success',
  parsed: 'warning',
  pending: 'warning',
  failed: 'danger',
  submitted: 'success',
  in_progress: 'warning',
  open: 'warning',
  completed: 'success',
  published: 'success',
  draft: 'neutral',
  archived: 'neutral',
  active: 'success',
  withdrawal_requested: 'warning',
  withdrawn: 'neutral',
  queued: 'warning',
  generating: 'info',
  ready: 'success',
  deleted: 'neutral',
  anonymized: 'info',
}

const LABELS: Record<string, string> = {
  in_progress: 'In progress',
  withdrawal_requested: 'Withdrawal requested',
}

export const statusLabel = (value: string) =>
  LABELS[value] ?? value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, ' ')

export function Pill({ value, children }: { value: string; children?: React.ReactNode }) {
  return (
    <span className={`status-pill status-pill--${TONES[value] ?? 'neutral'}`}>
      {children ?? statusLabel(value)}
    </span>
  )
}

/** List-view cell for a status select field. */
export function StatusCell({ cellData }: { cellData?: unknown }) {
  if (typeof cellData !== 'string' || !cellData) return <span>—</span>
  return <Pill value={cellData} />
}

/** List-view cell for an on/off checkbox such as a user's Active. */
export function ActiveCell({ cellData }: { cellData?: unknown }) {
  return cellData === false ? <Pill value="off">Inactive</Pill> : <Pill value="active">Active</Pill>
}

const SOON_MS = 7 * 24 * 60 * 60 * 1000

type CodeRow = {
  active?: boolean | null
  expiresAt?: string | null
  maxUses?: number | null
  useCount?: number | null
}

/** What a signup code's status pill says: Active, Expires soon, Expired, Used up or Inactive. */
export function signupCodeStatus(row: CodeRow, now = Date.now()) {
  if (row.active === false) return { tone: 'off', label: 'Inactive' }
  const expires = row.expiresAt ? new Date(row.expiresAt).getTime() : null
  if (expires !== null && expires <= now) return { tone: 'expired', label: 'Expired' }
  if (row.maxUses && (row.useCount ?? 0) >= row.maxUses) return { tone: 'expired', label: 'Used up' }
  if (expires !== null && expires - now <= SOON_MS) return { tone: 'pending', label: 'Expires soon' }
  return { tone: 'active', label: 'Active' }
}

/** Signup codes' Active column: whether the code still works, as in the mockups. */
export function SignupCodeStatusCell({ rowData }: { rowData?: CodeRow }) {
  const { tone, label } = signupCodeStatus(rowData ?? {})
  return <Pill value={tone}>{label}</Pill>
}
