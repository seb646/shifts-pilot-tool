'use client'

import { useRowLabel } from '@payloadcms/ui'
import React from 'react'

const INSTITUTIONS: Record<string, string> = { uoft: 'U of T', york: 'York' }
const AREAS: Record<string, string> = {
  team: 'Team and Environment',
  design: 'Design and Methodology',
  data: 'Data and Analysis',
  dissemination: 'Dissemination',
  grants: 'Grant Writing and Reporting',
}

/** “U of T · Dissemination (3 links)” instead of “Resource block 04”. */
export function ResourceRowLabel() {
  const { data, rowNumber } = useRowLabel<{
    institution?: string
    sectionKey?: string
    links?: unknown[]
  }>()
  if (!data?.institution || !data.sectionKey) return <>Resource block {(rowNumber ?? 0) + 1}</>
  const links = data.links?.length ?? 0
  return (
    <>
      {INSTITUTIONS[data.institution] ?? data.institution} · {AREAS[data.sectionKey]} ({links}{' '}
      {links === 1 ? 'link' : 'links'})
    </>
  )
}
