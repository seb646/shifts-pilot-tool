'use client'

import { Button, toast, useAuth, useDocumentInfo } from '@payloadcms/ui'
import Link from 'next/link'
import React, { useState } from 'react'

type Result = { ok: boolean; password?: string; forced?: boolean; username?: string; message?: string }

/**
 * “Set temporary password” on an account (admins only). The password is shown once, here; it
 * isn't stored anywhere readable. Participants must choose a new one at their next sign-in.
 */
export function AccountActions() {
  const { id } = useDocumentInfo()
  const { user } = useAuth()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)

  const me = user as { id?: number; role?: string } | null
  if (!id || me?.role !== 'admin' || me.id === id) return null

  const reset = async () => {
    if (
      !window.confirm(
        'Set a temporary password for this account? The current password stops working, and the account is signed out everywhere.',
      )
    )
      return
    setBusy(true)
    try {
      const res = await fetch(`/api/users/${id}/temporary-password`, { method: 'POST', credentials: 'include' })
      const body = (await res.json().catch(() => ({}))) as Result
      if (!res.ok || !body.ok) toast.error(body.message ?? 'Couldn’t reset the password.')
      else setResult(body)
    } catch {
      toast.error('Couldn’t reach the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button buttonStyle="secondary" size="medium" margin={false} disabled={busy} onClick={reset}>
        Set temporary password
      </Button>
      {result?.password && (
        <div className="shifts-temp-password" role="dialog" aria-modal="false" aria-labelledby="temp-pw-h">
          <h2 id="temp-pw-h">Temporary password for {result.username}</h2>
          <p className="shifts-temp-password__value">
            <code>{result.password}</code>
          </p>
          <p>
            Give this to the participant now: it won’t be shown again.
            {result.forced
              ? ' They’ll be asked to choose a new password when they sign in.'
              : ' Staff accounts aren’t forced to change it; ask them to change it from their account page.'}
          </p>
          <div className="shifts-temp-password__actions">
            <Button
              size="small"
              margin={false}
              buttonStyle="secondary"
              onClick={() => navigator.clipboard?.writeText(result.password!).then(() => toast.success('Copied.'))}
            >
              Copy
            </Button>
            <Button size="small" margin={false} onClick={() => setResult(null)}>
              Done
            </Button>
          </div>
        </div>
      )}
    </>
  )
}

/** The Accounts description, plus “Create accounts in bulk” in the page head (admins only). */
export function AccountsDescription({ description }: { description?: unknown }) {
  const { user } = useAuth()
  return (
    <>
      {typeof description === 'string' && <div className="custom-view-description">{description}</div>}
      {(user as { role?: string } | null)?.role === 'admin' && (
        <div className="shifts-head-actions">
          <Link className="shifts-btn" href="/admin/accounts/bulk">
            Create accounts in bulk
          </Link>
        </div>
      )}
    </>
  )
}
