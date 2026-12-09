'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import React, { useCallback, useMemo, useRef, useState } from 'react'

import { optionLabelsFor } from '@/lib/survey/describeCondition'

import { Pill } from '../StatusPill'
import { useAdminAction } from '../useAdminAction'
import { QuestionForm } from './QuestionForm'

export type EditorVersion = { id: number; label: string; status: 'draft' | 'published' | 'archived'; notes?: string | null }
export type EditorSection = {
  id: number
  numeral: string | null
  title: string
  order: number
  subsections: { key: string; title: string }[]
}
export type EditorCitation = { id?: string; label: string; url: string | null }
export type EditorItem = {
  id?: string
  key: string
  text: string
  archived: boolean
  displayCondition: unknown
  citations: EditorCitation[]
}
export type EditorQuestion = {
  id: number
  section: number
  order: number
  key: string
  type: 'single' | 'multi' | 'yesno' | 'likert' | 'matrix'
  scale: 'withNA' | 'noNA' | null
  subsection: string | null
  label: string | null
  prompt: string
  helpText: string | null
  options: { id?: string; value: string; label: string }[]
  items: EditorItem[]
  displayCondition: unknown
  citations: EditorCitation[]
  optional: boolean
  archived: boolean
}

type Props = {
  version: EditorVersion
  versions: EditorVersion[]
  published: EditorVersion | null
  publishedResponses: number
  sections: EditorSection[]
  questions: EditorQuestion[]
  canEdit: boolean
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The next free key in a section, e.g. "II.10" after II.1–II.9. */
function nextKey(section: EditorSection, questions: EditorQuestion[]) {
  const prefix = section.numeral ? `${section.numeral}.` : ''
  const numbers = questions
    .map((q) => (q.key.startsWith(prefix) ? Number.parseInt(q.key.slice(prefix.length), 10) : NaN))
    .filter((n) => !Number.isNaN(n))
  return `${prefix}${numbers.length ? Math.max(...numbers) + 1 : 1}`
}

/** The survey editor's page: head, draft banner, structure tree and the question form. */
export function SurveyEditor({ version, versions, published, publishedResponses, sections, questions, canEdit }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const { busy, run } = useAdminAction()
  const dirty = useRef(false)
  const editable = canEdit && version.status === 'draft'

  const bySection = useMemo(() => {
    const map = new Map<number, EditorQuestion[]>()
    for (const s of sections) map.set(s.id, [])
    for (const q of questions) map.get(q.section)?.push(q)
    return map
  }, [sections, questions])
  const labels = useMemo(() => optionLabelsFor(questions), [questions])

  const newIn = params.get('new') ? Number(params.get('new')) : null
  const selectedId = params.get('q') ? Number(params.get('q')) : null
  // With nothing chosen, start at the first question of the first section that has one.
  const firstQuestion = sections.map((s) => bySection.get(s.id)?.[0]).find(Boolean)
  const selected =
    newIn == null ? (questions.find((q) => q.id === selectedId) ?? (selectedId == null ? firstQuestion : undefined)) : undefined
  const currentSection = newIn ?? selected?.section ?? sections[0]?.id ?? null
  const [open, setOpen] = useState<Set<number>>(() => new Set(currentSection != null ? [currentSection] : []))

  const go = useCallback(
    (query: string) => {
      if (dirty.current && !window.confirm('You have unsaved changes to this question. Leave without saving?')) return
      dirty.current = false
      router.push(`${pathname}?${query}`, { scroll: false })
    },
    [pathname, router],
  )

  const toggle = (id: number) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const publish = async () => {
    if (
      !window.confirm(
        `Publish ${version.label}? New participants will get it, ${published ? `${published.label} will be archived` : 'it becomes the live survey'}, and this version will be locked. Participants who already started keep their version.`,
      )
    )
      return
    if (await run(`/api/survey-versions/${version.id}/publish`, `${version.label} published.`)) router.refresh()
  }

  const duplicate = async () => {
    const result = await run(`/api/survey-versions/${version.id}/duplicate`, 'Draft copy created.')
    if (result?.id) router.push(`/admin/survey/${result.id}`)
  }

  const newSection = newIn != null ? sections.find((s) => s.id === newIn) : undefined
  const formSection = newSection ?? sections.find((s) => s.id === selected?.section)
  const sectionQuestions = formSection ? (bySection.get(formSection.id) ?? []) : []

  return (
    <>
      <nav className="shifts-crumbs" aria-label="Breadcrumb">
        <Link href="/admin/collections/survey-versions">Survey versions</Link> <span aria-hidden="true">/</span>{' '}
        {version.label}
      </nav>
      <div className="shifts-page-head">
        <div>
          <div className="shifts-page-head__title">
            <h1>Survey editor</h1>
            <Pill value={version.status} />
          </div>
          <p>
            {version.label}
            {version.notes ? ` · ${version.notes}` : ''}
          </p>
        </div>
        <div className="survey-editor__actions">
          <label className="survey-editor__switch">
            <span>Version</span>
            <select
              value={version.id}
              onChange={(e) => {
                if (!dirty.current || window.confirm('You have unsaved changes to this question. Leave without saving?')) {
                  dirty.current = false
                  router.push(`/admin/survey/${e.target.value}`)
                }
              }}
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} ({v.status})
                </option>
              ))}
            </select>
          </label>
          <Link className="shifts-btn" href={`/admin/collections/survey-versions/${version.id}`}>
            Version settings
          </Link>
          {canEdit && version.status === 'draft' && (
            <button type="button" className="shifts-btn shifts-btn--primary" onClick={publish} disabled={busy}>
              Publish {version.label}
            </button>
          )}
          {canEdit && version.status !== 'draft' && (
            <button type="button" className="shifts-btn shifts-btn--primary" onClick={duplicate} disabled={busy}>
              Duplicate as draft
            </button>
          )}
        </div>
      </div>

      {version.status === 'draft' ? (
        <div className="survey-editor__banner" role="status">
          <strong>You are editing {version.label}.</strong>{' '}
          {published ? (
            <>
              Participants see the published version ({published.label}) until you publish.{' '}
              {plural(publishedResponses, 'response is', 'responses are')} linked to {published.label} and won’t change.
            </>
          ) : (
            <>No version is published yet, so participants can’t start the survey until you publish one.</>
          )}
        </div>
      ) : (
        <div className="survey-editor__banner survey-editor__banner--locked" role="status">
          <strong>
            {version.label} is {version.status}, so it’s locked.
          </strong>{' '}
          {canEdit ? 'Duplicate it as a draft to make changes, then publish the draft.' : 'Only admins can edit drafts.'}
        </div>
      )}

      <div className="survey-editor__layout">
        <nav className="shifts-card survey-editor__tree" aria-label="Survey structure">
          <h2 className="survey-editor__tree-head">Structure</h2>
          <ul>
            {sections.map((s) => {
              const isOpen = open.has(s.id)
              const list = bySection.get(s.id) ?? []
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    className="survey-editor__section"
                    aria-expanded={isOpen}
                    onClick={() => toggle(s.id)}
                  >
                    <span aria-hidden="true" className="survey-editor__caret">
                      {isOpen ? '▾' : '▸'}
                    </span>
                    {s.numeral ? `${s.numeral}. ` : ''}
                    {s.title}
                    <span className="survey-editor__count">{list.length}</span>
                  </button>
                  {isOpen && (
                    <ul className="survey-editor__questions">
                      {list.map((q) => {
                        const current = newIn == null && selected?.id === q.id
                        return (
                          <li key={q.id}>
                            <a
                              href={`${pathname}?q=${q.id}`}
                              className={`survey-editor__question${current ? ' is-current' : ''}${q.archived ? ' is-archived' : ''}`}
                              aria-current={current ? 'true' : undefined}
                              onClick={(e) => {
                                e.preventDefault()
                                go(`q=${q.id}`)
                              }}
                            >
                              <span className="survey-editor__key">{q.key}</span>
                              <span>{q.label || q.prompt.slice(0, 60)}</span>
                              {q.archived && <span className="survey-editor__tag">Archived</span>}
                            </a>
                          </li>
                        )
                      })}
                      {editable && (
                        <li>
                          <a
                            href={`${pathname}?new=${s.id}`}
                            className={`survey-editor__add${newIn === s.id ? ' is-current' : ''}`}
                            onClick={(e) => {
                              e.preventDefault()
                              go(`new=${s.id}`)
                            }}
                          >
                            + Add question
                          </a>
                        </li>
                      )}
                      <li>
                        <Link className="survey-editor__section-link" href={`/admin/collections/survey-sections/${s.id}`}>
                          Section settings
                        </Link>
                      </li>
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="survey-editor__main">
          {formSection && (newSection || selected) ? (
            <QuestionForm
              key={newSection ? `new-${newSection.id}` : selected!.id}
              question={
                newSection
                  ? {
                      id: 0,
                      section: newSection.id,
                      order: Math.max(0, ...sectionQuestions.map((q) => q.order)) + 10,
                      key: nextKey(newSection, sectionQuestions),
                      type: 'likert',
                      scale: 'withNA',
                      subsection: null,
                      label: null,
                      prompt: '',
                      helpText: null,
                      options: [],
                      items: [],
                      displayCondition: null,
                      citations: [],
                      optional: false,
                      archived: false,
                    }
                  : selected!
              }
              isNew={Boolean(newSection)}
              section={formSection}
              labels={labels}
              editable={editable}
              onDirty={(d) => {
                dirty.current = d
              }}
              onSaved={(id) => {
                dirty.current = false
                if (newSection) router.push(`${pathname}?q=${id}`, { scroll: false })
                router.refresh()
              }}
              onCancel={() => go(sectionQuestions[0] ? `q=${sectionQuestions[0].id}` : '')}
            />
          ) : (
            <div className="shifts-card">
              <p>
                {questions.length
                  ? 'That question isn’t in this version. Pick one from the structure on the left.'
                  : 'This version has no questions yet.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
