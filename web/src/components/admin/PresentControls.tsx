'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useEffect, useState } from 'react'

/**
 * The projector view's buttons: browser full screen on and off, and Exit (also Esc). In
 * browser full screen the first Esc only leaves full screen, as browsers require.
 */
export function PresentControls({ back }: { back: string }) {
  const router = useRouter()
  const [full, setFull] = useState(false)

  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement))
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) router.push(back)
    }
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('keydown', onKey)
    }
  }, [back, router])

  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.().catch(() => {})
  }

  return (
    <div className="shifts-present__controls">
      <button type="button" onClick={toggle}>
        {full ? 'Leave full screen' : 'Full screen'}
      </button>
      <Link href={back}>Exit · Esc</Link>
    </div>
  )
}
