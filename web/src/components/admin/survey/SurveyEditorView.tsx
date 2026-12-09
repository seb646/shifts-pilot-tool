import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { notFound, redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { userIsAdmin, userIsStaff } from '@/access'

import { SurveyEditor, type EditorQuestion, type EditorSection, type EditorVersion } from './SurveyEditor'

/**
 * /admin/survey/:id: the survey editor (AD5 in the mockups). The structure of one version on
 * the left, the selected question on the right. /admin/survey opens the newest draft, or the
 * published version when there is no draft.
 *
 * Saving goes through the REST API, so the collections' own rules still apply: published
 * versions are locked, answered rows and questions can only be archived, conditions are checked.
 */
export async function SurveyEditorView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, visibleEntities, permissions, locale } = initPageResult
  if (!req.user) redirect('/admin/login')
  const payload = req.payload
  const staff = userIsStaff(req.user as never)
  const segments = ((await params)?.segments ?? []) as string[]

  const template = (children: React.ReactNode) => (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter className="survey-editor">{children}</Gutter>
    </DefaultTemplate>
  )
  if (!staff) return template(<p>Only the research team can open the survey editor.</p>)

  const versions = (
    await payload.find({
      collection: 'survey-versions',
      sort: '-createdAt',
      depth: 0,
      pagination: false,
      select: { versionLabel: true, status: true, publishedAt: true, notes: true, createdAt: true },
    })
  ).docs
  const published = versions.find((v) => v.status === 'published') ?? null

  if (!segments[1]) {
    const start = versions.find((v) => v.status === 'draft') ?? published ?? versions[0]
    if (!start) return template(<p>There are no survey versions yet.</p>)
    redirect(`/admin/survey/${start.id}`)
  }
  const version = versions.find((v) => String(v.id) === segments[1])
  if (!version) notFound()

  const where = { surveyVersion: { equals: version.id } }
  const [sections, questions, linked] = await Promise.all([
    payload.find({ collection: 'survey-sections', where, sort: 'order', depth: 0, pagination: false }),
    payload.find({ collection: 'survey-questions', where, sort: 'order', depth: 0, pagination: false }),
    published
      ? payload.count({ collection: 'responses', where: { surveyVersion: { equals: published.id } } })
      : Promise.resolve({ totalDocs: 0 }),
  ])

  const toVersion = (v: (typeof versions)[number]): EditorVersion => ({
    id: v.id,
    label: v.versionLabel,
    status: v.status,
  })

  return template(
    <SurveyEditor
      key={version.id}
      version={{ ...toVersion(version), notes: version.notes ?? null }}
      versions={versions.map(toVersion)}
      published={published ? toVersion(published) : null}
      publishedResponses={linked.totalDocs}
      sections={sections.docs.map(
        (s): EditorSection => ({
          id: s.id,
          numeral: s.numeral ?? null,
          title: s.title,
          order: s.order,
          subsections: (s.subsections ?? []).map((x) => ({ key: x.key, title: x.title })),
        }),
      )}
      questions={questions.docs.map(
        (q): EditorQuestion => ({
          id: q.id,
          section: typeof q.section === 'object' ? q.section.id : q.section,
          order: q.order,
          key: q.key,
          type: q.type,
          scale: q.scale ?? null,
          subsection: q.subsection ?? null,
          label: q.label ?? null,
          prompt: q.prompt,
          helpText: q.helpText ?? null,
          options: (q.options ?? []).map((o) => ({ id: o.id ?? undefined, value: o.value, label: o.label })),
          items: (q.items ?? []).map((i) => ({
            id: i.id ?? undefined,
            key: i.key,
            text: i.text,
            archived: Boolean(i.archived),
            displayCondition: i.displayCondition ?? null,
            citations: (i.citations ?? []).map((c) => ({ id: c.id ?? undefined, label: c.label, url: c.url ?? null })),
          })),
          displayCondition: q.displayCondition ?? null,
          citations: (q.citations ?? []).map((c) => ({ id: c.id ?? undefined, label: c.label, url: c.url ?? null })),
          optional: Boolean(q.optional),
          archived: Boolean(q.archived),
        }),
      )}
      canEdit={userIsAdmin(req.user as never)}
    />,
  )
}
