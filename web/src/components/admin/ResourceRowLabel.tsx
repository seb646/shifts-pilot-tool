'use client'

import { useRowLabel } from '@payloadcms/ui'
import React from 'react'

import { institutionLabel } from '@/lib/institutions'

const AREAS: Record<string, string> = {
  team: 'Team and Environment',
  design: 'Design and Methodology',
  data: 'Data and Analysis',
  dissemination: 'Dissemination',
  grants: 'Grant Writing and Reporting',
}

/** “University of Toronto · Dissemination (3 links)” instead of “Resource block 04”. */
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
      {institutionLabel(data.institution)} · {AREAS[data.sectionKey]} ({links}{' '}
      {links === 1 ? 'link' : 'links'})
    </>
  )
}
