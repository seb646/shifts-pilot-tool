'use client'

import { Button, useAuth, useDocumentInfo } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React from 'react'

import { useAdminAction } from './useAdminAction'

/** “Publish” and “Duplicate as draft” buttons on a survey version (admins only). */
export function VersionActions() {
  const { id, data, collectionSlug } = useDocumentInfo()
  const { user } = useAuth()
  const router = useRouter()
  const { busy, run } = useAdminAction()

  if (!id || (user as { role?: string } | null)?.role !== 'admin') return null
  const status = (data as { status?: string } | undefined)?.status
  const base = `/api/${collectionSlug}/${id}`

  const publish = async () => {
    if (
      !window.confirm(
        'Publish this version? New participants will get it, the current published version will be archived, and this version will be locked. Participants who already started keep their version.',
      )
    )
      return
    if (await run(`${base}/publish`, 'Version published.')) router.refresh()
  }

  const duplicate = async () => {
    const result = await run(`${base}/duplicate`, 'Draft copy created.')
    if (result?.id) router.push(`/admin/collections/${collectionSlug}/${result.id}`)
  }

  return (
    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
      {status === 'draft' && (
        <Button
          buttonStyle="primary"
          size="medium"
          margin={false}
          disabled={busy}
          onClick={publish}
        >
          Publish
        </Button>
      )}
      <Button
        buttonStyle="secondary"
        size="medium"
        margin={false}
        disabled={busy}
        onClick={duplicate}
      >
        Duplicate as draft
      </Button>
    </div>
  )
}
