'use client'

import { Button, useAuth } from '@payloadcms/ui'
import React from 'react'

import { useAdminAction } from './useAdminAction'

/** “Recompute all scores” on the Scoring settings global (admins only). */
export function RecomputeScores() {
  const { user } = useAuth()
  const { busy, run } = useAdminAction()
  if ((user as { role?: string } | null)?.role !== 'admin') return null

  const recompute = async () => {
    if (
      !window.confirm(
        'Recompute the scores of every submitted response with the saved settings? Save any changes to the settings first.',
      )
    )
      return
    await run('/api/globals/scoring-settings/recompute', 'Scores recomputed.')
  }

  return (
    <Button
      buttonStyle="secondary"
      size="medium"
      margin={false}
      disabled={busy}
      onClick={recompute}
    >
      {busy ? 'Recomputing…' : 'Recompute all scores'}
    </Button>
  )
}
