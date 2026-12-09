'use client'

import { toast } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'

import { CODE_EXAMPLE, formatCodeAsTyped } from '@/lib/signupCode'

type PayloadError = { message?: string; data?: { errors?: { path?: string; message?: string }[] } }

/** The first readable message from a Payload REST error response. */
const errorMessage = (body: { errors?: PayloadError[]; message?: string }) => {
  const first = body.errors?.[0]
  const field = first?.data?.errors?.[0]
  if (field?.path === 'code' && /unique/i.test(field.message ?? '')) return 'That code is already in use. Choose another.'
  return field?.message ?? first?.message ?? body.message ?? 'Couldn’t create the code.'
}

/** "New signup code": a quick create form under the signup codes list (AD2 in the mockups). */
export function NewSignupCodeForm() {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [label, setLabel] = useState('')
  const [cohort, setCohort] = useState('')
  const [maxUses, setMaxUses] = useState('')
  const [expires, setExpires] = useState('')
  const [active, setActive] = useState(true)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await fetch('/api/signup-codes', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(code.trim() ? { code } : {}),
          label: label.trim() || undefined,
          cohort: cohort.trim() || undefined,
          maxUses: maxUses ? Number(maxUses) : undefined,
          // A date means "until the end of that day" where the admin is.
          expiresAt: expires ? new Date(`${expires}T23:59:59`).toISOString() : undefined,
          active,
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(errorMessage(body))
        return
      }
      toast.success(`Code ${body.doc?.code ?? ''} created.`)
      setCode('')
      setLabel('')
      setCohort('')
      setMaxUses('')
      setExpires('')
      setActive(true)
      router.refresh()
    } catch {
      toast.error('Couldn’t reach the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="shifts-card shifts-new-code" aria-labelledby="new-code-heading">
      <h2 id="new-code-heading">New signup code</h2>
      <form onSubmit={submit}>
        <div className="shifts-new-code__fields">
          <label>
            Code
            <input
              value={code}
              onChange={(e) => setCode(formatCodeAsTyped(e.target.value))}
              placeholder={CODE_EXAMPLE}
              autoComplete="off"
              spellCheck={false}
              aria-describedby="new-code-hint"
            />
            <span id="new-code-hint" className="shifts-new-code__hint">
              Leave blank to generate
            </span>
          </label>
          <label>
            Label
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Winter 2027 workshop" />
          </label>
          <label>
            Cohort
            <input
              value={cohort}
              onChange={(e) => setCohort(e.target.value)}
              aria-describedby="new-code-cohort-hint"
            />
            <span id="new-code-cohort-hint" className="shifts-new-code__hint">
              Copied onto each participant
            </span>
          </label>
          <label>
            Maximum uses
            <input
              type="number"
              min={1}
              inputMode="numeric"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              aria-describedby="new-code-max-hint"
            />
            <span id="new-code-max-hint" className="shifts-new-code__hint">
              Blank for no limit
            </span>
          </label>
          <label>
            Expires
            <input
              type="date"
              value={expires}
              onChange={(e) => setExpires(e.target.value)}
              aria-describedby="new-code-exp-hint"
            />
            <span id="new-code-exp-hint" className="shifts-new-code__hint">
              At the end of that day
            </span>
          </label>
        </div>
        <div className="shifts-new-code__foot">
          <label className="shifts-new-code__check">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active
          </label>
          <button className="shifts-btn shifts-btn--primary" type="submit" disabled={busy}>
            {busy ? 'Creating…' : 'Create code'}
          </button>
        </div>
      </form>
    </section>
  )
}
