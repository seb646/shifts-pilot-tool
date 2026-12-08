'use client'

import { Button, useAuth, useDocumentInfo, useFormFields } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React from 'react'

import { useAdminAction } from './useAdminAction'

/** Retry and Re-fetch on a library document (admins only). */
export function DocumentActions() {
  const { id } = useDocumentInfo()
  const { user } = useAuth()
  const router = useRouter()
  const { busy, run } = useAdminAction()
  const type = useFormFields(([fields]) => fields.type?.value) as string | undefined
  const filename = useFormFields(([fields]) => fields.filename?.value) as string | undefined
  const url = useFormFields(([fields]) => fields.sourceUrl?.value) as string | undefined

  if (!id || (user as { role?: string } | null)?.role !== 'admin') return null
  const canRefetch = type === 'web' && Boolean(url) && !filename

  const act = async (action: 'retry' | 'refetch', done: string) => {
    if (await run(`/api/documents/${id}/${action}`, done)) router.refresh()
  }

  return (
    <div style={{ display: 'flex', gap: '0.5rem' }}>
      {canRefetch && (
        <Button
          buttonStyle="secondary"
          size="medium"
          margin={false}
          disabled={busy}
          onClick={() => act('refetch', 'Queued: the page will be downloaded and processed again.')}
        >
          Re-fetch page
        </Button>
      )}
      <Button
        buttonStyle="secondary"
        size="medium"
        margin={false}
        disabled={busy}
        onClick={() => act('retry', 'Queued for processing. Status updates within a minute.')}
      >
        Retry processing
      </Button>
    </div>
  )
}
