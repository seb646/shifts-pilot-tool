'use client'

import { toast } from '@payloadcms/ui'
import React, { useState } from 'react'

/** The notes box in the withdrawal queue. Saves to the request's Notes field. */
export function WithdrawalNotes({ id, initial, editable }: { id: number; initial: string; editable: boolean }) {
  const [value, setValue] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      const res = await fetch(`/api/withdrawal-requests/${id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: value }),
      })
      if (!res.ok) toast.error('Couldn’t save the notes.')
      else {
        setSaved(value)
        toast.success('Notes saved.')
      }
    } catch {
      toast.error('Couldn’t reach the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (!editable && !initial) return null
  return (
    <div className="shifts-wd-notes">
      <label htmlFor={`wd-notes-${id}`}>Notes</label>
      <textarea
        id={`wd-notes-${id}`}
        rows={2}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        readOnly={!editable}
        aria-describedby={`wd-notes-hint-${id}`}
      />
      <div className="shifts-wd-notes__foot">
        <span id={`wd-notes-hint-${id}`} className="shifts-muted shifts-small">
          For the research team only.
        </span>
        {editable && value !== saved && (
          <button type="button" className="shifts-btn shifts-btn--small" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save notes'}
          </button>
        )}
      </div>
    </div>
  )
}
