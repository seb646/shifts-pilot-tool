'use client'

import { Button, toast } from '@payloadcms/ui'
import React, { useState } from 'react'

type Result = {
  ok: boolean
  message?: string
  created?: { username: string; password: string }[]
  skipped?: { username: string; reason: string }[]
}

const csvCell = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

export function BulkAccountsForm() {
  const [text, setText] = useState('')
  const [cohort, setCohort] = useState('')
  const [institution, setInstitution] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)

  const loadFile = async (file: File | undefined) => {
    if (file) setText(await file.text())
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await fetch('/api/users/bulk-create', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, cohort, institution }),
      })
      const body = (await res.json().catch(() => ({}))) as Result
      if (!res.ok || !body.ok) toast.error(body.message ?? 'Couldn’t create the accounts.')
      else {
        setResult(body)
        setText('')
        toast.success(`${body.created?.length ?? 0} accounts created.`)
      }
    } catch {
      toast.error('Couldn’t reach the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const download = () => {
    const lines = ['username,temporary_password', ...(result?.created ?? []).map((c) => `${csvCell(c.username)},${csvCell(c.password)}`)]
    const url = URL.createObjectURL(new Blob([`${lines.join('\r\n')}\r\n`], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `shifts-accounts-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <form className="shifts-card shifts-bulk__form" onSubmit={submit}>
        <label htmlFor="bulk-usernames">Usernames</label>
        <textarea
          id="bulk-usernames"
          rows={10}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'tide-001\ntide-002\ntide-003'}
          spellCheck={false}
        />
        <label htmlFor="bulk-file">Or a CSV file</label>
        <input id="bulk-file" type="file" accept=".csv,.txt,text/csv,text/plain" onChange={(e) => loadFile(e.target.files?.[0])} />
        <div className="shifts-bulk__row">
          <label>
            Cohort (optional)
            <input value={cohort} onChange={(e) => setCohort(e.target.value)} />
          </label>
          <label>
            Institution (optional)
            <select value={institution} onChange={(e) => setInstitution(e.target.value)}>
              <option value="">Set by the survey (I.1)</option>
              <option value="uoft">University of Toronto</option>
              <option value="york">York University</option>
            </select>
          </label>
        </div>
        <Button type="submit" margin={false} disabled={busy || !text.trim()}>
          {busy ? 'Creating…' : 'Create accounts'}
        </Button>
      </form>

      {result && (
        <section className="shifts-card shifts-bulk__result" aria-labelledby="bulk-result-h">
          <h2 id="bulk-result-h">
            {result.created?.length ?? 0} created
            {result.skipped?.length ? `, ${result.skipped.length} skipped` : ''}
          </h2>
          {!!result.created?.length && (
            <>
              <p>
                Download or copy the temporary passwords now: they won’t be shown again.
              </p>
              <Button margin={false} buttonStyle="secondary" onClick={download}>
                Download usernames and passwords (CSV)
              </Button>
              <table className="shifts-table">
                <thead>
                  <tr>
                    <th scope="col">Username</th>
                    <th scope="col">Temporary password</th>
                  </tr>
                </thead>
                <tbody>
                  {result.created.map((c) => (
                    <tr key={c.username}>
                      <td>{c.username}</td>
                      <td>
                        <code>{c.password}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {!!result.skipped?.length && (
            <>
              <h3>Skipped</h3>
              <ul>
                {result.skipped.map((s, i) => (
                  <li key={i}>
                    <strong>{s.username}</strong>: {s.reason}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </>
  )
}
