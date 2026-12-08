'use client'

import { useRouter } from 'next/navigation'
import React, { useEffect, useState } from 'react'

const INTERVAL_MS = 4000
/** Stop asking after this long; the page says to come back later. */
const GIVE_UP_MS = 6 * 60_000

/**
 * Asks /results/status every few seconds while feedback is being prepared, then refreshes
 * the page (server-rendered) once it's ready or has failed. Announced politely to screen
 * readers; no time limit on the participant.
 */
export function FeedbackPoller() {
  const router = useRouter()
  const [message, setMessage] = useState('We’re preparing your written feedback. This usually takes under a minute; you can keep reading in the meantime.')
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    const started = Date.now()
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const check = async () => {
      if (stopped) return
      try {
        const res = await fetch('/results/status', { cache: 'no-store', credentials: 'same-origin' })
        const { state } = (await res.json()) as { state?: string }
        if (state === 'ready' || state === 'failed') {
          setMessage(state === 'ready' ? 'Your written feedback is ready.' : 'We couldn’t prepare your written feedback.')
          setBusy(false)
          router.refresh()
          return
        }
      } catch {
        // A dropped connection: try again on the next tick.
      }
      if (Date.now() - started > GIVE_UP_MS) {
        setMessage('Your written feedback is taking longer than usual. Sign in again later to see it; your results above are complete.')
        setBusy(false)
        return
      }
      timer = setTimeout(check, INTERVAL_MS)
    }
    timer = setTimeout(check, INTERVAL_MS)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [router])

  return (
    <p className="feedback-status__message" role="status" aria-busy={busy}>
      {busy && <span className="spinner" aria-hidden="true" />}
      {message}
    </p>
  )
}
