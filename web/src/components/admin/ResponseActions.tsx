'use client'

import { Button, useAuth, useDocumentInfo } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React from 'react'

import { useAdminAction } from './useAdminAction'

/** “Reset response” on a participant's response (admins only). */
export function ResponseActions() {
  const { id, collectionSlug } = useDocumentInfo()
  const { user } = useAuth()
  const router = useRouter()
  const { busy, run } = useAdminAction()

  if (!id || (user as { role?: string } | null)?.role !== 'admin') return null

  const reset = async () => {
    if (
      !window.confirm(
        'Reset this response? All of its answers are deleted and the participant starts again on the current published version. This can’t be undone.',
      )
    )
      return
    if (await run(`/api/${collectionSlug}/${id}/reset`, 'Response reset.')) {
      router.push(`/admin/collections/${collectionSlug}`)
    }
  }

  return (
    <Button buttonStyle="error" size="medium" margin={false} disabled={busy} onClick={reset}>
      Reset response
    </Button>
  )
}
