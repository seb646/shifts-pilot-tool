'use client'

import { useRouter } from 'next/navigation'
import React from 'react'

import { useAdminAction } from './useAdminAction'

/** "Retry all" on the failed-documents banner above the Documents list (admins only). */
export function RetryFailedButton({ count }: { count: number }) {
  const router = useRouter()
  const { busy, run } = useAdminAction()
  const retry = async () => {
    if (await run('/api/documents/retry-failed', 'Queued for processing. Status updates within a minute.'))
      router.refresh()
  }
  return (
    <button type="button" className="shifts-btn shifts-btn--small" disabled={busy} onClick={retry}>
      {busy ? 'Queuing…' : `Retry all ${count}`}
    </button>
  )
}
