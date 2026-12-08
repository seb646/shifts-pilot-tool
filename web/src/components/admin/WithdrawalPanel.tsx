'use client'

import { toast, useAuth, useDocumentInfo } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useState } from 'react'

import type { WithdrawalPreview } from '@/lib/admin/withdrawals'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * At the top of a withdrawal request: what completing it will remove (or what it removed),
 * and “Complete withdrawal” for admins. Researchers see the same information, read-only.
 */
export function WithdrawalPanel() {
  const { id, savedDocumentData } = useDocumentInfo()
  const { user } = useAuth()
  const router = useRouter()
  const [preview, setPreview] = useState<WithdrawalPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const admin = (user as { role?: string } | null)?.role === 'admin'

  const load = useCallback(() => {
    if (!id) return
    fetch(`/api/withdrawal-requests/${id}/preview`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setPreview)
      .catch((e: Error) => setError(e.message))
  }, [id])
  useEffect(load, [load])

  if (!id) return null
  if (error) return <p className="shifts-error">Couldn’t load what this withdrawal covers ({error}).</p>
  if (!preview) return <p className="shifts-muted">Loading…</p>

  const removed = (savedDocumentData?.removed ?? null) as Record<string, number> | null
  if (preview.status === 'completed') {
    const outcome = savedDocumentData?.outcome as string | undefined
    return (
      <section className="shifts-card shifts-withdrawal shifts-withdrawal--done" aria-labelledby="wd-h">
        <h2 id="wd-h">Withdrawal completed{outcome ? ` (${outcome})` : ''}</h2>
        {removed && (
          <ul>
            {removed.accounts ? <li>The participant account was deleted.</li> : <li>The account had already been removed.</li>}
            {outcome === 'anonymized' && removed.anonymizedResponses ? (
              <li>
                {plural(removed.anonymizedResponses, 'submitted response')} kept under a new random ID, with{' '}
                {plural(removed.anonymizedAnswers ?? 0, 'answer')} and {plural(removed.anonymizedScores ?? 0, 'score record')}.
              </li>
            ) : null}
            <li>
              Deleted: {plural(removed.responses ?? 0, 'response')}, {plural(removed.answers ?? 0, 'answer')},{' '}
              {plural(removed.scores ?? 0, 'score record')}, {plural(removed.reports ?? 0, 'report')}.
            </li>
          </ul>
        )}
      </section>
    )
  }

  const anonymize = preview.mode === 'anonymize'
  const submitted = preview.responses.filter((r) => r.status === 'submitted').length
  const unsubmitted = preview.responses.length - submitted

  const complete = async () => {
    const message = anonymize
      ? `Complete this withdrawal? ${preview.participantId}'s account and report are deleted, and their submitted answers are kept under a new random ID. This can't be undone.`
      : `Complete this withdrawal? ${preview.participantId}'s account, responses, answers, scores and report are permanently deleted. This can't be undone.`
    if (!window.confirm(message)) return
    setBusy(true)
    try {
      const res = await fetch(`/api/withdrawal-requests/${id}/complete`, { method: 'POST', credentials: 'include' })
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string }
      if (!res.ok || !body.ok) toast.error(body.message ?? 'Couldn’t complete the withdrawal.')
      else {
        toast.success('Withdrawal completed.')
        router.refresh()
        load()
      }
    } catch {
      toast.error('Couldn’t reach the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="shifts-card shifts-withdrawal" aria-labelledby="wd-h">
      <h2 id="wd-h">
        Completing this withdrawal will {anonymize ? 'anonymize and delete' : 'delete'}
      </h2>
      {!preview.accountExists ? (
        <p>The account no longer exists. Completing the request only marks it as done.</p>
      ) : anonymize ? (
        <ul>
          <li>
            Keep {plural(submitted, 'submitted response')} with {plural(preview.answers, 'answer')} and{' '}
            {plural(preview.scores, 'score record')} under a new random ID, with cohort and institution
          </li>
          <li>
            Delete {plural(preview.reports, 'AI report')}
            {unsubmitted ? ` and ${plural(unsubmitted, 'unsubmitted response')}` : ''}
          </li>
          <li>Delete the participant account</li>
        </ul>
      ) : (
        <ul>
          <li>
            {plural(preview.responses.length, 'response')}
            {preview.responses.length ? ` (${preview.responses.map((r) => r.status.replace('_', ' ')).join(', ')})` : ''} and{' '}
            {plural(preview.answers, 'answer')}
          </li>
          <li>
            {plural(preview.scores, 'score record')} and {plural(preview.reports, 'AI report')}
          </li>
          <li>The participant account</li>
        </ul>
      )}
      {preview.auditEntries > 0 && (
        <p className="shifts-muted shifts-small">
          {plural(preview.auditEntries, 'audit-log entry', 'audit-log entries')} naming the account will show the
          participant ID instead.
        </p>
      )}
      <p className="shifts-muted shifts-small">
        Mode: <strong>{anonymize ? 'Anonymize' : 'Delete'}</strong> (Pilot → Withdrawal settings). Backups and
        exports made before now are not changed.
      </p>
      {admin ? (
        <button type="button" className="shifts-btn shifts-btn--danger" disabled={busy} onClick={complete}>
          {busy ? 'Completing…' : 'Complete withdrawal'}
        </button>
      ) : (
        <p className="shifts-muted">Only admins can complete withdrawals.</p>
      )}
    </section>
  )
}
