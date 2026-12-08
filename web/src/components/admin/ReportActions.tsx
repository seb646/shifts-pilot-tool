'use client'

import { Button, useAuth, useDocumentInfo } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React from 'react'

import { useAdminAction } from './useAdminAction'

/** “Regenerate” on a feedback report (admins only). */
export function ReportActions() {
  const { id } = useDocumentInfo()
  const { user } = useAuth()
  const router = useRouter()
  const { busy, run } = useAdminAction()

  if (!id || (user as { role?: string } | null)?.role !== 'admin') return null

  const regenerate = async () => {
    if (
      !window.confirm(
        'Regenerate this report? It is written again with the current prompt, model and library, and replaces what the participant sees. This uses Cohere credits.',
      )
    )
      return
    if (await run(`/api/reports/${id}/regenerate`, 'Queued. The new report is usually ready within a minute.')) router.refresh()
  }

  return (
    <Button buttonStyle="secondary" size="medium" margin={false} disabled={busy} onClick={regenerate}>
      Regenerate
    </Button>
  )
}
