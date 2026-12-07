import { redirect } from 'next/navigation'
import React from 'react'

import { SurveySection } from '@/components/survey/SurveySection'
import { visibleSectionKeys } from '@/lib/survey/navigation'
import { currentSurvey } from '@/lib/survey/request'

type Params = { params: Promise<{ section: string }> }

export async function generateMetadata({ params }: Params) {
  const key = decodeURIComponent((await params).section)
  const { tree } = await currentSurvey()
  const section = tree?.sections.find((s) => s.key === key)
  return { title: `${section ? section.title : 'Survey'} · SHIFTS Tool` }
}

export default async function SectionPage({ params }: Params) {
  const sectionKey = decodeURIComponent((await params).section)
  const { response, tree, answers } = await currentSurvey()

  if (!response || !tree || response.status !== 'in_progress') redirect('/survey')
  if (!tree.sections.some((s) => s.key === sectionKey)) redirect('/survey')
  // A section hidden by the participant's intake answers isn't reachable.
  if (!visibleSectionKeys(tree, answers).includes(sectionKey)) redirect('/survey/review')

  return <SurveySection tree={tree} sectionKey={sectionKey} initialAnswers={answers} />
}
